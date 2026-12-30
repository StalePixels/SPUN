import {
  FEATURED,
  type AppId,
  type Catalogue,
  dependsList,
  searchTerms,
  type Category,
  type ClientLog,
  type FoundApp,
  type Release,
  type Screenshot,
  type Slice,
} from "../src/catalogue.js";

// In-memory copy of the CMS tables, with the same rules as the SQL in
// src/mysqlCatalogue.ts. Rows are shaped like the database rows; an app's
// live category names and its screenshot rows are kept on the app.
export interface UserRow {
  id: string;
  username: string;
  // accounts.provider_account_id for provider nbn.
  sub?: string;
  disabled?: boolean;
}

export interface SavedRow {
  userId: string;
  appId: string;
  removed: boolean;
}

export interface AppRow {
  id: string;
  userId: string;
  title: string;
  description: string;
  tags?: string;
  downloads?: number;
  categories?: string[];
  screenshots?: Screenshot[];
  installDir?: string;
  minCore?: number;
  deleted?: boolean;
}

export interface ReleaseRow {
  appId: string;
  serial: number;
  version: string;
  // UTC, as the database column, or a day alone for its 00:00:00.
  releaseDate: string;
  // As the database column, "YYYY-MM-DD hh:mm:ss" in UTC. Unset: the value rows from before 0.9.3 have.
  createdAt?: string;
  changelog?: string;
  // As the database column: app ids with one space between them.
  depends?: string;
  deleted?: boolean;
}

export interface AliasRow {
  alias: string;
  appId: string;
}

export interface FeatureRow {
  id: number;
  appId: string;
  published: boolean;
  publishAt: Date | null;
  deleted?: boolean;
}

export interface CategoryRow {
  id: number;
  parentId?: number;
  slug: string;
  name: string;
  deleted?: boolean;
}

export interface AppCategoryRow {
  appId: string;
  categoryId: number;
}

export interface MotdRow {
  serial: number | null;
  text: string;
  published: boolean;
  publishedAt: string | null;
}

export interface Tables {
  users: UserRow[];
  apps: AppRow[];
  releases: ReleaseRow[];
  aliases?: AliasRow[];
  categoryRows?: CategoryRow[];
  appCategories?: AppCategoryRow[];
  features?: FeatureRow[];
  clientLog?: ClientLog[];
  // Newest first.
  savedApps?: SavedRow[];
  // Each countDownload() call, in order.
  downloads?: { id: string; serial: number }[];
  motds?: MotdRow[];
}

// A time as a datetime column gives it.
export const columnTime = (date: Date): string => date.toISOString().slice(0, 19).replace("T", " ");

const slice = <T>(rows: T[], offset: number, limit: number): Slice<T> => ({
  total: rows.length,
  items: rows.slice(offset, offset + limit),
});

export function fakeCatalogue(tables: Tables): Catalogue {
  const username = (userId: string): string =>
    tables.users.find((user) => user.id === userId)?.username ?? "";

  const releaseTime = (release: ReleaseRow): string => release.releaseDate.padEnd(19, " 00:00:00");

  // As isOut in mysqlCatalogue.ts.
  const liveReleases = (appId: string): ReleaseRow[] =>
    tables.releases
      .filter((release) => release.appId === appId && !release.deleted && releaseTime(release) <= columnTime(new Date()))
      .sort((a, b) => b.serial - a.serial);
  // As ORDER BY r.release_date DESC, r.created_at DESC on each app's latest release.
  const newestFirst = (a: AppRow, b: AppRow): number => {
    const [ra, rb] = [liveReleases(a.id)[0], liveReleases(b.id)[0]];
    const created = (release: ReleaseRow): string => release.createdAt ?? "1970-01-01 00:00:01";
    return releaseTime(rb).localeCompare(releaseTime(ra)) || created(rb).localeCompare(created(ra));
  };

  const liveApp = (id: string): AppRow | undefined =>
    tables.apps.find((app) => app.id === id && !app.deleted);

  const publicApps = (): AppRow[] =>
    tables.apps.filter((app) => !app.deleted && liveReleases(app.id).length > 0);

  const matches = (app: AppRow, text: string): boolean =>
    searchTerms(text.toLowerCase()).every((term) =>
      [app.title, app.description, app.tags ?? ""].some((value) => value.toLowerCase().includes(term)),
    );

  // The top-level ones by name, each followed by its sub-categories by name.
  const liveCategories = (): CategoryRow[] => {
    const live = (tables.categoryRows ?? [])
      .filter((row) => !row.deleted)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
    return live
      .filter((row) => row.parentId === undefined)
      .flatMap((top) => [top, ...live.filter((row) => row.parentId === top.id)]);
  };

  const liveFeature = (): FeatureRow | undefined =>
    (tables.features ?? [])
      .filter(
        (feature) =>
          feature.published &&
          !feature.deleted &&
          feature.publishAt !== null &&
          feature.publishAt.getTime() <= Date.now() &&
          publicApps().some((app) => app.id === feature.appId),
      )
      .sort((a, b) => (b.publishAt?.getTime() ?? 0) - (a.publishAt?.getTime() ?? 0) || b.id - a.id)[0];

  const byTitle = (a: AppRow, b: AppRow): number => a.title.localeCompare(b.title) || a.id.localeCompare(b.id);

  const found = (app: AppRow): FoundApp => {
    const [latest] = liveReleases(app.id);
    return {
      id: app.id as AppId,
      username: username(app.userId),
      title: app.title,
      latest: { serial: latest.serial, version: latest.version, date: latest.releaseDate },
      downloads: app.downloads ?? 0,
    };
  };

  const publicMotds = () =>
    (tables.motds ?? [])
      .flatMap(({ serial, text, published, publishedAt }) =>
        published && serial !== null ? [{ serial, text, date: publishedAt ?? "" }] : [],
      )
      .sort((a, b) => a.serial - b.serial);

  const saved = (): SavedRow[] => (tables.savedApps ??= []);
  const savedRow = (userId: string, appId: string): SavedRow | undefined =>
    saved().find((row) => row.userId === userId && row.appId === appId);

  return {
    async resolve(name) {
      if (name === FEATURED) {
        const feature = liveFeature();
        return feature ? (feature.appId as AppId) : null;
      }
      const id = tables.apps.find((app) => app.id === name)?.id ??
        tables.aliases?.find((row) => row.alias === name)?.appId;
      return id === undefined ? null : (id as AppId);
    },

    async find(text, offset, limit) {
      const matched = publicApps()
        .filter((app) => matches(app, text))
        .sort(byTitle)
        .map(found);
      return slice(matched, offset, limit);
    },

    async list(offset, limit) {
      const listed = publicApps()
        .sort((a, b) => newestFirst(a, b) || byTitle(a, b))
        .map(found);
      return slice(listed, offset, limit);
    },

    async categories(offset, limit) {
      const rows = liveCategories();
      const listed = new Set(publicApps().map((app) => app.id));
      const used = new Set((tables.appCategories ?? []).filter((row) => listed.has(row.appId)).map((row) => row.categoryId));
      const shown = rows.filter((row) => row.parentId == null || used.has(row.id));
      const live: Category[] = shown.map(({ slug, name, parentId }) => ({
        slug,
        name,
        parent: rows.find((row) => row.id === parentId)?.slug ?? null,
      }));
      return slice(live, offset, limit);
    },

    async inCategory(slug, text, offset, limit) {
      const live = liveCategories();
      const category = live.find((row) => row.slug === slug);
      if (!category) {
        return null;
      }
      const shown = live.filter((row) => row.id === category.id || row.parentId === category.id).map((row) => row.id);
      const linked = new Set(
        (tables.appCategories ?? []).filter((row) => shown.includes(row.categoryId)).map((row) => row.appId),
      );
      const matched = publicApps()
        .filter((app) => linked.has(app.id))
        .filter((app) => text === "" || matches(app, text));
      matched.sort((a, b) => (text === "" ? newestFirst(a, b) : 0) || byTitle(a, b));
      return slice(matched.map(found), offset, limit);
    },

    async app(id) {
      const app = liveApp(id);
      if (!app || liveReleases(id).length === 0) {
        return null;
      }
      return {
        id: app.id as AppId,
        username: username(app.userId),
        title: app.title,
        description: app.description,
        tags: app.tags ?? "",
        downloads: app.downloads ?? 0,
        categories: [...(app.categories ?? [])].sort(),
        screenshots: [...(app.screenshots ?? [])].sort((a, b) => a.slot - b.slot),
        installDir: app.installDir ?? null,
        dependsCount: dependsList(liveReleases(id)[0].depends ?? "").length,
        minCore: app.minCore ?? null,
      };
    },

    async releases(id, offset, limit) {
      const rows: Release[] = liveReleases(id).map((release) => ({
        serial: release.serial,
        version: release.version,
        date: release.releaseDate,
      }));
      return slice(rows, offset, limit);
    },

    async changelog(id, serial) {
      const release = liveReleases(id).find((row) => row.serial === serial);
      return release
        ? {
            serial: release.serial,
            version: release.version,
            date: release.releaseDate,
            changelog: release.changelog ?? null,
          }
        : null;
    },

    async depends(id, serial) {
      const release = liveApp(id) ? liveReleases(id).find((row) => row.serial === serial) : undefined;
      return release ? dependsList(release.depends ?? "") : null;
    },

    async countDownload(id, serial) {
      const app = tables.apps.find((row) => row.id === id);
      (tables.downloads ??= []).push({ id, serial });
      if (app) {
        app.downloads = (app.downloads ?? 0) + 1;
      }
    },

    async clientLog(entry) {
      (tables.clientLog ??= []).push(entry);
    },

    async userOf(sub) {
      return tables.users.find((user) => user.sub === sub && !user.disabled)?.id ?? null;
    },

    async savedApps(userId) {
      return saved()
        .filter((row) => row.userId === userId && publicApps().some((app) => app.id === row.appId))
        .map((row) => ({ id: row.appId as AppId, removed: row.removed }));
    },

    async latestDepends(ids) {
      return new Map(
        publicApps()
          .filter((app) => ids.includes(app.id as AppId))
          .map((app) => [app.id as AppId, dependsList(liveReleases(app.id)[0].depends ?? "")]),
      );
    },

    async backfillApps(userId, ids) {
      for (const appId of ids) {
        if (!savedRow(userId, appId)) saved().unshift({ userId, appId, removed: false });
      }
    },

    async saveApp(userId, id) {
      if (!publicApps().some((app) => app.id === id)) {
        return false;
      }
      const row = savedRow(userId, id);
      if (!row || row.removed) {
        tables.savedApps = [{ userId, appId: id, removed: false }, ...saved().filter((other) => other !== row)];
      }
      return true;
    },

    async stopApp(userId, id) {
      const row = savedRow(userId, id);
      if (row) {
        row.removed = true;
      } else {
        saved().unshift({ userId, appId: id, removed: true });
      }
    },

    async latestMotd() {
      return publicMotds().at(-1)?.serial ?? null;
    },

    async motd(serial) {
      const rows = publicMotds();
      const at = rows.findIndex((row) => row.serial === serial);
      return at === -1
        ? null
        : { ...rows[at], previous: rows[at - 1]?.serial ?? null, next: rows[at + 1]?.serial ?? null };
    },
  };
}
