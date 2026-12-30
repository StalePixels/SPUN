import type { Problem } from "./problems";

export const USERNAME_MAX = 16;
export const USERNAME_UI_MIN = 8;
export const VERSION_MAX = 16;
export const TITLE_MAX = 32;
export const DESCRIPTION_MAX = 256;
export const TAGS_MAX = 256;
export const CHANGELOG_MAX = 1024;
export const SERIAL_MAX = 0xffff;
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_TEXT = "4 MB";
// A user's own zip limit, in MB, is above MAX_UPLOAD_BYTES.
export const UPLOAD_LIMIT_MB_MIN = MAX_UPLOAD_BYTES / (1024 * 1024) + 1;
export const UPLOAD_LIMIT_MB_MAX = 80;
export const MAX_UNPACKED_BYTES = 16 * 1024 * 1024;
export const MAX_UNPACKED_TEXT = "16 MB";
export const SCREENSHOT_SLOTS = 5;
export const MAX_SCREENSHOT_BYTES = 16 * 1024 * 1024;
export const MAX_SCREENSHOT_TEXT = "16 MB";
export const MAX_IMAGE_PIXELS = 4_000_000;
export const MAX_IMAGE_PIXELS_TEXT = "4 megapixels";

// API defaults, for production. A value of the same name in .env overrides each,
// except API_RELEASE_BODY_MAX: set in .env, it is an upper bound on every user's release body.
export const API_JSON_BODY_MAX = 64 * 1024;
export const RELEASE_FIELDS_BYTES = 64 * 1024;
export const API_RELEASE_BODY_MAX = MAX_UPLOAD_BYTES + RELEASE_FIELDS_BYTES;
export const API_SCREENSHOT_BODY_MAX = MAX_SCREENSHOT_BYTES + 64 * 1024;
export const API_IP_PER_MINUTE = 60;
export const RULE_NOTE_MAX = 64;
export const API_KEY_PER_MINUTE = 60;
export const UPLOADS_PER_HOUR = 20;
export const API_REQUEST_WINDOW_SECONDS = 5 * 60;
export const KEY_NAME_MAX = TITLE_MAX;

// OAuth for /mcp. A refresh gives a new refresh token with a new lifetime.
export const OAUTH_ACCESS_SECONDS = 60 * 60;
export const OAUTH_REFRESH_SECONDS = 30 * 24 * 60 * 60;
export const OAUTH_CODE_SECONDS = 60;
// A used code is remembered past its own life, so a second use can still revoke the grant it made.
export const OAUTH_USED_CODE_SECONDS = OAUTH_CODE_SECONDS + 60;
export const OAUTH_CLIENT_NAME_MAX = 64;
export const OAUTH_REDIRECT_URIS_MAX = 10;
export const OAUTH_REDIRECT_URI_MAX = 1024;
// nginx's default 8 KB request line, less a fully percent-encoded redirect_uri and 1 KB for the other /oauth/authorize parameters.
export const OAUTH_CLIENT_ID_MAX = 8 * 1024 - 3 * OAUTH_REDIRECT_URI_MAX - 1024;
// A one-time upload URL from upload_release or upload_screenshot.
export const MCP_UPLOAD_TICKET_SECONDS = 15 * 60;

const SLUG_CHAR = /[A-Za-z0-9_-]/;
const VERSION_CHAR = /[A-Za-z0-9_.,#-]/;
const PRINTABLE_ASCII_CHAR = /[\x20-\x7e]/;
const TEXT_CHAR = /[\x20-\x7e\n]/;
const SLUG_RE = /^[A-Za-z0-9_-]+$/;

export function invalidCharacters(value: string, allowed: RegExp): string[] {
  return [...new Set(Array.from(value).filter((char) => !allowed.test(char)))];
}

// Also holds for usernames an admin inserts by hand.
export function isValidSlug(value: string): boolean {
  return value.length >= 1 && value.length <= USERNAME_MAX && SLUG_RE.test(value);
}

// UI-only minimum, so short names stay free for system use.
export function checkUsernameInput(value: string): Problem | null {
  const bad = invalidCharacters(value, SLUG_CHAR);
  if (bad.length > 0) {
    return { code: "username.invalidCharacters", chars: bad };
  }
  if (value.length < USERNAME_UI_MIN || value.length > USERNAME_MAX) {
    return { code: "username.length", min: USERNAME_UI_MIN, max: USERNAME_MAX };
  }
  return null;
}

export function usernameKey(value: string): string {
  return value.toLowerCase();
}

export function checkVersion(value: string): Problem | null {
  if (value.length < 1 || value.length > VERSION_MAX) {
    return { code: "version.length", min: 1, max: VERSION_MAX };
  }
  const bad = invalidCharacters(value, VERSION_CHAR);
  if (bad.length > 0) {
    return { code: "version.invalidCharacters", chars: bad };
  }
  return null;
}

// Case-insensitive, as the database's unique key on (app_id, version) is.
export function checkVersionUnused(value: string, existing: string[]): Problem | null {
  const key = value.toLowerCase();
  return existing.some((version) => version.toLowerCase() === key) ? { code: "version.taken" } : null;
}

export function checkTitle(value: string): Problem | null {
  if (value.length < 1 || value.length > TITLE_MAX) {
    return { code: "title.length", min: 1, max: TITLE_MAX };
  }
  const bad = invalidCharacters(value, PRINTABLE_ASCII_CHAR);
  if (bad.length > 0) {
    return { code: "title.invalidCharacters", chars: bad };
  }
  return null;
}

export function checkKeyName(value: string): Problem | null {
  const error = checkTitle(value);
  if (!error) {
    return null;
  }
  return { ...error, code: error.code === "title.length" ? "keyName.length" : "keyName.invalidCharacters" };
}

// A browser sends CR LF from a textarea; the stored text uses LF only.
export function lineFeeds(value: string): string {
  return value.replace(/\r\n/g, "\n");
}

export function checkDescription(value: string): Problem | null {
  const bad = invalidCharacters(value, TEXT_CHAR);
  if (bad.length > 0) {
    return { code: "description.invalidCharacters", chars: bad };
  }
  if (value.length > DESCRIPTION_MAX) {
    return { code: "description.length", max: DESCRIPTION_MAX };
  }
  return null;
}

const TAG_CHAR = /[A-Za-z0-9-]/;

export type TagsCheck = { ok: true; tags: string } | { ok: false; error: Problem };

// The stored form has each tag with its #: "#rts #2-player".
export function checkTags(input: string): TagsCheck {
  const words = input.split(/[\s,#]+/).filter((word) => word !== "");
  const bad = invalidCharacters(words.join(""), TAG_CHAR);
  if (bad.length > 0) {
    return { ok: false, error: { code: "tags.invalidCharacters", chars: bad } };
  }
  const tags = [...new Set(words.map((word) => `#${word.toLowerCase()}`))].join(" ");
  return tags.length > TAGS_MAX ? { ok: false, error: { code: "tags.length", max: TAGS_MAX } } : { ok: true, tags };
}

export type ChangelogCheck = { ok: true; changelog: string | null } | { ok: false; error: Problem };

export function checkChangelog(input: string): ChangelogCheck {
  const value = lineFeeds(input);
  const bad = invalidCharacters(value, TEXT_CHAR);
  if (bad.length > 0) {
    return { ok: false, error: { code: "changelog.invalidCharacters", chars: bad } };
  }
  if (value.length > CHANGELOG_MAX) {
    return { ok: false, error: { code: "changelog.length", max: CHANGELOG_MAX } };
  }
  return { ok: true, changelog: value === "" ? null : value };
}

export const INSTALL_DIR_MAX = 64;
export const INSTALL_DIR_BANNED = ["/", "/nextzxos", "/sys", "/dot", "/machines"];

// "~" makes 8.3 aliases such as NEXTZX~1.
const INSTALL_DIR_CHAR = /(?!["*:<>?|~])[\x20-\x7e]/;

export type InstallDirCheck = { ok: true; installDir: string | null } | { ok: false; error: Problem };

// FAT ignores case, so a banned directory is banned in any case, with all
// that is under it; "/" is banned only by itself. FAT also drops a dot or a
// space at the end of a part, so "/dot." would be "/dot".
export function checkInstallDir(input: string): InstallDirCheck {
  const value = input.trim();
  if (value === "") {
    return { ok: true, installDir: null };
  }
  if (value.includes(":")) {
    return { ok: false, error: { code: "installDir.drive" } };
  }
  const bad = invalidCharacters(value, INSTALL_DIR_CHAR);
  if (bad.length > 0) {
    return { ok: false, error: { code: "installDir.invalidCharacters", chars: bad } };
  }
  const parts = value.replace(/\\/g, "/").split("/").filter((part) => part !== "");
  if (parts.some((part) => part === "." || part === "..")) {
    return { ok: false, error: { code: "installDir.dots" } };
  }
  if (parts.some((part) => /[. ]$/.test(part))) {
    return { ok: false, error: { code: "installDir.partEnd" } };
  }
  const installDir = `/${parts.join("/")}`;
  const key = installDir.toLowerCase();
  if (INSTALL_DIR_BANNED.some((banned) => key === banned || (banned !== "/" && key.startsWith(`${banned}/`)))) {
    return { ok: false, error: { code: "installDir.banned" } };
  }
  if (installDir.length > INSTALL_DIR_MAX) {
    return { ok: false, error: { code: "installDir.length", max: INSTALL_DIR_MAX } };
  }
  return { ok: true, installDir };
}

export type RequiredInstallDirCheck = { ok: true; installDir: string } | { ok: false; error: Problem };

export function checkRequiredInstallDir(input: string): RequiredInstallDirCheck {
  const dir = checkInstallDir(input);
  if (!dir.ok) {
    return dir;
  }
  if (dir.installDir === null) {
    return { ok: false, error: { code: "installDir.missing" } };
  }
  return { ok: true, installDir: dir.installDir };
}

// A category may have the root as its directory: its apps are then suggested /<title>.
// A sub-category may have none, stored as "": it uses its parent's.
export function checkCategoryInstallDir(input: string, isSubcategory: boolean): RequiredInstallDirCheck {
  if (isSubcategory && input.trim() === "") {
    return { ok: true, installDir: "" };
  }
  return /^[/\\]+$/.test(input.trim()) ? { ok: true, installDir: "/" } : checkRequiredInstallDir(input);
}

export const ALIAS_MAX = 16;

const ALIAS_CHAR = /[a-z0-9_-]/;

export type AliasCheck = { ok: true; alias: string } | { ok: false; error: Problem };

export const FEATURED = "featured";

// Computed on every read, never a row in aliases; also kept off category slugs.
export const RESERVED_ALIASES = [FEATURED];

export function checkAlias(input: string): AliasCheck {
  const alias = input.toLowerCase();
  const bad = invalidCharacters(alias, ALIAS_CHAR);
  if (bad.length > 0) {
    return { ok: false, error: { code: "alias.invalidCharacters", chars: bad } };
  }
  if (alias.length < 1 || alias.length > ALIAS_MAX) {
    return { ok: false, error: { code: "alias.length", min: 1, max: ALIAS_MAX } };
  }
  if (RESERVED_ALIASES.includes(alias)) {
    return { ok: false, error: { code: "alias.reserved" } };
  }
  return { ok: true, alias };
}

export const CATEGORY_SLUG_MAX = 16;
export const CATEGORY_NAME_MAX = 32;

const CATEGORY_SLUG_CHAR = /[a-z0-9-]/;

// Every top-level path of the site except apps, which is also a category, plus
// index, whose .md copy is /index.md. Old category URLs, /<slug>, still redirect.
export const RESERVED_PATHS = [
  ".well-known",
  "admin",
  "api",
  "card.png",
  "catalog",
  "catalogue",
  "get",
  "index",
  "keys",
  "llms.txt",
  "mcp",
  "md",
  "me",
  "my",
  "oauth",
  "publish",
  "terms",
  "upload",
  "username",
];

// The form of an app id. A category slug may not have it: /catalogue/<x> is either.
export const APP_ID_RE = /^[0-9a-z]{6}$/;

export const VISIBILITIES = ["listed", "unlisted", "secret"] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export type VisibilityCheck = { ok: true; visibility: Visibility } | { ok: false; error: Problem };

// Left out, an app is listed, as the other app fields are made empty when left out.
export function checkVisibility(input: string): VisibilityCheck {
  if (input === "") {
    return { ok: true, visibility: "listed" };
  }
  return (VISIBILITIES as readonly string[]).includes(input)
    ? { ok: true, visibility: input as Visibility }
    : { ok: false, error: { code: "visibility.unknown" } };
}

// .spun reads the count of an app's dependencies as one byte.
export const DEPENDS_MAX = 255;
export const DEPENDS_SEARCH_MAX = 20;

export type DependsCheck = { ok: true; ids: string[] } | { ok: false; error: Problem };

// live: the ids of the apps that are not deleted. Repeats go, and the first order stays.
export function checkDepends(appId: string, input: string[], live: ReadonlySet<string>): DependsCheck {
  const ids = [...new Set(input.map((value) => value.trim().toLowerCase()).filter((value) => value !== ""))];
  if (ids.includes(appId)) {
    return { ok: false, error: { code: "depends.self" } };
  }
  const unknown = ids.filter((id) => !APP_ID_RE.test(id) || !live.has(id));
  if (unknown.length > 0) {
    return { ok: false, error: { code: "depends.unknown", names: unknown } };
  }
  if (ids.length > DEPENDS_MAX) {
    return { ok: false, error: { code: "depends.tooMany", max: DEPENDS_MAX } };
  }
  return { ok: true, ids };
}

// The form field: app ids with spaces, commas or new lines between them.
export function dependsFromText(value: string): string[] {
  return value.split(/[\s,]+/).filter((id) => id !== "");
}

export function checkCategorySlug(value: string): Problem | null {
  if (RESERVED_PATHS.includes(value) || RESERVED_ALIASES.includes(value)) {
    return { code: "category.reserved" };
  }
  const bad = invalidCharacters(value, CATEGORY_SLUG_CHAR);
  if (bad.length > 0) {
    return { code: "category.invalidCharacters", chars: bad };
  }
  if (value.length < 1 || value.length > CATEGORY_SLUG_MAX) {
    return { code: "category.length", min: 1, max: CATEGORY_SLUG_MAX };
  }
  if (APP_ID_RE.test(value)) {
    return { code: "category.appIdForm" };
  }
  return null;
}

export function checkCategoryName(value: string): Problem | null {
  if (value.length < 1 || value.length > CATEGORY_NAME_MAX) {
    return { code: "category.length", min: 1, max: CATEGORY_NAME_MAX };
  }
  const bad = invalidCharacters(value, PRINTABLE_ASCII_CHAR);
  if (bad.length > 0) {
    return { code: "category.invalidCharacters", chars: bad };
  }
  return null;
}

export const CATEGORY_SPECIFICITY_MAX = 65535;

export type SpecificityInput = { ok: true; specificity: number } | { ok: false; error: Problem };

export function parseSpecificity(input: string): SpecificityInput {
  const value = input.trim();
  if (value === "") {
    return { ok: true, specificity: 0 };
  }
  if (!/^\d+$/.test(value) || Number(value) > CATEGORY_SPECIFICITY_MAX) {
    return { ok: false, error: { code: "category.specificity", max: CATEGORY_SPECIFICITY_MAX } };
  }
  return { ok: true, specificity: Number(value) };
}

export type PathCategory = { installDir: string; specificity: number };

export function installDirSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// The category with the highest specificity wins, on a tie the longest path;
// the title's slug goes under it, cut to fit INSTALL_DIR_MAX.
export function suggestInstallDir(chosen: PathCategory[], title: string): string | null {
  let best: PathCategory | null = null;
  for (const category of chosen.filter(({ installDir }) => installDir !== "")) {
    if (
      best === null ||
      category.specificity > best.specificity ||
      (category.specificity === best.specificity && category.installDir.length > best.installDir.length)
    ) {
      best = category;
    }
  }
  if (best === null) {
    return null;
  }
  const base = best.installDir === "/" ? "" : best.installDir;
  const slug = installDirSlug(title).slice(0, Math.max(0, INSTALL_DIR_MAX - base.length - 1)).replace(/-+$/, "");
  if (slug === "") {
    return base === "" ? null : base;
  }
  return `${base}/${slug}`;
}

type CategoryLink = { id: number; parentId: number | null };

// Each top-level category, then its sub-categories; both keep the order of the rows. A category
// under a parent that is not in the rows, or not top-level, stands at the top level.
export function categoryTree<T extends CategoryLink>(rows: T[]): T[] {
  const parents = new Set(rows.filter((row) => row.parentId === null).map((row) => row.id));
  return rows
    .filter((row) => row.parentId === null || !parents.has(row.parentId))
    .flatMap((top) => [top, ...(parents.has(top.id) ? rows.filter((row) => row.parentId === top.id) : [])]);
}

// A sub-category with no directory suggests what its parent does, so it takes the parent's specificity too.
export function withParentInstallDirs<T extends CategoryLink & PathCategory>(rows: T[]): T[] {
  return rows.map((row) => {
    const parent = row.installDir === "" ? rows.find((other) => other.id === row.parentId) : undefined;
    return parent ? { ...row, installDir: parent.installDir, specificity: parent.specificity } : row;
  });
}

export function categoryLabel(category: CategoryLink & { name: string }, all: (CategoryLink & { name: string })[]): string {
  const parent = all.find((other) => other.id === category.parentId);
  return parent ? `${parent.name} / ${category.name}` : category.name;
}

// The links of the catalogue: the top-level categories, and the sub-categories of the one that is open,
// itself or through a sub-category of it. openId null: none is open.
export function categoriesToLink<T extends CategoryLink>(all: T[], openId: number | null): T[] {
  const top = all.find((category) => category.id === openId)?.parentId ?? openId;
  return all.filter((category) => category.parentId === null || category.parentId === top);
}

export type CategoryState = CategoryLink & { deletedAt: Date | null };

export function hasLiveSubcategories(id: number | null, rows: CategoryState[]): boolean {
  return id !== null && rows.some((row) => row.parentId === id && row.deletedAt === null);
}

// id is null for a new category.
export function checkCategoryParent(id: number | null, parentId: number | null, rows: CategoryState[]): Problem | null {
  if (parentId === null) {
    return null;
  }
  const parent = rows.find((row) => row.id === parentId);
  if (!parent || parent.deletedAt !== null || parent.parentId !== null || parent.id === id) {
    return { code: "category.parent" };
  }
  return hasLiveSubcategories(id, rows) ? { code: "category.hasSubcategories" } : null;
}

// The categories above the chosen sub-categories.
export function includedCategories(chosen: number[], all: CategoryLink[]): Set<number> {
  return new Set(all.flatMap(({ id, parentId }) => (parentId !== null && chosen.includes(id) ? [parentId] : [])));
}

export type CategoryChoice = { ok: true; ids: number[] } | { ok: false; error: Problem };

// Only live categories count; an app needs at least one.
// A category above a chosen sub-category is left out: the sub-category includes it.
export function checkCategoryChoice(values: number[], live: CategoryLink[]): CategoryChoice {
  const chosen = live.map(({ id }) => id).filter((id) => values.includes(id));
  const included = includedCategories(chosen, live);
  const ids = chosen.filter((id) => !included.has(id));
  return ids.length > 0 ? { ok: true, ids } : { ok: false, error: { code: "category.missing" } };
}

export function releaseFileName(appId: string, serial: number): string {
  if (!Number.isInteger(serial) || serial < 1 || serial > SERIAL_MAX) {
    throw new RangeError(`Serial out of range: ${serial}`);
  }
  return `${appId}-${serial.toString(16).padStart(4, "0")}.zip`;
}

// Accepts only the plain decimal form, so each release has one URL.
export function parseSerial(value: string): number | null {
  if (!/^[1-9][0-9]{0,4}$/.test(value)) {
    return null;
  }
  const serial = Number(value);
  return serial <= SERIAL_MAX ? serial : null;
}

export function parseSlot(value: string): number | null {
  const slot = Number(value);
  return /^[1-9]$/.test(value) && slot <= SCREENSHOT_SLOTS ? slot : null;
}

export function screenshotUrl(appId: string, slot: number, updatedAt: Date): string {
  return `/catalogue/${appId}/screenshots/${slot}?v=${updatedAt.getTime()}`;
}

export const SITE_DESCRIPTION = "The package manager for the ZX Spectrum Next.";

export const CATALOGUE_PAGE_SIZE = 20;

// Anything that is not a plain positive number gives page 1.
export function parsePage(value: string | string[] | undefined): number {
  return typeof value === "string" && /^[1-9][0-9]{0,8}$/.test(value) ? Number(value) : 1;
}

export function parseQuery(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

// The terms of a search: each #tag, and each run of text between tags, but not one with only punctuation,
// such as the comma in "#2, #rts". SPUNServer splits the same way.
export function searchTerms(text: string): string[] {
  const terms = text
    .split(/(#[a-z0-9-]+)/i)
    .map((term) => term.trim())
    .filter((term, _, all) => (all.length > 1 ? /[a-z0-9]/i.test(term) : term !== ""));
  return terms.length > 0 ? terms : [text];
}

// The query string of a page's searchParams, with its "?" when there is one.
export function searchOf(params: Record<string, string | string[] | undefined>): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    for (const one of [value ?? []].flat()) {
      search.append(name, one);
    }
  }
  const text = search.toString();
  return text === "" ? "" : `?${text}`;
}

// The slugs of ?without=enhancers,rts that are in known, in its order.
export function parseWithout(value: string | string[] | undefined, known: string[]): string[] {
  const slugs = parseQuery(value).split(",");
  return known.filter((slug) => slugs.includes(slug));
}

// without: slugs of sub-categories to leave out. They need no encoding.
export function catalogueHref(base: string, query: string, page: number, without: string[] = []): string {
  const params = new URLSearchParams();
  if (query !== "") {
    params.set("q", query);
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  const search = [params.toString(), without.length > 0 ? `without=${without.join(",")}` : ""].filter((part) => part !== "").join("&");
  return search === "" ? base : `${base}?${search}`;
}

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// "GMT+0", "GMT-3:30". minutes is east of Greenwich.
export function gmtOffset(minutes: number): string {
  const size = Math.abs(minutes);
  const rest = size % 60;
  return `GMT${minutes < 0 ? "-" : "+"}${Math.floor(size / 60)}${rest === 0 ? "" : `:${String(rest).padStart(2, "0")}`}`;
}

// The form the API takes and gives: UTC, to the second.
export function isoTime(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

// A release's day and time, as the API and MCP give them.
export function releaseTimes(date: Date): { releaseDate: string; releasedAt: string } {
  return { releaseDate: isoDay(date), releasedAt: isoTime(date) };
}

// releasedAt null: now, by the database's clock, which decides when a release is out.
export type DateCheck = { ok: true; releasedAt: Date | null } | { ok: false; error: Problem };

// A day alone is its 00:00 UTC.
export function checkReleaseDate(input: string): DateCheck {
  if (input === "") {
    return { ok: true, releasedAt: null };
  }
  const time = /^\d{4}-\d{2}-\d{2}$/.test(input) ? `${input}T00:00:00Z` : input;
  const releasedAt = new Date(time);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(time) ||
    Number.isNaN(releasedAt.getTime()) ||
    isoTime(releasedAt) !== time
  ) {
    return { ok: false, error: { code: "releaseDate.invalid" } };
  }
  return { ok: true, releasedAt };
}

// The checks of a release upload's text fields, in the order checkUpload makes them.
export function checkReleaseText(version: string, releaseDate: string, changelog: string): Problem | null {
  const date = checkReleaseDate(releaseDate);
  const log = checkChangelog(changelog);
  return checkVersion(version) ?? (date.ok ? null : date.error) ?? (log.ok ? null : log.error);
}

export const ARTICLE_MAX = 1024;

export type ArticleCheck = { ok: true; article: string } | { ok: false; error: Problem };

// A browser sends CR LF from a textarea; the stored text uses LF only.
export function checkArticle(input: string): ArticleCheck {
  const article = input.replace(/\r\n/g, "\n");
  if (article.length < 1 || article.length > ARTICLE_MAX) {
    return { ok: false, error: { code: "feature.articleLength", min: 1, max: ARTICLE_MAX } };
  }
  return { ok: true, article };
}

// A text column holds 65,535 bytes: 16,000 characters of 4 bytes each.
export const TERMS_MAX = 16000;

export type TermsTextCheck = { ok: true; text: string } | { ok: false; error: Problem };

export function checkTermsText(input: string): TermsTextCheck {
  const text = input.replace(/\r\n/g, "\n");
  if (text.length < 1 || text.length > TERMS_MAX) {
    return { ok: false, error: { code: "terms.textLength", min: 1, max: TERMS_MAX } };
  }
  return { ok: true, text };
}

export type TermsTimes = { id: number; published: boolean; publishAt: Date | null; deletedAt?: Date | null };

export type TermsState = "draft" | "scheduled" | "current" | "past";

export function isLiveTerms(version: TermsTimes, now: Date): boolean {
  return version.published && !version.deletedAt && version.publishAt !== null && version.publishAt <= now;
}

// Of the live versions, the one published last; the higher id on a tie.
export function currentTermsOf<T extends TermsTimes>(versions: T[], now: Date): T | null {
  let current: T | null = null;
  for (const version of versions) {
    if (!isLiveTerms(version, now)) continue;
    const time = version.publishAt?.getTime() ?? 0;
    const best = current?.publishAt?.getTime() ?? 0;
    if (!current || time > best || (time === best && version.id > current.id)) {
      current = version;
    }
  }
  return current;
}

export function mustAcceptTerms(acceptedId: number | null, currentId: number | null): boolean {
  return currentId !== null && acceptedId !== currentId;
}

export function canChangeTerms(version: TermsTimes, now: Date): boolean {
  return !isLiveTerms(version, now);
}

export function termsState(version: TermsTimes, currentId: number | null, now: Date): TermsState {
  if (!version.published) return "draft";
  if (!isLiveTerms(version, now)) return "scheduled";
  return version.id === currentId ? "current" : "past";
}

export type PublishAtCheck = { ok: true; publishAt: Date | null } | { ok: false; error: Problem };

// The input is UTC, as the browser's toISOString() writes it. The form sends
// the stored time back as it was unless the admin changed it, and only a
// changed time must not be in the past.
export function checkPublishAt(input: string, stored: Date | null, now: Date): PublishAtCheck {
  if (input === "") {
    return { ok: true, publishAt: null };
  }
  const publishAt = new Date(input);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?Z$/.test(input) || Number.isNaN(publishAt.getTime())) {
    return { ok: false, error: { code: "feature.publishInvalid" } };
  }
  const changed = stored === null || stored.getTime() !== publishAt.getTime();
  if (changed && publishAt < now) {
    return { ok: false, error: { code: "feature.publishPast" } };
  }
  return { ok: true, publishAt };
}

// Accepts only the plain decimal form, so each feature has one URL.
export function parseFeatureId(value: string): number | null {
  return /^[1-9][0-9]{0,8}$/.test(value) ? Number(value) : null;
}

export function parseTermsId(value: string): number | null {
  return parseFeatureId(value);
}

export function parseMotdId(value: string): number | null {
  return parseFeatureId(value);
}

export const MOTD_COLUMNS = 56;

// The same lines as text_wrap() in the client (src/client/dot/BANK_app/text_wrap.c).
export function wrapText(text: string, width: number): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let start = 0;
  while (start < chars.length) {
    let end = start;
    while (end < chars.length && chars[end] !== "\n" && end - start < width) end++;
    if (end - start === width && end < chars.length && chars[end] !== " " && chars[end] !== "\n") {
      const space = chars.lastIndexOf(" ", end);
      if (space > start) end = space;
    }
    lines.push(chars.slice(start, end).join(""));
    start = chars[end] === " " || chars[end] === "\n" ? end + 1 : end;
  }
  return lines;
}

const dayFormat = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

// Built from parts: "en-GB" gives "Sept".
export function formatDay(day: string): string {
  const parts = Object.fromEntries(
    dayFormat.formatToParts(new Date(`${day}T00:00:00Z`)).map((part) => [part.type, part.value]),
  );
  return `${parts.day} ${parts.month} ${parts.year}`;
}

export const APP_LIMIT_MAX = 0xffffffff;

export type LimitInput = { ok: true; limit: number | null } | { ok: false; error: Problem };

export function parseLimit(input: string): LimitInput {
  const value = input.trim();
  if (value === "") {
    return { ok: true, limit: null };
  }
  if (!/^\d+$/.test(value) || Number(value) > APP_LIMIT_MAX) {
    return { ok: false, error: { code: "limit.notNumber" } };
  }
  return { ok: true, limit: Number(value) };
}

export type UploadLimitInput = { ok: true; mb: number } | { ok: false; error: Problem };

export function parseUploadLimit(input: string): UploadLimitInput {
  const value = input.trim();
  if (value === "") {
    return { ok: false, error: { code: "uploadLimit.missing" } };
  }
  if (!/^\d+$/.test(value) || Number(value) < UPLOAD_LIMIT_MB_MIN || Number(value) > UPLOAD_LIMIT_MB_MAX) {
    return { ok: false, error: { code: "uploadLimit.range", min: UPLOAD_LIMIT_MB_MIN, max: UPLOAD_LIMIT_MB_MAX } };
  }
  return { ok: true, mb: Number(value) };
}

export function uploadLimitBytes(userMb: number | null): number {
  return userMb === null ? MAX_UPLOAD_BYTES : userMb * 1024 * 1024;
}

export function megabytesText(bytes: number): string {
  return `${bytes / (1024 * 1024)} MB`;
}

export function releaseBodyMax(zipBytes: number, upperBound: number | null): number {
  const max = zipBytes + RELEASE_FIELDS_BYTES;
  return upperBound === null ? max : Math.min(max, upperBound);
}

export function appLimitFor(userLimit: number | null, defaultLimit: number | null): number | null {
  return userLimit ?? defaultLimit;
}

export function canCreateApp(appCount: number, limit: number | null): boolean {
  return limit === null || appCount < limit;
}
