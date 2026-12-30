// The apps that the MAME tests add to the e2e database, all of the e2e client. Run it in src/web:
//   add ID TITLE DIR VERSION   one app with one release, serial 1, that suggests DIR. Removes an older one first
//   remove ID...               the apps, and all that points at them
//   alias ALIAS ID             ALIAS names ID
//   version ID VERSION         the release's version
//   depends ID ID...           the release depends on these apps, which need not exist
//   core ID NUMBER             the app's minimum core, as in the column min_core
import { createRequire } from "node:module";
import path from "node:path";

const web = process.cwd();
process.loadEnvFile(".env.e2e");
const mysql = createRequire(path.join(web, "package.json"))("mysql2/promise");
const url = process.env.E2E_DATABASE_URL ?? "";
if (!new URL(url).pathname.endsWith("_e2e")) throw new Error("not the e2e database");
const [what, ...values] = process.argv.slice(2);

const db = await mysql.createConnection(url);
// A download leaves a row in download_days, and a login one in saved_apps
async function remove(ids) {
  for (const table of ["aliases", "saved_apps", "download_days", "releases"]) {
    await db.query(`delete from ${table} where app_id in (?)`, [ids]);
  }
  await db.query("delete from apps where id in (?)", [ids]);
}

try {
  if (what === "add") {
    const [id, title, dir, version] = values;
    await remove([id]);
    const [added] = await db.query(
      "insert into apps (id, user_id, title, description, install_dir) select ?, id, ?, ?, ? from users where username = ?",
      [id, title, "An app for the MAME tests of .spun.", dir, process.env.E2E_CLIENT_USERNAME]);
    if (!added.affectedRows) throw new Error("No e2e client in the e2e database: run make e2e first");
    await db.query("insert into releases (app_id, serial, version, release_date) values (?, 1, ?, curdate())", [id, version]);
  } else if (what === "remove") {
    await remove(values);
  } else if (what === "alias") {
    await db.query("delete from aliases where alias = ?", [values[0]]);
    await db.query("insert into aliases (alias, app_id) values (?, ?)", values);
  } else if (what === "version") {
    await db.query("update releases set version = ? where app_id = ?", [values[1], values[0]]);
  } else if (what === "depends") {
    const [id, ...ids] = values;
    await db.query("update releases set depends = ?, depends_count = ? where app_id = ?", [ids.join(" "), ids.length, id]);
  } else if (what === "core") {
    await db.query("update apps set min_core = ? where id = ?", [values[1], values[0]]);
  } else {
    throw new Error(`Unknown command ${what}`);
  }
} finally {
  await db.end();
}
