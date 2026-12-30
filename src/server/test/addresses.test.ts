import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import type * as net from "node:net";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { after, afterEach, before, describe, test } from "node:test";
import { addLogListener } from "../../vendor/NBNtools/server/src/index.js";
import { Addresses, poolAddressStore, type AddressLimit, type AddressStore } from "../src/addresses.js";
import { decodeNonce } from "../src/codec.js";
import { LOGIN_FAILURES_PER_MINUTE } from "../src/loginlimit.js";
import type { RuleAction } from "../src/networks.js";
import type { Refusal } from "../src/refusallog.js";
import { fakeCatalogue, type Tables } from "./fakeCatalogue.js";
import { SpoofClient, startSpunServer } from "./harness.js";

const RULES_MS = 30;
const REFUSALS_MS = 400;
const LOCAL = "127.0.0.1";
const tables: Tables = { users: [], apps: [], releases: [] };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The ip_rules and ip_refusals tables. down: every query fails.
class FakeStore implements AddressStore {
  down = false;
  reads = 0;
  readonly refusals: Refusal<AddressLimit>[] = [];
  cleaned = 0;

  constructor(public rows: { network: string; action: RuleAction }[] = []) {}

  private check(): void {
    if (this.down) throw Object.assign(new Error(`cannot reach the database for ${LOCAL}`), { code: "ECONNREFUSED" });
  }

  async rules() {
    this.reads++;
    this.check();
    return this.rows;
  }

  async addRefusals(refusals: Refusal<AddressLimit>[]) {
    this.check();
    this.refusals.push(...refusals);
  }

  async removeOldRefusals() {
    this.check();
    this.cleaned++;
  }
}

let dataDir: string;
let open: { server: net.Server; clients: SpoofClient[] } | null = null;

before(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), "spun-addresses-"));
});

afterEach(() => {
  for (const client of open?.clients ?? []) client.close();
  open?.server.close();
  open = null;
});

after(() => rmSync(dataDir, { recursive: true, force: true }));

async function start(store: AddressStore, extra: Record<string, string> = {}, refuseLogins = false) {
  const addresses = new Addresses(store, RULES_MS, REFUSALS_MS);
  await addresses.start();
  const check = refuseLogins ? async () => "refused" as const : null;
  const { server, port } = await startSpunServer(fakeCatalogue(tables), dataDir, extra, check, addresses);
  const clients: SpoofClient[] = [];
  open = { server, clients };
  return async () => {
    const client = await SpoofClient.connect(port);
    clients.push(client);
    return client;
  };
}

async function answers(client: SpoofClient): Promise<boolean> {
  client.send("SPLIST\n");
  return client.read(1, 500).then(
    () => true,
    () => false,
  );
}

async function closes(client: SpoofClient): Promise<void> {
  const deadline = Date.now() + 1000;
  while (!client.closed && Date.now() < deadline) await pause(10);
  assert.equal(client.closed, true);
  assert.equal((await client.drain(0)).length, 0);
}

describe("IP rules", () => {
  test("deny closes a connection at once, with no bytes", async () => {
    const connect = await start(new FakeStore([{ network: "127.0.0.0/8", action: "deny" }]));
    await closes(await connect());
  });

  test("the exact address beats a denied range", async () => {
    const connect = await start(
      new FakeStore([
        { network: "127.0.0.0/8", action: "deny" },
        { network: LOCAL, action: "allow" },
      ]),
    );
    assert.equal(await answers(await connect()), true);
  });

  test("allow skips the limit for each address, and not the total", async () => {
    const connect = await start(new FakeStore([{ network: LOCAL, action: "allow" }]), {
      NBN_MAXPERIP: "1",
      NBN_MAXCONNS: "3",
    });
    for (let i = 0; i < 3; i++) assert.equal(await answers(await connect()), true);
    await closes(await connect());
  });

  test("a change works while the server runs, and a new deny closes open connections", async () => {
    const store = new FakeStore();
    const connect = await start(store);
    const first = await connect();
    assert.equal(await answers(first), true);
    await first.drain(50);
    store.rows = [{ network: LOCAL, action: "deny" }];
    await closes(first);
    await closes(await connect());
    store.rows = [];
    await pause(RULES_MS * 4);
    assert.equal(await answers(await connect()), true);
  });

  test("connections make no reads of their own", async () => {
    const store = new FakeStore();
    const addresses = new Addresses(store);
    await addresses.start();
    for (let i = 0; i < 1000; i++) addresses.action(LOCAL);
    assert.equal(store.reads, 1);
    addresses.stop();
  });

  test("the last rules stay when the database fails, and new ones come when it is back", async () => {
    const store = new FakeStore([{ network: LOCAL, action: "deny" }]);
    const connect = await start(store);
    store.down = true;
    const reads = store.reads;
    await pause(RULES_MS * 4);
    assert.ok(store.reads > reads);
    await closes(await connect());
    store.rows = [];
    store.down = false;
    await pause(RULES_MS * 4);
    assert.equal(await answers(await connect()), true);
  });

  test("with no rules read yet, nobody is denied and the limits work", async () => {
    const store = new FakeStore([{ network: LOCAL, action: "deny" }]);
    store.down = true;
    const lines: string[] = [];
    const stop = addLogListener((line) => lines.push(line));
    try {
      const connect = await start(store, { NBN_MAXPERIP: "1" });
      assert.equal(await answers(await connect()), true);
      await closes(await connect());
    } finally {
      stop();
    }
    const failures = lines.filter((line) => line.includes("IP rules not read"));
    assert.ok(failures.length > 0);
    assert.ok(failures.every((line) => line.includes("ECONNREFUSED") && !line.includes(LOCAL)));
  });
});

describe("the login limit", () => {
  const failedLogin = async (client: SpoofClient): Promise<string> => {
    client.send(`SPAUTH ${"a".repeat(16)}\n`);
    await client.reply(decodeNonce);
    client.send(`SPSIGN ${createHash("sha256").update(randomBytes(8)).digest("hex")}\n`);
    let text = "";
    while (!text.endsWith("\r\n")) text += (await client.read(1)).toString("latin1");
    return text.trim();
  };

  test("refuses and records an address with no rule, and does not apply to an allowed one", async () => {
    const store = new FakeStore([{ network: LOCAL, action: "allow" }]);
    const connect = await start(store, {}, true);
    const client = await connect();
    for (let i = 0; i < LOGIN_FAILURES_PER_MINUTE * 2; i++) {
      assert.equal(await failedLogin(client), "LoginRefused_ERROR");
    }
    store.rows = [];
    await pause(RULES_MS * 4);
    const replies = new Set<string>();
    for (let i = 0; i < LOGIN_FAILURES_PER_MINUTE * 2 + 1; i++) replies.add(await failedLogin(client));
    assert.ok(replies.has("LoginUnavailable_ERROR"));
    await pause(REFUSALS_MS + 100);
    assert.deepEqual(store.refusals.map(({ address, limit }) => [address, limit]), [[LOCAL, "login"]]);
  });
});

describe("refusals", () => {
  test("one write has the count of each limit", async () => {
    const store = new FakeStore();
    const connect = await start(store, { NBN_MAXPERIP: "1" });
    assert.equal(await answers(await connect()), true);
    for (let i = 0; i < 5; i++) await closes(await connect());
    await pause(REFUSALS_MS + 100);
    assert.deepEqual(
      store.refusals.map(({ address, limit, count }) => ({ address, limit, count })),
      [{ address: LOCAL, limit: "connections", count: 5 }],
    );
  });

  test("the total limit has its own name, and an IPv4-mapped address is stored as IPv4", async () => {
    const store = new FakeStore();
    const addresses = new Addresses(store, RULES_MS, REFUSALS_MS);
    addresses.refused("::ffff:192.0.2.1", "MAXCONNS");
    addresses.refused("", "MAXCONNS");
    await pause(REFUSALS_MS + 100);
    assert.deepEqual(store.refusals.map(({ address, limit }) => [address, limit]), [["192.0.2.1", "total"]]);
  });

  test("old rows go when the server starts", async () => {
    const store = new FakeStore();
    const addresses = new Addresses(store);
    await addresses.start();
    addresses.stop();
    assert.equal(store.cleaned, 1);
  });
});

describe("the queries of poolAddressStore", () => {
  test("give each refusal its five values", async () => {
    const queries: { sql: string; values?: unknown[] }[] = [];
    const pool = {
      async query(options: { sql: string; values?: unknown[] }) {
        queries.push(options);
        return [[], []];
      },
    } as unknown as Parameters<typeof poolAddressStore>[0];
    await poolAddressStore(pool).addRefusals([
      { address: "192.0.2.1", limit: "login", count: 3, firstMs: 1_999, lastMs: 5_000 },
      { address: "2001:db8::1", limit: "total", count: 1, firstMs: 2_000, lastMs: 2_000 },
    ]);
    assert.deepEqual(queries[0].values, ["192.0.2.1", "login", 3, 1, 5, "2001:db8::1", "total", 1, 2, 2]);
    assert.equal(queries[0].sql.match(/\?/g)?.length, 10);
  });
});
