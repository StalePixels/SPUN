import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import type * as net from "node:net";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { after, afterEach, before, beforeEach, describe, test } from "node:test";
import { FEATURED, type AppId, type AppName } from "../src/catalogue.js";
import { decodeChangelog, decodeDepends, decodeFind, decodeInfo } from "../src/codec.js";
import { poolCatalogue } from "../src/mysqlCatalogue.js";
import { columnTime, fakeCatalogue, type ReleaseRow, type Tables } from "./fakeCatalogue.js";
import { SpoofClient, startSpunServer } from "./harness.js";

const HOUR = 3600 * 1000;
const NEXT_HOUR = columnTime(new Date(Date.now() + HOUR));
const LAST_MINUTE = columnTime(new Date(Date.now() - 60 * 1000));
const FEATURED_NAME = FEATURED as AppName;
const id = (text: string) => text as AppId;

// soon01 has only a release with a future date. both01 has one too, after one that is out.
const releases = (): ReleaseRow[] => [
  { appId: "soon01", serial: 1, version: "1.0", releaseDate: NEXT_HOUR, depends: "both01", changelog: "First." },
  { appId: "both01", serial: 1, version: "1.0", releaseDate: "2026-09-01 18:30:00", changelog: "Old." },
  { appId: "both01", serial: 2, version: "2.0", releaseDate: NEXT_HOUR, depends: "soon01", changelog: "New." },
];

const tables: Tables = {
  users: [{ id: "u1", username: "publisher" }],
  apps: [
    { id: "soon01", userId: "u1", title: "Planned soon", description: "" },
    { id: "both01", userId: "u1", title: "Planned both", description: "" },
  ],
  releases: [],
  aliases: [{ alias: "soon", appId: "soon01" }],
  categoryRows: [{ id: 1, slug: "games", name: "Games" }],
  appCategories: [
    { appId: "soon01", categoryId: 1 },
    { appId: "both01", categoryId: 1 },
  ],
  features: [
    { id: 1, appId: "both01", published: true, publishAt: new Date("2026-01-01T00:00:00Z") },
    { id: 2, appId: "soon01", published: true, publishAt: new Date("2026-02-01T00:00:00Z") },
  ],
};

const catalogue = fakeCatalogue(tables);
let dataDir: string;
let server: net.Server;
let port: number;
let client: SpoofClient;

before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), "spun-date-"));
  ({ server, port } = await startSpunServer(catalogue, dataDir));
});

after(() => {
  server.close();
  rmSync(dataDir, { recursive: true, force: true });
});

beforeEach(async () => {
  tables.releases = releases();
  client = await SpoofClient.connect(port);
});

afterEach(() => client.close());

const LISTS = ["SPLIST 1", "SPFIND 1 planned", "SPCAT games 1", "SPCAT games 1 planned"];

const listed = async (command: string) => {
  client.send(`${command}\n`);
  const page = await client.reply(decodeFind);
  return { total: page.total, apps: page.apps.map((app) => [app.id, app.latest.version]).sort() };
};

const info = async (name: string) => {
  client.send(`SPINFO ${name}\n`);
  return client.reply(decodeInfo);
};

const expectError = async (command: string, code: string): Promise<void> => {
  client.send(`${command}\n`);
  assert.equal((await client.read(code.length + 2)).toString("latin1"), `${code}\r\n`, command);
};

describe("a release with a future date", () => {
  test("is in no list, and the release before it is the latest", async () => {
    for (const command of LISTS) {
      assert.deepEqual(await listed(command), { total: 1, apps: [["both01", "1.0"]] }, command);
    }
    const both = await info("both01");
    assert.equal(both.total, 1);
    assert.equal(both.app.dependsCount, 0);
    assert.deepEqual(both.releases, [{ serial: 1, version: "1.0", date: "2026-09-01" }]);
  });

  test("gives an app with no other release the answer of an unknown app, by id and by alias", async () => {
    for (const command of ["SPINFO soon01", "SPINFO soon", "SPCLOG soon01 1"]) {
      await expectError(command, "NoApp_ERROR");
    }
    for (const command of ["SPCLOG both01 2", "SPDEPS both01 2", "SPDEPS soon01 1"]) {
      await expectError(command, "NoRelease_ERROR");
    }
  });

  test("does not count for the feature or for My Apps", async () => {
    assert.equal(await catalogue.resolve(FEATURED_NAME), "both01");
    assert.equal(await catalogue.saveApp("u1", id("soon01")), false);
    tables.savedApps = [
      { userId: "u1", appId: "soon01", removed: false },
      { userId: "u1", appId: "both01", removed: false },
    ];
    assert.deepEqual(await catalogue.savedApps("u1"), [{ id: "both01", removed: false }]);
    assert.deepEqual(await catalogue.latestDepends([id("soon01"), id("both01")]), new Map([["both01", []]]));
  });

  test("comes out when its date has passed", async () => {
    for (const release of tables.releases) {
      if (release.releaseDate === NEXT_HOUR) release.releaseDate = LAST_MINUTE;
    }
    for (const command of LISTS) {
      assert.deepEqual(await listed(command), { total: 2, apps: [["both01", "2.0"], ["soon01", "1.0"]] }, command);
    }
    const day = LAST_MINUTE.slice(0, 10);
    assert.deepEqual((await info("soon")).releases, [{ serial: 1, version: "1.0", date: day }]);
    client.send("SPCLOG both01 2\n");
    assert.deepEqual(await client.reply(decodeChangelog), { serial: 2, version: "2.0", date: day, changelog: "New." });
    client.send("SPDEPS both01 2\n");
    assert.deepEqual(await client.reply(decodeDepends), ["soon01"]);
    assert.equal(await catalogue.resolve(FEATURED_NAME), "soon01");
  });
});

// The pool stands in for the database: it keeps each query and answers with one row.
describe("the queries of mysqlCatalogue", () => {
  const queries: string[] = [];
  const pool = {
    async query(sql: string) {
      queries.push(sql);
      return [[{ id: "both01", total: 1, serial: 1, version: "1.0", date: "2026-09-01 18:30:00", depends: "" }], []];
    },
  } as unknown as Parameters<typeof poolCatalogue>[0];
  const real = poolCatalogue(pool);

  const calls: [string, () => Promise<unknown>][] = [
    ["resolve", () => real.resolve(FEATURED_NAME)],
    ["find", () => real.find("planned", 0, 20)],
    ["list", () => real.list(0, 20)],
    ["inCategory", () => real.inCategory("games", "", 0, 20)],
    ["app", () => real.app(id("both01"))],
    ["releases", () => real.releases(id("both01"), 0, 20)],
    ["changelog", () => real.changelog(id("both01"), 1)],
    ["depends", () => real.depends(id("both01"), 1)],
    ["savedApps", () => real.savedApps("u1")],
    ["latestDepends", () => real.latestDepends([id("both01")])],
    ["saveApp", () => real.saveApp("u1", id("both01"))],
  ];

  for (const [name, call] of calls) {
    test(`${name} reads only releases that are out`, async () => {
      queries.length = 0;
      await call();
      const reads = queries.join("\n").match(/FROM releases \w+/g) ?? [];
      const rules =
        queries.join("\n").match(/(\w+)\.deleted_at IS NULL AND \1\.release_date <= UTC_TIMESTAMP\(\)/g) ?? [];
      assert.ok(reads.length > 0);
      assert.equal(rules.length, reads.length);
    });
  }
});
