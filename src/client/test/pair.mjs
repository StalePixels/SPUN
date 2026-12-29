// The stand-in for NBN:ID of mame-pair.sh: its check, POST /token/nbnid, for the keys that the pairing
// servers of the runs (nbnid/test/server.mjs) made. The e2e suite's own stand-in knows one fixed key.
//   node pair.mjs serve FOLDER    reads the key of each "pair" event in FOLDER/*-pairing.served at each request
//   node pair.mjs key LOG         prints the key file of the pairing in LOG
//   node pair.mjs qr LOG DUMP     DUMP, $4000-$5AFF, shows the QR code in LOG, black on white
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

const CLIENT_ID = process.env.SPUN_TEST_CLIENT_ID;
const BASIC = `Basic ${Buffer.from(`${CLIENT_ID}:stand-in-secret`).toString("base64")}`;
const SUB = "e2e-myapps";
const FIXED = { id: "0011223344556677", key: "00112233445566778899aabbccddeeff" };

const pairs = (log) => readFileSync(log, "utf8").split("\n").filter((line) => line.includes('"event":"pair"')).map((line) => JSON.parse(line));
const [what, ...values] = process.argv.slice(2);

if (what === "serve") {
  createServer((req, res) => {
    let text = "";
    req.on("data", (chunk) => (text += chunk));
    req.on("end", () => {
      const { id, nonce, mac } = JSON.parse(text);
      const logs = readdirSync(values[0]).filter((name) => name.endsWith("-pairing.served")).map((name) => path.join(values[0], name));
      const found = [FIXED, ...logs.flatMap(pairs)].find((pair) => pair.id === id);
      const right = found && createHmac("sha256", Buffer.from(found.key, "hex")).update(`NBNID1 ${CLIENT_ID} ${nonce}`).digest("hex") === mac;
      const [status, answer] = req.headers.authorization !== BASIC ? [401, { error: "invalid_client" }]
        : right ? [200, { sub: SUB }] : [403, { error: "invalid_key" }];
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(answer));
    });
  }).listen(Number(process.env.E2E_NBNID_PORT ?? 48131), () => console.log("listening on 127.0.0.1:0"));
} else if (what === "key") {
  const [{ id, key }] = pairs(values[0]);
  process.stdout.write(`version=1\nid=${id}\nkey=${key}\ndisplay=Test User\n`);
} else if (what === "qr") {
  const [{ rows }] = pairs(values[0]);
  const screen = readFileSync(values[1]);
  const pixel = (x, y) => (screen[((y & 0xc0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | (x >> 3)] >> (7 - (x & 7))) & 1;
  const module = 5;
  const top = Math.floor((152 - module * rows.length) / 2);
  let wrong = screen.subarray(6144).filter((attribute) => attribute !== 0x78).length;
  for (let y = top - 20; y < top + module * rows.length + 20; y++) {
    for (let x = top + 32; x < top + 72 + module * rows.length; x++) {
      const want = Number(rows[Math.floor((y - top) / module)]?.[Math.floor((x - top - 52) / module)] ?? 0);
      if (pixel(x, y) !== want) wrong++;
    }
  }
  console.log(wrong ? `${wrong} wrong` : "right");
} else {
  throw new Error(`Unknown command ${what}`);
}
