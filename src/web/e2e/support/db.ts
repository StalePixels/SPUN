import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, rmdirSync, rmSync } from "node:fs";
import path from "node:path";
import mysql, { type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { settings } from "./settings";

// Direct database reads, to check what the CMS stored. The writes are the
// restores of settings a test changed, the users and apps that the admin
// tests make for themselves (so no real account is renamed or disabled), the
// app row and the feature of the setup's test app, the T&C versions that the
// terms tests add and the acceptances they change, the client_log rows of the client statistics tests,
// the messages of the day, the IP rules and refusals, the dependency rows of the admin's dependency tests, and the download_days rows of the download
// statistics tests.

async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const connection = await mysql.createConnection(settings.databaseUrl);
  try {
    const [rows] = await connection.query<RowDataPacket[]>(sql, params);
    return rows as T[];
  } finally {
    await connection.end();
  }
}

export async function appRow(appId: string) {
  const [row] = await query<{
    id: string;
    user_id: string;
    title: string;
    description: string;
    tags: string;
    install_dir: string | null;
    visibility: string;
    deleted_at: Date | null;
  }>(
    "select id, user_id, title, description, tags, install_dir, visibility, deleted_at from apps where id = ?",
    [appId],
  );
  return row;
}

export async function appMinCore(appId: string): Promise<number | null> {
  const [row] = await query<{ min_core: number | null }>("select min_core from apps where id = ?", [appId]);
  return row.min_core;
}

export async function releaseRow(appId: string, serial: number) {
  const [row] = await query<{ version: string; release_date: string; changelog: string | null; deleted_at: Date | null }>(
    "select version, date_format(release_date, '%Y-%m-%d') as release_date, changelog, deleted_at from releases where app_id = ? and serial = ?",
    [appId, serial],
  );
  return row;
}

// The full release date, in UTC.
export async function releaseTime(appId: string, serial: number): Promise<string> {
  const [row] = await query<{ time: string }>(
    "select date_format(release_date, '%Y-%m-%d %H:%i:%s') as time from releases where app_id = ? and serial = ?",
    [appId, serial],
  );
  return row.time;
}

// Only on a release that the test made. UTC, "YYYY-MM-DD hh:mm:ss".
export async function setReleaseDate(appId: string, serial: number, date: string): Promise<void> {
  await query("update releases set release_date = ? where app_id = ? and serial = ?", [date, appId, serial]);
}

export async function releaseDepends(appId: string, serial: number) {
  const [row] = await query<{ depends: string; depends_count: number }>(
    "select depends, depends_count from releases where app_id = ? and serial = ?",
    [appId, serial],
  );
  return row;
}

export async function dependsOf(appId: string): Promise<string[]> {
  const rows = await query<{ depends_on: string }>(
    "select depends_on from app_depends where app_id = ? order by depends_on",
    [appId],
  );
  return rows.map((row) => row.depends_on);
}

export async function insertDepends(appId: string, dependsOn: string): Promise<void> {
  await query("insert into app_depends (app_id, depends_on) values (?, ?)", [appId, dependsOn]);
}

export async function userByUsername(username: string) {
  const [row] = await query<{
    id: string;
    is_admin: number;
    app_limit: number | null;
    upload_limit_mb: number | null;
    requests_per_minute: number | null;
    uploads_per_hour: number | null;
  }>(
    "select id, is_admin, app_limit, upload_limit_mb, requests_per_minute, uploads_per_hour from users where username = ?",
    [username],
  );
  if (!row) throw new Error(`No user ${username} in the database.`);
  return row;
}

export async function setUserAppLimit(userId: string, limit: number | null): Promise<void> {
  await query("update users set app_limit = ? where id = ?", [limit, userId]);
}

export async function setUserUploadLimit(userId: string, mb: number | null): Promise<void> {
  await query("update users set upload_limit_mb = ? where id = ?", [mb, userId]);
}

export async function defaultAppLimit(): Promise<string | null> {
  const [row] = await query<{ value: string | null }>(
    "select value from settings where slug = 'default_app_limit'",
  );
  if (!row) throw new Error("No default_app_limit row in the settings table.");
  return row.value;
}

export async function setDefaultAppLimit(value: string | null): Promise<void> {
  await query("update settings set value = ? where slug = 'default_app_limit'", [value]);
}

export async function userRow(userId: string) {
  const [row] = await query<{ username: string | null; disabled_at: Date | null }>(
    "select username, disabled_at from users where id = ?",
    [userId],
  );
  return row;
}

export async function userLimits(userId: string) {
  const [row] = await query<{
    is_admin: number;
    app_limit: number | null;
    upload_limit_mb: number | null;
    requests_per_minute: number | null;
    uploads_per_hour: number | null;
  }>("select is_admin, app_limit, upload_limit_mb, requests_per_minute, uploads_per_hour from users where id = ?", [userId]);
  return row;
}

export async function setUserAdmin(userId: string, isAdmin: boolean): Promise<void> {
  await query("update users set is_admin = ? where id = ?", [isAdmin, userId]);
}

export async function setUserDisabled(userId: string, disabled: boolean): Promise<void> {
  await query(`update users set disabled_at = ${disabled ? "now()" : "null"} where id = ?`, [userId]);
}

const CURRENT_TERMS_SQL =
  "select id from terms where published and deleted_at is null and publish_at <= now() order by publish_at desc, id desc limit 1";

// A user with a username has finished registering, so has accepted the current
// T&C version, as on the join page. A user without one has accepted none.
export async function insertUser(username: string | null): Promise<string> {
  const id = randomUUID();
  await query(
    `insert into users (id, name, username, accepted_terms_id) values (?, ?, ?, ${username === null ? "null" : `(${CURRENT_TERMS_SQL})`})`,
    [id, "E2E test user", username],
  );
  return id;
}

// The CMS needs an install directory to save an app, so a test app has one.
export async function insertApp(userId: string, title: string, description = ""): Promise<string> {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  const id = Array.from(randomBytes(6), (byte) => alphabet[byte % alphabet.length]).join("");
  return insertAppWithId(id, userId, title, description, "/e2e/app");
}

// For the test app of the setup, whose id is fixed in .env.e2e.
export async function insertAppWithId(
  id: string,
  userId: string,
  title: string,
  description = "",
  installDir: string | null = null,
): Promise<string> {
  await query("insert into apps (id, user_id, title, description, install_dir) values (?, ?, ?, ?, ?)", [
    id,
    userId,
    title,
    description,
    installDir,
  ]);
  return id;
}

// Only on an app that the test made. Tags are in the stored form: "#rts #2-player".
export async function setAppTags(appId: string, tags: string): Promise<void> {
  await query("update apps set tags = ? where id = ?", [tags, appId]);
}

// Only on an app that the test made.
export async function setAppDownloads(appId: string, downloads: number): Promise<void> {
  await query("update apps set downloads = ? where id = ?", [downloads, appId]);
}

export type DownloadDay = { appId: string; serial: number; daysAgo: number; downloads: number };

// Only on apps that the test made. removeApps() removes the rows again.
export async function insertDownloadDays(rows: DownloadDay[]): Promise<void> {
  for (const { appId, serial, daysAgo, downloads } of rows) {
    await query(
      "insert into download_days (day, app_id, serial, downloads) values (utc_date() - interval ? day, ?, ?, ?)",
      [daysAgo, appId, serial, downloads],
    );
  }
}

export async function downloadDaysOf(appId: string): Promise<{ today: number; serial: number; downloads: number }[]> {
  return query("select day = utc_date() as today, serial, downloads from download_days where app_id = ? order by day, serial", [
    appId,
  ]);
}

export async function appDownloads(appId: string): Promise<number> {
  const [row] = await query<{ downloads: number }>("select downloads from apps where id = ?", [appId]);
  return row.downloads;
}

export async function aliasRow(alias: string) {
  const [row] = await query<{ alias: string; app_id: string }>("select alias, app_id from aliases where alias = ?", [
    alias,
  ]);
  return row;
}

// Only on an app that the test made. removeApps() removes it again.
export async function insertAlias(alias: string, appId: string): Promise<void> {
  await query("insert into aliases (alias, app_id) values (?, ?)", [alias, appId]);
}

// The setup's feature of the test app, published now, as the first feature in production is.
export async function insertPublishedFeature(appId: string, article: string, articleHtml: string): Promise<void> {
  await query("insert into features (app_id, article, article_html, published, publish_at) values (?, ?, ?, true, now())", [
    appId,
    article,
    articleHtml,
  ]);
}

export async function featureRows(appId: string) {
  return query<{ id: number; article: string; article_html: string; published: number }>(
    "select id, article, article_html, published from features where app_id = ? and deleted_at is null order by id",
    [appId],
  );
}

export async function publishedFeatureIds(): Promise<number[]> {
  const rows = await query<{ id: number }>("select id from features where published and deleted_at is null");
  return rows.map((row) => row.id);
}

// Only to take features out and put them back, as a test found them.
export async function setFeaturesPublished(ids: number[], published: boolean): Promise<void> {
  if (ids.length === 0) return;
  await query("update features set published = ? where id in (?)", [published, ids]);
}

export type FeatureRow = {
  id: number;
  app_id: string;
  article: string;
  article_html: string;
  published: number;
  publish_at: Date | null;
  updated_at: Date;
  deleted_at: Date | null;
};

export async function featureRow(id: number): Promise<FeatureRow | undefined> {
  const [row] = await query<FeatureRow>(
    "select id, app_id, article, article_html, published, publish_at, updated_at, deleted_at from features where id = ?",
    [id],
  );
  return row;
}

// Deleted ones too, newest first.
export async function allFeatureRows(appId: string): Promise<FeatureRow[]> {
  return query<FeatureRow>(
    "select id, app_id, article, article_html, published, publish_at, updated_at, deleted_at from features where app_id = ? order by id desc",
    [appId],
  );
}

// Only on an app that the test made. removeApps() removes it again.
export async function insertFeature(
  appId: string,
  article: string,
  options: { updatedSecondsAgo: number; deleted?: boolean },
): Promise<number> {
  const connection = await mysql.createConnection(settings.databaseUrl);
  try {
    const [result] = await connection.query<ResultSetHeader>(
      `insert into features (app_id, article, article_html, updated_at, deleted_at)
       values (?, ?, '', now() - interval ? second, ${options.deleted ? "now()" : "null"})`,
      [appId, article, options.updatedSecondsAgo],
    );
    return result.insertId;
  } finally {
    await connection.end();
  }
}

// Only on a feature that the test made: no browser can enter a time in the past.
export async function setFeaturePublishAt(id: number, secondsFromNow: number): Promise<void> {
  await query("update features set publish_at = now() + interval ? second where id = ?", [secondsFromNow, id]);
}

// To put a feature back as a test found it, after a check that should have refused a change.
export async function restoreFeature(row: FeatureRow): Promise<void> {
  await query("update features set published = ?, publish_at = ?, deleted_at = ? where id = ?", [
    row.published,
    row.publish_at,
    row.deleted_at,
    row.id,
  ]);
}

// Only on an app that the test made.
export async function setReleaseDeleted(appId: string, serial: number, deleted: boolean): Promise<void> {
  await query(`update releases set deleted_at = ${deleted ? "now()" : "null"} where app_id = ? and serial = ?`, [
    appId,
    serial,
  ]);
}

export async function dotOverrideNames(appId: string): Promise<string[]> {
  const rows = await query<{ name: string }>("select name from dot_overrides where app_id = ? order by name", [appId]);
  return rows.map((row) => row.name);
}

// Only on an app that the test made.
export async function insertDotOverride(appId: string, name: string): Promise<void> {
  await query("insert into dot_overrides (app_id, name) values (?, ?)", [appId, name]);
}

export async function coreOverrideNames(appId: string): Promise<string[]> {
  const rows = await query<{ name: string }>("select name from core_overrides where app_id = ? order by name", [appId]);
  return rows.map((row) => row.name);
}

// Only on an app that the test made.
export async function insertCoreOverride(appId: string, name: string): Promise<void> {
  await query("insert into core_overrides (app_id, name) values (?, ?)", [appId, name]);
}

export async function reservedNameRows(kind: "dot" | "core"): Promise<string[]> {
  const rows = await query<{ name: string }>("select name from reserved_names where kind = ? order by name", [kind]);
  return rows.map((row) => row.name);
}

// Only names that the test reserved.
export async function removeReservedName(kind: "dot" | "core", name: string): Promise<void> {
  await query("delete from reserved_names where kind = ? and name = ?", [kind, name]);
}

export async function setAppVisibility(appId: string, visibility: "listed" | "unlisted" | "secret"): Promise<void> {
  await query("update apps set visibility = ? where id = ?", [visibility, appId]);
}

export async function markAppDeleted(appId: string): Promise<void> {
  await query("update apps set deleted_at = now() where id = ?", [appId]);
}

// Returns the session token: as the Auth.js session cookie it logs the browser in.
export async function insertSession(userId: string): Promise<string> {
  const token = randomUUID();
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await query("insert into sessions (session_token, user_id, expires) values (?, ?, ?)", [token, userId, expires]);
  return token;
}

export async function sessionCount(userId: string): Promise<number> {
  const [row] = await query<{ n: number }>("select count(*) as n from sessions where user_id = ?", [userId]);
  return Number(row?.n ?? 0);
}

export async function appIdsOf(userId: string): Promise<string[]> {
  const rows = await query<{ id: string }>("select id from apps where user_id = ?", [userId]);
  return rows.map((row) => row.id);
}

// The CMS makes these folders on the first screenshot; a test leaves none behind.
function removeIfEmpty(dir: string): void {
  if (existsSync(dir) && readdirSync(dir).length === 0) {
    rmdirSync(dir);
  }
}

function removeFilesOf(dir: string, appId: string): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name.startsWith(`${appId}-`)) {
      rmSync(path.join(dir, name), { force: true });
    }
  }
}

// Removes apps that a test made, outright: the rows that point at each app, the
// app row, and its files in the data directory, the bin and the assets. A test
// run then leaves nothing behind, deleted rows included.
export async function removeApps(appIds: string[]): Promise<void> {
  if (appIds.length === 0) return;
  const owners = await query<{ id: string; username: string | null }>(
    "select apps.id, users.username from apps join users on users.id = apps.user_id where apps.id in (?)",
    [appIds],
  );
  await query("delete from app_depends where app_id in (?) or depends_on in (?)", [appIds, appIds]);
  for (const table of ["aliases", "dot_overrides", "core_overrides", "app_categories", "saved_apps", "screenshots", "download_days", "releases", "features"]) {
    await query(`delete from ${table} where app_id in (?)`, [appIds]);
  }
  await query("delete from apps where id in (?)", [appIds]);
  for (const appId of appIds) {
    const username = owners.find((row) => row.id === appId)?.username;
    if (username) {
      removeFilesOf(path.join(settings.dataDir, username), appId);
      for (const dir of ["nxi", "thumb"]) {
        rmSync(path.join(settings.dataDir, username, dir, appId), { recursive: true, force: true });
        removeIfEmpty(path.join(settings.dataDir, username, dir));
      }
    }
    removeFilesOf(settings.binDir, appId);
    rmSync(path.join(settings.assetDir, "screenshots", appId), { recursive: true, force: true });
    removeIfEmpty(path.join(settings.assetDir, "screenshots"));
  }
}

// Removes a user that a test inserted, with their apps, sessions and MCP clients.
export async function removeTestUser(userId: string): Promise<void> {
  await removeApps(await appIdsOf(userId));
  await query("delete from sessions where user_id = ?", [userId]);
  await query("delete from oauth_grants where user_id = ?", [userId]);
  await query("delete from users where id = ?", [userId]);
}

// A release row only, with no zip: enough for the catalogue and the app page.
export async function insertRelease(appId: string, serial: number, version: string): Promise<void> {
  await query("insert into releases (app_id, serial, version, release_date) values (?, ?, ?, utc_timestamp())", [
    appId,
    serial,
    version,
  ]);
}

// Only on a release that the test made.
export async function setReleaseDepends(appId: string, serial: number, dependsOn: string[]): Promise<void> {
  await query("update releases set depends = ?, depends_count = ? where app_id = ? and serial = ?", [
    dependsOn.join(" "),
    dependsOn.length,
    appId,
    serial,
  ]);
}

export async function setReleaseCreatedAt(appId: string, serial: number, createdAt: string): Promise<void> {
  await query("update releases set created_at = ? where app_id = ? and serial = ?", [createdAt, appId, serial]);
}

export type CategoryRow = {
  id: number;
  parent_id: number | null;
  slug: string;
  name: string;
  install_dir: string;
  specificity: number;
  deleted_at: Date | null;
};

export async function categoryBySlug(slug: string): Promise<CategoryRow | undefined> {
  const [row] = await query<CategoryRow>(
    "select id, parent_id, slug, name, install_dir, specificity, deleted_at from categories where slug = ?",
    [slug],
  );
  return row;
}

export async function firstLiveCategoryId(): Promise<number> {
  const [row] = await query<{ id: number }>("select id from categories where deleted_at is null order by id limit 1");
  if (!row) throw new Error("No live category in the database. Add one in /admin/categories.");
  return row.id;
}

export async function insertCategory(
  slug: string,
  name: string,
  installDir = `/e2e/${slug}`,
  specificity = 0,
  parentId: number | null = null,
): Promise<number> {
  const connection = await mysql.createConnection(settings.databaseUrl);
  try {
    const [result] = await connection.query<ResultSetHeader>(
      "insert into categories (slug, name, install_dir, specificity, parent_id) values (?, ?, ?, ?, ?)",
      [slug, name, installDir, specificity, parentId],
    );
    return result.insertId;
  } finally {
    await connection.end();
  }
}

export async function linkCategory(appId: string, categoryId: number): Promise<void> {
  await query("insert into app_categories (app_id, category_id) values (?, ?)", [appId, categoryId]);
}

export async function unlinkCategory(appId: string, categoryId: number): Promise<void> {
  await query("delete from app_categories where app_id = ? and category_id = ?", [appId, categoryId]);
}

export async function appCategoryIds(appId: string): Promise<number[]> {
  const rows = await query<{ category_id: number }>(
    "select category_id from app_categories where app_id = ? order by category_id",
    [appId],
  );
  return rows.map((row) => row.category_id);
}

// The public apps in a category or in its live sub-categories, by the rule the catalogue uses.
export async function publicAppIdsIn(categoryId: number): Promise<string[]> {
  const rows = await query<{ id: string }>(
    `select distinct a.id from apps a
     join app_categories ac on ac.app_id = a.id
     join categories c on c.id = ac.category_id
     where c.deleted_at is null and ? in (c.id, c.parent_id) and a.deleted_at is null
       and exists (select 1 from releases r where r.app_id = a.id and r.deleted_at is null and r.release_date <= utc_timestamp())`,
    [categoryId],
  );
  return rows.map((row) => row.id);
}

export async function markCategoryDeleted(id: number): Promise<void> {
  await query("update categories set deleted_at = now() where id = ?", [id]);
}

export async function setCategoryParent(id: number, parentId: number | null): Promise<void> {
  await query("update categories set parent_id = ? where id = ?", [parentId, id]);
}

export async function liveCategorySlugs(): Promise<string[]> {
  const rows = await query<{ slug: string }>("select slug from categories where deleted_at is null");
  return rows.map((row) => row.slug);
}

// Removes categories that a test made, with their app links.
export async function removeCategories(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await query("delete from app_categories where category_id in (?)", [ids]);
  await query("update categories set parent_id = null where parent_id in (?)", [ids]);
  await query("delete from categories where id in (?)", [ids]);
}

export async function screenshotRows(appId: string) {
  return query<{ slot: number; width: number; thumb_crc: number; nxi_crc: number; updated_at: Date }>(
    "select slot, width, thumb_crc, nxi_crc, updated_at from screenshots where app_id = ? order by slot",
    [appId],
  );
}

export async function isSaved(userId: string, appId: string): Promise<boolean> {
  const rows = await query("select 1 from saved_apps where user_id = ? and app_id = ? and removed_at is null", [userId, appId]);
  return rows.length === 1;
}

// Null when the user has neither saved nor removed the app.
export async function savedState(userId: string, appId: string): Promise<"saved" | "removed" | null> {
  const [row] = await query<{ removed: number }>(
    "select removed_at is not null as removed from saved_apps where user_id = ? and app_id = ?",
    [userId, appId],
  );
  return row ? (row.removed ? "removed" : "saved") : null;
}

// The times have whole seconds, so a test of the order puts the older saves back an hour.
export async function backdateSaves(userId: string): Promise<void> {
  await query("update saved_apps set created_at = created_at - interval 1 hour where user_id = ?", [userId]);
}

// Only on a test user.
export async function insertNbnAccount(userId: string, sub: string): Promise<void> {
  await query("insert into accounts (user_id, type, provider, provider_account_id) values (?, 'oidc', 'nbn', ?)", [userId, sub]);
}

export async function disableTestUser(userId: string): Promise<void> {
  await query("update users set disabled_at = now() where id = ?", [userId]);
}

export async function nbnAccountOf(userId: string): Promise<string> {
  const [row] = await query<{ sub: string }>(
    "select provider_account_id as sub from accounts where user_id = ? and provider = 'nbn'",
    [userId],
  );
  return row.sub;
}

export async function apiKeyRow(keyId: string) {
  const [row] = await query<{ user_id: string; name: string; deleted_at: Date | null }>(
    "select user_id, name, deleted_at from api_keys where id = ?",
    [keyId],
  );
  return row;
}

export type GrantRow = {
  id: string;
  user_id: string;
  client_id_hash: string;
  client_name: string;
  is_admin: number;
  last_used_at: Date | null;
  deleted_at: Date | null;
  access_hash: string;
  refresh_hash: string;
  previous_refresh_hash: string | null;
};

export async function grantRowsOfClient(clientId: string): Promise<GrantRow[]> {
  return query<GrantRow>(
    "select id, user_id, client_id_hash, client_name, is_admin, last_used_at, deleted_at, access_hash, refresh_hash, previous_refresh_hash from oauth_grants where client_id_hash = ?",
    [createHash("sha256").update(clientId).digest("hex")],
  );
}

export async function markGrantDeleted(grantId: string): Promise<void> {
  await query("update oauth_grants set deleted_at = now() where id = ?", [grantId]);
}

export async function setGrantRefreshExpiry(grantId: string, at: Date): Promise<void> {
  await query("update oauth_grants set refresh_expires_at = ? where id = ?", [at, grantId]);
}

// The CMS's queries on the table fail while it has another name, as on a database fault.
export async function withTableRenamed<T>(table: string, work: () => Promise<T>): Promise<T> {
  await query(`rename table \`${table}\` to \`${table}_e2e_hidden\``);
  try {
    return await work();
  } finally {
    await query(`rename table \`${table}_e2e_hidden\` to \`${table}\``);
  }
}

export async function liveAppIdsOf(userId: string): Promise<string[]> {
  const rows = await query<{ id: string }>(
    "select id from apps where user_id = ? and deleted_at is null order by title",
    [userId],
  );
  return rows.map((row) => row.id);
}

export type TermsRow = {
  id: number;
  text: string;
  text_html: string;
  published: number;
  publish_at: Date | null;
  deleted_at: Date | null;
};

// Deleted ones too, newest first.
export async function termsRows(): Promise<TermsRow[]> {
  return query<TermsRow>("select id, text, text_html, published, publish_at, deleted_at from terms order by id desc");
}

// Published now, as an admin's Publish with no time does.
export async function insertLiveTerms(text: string, textHtml: string): Promise<number> {
  const connection = await mysql.createConnection(settings.databaseUrl);
  try {
    const [result] = await connection.query<ResultSetHeader>(
      "insert into terms (text, text_html, published, publish_at) values (?, ?, true, now())",
      [text, textHtml],
    );
    return result.insertId;
  } finally {
    await connection.end();
  }
}

// No browser can enter a time in the past.
export async function setTermsPublishAt(id: number, secondsFromNow: number): Promise<void> {
  await query("update terms set publish_at = now() + interval ? second where id = ?", [secondsFromNow, id]);
}

export async function acceptedTermsOf(userId: string): Promise<number | null> {
  const [row] = await query<{ accepted_terms_id: number | null }>("select accepted_terms_id from users where id = ?", [
    userId,
  ]);
  return row?.accepted_terms_id ?? null;
}

// Only on a user that the test made.
export async function acceptCurrentTerms(userId: string): Promise<void> {
  await query(`update users set accepted_terms_id = (${CURRENT_TERMS_SQL}) where id = ?`, [userId]);
}

export async function currentTermsId(): Promise<number | null> {
  const [row] = await query<{ id: number }>(CURRENT_TERMS_SQL);
  return row?.id ?? null;
}

export type TermsSnapshot = { lastId: number; accepted: { id: string; accepted_terms_id: number | null }[] };

export async function termsSnapshot(): Promise<TermsSnapshot> {
  const [row] = await query<{ lastId: number | null }>("select max(id) as lastId from terms");
  const accepted = await query<{ id: string; accepted_terms_id: number | null }>("select id, accepted_terms_id from users");
  return { lastId: row?.lastId ?? 0, accepted };
}

// The versions made since the snapshot go, and each user's acceptance is put
// back, so the seed version is live and accepted as before.
export async function restoreTerms(snapshot: TermsSnapshot): Promise<void> {
  await query("update users set accepted_terms_id = null where accepted_terms_id > ?", [snapshot.lastId]);
  for (const { id, accepted_terms_id } of snapshot.accepted) {
    await query("update users set accepted_terms_id = ? where id = ?", [accepted_terms_id, id]);
  }
  await query("delete from terms where id > ?", [snapshot.lastId]);
}

export type ClientLogRow = { daysAgo: number; connectionId: string; address: string | null; name: string; value: string };

// At noon UTC on the day daysAgo days before today (UTC).
export async function insertClientLog(rows: ClientLogRow[]): Promise<void> {
  if (rows.length === 0) return;
  const connection = await mysql.createConnection(settings.databaseUrl);
  try {
    await connection.query("set time_zone = '+00:00'");
    await connection.query(
      "insert into client_log (created_at, connection_id, address, name, value) values ?",
      [
        rows.map((row) => [
          utcNoon(row.daysAgo),
          row.connectionId,
          row.address,
          row.name,
          row.value,
        ]),
      ],
    );
  } finally {
    await connection.end();
  }
}

// A string, not a Date: mysql2 would write a Date in this machine's time zone.
function utcNoon(daysAgo: number): string {
  const day = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `${day} 12:00:00`;
}

export async function clientLogNames(): Promise<string[]> {
  const rows = await query<{ name: string }>("select distinct name from client_log order by name");
  return rows.map((row) => row.name);
}

export async function removeClientLog(names: string[]): Promise<void> {
  if (names.length === 0) return;
  await query("delete from client_log where name in (?)", [names]);
}

// The live categories in the order SPCATS and the CMS list them: the top-level ones by name
// then id, each followed by its sub-categories by name then id. parent is the parent's slug.
export async function liveCategoriesInOrder(): Promise<{ slug: string; name: string; parent: string | null }[]> {
  return query(
    `select c.slug, c.name, p.slug as parent from categories c left join categories p on p.id = c.parent_id
     where c.deleted_at is null
     order by coalesce(p.name, c.name), coalesce(p.id, c.id), p.id is not null, c.name, c.id`,
  );
}

export type MotdRow = {
  id: number;
  serial: number | null;
  text: string;
  published: number;
  published_at: Date | null;
};

export async function motdRows(): Promise<MotdRow[]> {
  return query<MotdRow>("select id, serial, text, published, published_at from motds order by id");
}

export async function removeMotds(): Promise<void> {
  await query("delete from motds");
}

export type IpRuleRow = { network: string; action: "allow" | "deny"; note: string; added_by: string };

export async function ipRuleRows(): Promise<IpRuleRow[]> {
  return query<IpRuleRow>("select network, action, note, added_by from ip_rules order by id");
}

export async function insertIpRule(network: string, action: "allow" | "deny", userId: string): Promise<void> {
  await query("insert into ip_rules (network, action, added_by) values (?, ?, ?)", [network, action, userId]);
}

export type IpRefusalRow = { address: string; limit_name: string; refusals: number };

export async function ipRefusalRows(): Promise<IpRefusalRow[]> {
  return query<IpRefusalRow>("select address, limit_name, refusals from ip_refusals order by address, limit_name");
}

export async function insertOldIpRefusal(address: string, days: number): Promise<void> {
  await query(
    `insert into ip_refusals (address, limit_name, refusals, created_at, last_at)
     values (?, 'api', 1, now() - interval ? day, now() - interval ? day)`,
    [address, days, days],
  );
}

export async function removeIpRows(): Promise<void> {
  await query("delete from ip_rules");
  await query("delete from ip_refusals");
}
