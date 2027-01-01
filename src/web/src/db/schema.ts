import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  date,
  datetime,
  index,
  int,
  mediumtext,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  tinyint,
  unique,
  varchar,
  type AnyMySqlColumn,
} from "drizzle-orm/mysql-core";
import { ADDRESS_LIMITS } from "../lib/addresses";
import type { AppId } from "../lib/apps";
import { RULE_ACTIONS } from "../lib/networks";
import { NAME_KINDS, NAME_MAX } from "../lib/reservednames";
import { RULE_NOTE_MAX, VISIBILITIES } from "../lib/rules";

// Property names must match what @auth/drizzle-adapter expects.
export const users = mysqlTable("users", {
  id: varchar("id", { length: 255 })
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 255 }).unique(),
  emailVerified: timestamp("email_verified", { mode: "date", fsp: 3 }),
  image: varchar("image", { length: 255 }),
  username: varchar("username", { length: 16 }),
  usernameLower: varchar("username_lower", { length: 16 })
    .generatedAlwaysAs(sql`lower(\`username\`)`, { mode: "stored" })
    .unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  isAdmin: boolean("is_admin").notNull().default(false),
  // Null means the default_app_limit setting applies.
  appLimit: int("app_limit", { unsigned: true }),
  // The largest release zip the user can upload, in MB. Null means MAX_UPLOAD_BYTES applies.
  uploadLimitMb: int("upload_limit_mb", { unsigned: true }),
  // API and MCP requests a minute for each of the user's keys and grants. Null means API_KEY_PER_MINUTE applies.
  requestsPerMinute: int("requests_per_minute", { unsigned: true }),
  // Release and screenshot uploads an hour. Null means UPLOADS_PER_HOUR applies.
  uploadsPerHour: int("uploads_per_hour", { unsigned: true }),
  // Set means the user is disabled: no login, but their apps stay public.
  disabledAt: timestamp("disabled_at"),
  // The T&C version the user accepted last. Null: none yet.
  acceptedTermsId: int("accepted_terms_id", { unsigned: true }).references(() => terms.id),
});

export const settings = mysqlTable("settings", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  description: text("description").notNull(),
  value: text("value"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const accounts = mysqlTable(
  "accounts",
  {
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 255 }).notNull(),
    provider: varchar("provider", { length: 255 }).notNull(),
    providerAccountId: varchar("provider_account_id", { length: 255 }).notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: int("expires_at"),
    token_type: varchar("token_type", { length: 255 }),
    scope: varchar("scope", { length: 255 }),
    id_token: text("id_token"),
    session_state: varchar("session_state", { length: 255 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = mysqlTable("sessions", {
  sessionToken: varchar("session_token", { length: 255 }).primaryKey(),
  userId: varchar("user_id", { length: 255 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// CMS tables. SPUNServer reads these directly.
export const apps = mysqlTable("apps", {
  id: char("id", { length: 6 }).$type<AppId>().primaryKey(),
  userId: varchar("user_id", { length: 255 })
    .notNull()
    .references(() => users.id),
  title: varchar("title", { length: 32 }).notNull(),
  description: varchar("description", { length: 256 }).notNull().default(""),
  // Each with its #, lowercase, one space between: "#rts #2-player".
  tags: varchar("tags", { length: 256 }).notNull().default(""),
  installDir: varchar("install_dir", { length: 64 }),
  // The oldest Next core the app runs on, as (major << 16) | (minor << 8) | sub. Null: any.
  minCore: int("min_core", { unsigned: true }),
  downloads: int("downloads", { unsigned: true }).notNull().default(0),
  // listed: in the lists and search. unlisted: neither, but the dependency picker finds it.
  // secret: only its owner's searches find it. A direct link works for all three.
  visibility: mysqlEnum("visibility", VISIBILITIES).notNull().default("listed"),
  // Soft delete: the row stays, so the id is never reused.
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A second name for an app. Aliases and app ids share one namespace.
export const aliases = mysqlTable("aliases", {
  alias: varchar("alias", { length: 16 }).primaryKey(),
  appId: char("app_id", { length: 6 })
    .$type<AppId>()
    .notNull()
    .references(() => apps.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const features = mysqlTable("features", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  appId: char("app_id", { length: 6 })
    .$type<AppId>()
    .notNull()
    .references(() => apps.id),
  article: varchar("article", { length: 1024 }).notNull(),
  articleHtml: text("article_html").notNull(),
  published: boolean("published").notNull().default(false),
  // Null only for a draft that never had a publish time.
  publishAt: timestamp("publish_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  deletedAt: timestamp("deleted_at"),
});

// A version that is live (published, its time passed) is never changed: an
// acceptance means the text the user saw.
export const terms = mysqlTable("terms", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  text: text("text").notNull(),
  textHtml: mediumtext("text_html").notNull(),
  published: boolean("published").notNull().default(false),
  // Null only for a draft that never had a publish time.
  publishAt: timestamp("publish_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  deletedAt: timestamp("deleted_at"),
});

// The messages of the day of `.spun`. serial is null for a draft, set at the first publish, and never changes.
export const motds = mysqlTable("motds", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  serial: smallint("serial", { unsigned: true }).unique(),
  text: text("text").notNull(),
  published: boolean("published").notNull().default(false),
  publishedAt: timestamp("published_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A dot command or core name that no release may install, unless its app has an override. Admins keep the list.
export const reservedNames = mysqlTable(
  "reserved_names",
  {
    kind: mysqlEnum("kind", NAME_KINDS).notNull(),
    name: varchar("name", { length: NAME_MAX }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.name] })],
);

// A reserved dot command name that the app may ship. Only an admin adds or removes one.
export const dotOverrides = mysqlTable(
  "dot_overrides",
  {
    appId: char("app_id", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    name: varchar("name", { length: 16 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.name] })],
);

// A reserved core name (a folder in /machines) that the app may ship. Only an admin adds or removes one.
export const coreOverrides = mysqlTable(
  "core_overrides",
  {
    appId: char("app_id", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    name: varchar("name", { length: 16 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.name] })],
);

export const releases = mysqlTable(
  "releases",
  {
    appId: char("app_id", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    serial: smallint("serial", { unsigned: true }).notNull(),
    version: varchar("version", { length: 16 }).notNull(),
    // UTC, and it can be in the future. A timestamp cannot be before 1970.
    releaseDate: datetime("release_date").notNull(),
    changelog: varchar("changelog", { length: 1024 }),
    // The app's dependencies when the release was made, as app ids with a space between them.
    // Never changed afterwards: a change to the app's list goes out with its next release.
    depends: varchar("depends", { length: 1784 }).notNull().default(""),
    dependsCount: tinyint("depends_count", { unsigned: true }).notNull().default(0),
    // Soft delete: the serial is never reused; only the file goes.
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.appId, t.serial] }),
    // Covers deleted releases too: a Next can have one installed.
    unique("releases_app_id_version_unique").on(t.appId, t.version),
  ],
);

// The apps an app needs installed. The publisher edits this list; each release copies it.
export const appDepends = mysqlTable(
  "app_depends",
  {
    appId: char("app_id", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    dependsOn: char("depends_on", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.dependsOn] }), index("app_depends_depends_on_idx").on(t.dependsOn)],
);

export const categories = mysqlTable("categories", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  // A sub-category's top-level category; there is one level only. Null: a top-level category.
  parentId: int("parent_id", { unsigned: true }).references((): AnyMySqlColumn => categories.id),
  slug: varchar("slug", { length: 16 }).notNull().unique(),
  name: varchar("name", { length: 32 }).notNull(),
  installDir: varchar("install_dir", { length: 64 }).notNull(),
  specificity: smallint("specificity", { unsigned: true }).notNull().default(0),
  // A deleted category keeps its app links; the web ignores it.
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const appCategories = mysqlTable(
  "app_categories",
  {
    appId: char("app_id", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    categoryId: int("category_id", { unsigned: true })
      .notNull()
      .references(() => categories.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.categoryId] })],
);

export const savedApps = mysqlTable(
  "saved_apps",
  {
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id),
    appId: char("app_id", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    // Set: the user removed the app from My Apps. The row stays, so SPUNServer does not add the app again.
    removedAt: timestamp("removed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appId] })],
);

// The secret of a key is derived from its id and API_KEY_SECRET, so no secret is stored.
export const apiKeys = mysqlTable("api_keys", {
  id: char("id", { length: 16 }).primaryKey(),
  userId: varchar("user_id", { length: 255 })
    .notNull()
    .references(() => users.id),
  name: varchar("name", { length: 32 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  deletedAt: timestamp("deleted_at"),
});

// One row for each time a user allowed an MCP client. The client_id and the
// tokens are SHA-256 hashes; a refresh replaces both tokens. isAdmin: for /mcp/admin only.
export const oauthGrants = mysqlTable(
  "oauth_grants",
  {
    id: char("id", { length: 16 }).primaryKey(),
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id),
    clientIdHash: char("client_id_hash", { length: 64 }).notNull(),
    clientName: varchar("client_name", { length: 64 }).notNull(),
    isAdmin: boolean("is_admin").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at"),
    deletedAt: timestamp("deleted_at"),
    accessHash: char("access_hash", { length: 64 }).notNull().unique(),
    accessExpiresAt: timestamp("access_expires_at").notNull(),
    refreshHash: char("refresh_hash", { length: 64 }).notNull().unique(),
    previousRefreshHash: char("previous_refresh_hash", { length: 64 }),
    refreshExpiresAt: timestamp("refresh_expires_at").notNull(),
  },
  (t) => [index("oauth_grants_previous_refresh_hash_idx").on(t.previousRefreshHash)],
);

// One row for each filled slot; 1 is the main screenshot. An app delete keeps
// the rows, so a restore brings the screenshots back.
export const screenshots = mysqlTable(
  "screenshots",
  {
    appId: char("app_id", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    slot: tinyint("slot", { unsigned: true }).notNull(),
    // 256 or 320: an NXI has no header, so the file alone cannot say.
    width: smallint("width", { unsigned: true }).notNull(),
    // CRC32s of the thumbnail and NXI files, for the client's cache. 0 is unknown.
    thumbCrc: int("thumb_crc", { unsigned: true }).notNull().default(0),
    nxiCrc: int("nxi_crc", { unsigned: true }).notNull().default(0),
    // Milliseconds: the PNG URL carries it, so two replaces in one second differ.
    updatedAt: timestamp("updated_at", { mode: "date", fsp: 3 }).notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.slot] })],
);

// Written by SPUNServer: the completed downloads of one release on one UTC day.
export const downloadDays = mysqlTable(
  "download_days",
  {
    day: date("day", { mode: "string" }).notNull(),
    appId: char("app_id", { length: 6 })
      .$type<AppId>()
      .notNull()
      .references(() => apps.id),
    serial: smallint("serial", { unsigned: true }).notNull(),
    downloads: int("downloads", { unsigned: true }).notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.day, t.serial] }), index("download_days_day_idx").on(t.day)],
);

// Written by SPUNServer's LOG command: one row per accepted LOG.
export const clientLog = mysqlTable(
  "client_log",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    // One random UUID for each client connection.
    connectionId: char("connection_id", { length: 36 }).notNull(),
    address: varchar("address", { length: 45 }),
    name: varchar("name", { length: 32 }).notNull(),
    value: varchar("value", { length: 255 }).notNull(),
  },
  // For counts of one key over time, such as client versions per week.
  (t) => [index("client_log_name_created_at_idx").on(t.name, t.createdAt)],
);

// The permanent rules for client addresses. SPUNServer reads them too.
export const ipRules = mysqlTable("ip_rules", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  // As networkText() in src/lib/networks.ts writes it: 203.0.113.7, 203.0.113.0/24, 2001:db8::/32.
  network: varchar("network", { length: 43 }).notNull().unique(),
  action: mysqlEnum("action", RULE_ACTIONS).notNull(),
  note: varchar("note", { length: RULE_NOTE_MAX }).notNull().default(""),
  addedBy: varchar("added_by", { length: 255 })
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Written by the CMS and SPUNServer: the addresses that a limit refused. created_at is the first time.
// Rows go REFUSAL_DAYS after the last one.
export const ipRefusals = mysqlTable(
  "ip_refusals",
  {
    address: varchar("address", { length: 39 }).notNull(),
    limit: mysqlEnum("limit_name", ADDRESS_LIMITS).notNull(),
    refusals: int("refusals", { unsigned: true }).notNull(),
    lastAt: timestamp("last_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.address, t.limit] }), index("ip_refusals_last_at_idx").on(t.lastAt)],
);
