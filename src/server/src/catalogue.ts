// Each page size keeps the largest possible reply inside one 4096-byte block
// (test/codec.test.ts). An app's categories are capped for the same reason.
export const FIND_PAGE_SIZE = 20;
export const LIST_PAGE_SIZE = 20;
export const CATEGORY_PAGE_SIZE = 20;
export const INFO_PAGE_SIZE = 64;
export const INFO_CATEGORIES_MAX = 16;
// The CMS's limit (DEPENDS_MAX in src/web/src/lib/rules.ts): the count goes as one byte.
export const DEPENDS_MAX = 255;
export const SYNC_PAGE_SIZE = 500;
// The most app ids one connection can send with SPHAVE.
export const HAVE_MAX = 2048;

// The column sizes of client_log, and the rows one connection may add to it.
export const LOG_NAME_MAX = 32;
export const LOG_VALUE_MAX = 255;
export const LOG_ROWS_MAX = 16;
export const LOG_NAMES: ReadonlySet<string> = new Set(["version", "baddep", "espat"]);

// Always lowercase: an AppId only comes from parseAppId.
export type AppId = string & { readonly __brand: "AppId" };

export interface Latest {
  serial: number;
  version: string;
  // UTC, "YYYY-MM-DD hh:mm:ss". The replies send only the day.
  date: string;
}

export interface FoundApp {
  id: AppId;
  username: string;
  title: string;
  latest: Latest;
  downloads: number;
}

// A CRC32 of 0 is unknown: the reply leaves it out.
export interface Screenshot {
  slot: number;
  width: number;
  thumbCrc: number;
  nxiCrc: number;
}

export interface AppInfo {
  id: AppId;
  username: string;
  title: string;
  description: string;
  // Each with its #, lowercase, one space between: "#rts #2-player".
  tags: string;
  downloads: number;
  categories: string[];
  screenshots: Screenshot[];
  installDir: string | null;
  // The dependency count of the latest release.
  dependsCount: number;
  // The oldest Next core that can run the app, as (major << 16) | (minor << 8) | sub; null for any.
  minCore: number | null;
}

export interface Release {
  serial: number;
  version: string;
  date: string;
}

export interface Changelog extends Release {
  changelog: string | null;
}

// previous and next are the nearest public serials, null at the ends.
export interface Motd {
  serial: number;
  date: string;
  previous: number | null;
  next: number | null;
  text: string;
}

export interface ClientLog {
  connectionId: string;
  address: string | null;
  name: string;
  value: string;
}

export interface SavedApp {
  id: AppId;
  removed: boolean;
}

export interface Category {
  slug: string;
  name: string;
  // The slug of a sub-category's top-level category; null for a top-level category.
  parent: string | null;
}

export interface Slice<T> {
  total: number;
  items: T[];
}

// Hides deleted apps and deleted releases. The latest release is the highest
// serial that is not deleted. find(), list() and app() show only apps that have one.
// resolve() gives the id that an app id or an alias names, deleted or not; an alias
// can move to another app at any time, so the server resolves on every request.
// find() needs every one of searchTerms() in the title, the description or the tags.
// categories() lists the live top-level ones by name, each followed by its live sub-categories by name,
// without the sub-categories that have no listed app.
// inCategory() gives null for a slug that is not live, else find() (text) or list() (no text)
// limited to the apps of the category and of its live sub-categories.
// featured gives the app of the live feature: the latest published one whose time
// has passed and whose app is public.
export interface Catalogue {
  resolve(name: AppName): Promise<AppId | null>;
  find(text: string, offset: number, limit: number): Promise<Slice<FoundApp>>;
  list(offset: number, limit: number): Promise<Slice<FoundApp>>;
  categories(offset: number, limit: number): Promise<Slice<Category>>;
  inCategory(slug: string, text: string, offset: number, limit: number): Promise<Slice<FoundApp> | null>;
  app(id: AppId): Promise<AppInfo | null>;
  releases(id: AppId, offset: number, limit: number): Promise<Slice<Release>>;
  changelog(id: AppId, serial: number): Promise<Changelog | null>;
  // The ids a live release of a public app lists, in their stored order; null when there is no such release.
  depends(id: AppId, serial: number): Promise<AppId[] | null>;
  countDownload(id: AppId, serial: number): Promise<void>;
  clientLog(entry: ClientLog): Promise<void>;
  // The SPUN user of an NBN:ID account; null when there is none, or when the user is disabled.
  userOf(sub: string): Promise<string | null>;
  // The user's saved and removed apps that are public, newest first.
  savedApps(userId: string): Promise<SavedApp[]>;
  // The dependencies of each public app's latest release. Ids of apps that are not public are left out.
  latestDepends(ids: readonly AppId[]): Promise<Map<AppId, AppId[]>>;
  // Saves the apps that the user has neither saved nor removed.
  backfillApps(userId: string, ids: readonly AppId[]): Promise<void>;
  // The same rule as saveApp in the CMS (src/web/src/lib/saved.ts). False when the app is not public.
  saveApp(userId: string, id: AppId): Promise<boolean>;
  stopApp(userId: string, id: AppId): Promise<void>;
  // The highest public serial; null when no message is public.
  latestMotd(): Promise<number | null>;
  // Null when the message is not public.
  motd(serial: number): Promise<Motd | null>;
}

const APP_ID_RE = /^[0-9a-z]{6}$/;

export function parseAppId(value: string): AppId | null {
  const id = value.toLowerCase();
  return APP_ID_RE.test(id) ? (id as AppId) : null;
}

// An app id or an alias, as a client sends it. Ids and aliases share one name pool (the CMS's
// rules.ts: an alias is 1-16 of a-z, 0-9, "_" and "-"). Always lowercase
export type AppName = string & { readonly __brand: "AppName" };

const APP_NAME_RE = /^[0-9a-z_-]{1,16}$/;

// Not a row in aliases: resolve() computes it on every request.
export const FEATURED = "featured";

export function parseAppName(value: string): AppName | null {
  const name = value.toLowerCase();
  return APP_NAME_RE.test(name) ? (name as AppName) : null;
}

// The paths of the files a client asks for by app: a zip, a thumbnail and an NXI screenshot
const NAMED_FILE_RES = [
  /^([^/]+\/)([0-9a-z_-]{1,16})(-[0-9a-f]{4}\.zip)$/i,
  /^([^/]+\/(?:thumb|nxi)\/)([0-9a-z_-]{1,16})(\/[^/]+)$/i,
];

// Splits a relative file path into the part before the app's name, the name and the part after
export function namedFile(relativePath: string): [string, AppName, string] | null {
  for (const re of NAMED_FILE_RES) {
    const match = re.exec(relativePath);
    const name = match ? parseAppName(match[2]) : null;
    if (match && name) return [match[1], name, match[3]];
  }
  return null;
}

const ZIP_RELEASE_RE = /^[^/]+\/([0-9a-z]{6})-([0-9a-f]{4})\.zip$/i;

export function zipRelease(relativePath: string): { id: AppId; serial: number } | null {
  const match = ZIP_RELEASE_RE.exec(relativePath);
  const id = match ? parseAppId(match[1]) : null;
  return match && id ? { id, serial: parseInt(match[2], 16) } : null;
}

// The ids of a release's depends column: app ids with one space between them.
export function dependsList(text: string): AppId[] {
  return text.split(" ").flatMap((value) => parseAppId(value) ?? []);
}

// The same rule as searchTerms in the CMS (src/web/src/lib/rules.ts). Text between tags with only
// punctuation, such as the comma in "#2, #rts", is not a term.
export function searchTerms(text: string): string[] {
  const terms = text
    .split(/(#[a-z0-9-]+)/i)
    .map((term) => term.trim())
    .filter((term, _, all) => (all.length > 1 ? /[a-z0-9]/i.test(term) : term !== ""));
  return terms.length === 0 ? [text] : terms;
}

// "key=value" from a LOG command, split at the first "=". The key is stored lowercase.
export function parseLog(text: string): { name: string; value: string } | null {
  const at = text.indexOf("=");
  const name = text.slice(0, at).toLowerCase();
  const value = text.slice(at + 1);
  return at !== -1 && LOG_NAMES.has(name) && value.length <= LOG_VALUE_MAX ? { name, value } : null;
}

const CATEGORY_SLUG_RE = /^[a-z0-9-]{1,16}$/;

export function parseCategorySlug(value: string | undefined): string | null {
  return value !== undefined && CATEGORY_SLUG_RE.test(value) ? value : null;
}

export function parsePage(value: string | undefined): number | null {
  if (value === undefined) {
    return 1;
  }
  if (!/^[1-9][0-9]{0,4}$/.test(value)) {
    return null;
  }
  const page = Number(value);
  return page <= 0xffff ? page : null;
}

// Serials start at 1 and fit a u16, as page numbers do.
export function parseSerial(value: string | undefined): number | null {
  return value === undefined ? null : parsePage(value);
}

export function pageCount(total: number, pageSize: number): number {
  return Math.ceil(total / pageSize);
}
