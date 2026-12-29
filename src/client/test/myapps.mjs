// The e2e data of mame-myapps.sh and mame-gone.sh, and the stand-in for NBN:ID that the e2e SPUNServer asks.
// Run it in src/web, which has mysql2 and the stand-in:
//   add VERSION        the user e2emyapps with an NBN:ID account, and its apps with their zips
//   remove             all of that
//   state ID STATE...  the user's My Apps is these apps only, each "saved" or "removed". They have one time, so
//                      the server gives them in the order of their titles
//   show               one line for each app in My Apps: its id and its state
//   serve              the stand-in, on its fixed port, until it is stopped. Says "listening" when it does
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const web = process.cwd();
process.loadEnvFile(".env.e2e");
const mysql = createRequire(path.join(web, "package.json"))("mysql2/promise");

const USER = "e2emyapps";
const USER_ID = "e2emyapps-0000-0000-0000-000000000000";
const SUB = "e2e-myapps";
const DIR = "/apps/myapps";
// myg001 depends on myp001. mys001 is .spun itself, with the alias spun. myf001 has no zip on the server,
// myn001 has no suggested directory, the zip of myz001 is not a zip, and NextZXOS cannot create the file in the
// zip of myc001. mame-myapps.sh puts a file where the directory of myd001 goes
const DEPENDS = { myg001: ["myp001"] };
const APPS = { myg001: "Myapps Group", myp001: "Myapps Part", mym001: "Myapps Missing", mym002: "Myapps Other",
  myo001: "Myapps Old", myr001: "Myapps Removed", mys001: "Myapps Self",
  myc001: "Myapps Card", myd001: "Myapps Denied", myf001: "Myapps Fails", myn001: "Myapps Nodir", myz001: "Myapps Broken" };
const ids = Object.keys(APPS);

const url = process.env.E2E_DATABASE_URL ?? "";
if (!new URL(url).pathname.endsWith("_e2e")) throw new Error("not the e2e database");
const files = path.join(process.env.E2E_STORAGE_DIR, "public", USER);
const [what, ...values] = process.argv.slice(2);

async function remove(db) {
  for (const table of ["aliases", "saved_apps", "download_days", "releases"]) {
    await db.query(`delete from ${table} where app_id in (?)`, [ids]);
  }
  await db.query("delete from saved_apps where user_id = ?", [USER_ID]);
  await db.query("delete from apps where id in (?)", [ids]);
  await db.query("delete from accounts where user_id = ?", [USER_ID]);
  await db.query("delete from users where id = ?", [USER_ID]);
  rmSync(files, { recursive: true, force: true });
}

async function add(db, version) {
  await db.query("insert into users (id, name, username) values (?, 'E2E test user', ?)", [USER_ID, USER]);
  await db.query("insert into accounts (user_id, type, provider, provider_account_id) values (?, 'oidc', 'nbn', ?)", [USER_ID, SUB]);
  mkdirSync(files, { recursive: true });
  const work = mkdtempSync(path.join(files, "zip-"));
  for (const id of ids) {
    const depends = DEPENDS[id] ?? [];
    await db.query("insert into apps (id, user_id, title, description, install_dir) values (?, ?, ?, 'For mame-myapps.sh', ?)",
      [id, USER_ID, APPS[id], id === "myn001" ? null : `${DIR}/${id}`]);
    await db.query("insert into releases (app_id, serial, version, release_date, depends, depends_count) values (?, 1, ?, curdate(), ?, ?)",
      [id, id === "mys001" ? version : "1.0", depends.join(" "), depends.length]);
    if (id === "myf001") continue;
    if (id === "myz001") {
      writeFileSync(path.join(files, `${id}-0001.zip`), "not a zip\n".repeat(20));
      continue;
    }
    const name = path.join(work, id === "myc001" ? "BAD*NAME.TXT" : `${id}.txt`);
    writeFileSync(name, `${id} for mame-myapps.sh\n`);
    execFileSync("zip", ["-X", "-q", "-j", "-nw", path.join(files, `${id}-0001.zip`), name]);
  }
  rmSync(work, { recursive: true });
  await db.query("insert into aliases (alias, app_id) values ('spun', 'mys001')");
}

if (what === "serve") {
  const { startNbnid } = await import(pathToFileURL(path.join(web, "e2e/support/nbnid.ts")));
  (await startNbnid()).sub = SUB;
  console.log("listening on 127.0.0.1:0");
} else {
  const db = await mysql.createConnection(url);
  try {
    if (what === "add") {
      await remove(db);
      await add(db, values[0]);
    } else if (what === "remove") {
      await remove(db);
    } else if (what === "state") {
      await db.query("delete from saved_apps where user_id = ?", [USER_ID]);
      for (let at = 0; at < values.length; at += 2) {
        await db.query("insert into saved_apps (user_id, app_id, created_at, removed_at) values (?, ?, curdate(), if(? = 'removed', now(), null))",
          [USER_ID, values[at], values[at + 1]]);
      }
    } else if (what === "show") {
      const [rows] = await db.query("select app_id, removed_at is not null as removed from saved_apps where user_id = ? order by app_id", [USER_ID]);
      for (const row of rows) console.log(row.app_id, row.removed ? "removed" : "saved");
    } else {
      throw new Error(`Unknown command ${what}`);
    }
  } finally {
    await db.end();
  }
}
