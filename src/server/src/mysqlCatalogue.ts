import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import {
  dependsList,
  FEATURED,
  searchTerms,
  type AppId,
  type AppName,
  type Catalogue,
  type Category,
  type Changelog,
  type FoundApp,
  type Motd,
  type Release,
  type Screenshot,
} from "./catalogue.js";

// The CMS has the same rule (src/web/src/lib/released.ts). release_date is UTC.
const isOut = (table: string): string => `${table}.deleted_at IS NULL AND ${table}.release_date <= UTC_TIMESTAMP()`;

const PUBLIC = `a.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM releases o WHERE o.app_id = a.id AND ${isOut("o")})`;

const LATEST = `(SELECT MAX(o.serial) FROM releases o WHERE o.app_id = a.id AND ${isOut("o")})`;

// Lists and SPFIND show listed apps only; SPINFO and downloads work in every visibility.
const LISTED = `${PUBLIC}
  AND a.visibility = 'listed'`;

// A sub-category with no app to list is left out. A top-level category always shows.
const SHOWN_CATEGORY = `c.deleted_at IS NULL AND (c.parent_id IS NULL OR EXISTS (
  SELECT 1 FROM app_categories ac JOIN apps a ON a.id = ac.app_id WHERE ac.category_id = c.id AND ${LISTED}))`;

const FOUND = `SELECT a.id, u.username, a.title, r.serial, r.version, r.release_date AS date, a.downloads
  FROM apps a
  JOIN users u ON u.id = a.user_id
  JOIN releases r ON r.app_id = a.id AND r.serial = ${LATEST}`;

const IN_CATEGORY = `AND EXISTS (
  SELECT 1 FROM app_categories ac
  JOIN categories c ON c.id = ac.category_id
  WHERE ac.app_id = a.id AND c.deleted_at IS NULL AND ? IN (c.id, c.parent_id))`;

function likePattern(text: string): string {
  return `%${text.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
}

function matching(text: string): { where: string; args: string[] } {
  const patterns = searchTerms(text).map(likePattern);
  const term = "AND (LOWER(a.title) LIKE ? OR LOWER(a.description) LIKE ? OR LOWER(a.tags) LIKE ?)";
  return {
    where: [LISTED, ...patterns.map(() => term)].join(" "),
    args: patterns.flatMap((pattern) => [pattern, pattern, pattern]),
  };
}

const foundApp = (row: RowDataPacket): FoundApp => ({
  id: row.id as AppId,
  username: row.username,
  title: row.title,
  latest: { serial: row.serial, version: row.version, date: row.date },
  downloads: Number(row.downloads),
});

export function mysqlCatalogue(uri: string): Catalogue {
  return poolCatalogue(mysql.createPool({ uri, dateStrings: true }));
}

// The pool must give dates as strings.
export function poolCatalogue(pool: Pick<Pool, "query" | "getConnection">): Catalogue {
  return {
    async resolve(name: AppName) {
      if (name === FEATURED) {
        const [rows] = await pool.query<RowDataPacket[]>(
          `SELECT f.app_id AS id
           FROM features f
           JOIN apps a ON a.id = f.app_id
           WHERE f.published AND f.deleted_at IS NULL AND f.publish_at <= NOW() AND ${PUBLIC}
           ORDER BY f.publish_at DESC, f.id DESC
           LIMIT 1`,
        );
        return rows.length === 0 ? null : ((rows[0].id as string).toLowerCase() as AppId);
      }
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM apps WHERE id = ?
         UNION ALL
         SELECT app_id AS id FROM aliases WHERE alias = ?`,
        [name, name],
      );
      return rows.length === 0 ? null : ((rows[0].id as string).toLowerCase() as AppId);
    },

    async find(text, offset, limit) {
      const { where, args } = matching(text);
      const [[count]] = await pool.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM apps a WHERE ${where}`,
        args,
      );
      const [rows] = await pool.query<RowDataPacket[]>(
        `${FOUND}
         WHERE ${where}
         ORDER BY a.title, a.id
         LIMIT ? OFFSET ?`,
        [...args, limit, offset],
      );
      return { total: Number(count.total), items: rows.map(foundApp) };
    },

    async list(offset, limit) {
      const [[count]] = await pool.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM apps a WHERE ${LISTED}`,
      );
      const [rows] = await pool.query<RowDataPacket[]>(
        `${FOUND}
         WHERE ${LISTED}
         ORDER BY r.release_date DESC, r.created_at DESC, a.title, a.id
         LIMIT ? OFFSET ?`,
        [limit, offset],
      );
      return { total: Number(count.total), items: rows.map(foundApp) };
    },

    async categories(offset, limit) {
      const [[count]] = await pool.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM categories c WHERE ${SHOWN_CATEGORY}`,
      );
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT c.slug, c.name, p.slug AS parent
         FROM categories c
         LEFT JOIN categories p ON p.id = c.parent_id
         WHERE ${SHOWN_CATEGORY}
         ORDER BY COALESCE(p.name, c.name), COALESCE(p.id, c.id), p.id IS NOT NULL, c.name, c.id
         LIMIT ? OFFSET ?`,
        [limit, offset],
      );
      return { total: Number(count.total), items: rows as Category[] };
    },

    async inCategory(slug, text, offset, limit) {
      const [categories] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM categories WHERE slug = ? AND deleted_at IS NULL",
        [slug],
      );
      if (categories.length === 0) {
        return null;
      }
      const categoryId = categories[0].id;
      const match = text === "" ? { where: LISTED, args: [] } : matching(text);
      const where = `${match.where} ${IN_CATEGORY}`;
      const order = text === "" ? "r.release_date DESC, r.created_at DESC, a.title, a.id" : "a.title, a.id";
      const args = [...match.args, categoryId];
      const [[count]] = await pool.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM apps a WHERE ${where}`,
        args,
      );
      const [rows] = await pool.query<RowDataPacket[]>(
        `${FOUND}
         WHERE ${where}
         ORDER BY ${order}
         LIMIT ? OFFSET ?`,
        [...args, limit, offset],
      );
      return { total: Number(count.total), items: rows.map(foundApp) };
    },

    async app(id) {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT u.username, a.title, a.description, a.tags, a.downloads, a.install_dir, a.min_core,
           (SELECT r.depends_count FROM releases r
            WHERE r.app_id = a.id AND ${isOut("r")}
            ORDER BY r.serial DESC LIMIT 1) AS depends_count
         FROM apps a
         JOIN users u ON u.id = a.user_id
         WHERE a.id = ? AND ${PUBLIC}`,
        [id],
      );
      if (rows.length === 0) {
        return null;
      }
      const [categories] = await pool.query<RowDataPacket[]>(
        `SELECT c.name
         FROM app_categories ac
         JOIN categories c ON c.id = ac.category_id
         WHERE ac.app_id = ? AND c.deleted_at IS NULL
         ORDER BY c.name, c.id`,
        [id],
      );
      const [screenshots] = await pool.query<RowDataPacket[]>(
        "SELECT slot, width, thumb_crc AS thumbCrc, nxi_crc AS nxiCrc FROM screenshots WHERE app_id = ? ORDER BY slot",
        [id],
      );
      const [app] = rows;
      return {
        id,
        username: app.username,
        title: app.title,
        description: app.description,
        tags: app.tags,
        downloads: Number(app.downloads),
        categories: categories.map((row) => row.name as string),
        screenshots: screenshots as Screenshot[],
        installDir: app.install_dir,
        dependsCount: Number(app.depends_count),
        minCore: app.min_core === null ? null : Number(app.min_core),
      };
    },

    async releases(id, offset, limit) {
      const [[count]] = await pool.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM releases r WHERE r.app_id = ? AND ${isOut("r")}`,
        [id],
      );
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT r.serial, r.version, r.release_date AS date
         FROM releases r
         WHERE r.app_id = ? AND ${isOut("r")}
         ORDER BY r.serial DESC
         LIMIT ? OFFSET ?`,
        [id, limit, offset],
      );
      return { total: Number(count.total), items: rows as Release[] };
    },

    async changelog(id, serial) {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT r.serial, r.version, r.release_date AS date, r.changelog
         FROM releases r
         WHERE r.app_id = ? AND r.serial = ? AND ${isOut("r")}`,
        [id, serial],
      );
      return rows.length === 0 ? null : (rows[0] as Changelog);
    },

    async depends(id, serial) {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT r.depends
         FROM releases r
         JOIN apps a ON a.id = r.app_id
         WHERE r.app_id = ? AND r.serial = ? AND ${isOut("r")} AND a.deleted_at IS NULL`,
        [id, serial],
      );
      return rows.length === 0 ? null : dependsList(rows[0].depends as string);
    },

    // The UPDATE goes first: it takes the app row's lock, so two downloads of one app cannot deadlock.
    async countDownload(id, serial) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        await connection.query("UPDATE apps SET downloads = downloads + 1 WHERE id = ?", [id]);
        await connection.query(
          `INSERT INTO download_days (day, app_id, serial, downloads)
           SELECT UTC_DATE(), id, ?, 1 FROM apps WHERE id = ?
           ON DUPLICATE KEY UPDATE downloads = download_days.downloads + 1`,
          [serial, id],
        );
        await connection.commit();
      } catch (err) {
        await connection.rollback();
        throw err;
      } finally {
        connection.release();
      }
    },

    async clientLog(entry) {
      await pool.query(
        "INSERT INTO client_log (connection_id, address, name, value) VALUES (?, ?, ?, ?)",
        [entry.connectionId, entry.address, entry.name, entry.value],
      );
    },

    // BINARY: the column's collation ignores case, and an account id does not.
    async userOf(sub) {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT u.id
         FROM accounts ac
         JOIN users u ON u.id = ac.user_id
         WHERE ac.provider = 'nbn' AND ac.provider_account_id = ? AND BINARY ac.provider_account_id = ?
           AND u.disabled_at IS NULL`,
        [sub, sub],
      );
      return rows.length === 0 ? null : (rows[0].id as string);
    },

    async savedApps(userId) {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT s.app_id AS id, s.removed_at IS NOT NULL AS removed
         FROM saved_apps s
         JOIN apps a ON a.id = s.app_id
         WHERE s.user_id = ? AND ${PUBLIC}
         ORDER BY s.created_at DESC, a.title, a.id`,
        [userId],
      );
      return rows.map((row) => ({ id: (row.id as string).toLowerCase() as AppId, removed: Boolean(row.removed) }));
    },

    async latestDepends(ids) {
      if (ids.length === 0) {
        return new Map();
      }
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT a.id, r.depends
         FROM apps a
         JOIN releases r ON r.app_id = a.id AND r.serial = ${LATEST}
         WHERE a.id IN (?) AND a.deleted_at IS NULL`,
        [ids],
      );
      return new Map(rows.map((row) => [(row.id as string).toLowerCase() as AppId, dependsList(row.depends as string)]));
    },

    async backfillApps(userId, ids) {
      if (ids.length > 0) {
        await pool.query("INSERT IGNORE INTO saved_apps (user_id, app_id) VALUES ?", [ids.map((id) => [userId, id])]);
      }
    },

    async saveApp(userId, id) {
      const [apps] = await pool.query<RowDataPacket[]>(`SELECT 1 FROM apps a WHERE a.id = ? AND ${PUBLIC}`, [id]);
      if (apps.length === 0) {
        return false;
      }
      await pool.query(
        `UPDATE saved_apps SET created_at = NOW(), removed_at = NULL
         WHERE user_id = ? AND app_id = ? AND removed_at IS NOT NULL`,
        [userId, id],
      );
      await pool.query("INSERT IGNORE INTO saved_apps (user_id, app_id) VALUES (?, ?)", [userId, id]);
      return true;
    },

    async stopApp(userId, id) {
      await pool.query(
        `INSERT INTO saved_apps (user_id, app_id, removed_at) VALUES (?, ?, NOW())
         ON DUPLICATE KEY UPDATE removed_at = COALESCE(removed_at, NOW())`,
        [userId, id],
      );
    },

    async latestMotd() {
      const [[row]] = await pool.query<RowDataPacket[]>("SELECT MAX(serial) AS serial FROM motds WHERE published");
      return row.serial;
    },

    async motd(serial) {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT m.serial, DATE_FORMAT(m.published_at, '%Y-%m-%d') AS date, m.text,
           (SELECT MAX(serial) FROM motds WHERE published AND serial < m.serial) AS previous,
           (SELECT MIN(serial) FROM motds WHERE published AND serial > m.serial) AS next
         FROM motds m
         WHERE m.published AND m.serial = ?`,
        [serial],
      );
      return rows.length === 0 ? null : (rows[0] as Motd);
    },
  };
}
