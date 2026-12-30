import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CATEGORY_PAGE_SIZE,
  DEPENDS_MAX,
  FIND_PAGE_SIZE,
  INFO_CATEGORIES_MAX,
  INFO_PAGE_SIZE,
  LIST_PAGE_SIZE,
  SYNC_PAGE_SIZE,
  type AppId,
  type Changelog,
} from "../src/catalogue.js";
import {
  decodeCategories,
  decodeChangelog,
  decodeDepends,
  decodeFind,
  decodeInfo,
  decodeNonce,
  decodeSync,
  encodeCategories,
  encodeChangelog,
  encodeDepends,
  encodeDone,
  encodeError,
  encodeFind,
  encodeInfo,
  encodeNonce,
  encodeSync,
  MAX_BLOCK_SIZE,
  type FindPage,
  type InfoPage,
} from "../src/codec.js";
import { ascii, counts, field, le, reply } from "./golden.js";
import { settings } from "./settings.js";

const bytes = (value: string): Uint8Array => Uint8Array.from(Buffer.from(value, "hex"));
const toHex = (value: Uint8Array): string => Buffer.from(value).toString("hex");
const user = settings.publisher;

const FIND_PAGE: FindPage = {
  total: 2,
  page: 1,
  pages: 1,
  apps: [
    {
      id: "tst001" as AppId,
      username: user,
      title: "Test App",
      latest: { serial: 1, version: "test-upload-01", date: "2026-09-25" },
      downloads: 0x01020304,
    },
    {
      id: "tst002" as AppId,
      username: user,
      title: "3",
      latest: { serial: 2, version: "1.1", date: "2026-09-26" },
      downloads: 0,
    },
  ],
};

const appEntry = (
  id: string,
  title: string,
  serial: number,
  version: string,
  downloads: number,
  date: string,
): string =>
  field(
    0x10,
    field(0x11, ascii(id)) +
      field(0x12, ascii(user)) +
      field(0x13, ascii(title)) +
      field(0x14, le(serial, 2)) +
      field(0x15, ascii(version)) +
      field(0x16, le(downloads, 4)) +
      field(0x17, ascii(date)),
  );

const FIND_HEX = reply(
  counts(2, 1, 1) +
    appEntry("tst001", "Test App", 1, "test-upload-01", 0x01020304, "2026-09-25") +
    appEntry("tst002", "3", 2, "1.1", 0, "2026-09-26"),
);

const INFO_PAGE: InfoPage = {
  app: {
    id: "tst001" as AppId,
    username: user,
    title: "Test App",
    description: "A test app",
    tags: "",
    downloads: 7,
    categories: ["Games", "Tools"],
    screenshots: [
      { slot: 1, width: 256, thumbCrc: 0x89abcdef, nxiCrc: 0x01020304 },
      { slot: 3, width: 320, thumbCrc: 0xfedcba98, nxiCrc: 0x0a0b0c0d },
    ],
    installDir: null,
    dependsCount: 0,
    minCore: null,
  },
  total: 2,
  page: 1,
  pages: 1,
  releases: [
    { serial: 2, version: "1.1", date: "2026-09-26" },
    { serial: 1, version: "1.0", date: "2020-05-17" },
  ],
};

const INFO_BODY =
  counts(2, 1, 1) +
  field(0x11, ascii("tst001")) +
  field(0x12, ascii(user)) +
  field(0x13, ascii("Test App")) +
  field(0x80, ascii("A test app")) +
  field(0x16, le(7, 4)) +
  field(0x19, ascii("Games")) +
  field(0x19, ascii("Tools")) +
  field(0x1a, field(0x1b, "01") + field(0x1c, le(256, 2)) + field(0x1e, le(0x89abcdef, 4)) + field(0x1f, le(0x01020304, 4))) +
  field(0x1a, field(0x1b, "03") + field(0x1c, le(320, 2)) + field(0x1e, le(0xfedcba98, 4)) + field(0x1f, le(0x0a0b0c0d, 4))) +
  field(0x18, field(0x14, le(2, 2)) + field(0x15, ascii("1.1")) + field(0x17, ascii("2026-09-26"))) +
  field(0x18, field(0x14, le(1, 2)) + field(0x15, ascii("1.0")) + field(0x17, ascii("2020-05-17")));

const INFO_HEX = reply(INFO_BODY);

const CHANGELOG: Changelog = { serial: 3, version: "1.2", date: "2026-10-01", changelog: "Fixed\nthings" };

const CHANGELOG_HEX = reply(
  field(0x14, le(3, 2)) +
    field(0x15, ascii("1.2")) +
    field(0x17, ascii("2026-10-01")) +
    field(0x81, ascii("Fixed\nthings")),
);

test("SPFIND encodes to the agreed bytes", () => {
  assert.equal(toHex(encodeFind(FIND_PAGE)), FIND_HEX);
});

test("SPFIND decodes the agreed bytes", () => {
  assert.deepEqual(decodeFind(bytes(FIND_HEX)), FIND_PAGE);
});

test("every reply sends the day of a date with a time, and not the time", () => {
  const timed = (date: string) => `${date} 23:59:58`;
  const apps = FIND_PAGE.apps.map((app) => ({ ...app, latest: { ...app.latest, date: timed(app.latest.date) } }));
  assert.equal(toHex(encodeFind({ ...FIND_PAGE, apps })), FIND_HEX);
  const releases = INFO_PAGE.releases.map((release) => ({ ...release, date: timed(release.date) }));
  assert.equal(toHex(encodeInfo({ ...INFO_PAGE, releases })), INFO_HEX);
  assert.equal(toHex(encodeChangelog({ ...CHANGELOG, date: timed(CHANGELOG.date) })), CHANGELOG_HEX);
});

test("an empty SPFIND page holds only the counts", () => {
  const empty: FindPage = { total: 0, page: 1, pages: 0, apps: [] };
  const expected = reply(counts(0, 1, 0));
  assert.equal(toHex(encodeFind(empty)), expected);
  assert.deepEqual(decodeFind(bytes(expected)), empty);
});

test("SPINFO encodes to the agreed bytes", () => {
  assert.equal(toHex(encodeInfo(INFO_PAGE)), INFO_HEX);
});

test("SPINFO decodes the agreed bytes", () => {
  assert.deepEqual(decodeInfo(bytes(INFO_HEX)), INFO_PAGE);
});

test("SPINFO sends the tags after the description, only when there are some", () => {
  const tagged: InfoPage = { ...INFO_PAGE, app: { ...INFO_PAGE.app, tags: "#rts #2-player" } };
  const description = field(0x80, ascii("A test app"));
  const expected = reply(INFO_BODY.replace(description, description + field(0x82, ascii("#rts #2-player"))));
  assert.equal(toHex(encodeInfo(tagged)), expected);
  assert.deepEqual(decodeInfo(bytes(expected)), tagged);
});

test("SPINFO sends the suggested install directory after the download count, only when there is one", () => {
  const suggested: InfoPage = { ...INFO_PAGE, app: { ...INFO_PAGE.app, installDir: "/apps/wifi/spun" } };
  const expected = reply(
    INFO_BODY.replace(field(0x16, le(7, 4)), field(0x16, le(7, 4)) + field(0x1d, ascii("/apps/wifi/spun"))),
  );
  assert.equal(toHex(encodeInfo(suggested)), expected);
  assert.deepEqual(decodeInfo(bytes(expected)), suggested);
});

test("SPINFO sends the dependency count after the install directory, only when it is not 0", () => {
  const meta: InfoPage = { ...INFO_PAGE, app: { ...INFO_PAGE.app, installDir: "/apps/d3", dependsCount: 5 } };
  const expected = reply(
    INFO_BODY.replace(
      field(0x16, le(7, 4)),
      field(0x16, le(7, 4)) + field(0x1d, ascii("/apps/d3")) + field(0x22, "05"),
    ),
  );
  assert.equal(toHex(encodeInfo(meta)), expected);
  assert.deepEqual(decodeInfo(bytes(expected)), meta);
});

test("SPINFO sends the minimum core after the dependency count, only when it is set", () => {
  const core: InfoPage = {
    ...INFO_PAGE,
    app: { ...INFO_PAGE.app, installDir: "/apps/d3", dependsCount: 5, minCore: 0x03010a },
  };
  const expected = reply(
    INFO_BODY.replace(
      field(0x16, le(7, 4)),
      field(0x16, le(7, 4)) + field(0x1d, ascii("/apps/d3")) + field(0x22, "05") + field(0x23, le(0x03010a, 4)),
    ),
  );
  assert.equal(toHex(encodeInfo(core)), expected);
  assert.deepEqual(decodeInfo(bytes(expected)), core);

  const zero: InfoPage = { ...INFO_PAGE, app: { ...INFO_PAGE.app, minCore: 0 } };
  assert.deepEqual(decodeInfo(encodeInfo(zero)), zero);
});

test("SPDEPS sends one app id field for each dependency, in order", () => {
  const ids = ["zzz001", "aaa002"] as AppId[];
  const expected = reply(field(0x11, ascii("zzz001")) + field(0x11, ascii("aaa002")));
  assert.equal(toHex(encodeDepends(ids)), expected);
  assert.deepEqual(decodeDepends(bytes(expected)), ids);
  assert.equal(toHex(encodeDepends([])), reply(""));
});

test("the largest SPDEPS reply fits in one block", () => {
  const page = encodeDepends(Array.from({ length: DEPENDS_MAX }, () => "zzzzzz" as AppId));
  assert.equal(page.length - 5, DEPENDS_MAX * 8);
  assert.ok(page.length - 5 <= MAX_BLOCK_SIZE);
});

test("SPAUTH sends the nonce as one field, and a done reply has no fields", () => {
  const nonce = "0123456789abcdef0123456789abcdef";
  const expected = reply(field(0x24, ascii(nonce)));
  assert.equal(toHex(encodeNonce(nonce)), expected);
  assert.equal(decodeNonce(bytes(expected)), nonce);
  assert.equal(toHex(encodeDone()), "0201000000");
});

test("SPSYNC sends the counts, the removed ids, then the missing ids", () => {
  const page = { total: 3, page: 1, pages: 1, removed: ["aaa001"] as AppId[], missing: ["zzz001", "bbb002"] as AppId[] };
  const expected = reply(
    counts(3, 1, 1) + field(0x25, ascii("aaa001")) + field(0x26, ascii("zzz001")) + field(0x26, ascii("bbb002")),
  );
  assert.equal(toHex(encodeSync(page)), expected);
  assert.deepEqual(decodeSync(bytes(expected)), page);
});

test("the largest SPSYNC page fits in one block", () => {
  const ids = Array.from({ length: SYNC_PAGE_SIZE }, () => "zzzzzz" as AppId);
  const page = encodeSync({ total: 0xffff, page: 0xffff, pages: 0xffff, removed: ids, missing: [] });
  assert.ok(page.length - 5 <= MAX_BLOCK_SIZE);
});

test("SPINFO leaves out a screenshot CRC of 0, and a missing CRC decodes as 0", () => {
  const unknown: InfoPage = {
    ...INFO_PAGE,
    app: {
      ...INFO_PAGE.app,
      screenshots: [
        { slot: 1, width: 256, thumbCrc: 0, nxiCrc: 0x01020304 },
        { slot: 3, width: 320, thumbCrc: 0xfedcba98, nxiCrc: 0 },
      ],
    },
  };
  const expected = reply(
    INFO_BODY.replace(
      field(0x1a, field(0x1b, "01") + field(0x1c, le(256, 2)) + field(0x1e, le(0x89abcdef, 4)) + field(0x1f, le(0x01020304, 4))) +
        field(0x1a, field(0x1b, "03") + field(0x1c, le(320, 2)) + field(0x1e, le(0xfedcba98, 4)) + field(0x1f, le(0x0a0b0c0d, 4))),
      field(0x1a, field(0x1b, "01") + field(0x1c, le(256, 2)) + field(0x1f, le(0x01020304, 4))) +
        field(0x1a, field(0x1b, "03") + field(0x1c, le(320, 2)) + field(0x1e, le(0xfedcba98, 4))),
    ),
  );
  assert.equal(toHex(encodeInfo(unknown)), expected);
  assert.deepEqual(decodeInfo(bytes(expected)), unknown);
});

test("SPCLOG encodes and decodes the agreed bytes", () => {
  assert.equal(toHex(encodeChangelog(CHANGELOG)), CHANGELOG_HEX);
  assert.deepEqual(decodeChangelog(bytes(CHANGELOG_HEX)), CHANGELOG);
});

test("SPCLOG of a release with no changelog has no changelog field", () => {
  const none: Changelog = { ...CHANGELOG, changelog: null };
  const expected = reply(field(0x14, le(3, 2)) + field(0x15, ascii("1.2")) + field(0x17, ascii("2026-10-01")));
  assert.equal(toHex(encodeChangelog(none)), expected);
  assert.deepEqual(decodeChangelog(bytes(expected)), none);
});

test("a client skips tags it does not know, short and long, at both levels", () => {
  const unknownShort = field(0x7e, "aabbcc");
  const unknownLong = field(0xfe, "dd".repeat(300));
  const withUnknown = reply(
    unknownLong +
      counts(2, 1, 1) +
      unknownShort +
      field(
        0x10,
        field(0x11, ascii("tst001")) +
          unknownShort +
          field(0x12, ascii(user)) +
          field(0x13, ascii("Test App")) +
          field(0xfd, "") + // a long tag with length 0
          field(0x14, le(1, 2)) +
          field(0x15, ascii("test-upload-01")) +
          field(0x16, le(0x01020304, 4)) +
          field(0x17, ascii("2026-09-25")),
      ) +
      field(0x6f, "") +
      appEntry("tst002", "3", 2, "1.1", 0, "2026-09-26"),
  );
  assert.deepEqual(decodeFind(bytes(withUnknown)), FIND_PAGE);
});

test("integers are read from the bytes sent, so a field may grow", () => {
  const wide = reply(counts(1, 1, 1) + field(0x10, field(0x11, ascii("tst001")) + field(0x16, le(5, 1))));
  assert.equal(decodeFind(bytes(wide)).apps[0].downloads, 5);
});

test("errors are ASCII text ending in _ERROR and CR LF", () => {
  assert.equal(toHex(encodeError("NoApp_ERROR")), "4e6f4170705f4552524f520d0a");
  // The client's UART_WaitOK stops on the last four bytes "OR\r\n".
  assert.equal(Buffer.from(encodeError("BadQuery_ERROR")).subarray(-4).toString(), "OR\r\n");
});

test("decode rejects a bad checksum", () => {
  const broken = bytes(FIND_HEX);
  broken[broken.length - 1] ^= 1;
  assert.throws(() => decodeFind(broken), /checksum/);
});

test("decode rejects an error text and an unknown format version", () => {
  assert.throws(() => decodeInfo(encodeError("NoApp_ERROR")), /Not an NBN reply/);
  const later = bytes(FIND_HEX);
  later[1] = 2;
  assert.throws(() => decodeFind(later), /format/);
});

// The largest values the CMS allows (src/web/src/lib/rules.ts and the column sizes).
const MAX = {
  username: 16,
  title: 32,
  version: 16,
  description: 256,
  tags: 256,
  category: 32,
  changelog: 1024,
  slots: 5,
  installDir: 64,
};

const largestApp = {
  id: "zzzzzz" as AppId,
  username: "u".repeat(MAX.username),
  title: "t".repeat(MAX.title),
  latest: { serial: 0xffff, version: "v".repeat(MAX.version), date: "2026-09-25" },
  downloads: 0xffffffff,
};

test("the largest SPFIND and SPLIST pages fit in one block", () => {
  for (const size of [FIND_PAGE_SIZE, LIST_PAGE_SIZE]) {
    const page = encodeFind({
      total: 0xffff,
      page: 0xffff,
      pages: 0xffff,
      apps: Array.from({ length: size }, () => largestApp),
    });
    // 12 bytes of counts, then 102 bytes for each entry.
    assert.equal(page.length - 5, 12 + size * 102);
    assert.ok(page.length - 5 <= MAX_BLOCK_SIZE);
  }
});

test("the largest SPINFO page fits in one block", () => {
  const page = encodeInfo({
    app: {
      id: "zzzzzz" as AppId,
      username: "u".repeat(MAX.username),
      title: "t".repeat(MAX.title),
      description: "d".repeat(MAX.description),
      tags: "#".repeat(MAX.tags),
      downloads: 0xffffffff,
      categories: Array.from({ length: INFO_CATEGORIES_MAX }, () => "c".repeat(MAX.category)),
      screenshots: Array.from({ length: MAX.slots }, (_, i) => ({
        slot: i + 1,
        width: 320,
        thumbCrc: 0xffffffff,
        nxiCrc: 0xffffffff,
      })),
      installDir: "/".repeat(MAX.installDir),
      dependsCount: DEPENDS_MAX,
      minCore: 0xffffff,
    },
    total: 0xffff,
    page: 0xffff,
    pages: 0xffff,
    releases: Array.from({ length: INFO_PAGE_SIZE }, () => ({
      serial: 0xffff,
      version: "v".repeat(MAX.version),
      date: "2026-10-01",
    })),
  });
  // counts 12, app id 8, username 18, title 34, description 259, tags 259, downloads 6, install directory 66,
  // dependency count 3, minimum core 6, categories 34 each, screenshots 21 each, releases 36 each.
  const body = 12 + 8 + 18 + 34 + 259 + 259 + 6 + 66 + 3 + 6 + INFO_CATEGORIES_MAX * 34 + MAX.slots * 21 + INFO_PAGE_SIZE * 36;
  assert.equal(body, 3624);
  assert.equal(page.length - 5, body);
  assert.ok(body <= MAX_BLOCK_SIZE);
});

test("the largest SPCLOG reply fits in one block", () => {
  const page = encodeChangelog({
    serial: 0xffff,
    version: "v".repeat(MAX.version),
    date: "2026-10-01",
    changelog: "c".repeat(MAX.changelog),
  });
  assert.equal(page.length - 5, 4 + 18 + 12 + 3 + MAX.changelog);
  assert.ok(page.length - 5 <= MAX_BLOCK_SIZE);
});

test("the largest SPCATS page fits in one block", () => {
  const page = encodeCategories({
    total: 0xffff,
    page: 0xffff,
    pages: 0xffff,
    categories: Array.from({ length: CATEGORY_PAGE_SIZE }, () => ({
      slug: "s".repeat(16),
      name: "n".repeat(MAX.category),
      parent: "p".repeat(16),
    })),
  });
  // 12 bytes of counts, then a group of 2 + 18 + 34 + 18 bytes for each entry.
  assert.equal(page.length - 5, 12 + CATEGORY_PAGE_SIZE * 72);
  assert.ok(page.length - 5 <= MAX_BLOCK_SIZE);
});

test("an SPCATS page has the agreed bytes and decodes back", () => {
  const categories = [
    { slug: "games", name: "Games", parent: null },
    { slug: "rts", name: "RTS", parent: "games" },
    { slug: "tools", name: "Tools", parent: null },
  ];
  const entry = (slug: string, name: string, parent = ""): string =>
    field(0x20, field(0x21, ascii(slug)) + field(0x19, ascii(name)) + parent);
  const golden = reply(
    counts(3, 1, 1) +
      entry("games", "Games") +
      entry("rts", "RTS", field(0x27, ascii("games"))) +
      entry("tools", "Tools"),
  );
  const page = encodeCategories({ total: 3, page: 1, pages: 1, categories });
  assert.equal(toHex(page), golden);
  assert.deepEqual(decodeCategories(page), { total: 3, page: 1, pages: 1, categories });
});
