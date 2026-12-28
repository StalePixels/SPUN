import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import type * as net from "node:net";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { after, afterEach, before, beforeEach, describe, test } from "node:test";
import { addLogListener } from "../../vendor/NBNtools/server/src/index.js";
import { HAVE_MAX, SYNC_PAGE_SIZE, type AppId } from "../src/catalogue.js";
import { decodeFind, decodeNonce, decodeSync, readReply } from "../src/codec.js";
import { LOGIN_FAILURES_PER_MINUTE } from "../src/loginlimit.js";
import { hideMac, hideMacsInLog, nbnidCheck, nbnidSettings } from "../src/nbnid.js";
import { fakeCatalogue, type SavedRow, type Tables } from "./fakeCatalogue.js";
import { SpoofClient, startSpunServer } from "./harness.js";
import { CLIENT_ID, CLIENT_SECRET, KEY, KEY_ID, sign, startNbnid, type StandIn } from "./nbnidStandIn.js";

const app = (id: string, extra = {}) => ({ id, userId: "u1", title: id, description: "", ...extra });
const release = (appId: string, extra = {}) => ({ appId, serial: 1, version: "1.0", releaseDate: "2026-12-01", ...extra });

// meta01's release 1 needs old001, and its latest one needs part01. pair01 and pair02 need each other.
const tables: Tables = {
  users: [
    { id: "u1", username: "first", sub: "sub-1" },
    { id: "u2", username: "second", sub: "sub-2" },
    { id: "u3", username: "disabled", sub: "sub-3", disabled: true },
  ],
  apps: [
    app("spunid"),
    app("solo01"),
    app("solo02"),
    app("meta01"),
    app("part01"),
    app("old001"),
    app("pair01"),
    app("pair02"),
    app("self01"),
    app("gone01", { deleted: true }),
    app("norel1"),
  ],
  releases: [
    release("spunid"),
    release("solo01"),
    release("solo02"),
    release("meta01", { depends: "old001" }),
    release("meta01", { serial: 2, version: "1.1", depends: "part01" }),
    release("part01"),
    release("old001"),
    release("pair01", { depends: "pair02" }),
    release("pair02", { depends: "pair01" }),
    release("self01", { depends: "self01" }),
    release("gone01"),
  ],
  aliases: [
    { alias: "spun", appId: "spunid" },
    { alias: "solo", appId: "solo01" },
  ],
};

const ERRORS = {
  refused: "LoginRefused_ERROR",
  unavailable: "LoginUnavailable_ERROR",
  login: "NotLoggedIn_ERROR",
  query: "BadQuery_ERROR",
  noApp: "NoApp_ERROR",
};

let dataDir: string;
let nbnid: StandIn;
let server: net.Server;
let port: number;
let clients: SpoofClient[] = [];

const settings = () => ({ url: nbnid.url, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, timeoutMs: 300 });

const connect = async (to = port): Promise<SpoofClient> => {
  const client = await SpoofClient.connect(to);
  clients.push(client);
  return client;
};

const expectError = async (client: SpoofClient, command: string, code: string): Promise<void> => {
  client.send(`${command}\n`);
  assert.equal((await client.read(code.length + 2)).toString("latin1"), `${code}\r\n`, command);
};

const done = async (client: SpoofClient, command: string): Promise<void> => {
  client.send(`${command}\n`);
  assert.deepEqual(await client.reply(readReply), [], command);
};

const challenge = async (client: SpoofClient): Promise<string> => {
  client.send(`SPAUTH ${KEY_ID}\n`);
  const nonce = await client.reply(decodeNonce);
  assert.match(nonce, /^[0-9a-f]{32}$/);
  return nonce;
};

const logIn = async (client: SpoofClient): Promise<void> => done(client, `SPSIGN ${sign(await challenge(client))}`);

const loggedIn = async (): Promise<SpoofClient> => {
  const client = await connect();
  await logIn(client);
  return client;
};

const sync = async (client: SpoofClient, page = "") => {
  client.send(`SPSYNC${page}\n`);
  return client.reply(decodeSync);
};

const savedIds = (userId = "u1") =>
  (tables.savedApps ?? []).filter((row) => row.userId === userId && !row.removed).map((row) => row.appId).sort();
const row = (appId: string, removed = false, userId = "u1"): SavedRow => ({ userId, appId, removed });

before(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), "spun-myapps-"));
});

after(() => rmSync(dataDir, { recursive: true, force: true }));

// A new server for each test, as the login limit is the server's own.
beforeEach(async () => {
  tables.savedApps = [];
  nbnid = await startNbnid();
  ({ server, port } = await startSpunServer(fakeCatalogue(tables), dataDir, {}, nbnidCheck(settings())));
});

afterEach(() => {
  for (const client of clients) client.close();
  clients = [];
  server.close();
  nbnid.close();
});

describe("login", () => {
  test("asks NBN:ID with the client credentials, the key id, nonce, mac and socket address", async () => {
    const client = await connect();
    const nonce = await challenge(client);
    await done(client, `SPSIGN ${sign(nonce)}`);
    assert.deepEqual(nbnid.requests, [
      {
        authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`,
        body: { id: KEY_ID, nonce, mac: sign(nonce), address: "127.0.0.1" },
      },
    ]);
    assert.equal((await sync(client)).total, 0);
  });

  test("a used nonce fails, after a login and after a refusal", async () => {
    const client = await connect();
    const nonce = await challenge(client);
    await expectError(client, `SPSIGN ${"0".repeat(64)}`, ERRORS.refused);
    await expectError(client, `SPSIGN ${sign(nonce)}`, ERRORS.login);
    const second = await challenge(client);
    assert.notEqual(second, nonce);
    await done(client, `SPSIGN ${sign(second)}`);
    await expectError(client, `SPSIGN ${sign(second)}`, ERRORS.login);
    assert.equal(nbnid.requests.length, 2);
  });

  test("two connections share neither a nonce nor a login", async () => {
    const first = await connect();
    const second = await connect();
    const nonce = await challenge(first);
    await expectError(second, `SPSIGN ${sign(nonce)}`, ERRORS.login);
    await done(first, `SPSIGN ${sign(nonce)}`);
    for (const command of ["SPHAVE solo01", "SPSYNC", "SPADD solo01", "SPSTOP solo01"]) {
      await expectError(second, command, ERRORS.login);
    }
    assert.deepEqual(tables.savedApps, []);
  });

  test("a wrong mac, an unknown key and an old pairing are refused", async () => {
    const client = await connect();
    const nonce = await challenge(client);
    await expectError(client, `SPSIGN ${sign(nonce, Buffer.alloc(16))}`, ERRORS.refused);
    client.send("SPAUTH ffffffffffffffff\n");
    await expectError(client, `SPSIGN ${sign(await client.reply(decodeNonce))}`, ERRORS.refused);
    nbnid.answer = { status: 403, body: '{"error":"pair_again"}' };
    await expectError(client, `SPSIGN ${sign(await challenge(client))}`, ERRORS.refused);
    await expectError(client, "SPSYNC", ERRORS.login);
  });

  test("an answer that is not NBN:ID's own is unavailable, not refused", async () => {
    const client = await connect();
    for (const answer of [
      { status: 401, body: '{"error":"invalid_client"}' },
      { status: 403, body: "<html>blocked by a proxy</html>" },
      { status: 403, body: '{"error":"other"}' },
      { status: 500, body: "{}" },
      { status: 200, body: "{}" },
      { status: 200, body: "null" },
    ]) {
      nbnid.answer = answer;
      await expectError(client, `SPSIGN ${sign(await challenge(client))}`, ERRORS.unavailable);
    }
    await expectError(client, "SPSYNC", ERRORS.login);
  });

  test("no SPUN user and a disabled user are unavailable", async () => {
    const client = await connect();
    for (const sub of ["sub-none", "sub-3"]) {
      nbnid.sub = sub;
      await expectError(client, `SPSIGN ${sign(await challenge(client))}`, ERRORS.unavailable);
      await expectError(client, "SPSYNC", ERRORS.login);
    }
  });

  test("NBN:ID that hangs stops at the time limit, and other connections go on meanwhile", async () => {
    nbnid.answer = "hang";
    const client = await connect();
    const nonce = await challenge(client);
    client.send(`SPSIGN ${sign(nonce)}\n`);
    const other = await connect();
    const started = Date.now();
    other.send("SPFIND 1 solo\n");
    assert.equal((await other.reply(decodeFind)).total, 2);
    assert.ok(Date.now() - started < 200);
    assert.equal((await client.read(ERRORS.unavailable.length + 2)).toString("latin1"), `${ERRORS.unavailable}\r\n`);
    client.send("SPFIND 1 solo\n");
    assert.equal((await client.reply(decodeFind)).total, 2);
  });

  test("NBN:ID that is down is unavailable", async () => {
    const client = await connect();
    const nonce = await challenge(client);
    nbnid.close();
    await expectError(client, `SPSIGN ${sign(nonce)}`, ERRORS.unavailable);
  });

  test("without settings, login is unavailable and the other commands work", async () => {
    assert.equal(nbnidSettings({}), null);
    assert.equal(nbnidSettings({ NBNID_URL: "http://x", NBNID_CLIENT_ID: "spun" }), null);
    const { server: plain, port: plainPort } = await startSpunServer(fakeCatalogue(tables), dataDir);
    try {
      const client = await connect(plainPort);
      await expectError(client, `SPAUTH ${KEY_ID}`, ERRORS.unavailable);
      await expectError(client, `SPSIGN ${"0".repeat(64)}`, ERRORS.unavailable);
      await expectError(client, "SPSYNC", ERRORS.login);
      client.send("SPFIND 1 solo\n");
      assert.equal((await client.reply(decodeFind)).total, 2);
    } finally {
      plain.close();
    }
  });

  test("a malformed key id or mac is a bad query", async () => {
    const client = await connect();
    for (const command of ["SPAUTH", "SPAUTH 00", `SPAUTH ${KEY_ID}00`, "SPAUTH 001122334455667G", "SPSIGN", "SPSIGN 00"]) {
      await expectError(client, command, ERRORS.query);
    }
    assert.equal(nbnid.requests.length, 0);
  });

  test("failed logins from one address are limited; good ones and outages do not count", async () => {
    nbnid.answer = { status: 500, body: "{}" };
    const client = await connect();
    for (let i = 0; i < LOGIN_FAILURES_PER_MINUTE + 1; i++) {
      await expectError(client, `SPSIGN ${sign(await challenge(client))}`, ERRORS.unavailable);
    }
    nbnid.answer = null;
    for (let i = 0; i < LOGIN_FAILURES_PER_MINUTE + 1; i++) await logIn(client);
    for (let i = 0; i < LOGIN_FAILURES_PER_MINUTE; i++) {
      const next = await connect();
      await challenge(next);
      await expectError(next, `SPSIGN ${"0".repeat(64)}`, ERRORS.refused);
      next.close();
    }
    const asked = nbnid.requests.length;
    const late = await connect();
    await expectError(late, `SPSIGN ${sign(await challenge(late))}`, ERRORS.unavailable);
    assert.equal(nbnid.requests.length, asked);
  });

  test("no mac, key or secret is in the log", async () => {
    const lines: string[] = [];
    hideMacsInLog();
    const stop = addLogListener((line) => lines.push(line));
    try {
      const client = await connect();
      const macs = [sign(await challenge(client)), "f".repeat(64)];
      await done(client, `spsign ${macs[0]}`);
      await challenge(client);
      await expectError(client, `SPSIGN ${macs[1]}`, ERRORS.refused);
      nbnid.answer = "hang";
      const third = sign(await challenge(client));
      await expectError(client, `SPSIGN ${third}`, ERRORS.unavailable);
      await expectError(client, `SPSIGN\t${third}`, "BadCommand_ERROR");
      const all = lines.join("\n");
      assert.match(all, /SPSIGN \[hidden\]/);
      assert.match(all, /SPAUTH/);
      const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
      for (const secret of [...macs, third, KEY.toString("hex"), CLIENT_SECRET, basic]) {
        assert.ok(!all.toLowerCase().includes(secret.toLowerCase()), secret);
      }
    } finally {
      stop();
    }
  });

  test("hideMac leaves other lines as they are", () => {
    assert.equal(hideMac('Dispatching COMMAND: "SPFIND" PARAMS:  [ "1" ]'), 'Dispatching COMMAND: "SPFIND" PARAMS:  [ "1" ]');
  });
});

describe("SPSYNC", () => {
  test("adds the list to My Apps, and gives the saved apps that are not in it", async () => {
    tables.savedApps = [row("solo02"), row("part01", false, "u2")];
    const client = await loggedIn();
    await done(client, "SPHAVE SOLO01");
    assert.deepEqual(await sync(client), { total: 1, page: 1, pages: 1, removed: [], missing: ["solo02"] });
    assert.deepEqual(savedIds(), ["solo01", "solo02"]);
    assert.deepEqual(savedIds("u2"), ["part01"]);
  });

  test("a removal survives the backfill, and an SPADD undoes it", async () => {
    tables.savedApps = [row("solo01", true), row("solo02", true)];
    const client = await loggedIn();
    await done(client, "SPHAVE solo01");
    assert.deepEqual(await sync(client), { total: 1, page: 1, pages: 1, removed: ["solo01"], missing: [] });
    assert.deepEqual(savedIds(), []);

    await done(client, "SPADD solo01");
    assert.deepEqual(savedIds(), ["solo01"]);
    await done(client, "SPHAVE solo01");
    assert.equal((await sync(client)).total, 0);
  });

  test("leaves out .spun and the dependencies of the latest releases in the list", async () => {
    const client = await loggedIn();
    await done(client, "SPHAVE spunid meta01 part01 old001 self01");
    await done(client, "SPHAVE pair01 pair02");
    assert.equal((await sync(client)).total, 0);
    assert.deepEqual(savedIds(), ["meta01", "old001", "self01"]);
  });

  test("the dependency of an app that is not in the list, or that was removed, is added", async () => {
    tables.savedApps = [row("meta01", true)];
    const client = await loggedIn();
    await done(client, "SPHAVE meta01 part01 pair01");
    assert.deepEqual((await sync(client)).removed, ["meta01"]);
    assert.deepEqual(savedIds(), ["pair01", "part01"]);
  });

  test("ignores ids that are not valid, unknown, or not public", async () => {
    tables.savedApps = [row("gone01", true), row("norel1")];
    const client = await loggedIn();
    await done(client, "SPHAVE toolong x ../../ nope99 gone01 norel1 solo01");
    await done(client, "SPHAVE");
    assert.equal((await sync(client)).total, 0);
    assert.deepEqual(savedIds(), ["norel1", "solo01"]);
  });

  test("a connection dropped between SPHAVE and SPSYNC changes nothing", async () => {
    tables.savedApps = [row("solo02")];
    const client = await loggedIn();
    await done(client, "SPHAVE solo01");
    client.close();
    const again = await connect();
    await expectError(again, "SPSYNC", ERRORS.login);
    assert.deepEqual(savedIds(), ["solo02"]);
    await logIn(again);
    assert.deepEqual((await sync(again)).missing, ["solo02"]);
    assert.deepEqual(savedIds(), ["solo02"]);
  });

  test("an SPSYNC sent again gives the same answer; the next SPHAVE starts a new list", async () => {
    tables.savedApps = [row("solo01", true), row("solo02")];
    const client = await loggedIn();
    await done(client, "SPHAVE solo01");
    const first = await sync(client);
    assert.deepEqual(await sync(client), first);
    await done(client, "SPHAVE solo02");
    assert.equal((await sync(client)).total, 0);
  });

  test("gives a long answer in pages, removed ids first", async () => {
    const count = SYNC_PAGE_SIZE + 20;
    const many = Array.from({ length: count }, (_, i) => `m${String(i).padStart(5, "0")}`);
    const big: Tables = {
      users: tables.users,
      apps: many.map((id) => app(id)),
      releases: many.map((id) => release(id)),
      savedApps: many.map((id, i) => row(id, i < 10)),
    };
    const paged = await startSpunServer(fakeCatalogue(big), dataDir, {}, nbnidCheck(settings()));
    try {
      const client = await connect(paged.port);
      await logIn(client);
      await expectError(client, "SPSYNC 2", ERRORS.query);
      await done(client, `SPHAVE ${many.slice(0, 10).join(" ")}`);
      const first = await sync(client);
      const second = await sync(client, " 2");
      assert.deepEqual([first.total, first.page, first.pages], [count, 1, 2]);
      assert.deepEqual([second.total, second.page, second.pages], [count, 2, 2]);
      assert.equal(first.removed.length + first.missing.length, SYNC_PAGE_SIZE);
      assert.deepEqual([...first.removed, ...second.removed], many.slice(0, 10));
      assert.deepEqual([...first.missing, ...second.missing], many.slice(10));
      assert.deepEqual((await sync(client, " 3")).missing, []);
      await expectError(client, "SPSYNC x", ERRORS.query);
    } finally {
      paged.server.close();
    }
  });

  test(`takes at most ${HAVE_MAX} ids`, async () => {
    const client = await loggedIn();
    const ids = Array.from({ length: HAVE_MAX }, (_, i) => `h${String(i).padStart(5, "0")}` as AppId);
    for (let at = 0; at < ids.length; at += 32) await done(client, `SPHAVE ${ids.slice(at, at + 32).join(" ")}`);
    await done(client, `SPHAVE ${ids[0]}`);
    await expectError(client, "SPHAVE solo01", ERRORS.query);
  });
});

describe("SPADD and SPSTOP", () => {
  test("save and remove, by id or alias, also when it is already so", async () => {
    const client = await loggedIn();
    await done(client, "SPADD solo");
    await done(client, "SPADD solo01");
    assert.deepEqual(tables.savedApps, [row("solo01")]);
    await done(client, "SPSTOP solo01");
    await done(client, "SPSTOP solo01");
    assert.deepEqual(tables.savedApps, [row("solo01", true)]);
  });

  test("SPSTOP remembers an app that was not saved", async () => {
    const client = await loggedIn();
    await done(client, "SPSTOP part01");
    await done(client, "SPHAVE part01");
    assert.deepEqual((await sync(client)).removed, ["part01"]);
    assert.deepEqual(savedIds(), []);
  });

  test("an unknown app, and an SPADD of one that is not public, give NoApp_ERROR", async () => {
    const client = await loggedIn();
    for (const command of ["SPADD", "SPADD nope99", "SPADD gone01", "SPADD norel1", "SPSTOP", "SPSTOP nope99"]) {
      await expectError(client, command, ERRORS.noApp);
    }
    assert.deepEqual(tables.savedApps, []);
  });
});
