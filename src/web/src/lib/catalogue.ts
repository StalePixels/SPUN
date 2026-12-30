import "server-only";
import { and, asc, desc, eq, exists, inArray, isNull, max, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { aliases, appCategories, apps, categories, releases, savedApps, users } from "@/db/schema";
import { NO_CATEGORY, type OwnAppFilter } from "./appfilter";
import { parseAppId, type AppId } from "./apps";
import { appCategoryList, appCategoryMap, liveCategories, liveCategory, type Category, type LiveCategory } from "./categories";
import { db } from "./db";
import { liveFeature } from "./featured";
import { isOut } from "./released";
import { CATALOGUE_PAGE_SIZE, categoriesToLink, FEATURED, isoDay, parseWithout, releaseTimes, searchTerms, type Visibility } from "./rules";
import { appScreenshots, mainScreenshots, type Screenshot } from "./screenshots";

export type CatalogueRow = {
  id: AppId;
  title: string;
  username: string | null;
  version: string;
  releaseDate: string;
  releasedAt: string;
  downloads: number;
  categories: Category[];
  screenshot: Screenshot | null;
};

export type PublicApp = {
  id: AppId;
  title: string;
  description: string;
  tags: string;
  username: string | null;
  downloads: number;
};

export type PublicRelease = { serial: number; version: string; releaseDate: string; changelog: string | null };

// The rule SPUNServer uses (src/server/src/mysqlCatalogue.ts): not deleted, and
// at least one release that is out.
export function isPublic() {
  const live = alias(releases, "live");
  return and(
    isNull(apps.deletedAt),
    exists(
      db()
        .select({ one: sql`1` })
        .from(live)
        .where(and(eq(live.appId, apps.id), isOut(live))),
    ),
  );
}

function latestSerial() {
  const latest = alias(releases, "latest");
  return sql`(${db()
    .select({ serial: max(latest.serial) })
    .from(latest)
    .where(and(eq(latest.appId, apps.id), isOut(latest)))})`;
}

// The category itself or one of its live sub-categories.
function inCategory(categoryId: number) {
  return exists(
    db()
      .select({ one: sql`1` })
      .from(appCategories)
      .innerJoin(categories, eq(categories.id, appCategories.categoryId))
      .where(
        and(
          eq(appCategories.appId, apps.id),
          isNull(categories.deletedAt),
          or(eq(categories.id, categoryId), eq(categories.parentId, categoryId)),
        ),
      ),
  );
}

function likePattern(text: string): string {
  return `%${text.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
}

function namedLike(text: string) {
  return or(
    sql`lower(${apps.title}) like ${likePattern(text)}`,
    eq(apps.id, text as AppId),
    exists(db().select({ one: sql`1` }).from(aliases).where(and(eq(aliases.appId, apps.id), eq(aliases.alias, text)))),
  );
}

// With no slug, a link to any live category; with one, to that category or one of its live sub-categories.
function inLiveCategory(slug?: string) {
  const parent = alias(categories, "parent");
  return exists(
    db()
      .select({ one: sql`1` })
      .from(appCategories)
      .innerJoin(categories, eq(categories.id, appCategories.categoryId))
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(
        and(
          eq(appCategories.appId, apps.id),
          isNull(categories.deletedAt),
          slug === undefined ? undefined : or(eq(categories.slug, slug), eq(parent.slug, slug)),
        ),
      ),
  );
}

export function filteredBy({ q, category, visibility }: OwnAppFilter) {
  return and(
    q === "" ? undefined : namedLike(q),
    category === "" ? undefined : category === NO_CATEGORY ? not(inLiveCategory()) : inLiveCategory(category),
    visibility === "" ? undefined : eq(apps.visibility, visibility),
  );
}

// Searches also find every app of the user who searches, in any state; viewerId null: nobody's.
export function shownIn(states: Visibility[], viewerId: string | null) {
  const shown = inArray(apps.visibility, states);
  return viewerId === null ? shown : or(shown, eq(apps.userId, viewerId));
}

// A copy of SPUNServer's FIND rule (src/server/src/mysqlCatalogue.ts), so the
// web and the Next find the same apps for the same text.
export function matches(query: string) {
  return and(
    ...searchTerms(query).map((term) => {
      const pattern = likePattern(term);
      return or(
        sql`lower(${apps.title}) like ${pattern}`,
        sql`lower(${apps.description}) like ${pattern}`,
        sql`lower(${apps.tags}) like ${pattern}`,
      );
    }),
  );
}

type PlainRow = Omit<CatalogueRow, "releaseDate" | "releasedAt" | "categories" | "screenshot"> & { releaseDate: Date };

async function withDetails(rows: PlainRow[]): Promise<CatalogueRow[]> {
  const ids = rows.map((row) => row.id);
  const categories = await appCategoryMap(ids);
  const screenshots = await mainScreenshots(ids);
  return rows.map((row) => ({
    ...row,
    ...releaseTimes(row.releaseDate),
    categories: categories.get(row.id) ?? [],
    screenshot: screenshots.get(row.id) ?? null,
  }));
}

// One row more than a page, so the caller knows if there is a next page. Newest release
// first, as on the Next; a search is in title order. Both show listed apps only, and a
// search also shows all the viewer's own apps.
export async function cataloguePage(
  page: number,
  categoryId: number | null,
  query: string,
  viewerId: string | null,
  withoutIds: number[] = [],
): Promise<{ rows: CatalogueRow[]; more: boolean }> {
  const rows = await db()
    .select({
      id: apps.id,
      title: apps.title,
      username: users.username,
      version: releases.version,
      releaseDate: releases.releaseDate,
      downloads: apps.downloads,
    })
    .from(apps)
    .innerJoin(users, eq(users.id, apps.userId))
    .innerJoin(releases, and(eq(releases.appId, apps.id), eq(releases.serial, latestSerial())))
    .where(
      and(
        isPublic(),
        categoryId === null ? undefined : inCategory(categoryId),
        ...withoutIds.map((id) => not(inCategory(id))),
        query === "" ? eq(apps.visibility, "listed") : and(shownIn(["listed"], viewerId), matches(query)),
      ),
    )
    .orderBy(
      ...(query === "" ? [desc(releases.releaseDate), desc(releases.createdAt)] : []),
      asc(apps.title),
      asc(apps.id),
    )
    .limit(CATALOGUE_PAGE_SIZE + 1)
    .offset((page - 1) * CATALOGUE_PAGE_SIZE);
  const shown = rows.slice(0, CATALOGUE_PAGE_SIZE);
  return { rows: await withDetails(shown), more: rows.length > CATALOGUE_PAGE_SIZE };
}

export async function ownAppRows(userId: string, filter?: OwnAppFilter): Promise<{ id: AppId; title: string }[]> {
  return db()
    .select({ id: apps.id, title: apps.title })
    .from(apps)
    .where(and(eq(apps.userId, userId), isNull(apps.deletedAt), filter && filteredBy(filter)))
    .orderBy(asc(apps.title));
}

// Newest save first. A saved app that is not public is left out, but its row
// stays, so it comes back if the app is restored.
export async function savedAppRows(userId: string): Promise<CatalogueRow[]> {
  const rows = await db()
    .select({
      id: apps.id,
      title: apps.title,
      username: users.username,
      version: releases.version,
      releaseDate: releases.releaseDate,
      downloads: apps.downloads,
    })
    .from(savedApps)
    .innerJoin(apps, eq(apps.id, savedApps.appId))
    .innerJoin(users, eq(users.id, apps.userId))
    .innerJoin(releases, and(eq(releases.appId, apps.id), eq(releases.serial, latestSerial())))
    .where(and(eq(savedApps.userId, userId), isNull(savedApps.removedAt), isPublic()))
    .orderBy(desc(savedApps.createdAt), asc(apps.title), asc(apps.id));
  return withDetails(rows);
}

export async function publicApp(id: AppId): Promise<PublicApp | null> {
  const [app] = await db()
    .select({
      id: apps.id,
      title: apps.title,
      description: apps.description,
      tags: apps.tags,
      username: users.username,
      downloads: apps.downloads,
    })
    .from(apps)
    .innerJoin(users, eq(users.id, apps.userId))
    .where(and(eq(apps.id, id), isPublic()));
  return app ?? null;
}

// An app id or an alias, as `.spun get` takes them: both share one namespace.
export async function publicAppIdByName(name: string): Promise<AppId | null> {
  if (name.toLowerCase() === FEATURED) {
    return (await liveFeature())?.appId ?? null;
  }
  const id = parseAppId(name);
  if (id && (await publicApp(id))) {
    return id;
  }
  return publicAppIdByAlias(name);
}

// The alias column's collation ignores case.
export async function publicAppIdByAlias(name: string): Promise<AppId | null> {
  const [row] = await db()
    .select({ id: apps.id })
    .from(aliases)
    .innerJoin(apps, eq(apps.id, aliases.appId))
    .where(and(eq(aliases.alias, name), isPublic()));
  return row?.id ?? null;
}

// The releases that are out, latest first.
export async function liveReleases(id: AppId): Promise<PublicRelease[]> {
  const rows = await db()
    .select({
      serial: releases.serial,
      version: releases.version,
      releaseDate: releases.releaseDate,
      changelog: releases.changelog,
    })
    .from(releases)
    .where(and(eq(releases.appId, id), isOut(releases)))
    .orderBy(desc(releases.serial));
  return rows.map((row) => ({ ...row, releaseDate: isoDay(row.releaseDate) }));
}

// SPCATS has the same rule: a sub-category with no app to list does not show, a top-level category always does.
export async function shownCategories(): Promise<LiveCategory[]> {
  return withApps(await liveCategories());
}

async function withApps(live: LiveCategory[]): Promise<LiveCategory[]> {
  const rows = await db()
    .selectDistinct({ id: appCategories.categoryId })
    .from(appCategories)
    .innerJoin(apps, eq(apps.id, appCategories.appId))
    .where(and(isPublic(), eq(apps.visibility, "listed")));
  const used = new Set(rows.map((row) => row.id));
  return live.filter((category) => category.parentId === null || used.has(category.id));
}

export type CatalogueView = {
  category: (Category & { parentId: number | null }) | null;
  // The ones the page links to.
  links: LiveCategory[];
  // The slugs of the sub-categories of category that are left out.
  without: string[];
  categories: LiveCategory[];
  rows: CatalogueRow[];
  more: boolean;
};

// For the HTML and the Markdown catalogue. Null for an unknown or deleted slug.
export async function catalogueView(
  slug: string | null,
  page: number,
  query: string,
  viewerId: string | null,
  without?: string | string[],
): Promise<CatalogueView | null> {
  const category = slug === null ? null : await liveCategory(slug);
  if (slug !== null && !category) {
    return null;
  }
  const live = await liveCategories();
  const categories = await withApps(live);
  const links = categoriesToLink(live, category?.id ?? null).filter((link) => categories.includes(link));
  const below = links.filter((link) => category !== null && link.parentId === category.id);
  const hidden = parseWithout(without, below.map((link) => link.slug));
  const hiddenIds = below.filter((link) => hidden.includes(link.slug)).map((link) => link.id);
  const { rows, more } = await cataloguePage(page, category?.id ?? null, query, viewerId, hiddenIds);
  return { category, categories, links, without: hidden, rows, more };
}

export type AppView = { app: PublicApp; releases: PublicRelease[]; categories: Category[]; screenshots: Screenshot[] };

// For the HTML and the Markdown app page. Null if the app is not public.
export async function appView(rawId: string): Promise<AppView | null> {
  const id = parseAppId(rawId);
  const app = id ? await publicApp(id) : null;
  if (!id || !app) {
    return null;
  }
  const releases = await liveReleases(id);
  if (releases.length === 0) {
    return null;
  }
  return { app, releases, categories: await appCategoryList(id), screenshots: await appScreenshots(id) };
}
