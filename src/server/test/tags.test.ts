import assert from "node:assert/strict";
import type * as net from "node:net";
import { tmpdir } from "node:os";
import { after, before, describe, test } from "node:test";
import { searchTerms } from "../src/catalogue.js";
import { decodeCategories, decodeFind, decodeInfo } from "../src/codec.js";
import { fakeCatalogue, type Tables } from "./fakeCatalogue.js";
import { SpoofClient, startSpunServer } from "./harness.js";
import { settings } from "./settings.js";

const app = (id: string, title: string, extra = {}) => ({ id, userId: "u1", title, description: "", ...extra });

const apps = [
  app("both01", "Armour", { description: "A tank battle", tags: "#rts #2-player" }),
  app("solo01", "Bases", { tags: "#rts-classic" }),
  app("text01", "Contact sports", { description: "Not a #2 game" }),
  app("tank01", "Tank Battle", { tags: "#remaster" }),
];

// Zoo sorts after Games by name, but its sub-category Ants sorts before it.
const tables: Tables = {
  users: [{ id: "u1", username: settings.publisher }],
  apps,
  releases: apps.map(({ id }, i) => ({ appId: id, serial: 1, version: "1.0", releaseDate: `2026-09-0${i + 1}` })),
  categoryRows: [
    { id: 1, slug: "ants", name: "Ants", parentId: 3 },
    { id: 2, slug: "games", name: "Games" },
    { id: 3, slug: "zoo", name: "Zoo" },
    { id: 4, slug: "rts", name: "RTS", parentId: 2 },
    { id: 5, slug: "arcade", name: "Arcade", parentId: 2 },
    { id: 7, slug: "bare", name: "Bare", parentId: 2 },
    { id: 6, slug: "old", name: "Old", parentId: 2, deleted: true },
    ...Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, slug: `puzzle-${i + 1}`, name: "Puzzle", parentId: 2 })),
  ],
  appCategories: [
    { appId: "both01", categoryId: 2 },
    { appId: "both01", categoryId: 4 },
    { appId: "solo01", categoryId: 4 },
    { appId: "tank01", categoryId: 2 },
    { appId: "text01", categoryId: 6 },
    { appId: "text01", categoryId: 1 },
    { appId: "tank01", categoryId: 5 },
    ...Array.from({ length: 20 }, (_, i) => ({ appId: "tank01", categoryId: 100 + i })),
  ],
};

let server: net.Server;
let client: SpoofClient;

before(async () => {
  const started = await startSpunServer(fakeCatalogue(tables), tmpdir());
  server = started.server;
  client = await SpoofClient.connect(started.port);
});

after(() => {
  client.close();
  server.close();
});

const found = async (command: string): Promise<{ total: number; ids: string[] }> => {
  client.send(`${command}\n`);
  const page = await client.reply(decodeFind);
  return { total: page.total, ids: page.apps.map(({ id }) => id) };
};

test("searchTerms splits at each tag, and keeps text with no tag as one phrase", () => {
  const cases: [string, string[]][] = [
    ["tank battle", ["tank battle"]],
    ["#2 #rts", ["#2", "#rts"]],
    ["#2#rts", ["#2", "#rts"]],
    ["#2, #rts", ["#2", "#rts"]],
    ["& #2 + #rts!", ["#2", "#rts"]],
    ["...", ["..."]],
    ["tank battle #rts", ["tank battle", "#rts"]],
    ["tank #RTS battle", ["tank", "#RTS", "battle"]],
    ["#2-player, co-op", ["#2-player", ", co-op"]],
    ["C# game", ["C# game"]],
    ["#", ["#"]],
    ["  tank  ", ["tank"]],
    ["  ", ["  "]],
    ["", [""]],
  ];
  for (const [text, terms] of cases) {
    assert.deepEqual(searchTerms(text), terms, JSON.stringify(text));
  }
});

describe("tags", () => {
  test("SPFIND finds a tag, and longer tags that start with it", async () => {
    assert.deepEqual(await found("SPFIND 1 #RTS"), { total: 2, ids: ["both01", "solo01"] });
  });

  test("SPFIND needs every term, in any order", async () => {
    assert.deepEqual((await found("SPFIND 1 #2 #rts")).ids, ["both01"]);
    assert.deepEqual((await found("SPFIND 1 #rts #2")).ids, ["both01"]);
    assert.deepEqual((await found("SPFIND 1 tank battle #rts")).ids, ["both01"]);
    assert.deepEqual((await found("SPFIND 1 #rts #remaster")).ids, []);
  });

  test("SPFIND looks for each term in the title, the description and the tags", async () => {
    assert.deepEqual((await found("SPFIND 1 tank battle")).ids, ["both01", "tank01"]);
    assert.deepEqual((await found("SPFIND 1 rts")).ids, ["both01", "solo01", "text01"]);
    assert.deepEqual((await found("SPFIND 1 #2")).ids, ["both01", "text01"]);
  });

  test("SPCAT searches tags inside the category", async () => {
    assert.deepEqual((await found("SPCAT games 1 #rts")).ids, ["both01", "solo01"]);
    assert.deepEqual((await found("SPCAT games 1 tank #rts")).ids, ["both01"]);
    assert.deepEqual((await found("SPCAT rts 1 #remaster")).ids, []);
  });

  test("SPINFO carries the tags", async () => {
    client.send("SPINFO both01\n");
    assert.equal((await client.reply(decodeInfo)).app.tags, "#rts #2-player");
    client.send("SPINFO text01\n");
    assert.equal((await client.reply(decodeInfo)).app.tags, "");
  });
});

describe("sub-categories", () => {
  test("SPCATS lists each top-level category, then its live sub-categories that have an app, across pages", async () => {
    client.send("SPCATS 1\n");
    const first = await client.reply(decodeCategories);
    client.send("SPCATS 2\n");
    const second = await client.reply(decodeCategories);
    assert.deepEqual([first.total, first.pages, first.categories.length], [25, 2, 20]);
    const puzzles = Array.from({ length: 20 }, (_, i) => ({ slug: `puzzle-${i + 1}`, name: "Puzzle", parent: "games" }));
    assert.deepEqual([...first.categories, ...second.categories], [
      { slug: "games", name: "Games", parent: null },
      { slug: "arcade", name: "Arcade", parent: "games" },
      ...puzzles,
      { slug: "rts", name: "RTS", parent: "games" },
      { slug: "zoo", name: "Zoo", parent: null },
      { slug: "ants", name: "Ants", parent: "zoo" },
    ]);
  });

  test("SPCAT of a top-level category adds the apps of its live sub-categories, each once", async () => {
    assert.deepEqual(await found("SPCAT games 1"), { total: 3, ids: ["tank01", "solo01", "both01"] });
  });

  test("SPCAT of a sub-category gives only its own apps", async () => {
    assert.deepEqual(await found("SPCAT rts 1"), { total: 2, ids: ["solo01", "both01"] });
    assert.deepEqual(await found("SPCAT arcade 1"), { total: 1, ids: ["tank01"] });
    assert.deepEqual(await found("SPCAT bare 1"), { total: 0, ids: [] });
  });
});
