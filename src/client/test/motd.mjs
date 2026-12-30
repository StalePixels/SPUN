// The messages of the day of mame-motd.sh in the e2e database. Run it in src/web:
//   clear        no message at all. Every suite starts so: a public one opens over the screen of every browser
//   messages     serial 1, short; serial 2, not public; serial 3, 4000 characters, with box characters and a word
//                longer than a line; and a draft after them
//   hidden       a message that is not public, and a draft
import { createRequire } from "node:module";
import path from "node:path";

const web = process.cwd();
process.loadEnvFile(".env.e2e");
const mysql = createRequire(path.join(web, "package.json"))("mysql2/promise");
const url = process.env.E2E_DATABASE_URL ?? "";
if (!new URL(url).pathname.endsWith("_e2e")) throw new Error("not the e2e database");

const SHORT = "The first message.\n\nIts second paragraph is longer than the 56 columns of a line, so it goes on in the next one.\n\n- An item";
const BOX = "╔════════════╗\n║ © £ ↑ ½ é ▀ ║\n╚════════════╝\n░▒▓█▄▌▐▀ «¡»\n";
const LENGTH = 4000;
const LAST = "\nThe last line.";

function long() {
  let text = `${BOX}${"0123456789".repeat(13)}\n`;
  for (let n = 1; text.length < LENGTH; n++) text += `${n}: every paragraph of this message is about a hundred characters, so it wraps.\n${n % 5 ? "" : "\n"}`;
  return text.slice(0, LENGTH - LAST.length) + LAST;
}

const SETS = {
  clear: [],
  messages: [[1, SHORT, 1], [2, "Not public any more.", 0], [3, long(), 1], [null, "A draft.", 0]],
  hidden: [[1, "Not public any more.", 0], [null, "A draft.", 0]],
};
const set = SETS[process.argv[2]];
if (!set) throw new Error(`Unknown command ${process.argv[2]}`);

const db = await mysql.createConnection(url);
try {
  await db.query("delete from motds");
  for (const [serial, text, published] of set) {
    await db.query("insert into motds (serial, text, published, published_at) values (?, ?, ?, if(? is null, null, now()))",
      [serial, text, published, serial]);
  }
} finally {
  await db.end();
}
