import assert from "node:assert/strict";
import type * as net from "node:net";
import { tmpdir } from "node:os";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Motd } from "../src/catalogue.js";
import { clientBytes, clientText } from "../src/charset.js";
import { decodeMotd, decodeVars, encodeMotd, encodeVars, MAX_BLOCK_SIZE } from "../src/codec.js";
import { fakeCatalogue, type MotdRow, type Tables } from "./fakeCatalogue.js";
import { ascii, field, le, reply } from "./golden.js";
import { SpoofClient, startSpunServer } from "./harness.js";

const toHex = (value: Uint8Array): string => Buffer.from(value).toString("hex");

describe("characters", () => {
  test("ASCII keeps its code, except ^ and the backquote", () => {
    for (let code = 0x20; code < 0x7f; code++) {
      const expected = code === 0x5e || code === 0x60 ? 0x3f : code;
      assert.deepEqual([...clientBytes(String.fromCharCode(code))], [expected]);
    }
    assert.deepEqual([...clientBytes("a\nb")], [0x61, 0x0a, 0x62]);
  });

  test("the ROM font's and the accented characters go to their bytes", () => {
    assert.equal(toHex(clientBytes("↑£©Çüé½¼¡«»")), "5e607f808182abacadaeaf");
  });

  test("the box characters are in the order of CP437", () => {
    const cp437 = "░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀";
    assert.deepEqual([...clientBytes(cp437)], Array.from({ length: 48 }, (_, i) => 0xb0 + i));
    assert.equal(clientText(clientBytes(cp437)), cp437);
  });

  test("any other character is one question mark", () => {
    assert.equal(clientText(clientBytes("à\t\r€😀\x7f\x80°")), "????????");
  });
});

const MOTD: Motd = { serial: 0x0102, date: "2026-12-30", previous: 5, next: 0x0203, text: "£1\n│" };

describe("codec", () => {
  test("SPVARS encodes to the agreed bytes", () => {
    assert.equal(toHex(encodeVars({ MOTD: "7" })), reply(field(0x84, ascii("MOTD=7\n"))));
    assert.equal(toHex(encodeVars({})), reply(field(0x84, "")));
    assert.deepEqual(decodeVars(encodeVars({ MOTD: "7", A_1: "x=y" })), { MOTD: "7", A_1: "x=y" });
  });

  test("SPMOTD encodes to the agreed bytes", () => {
    const start = field(0x14, le(0x0102, 2)) + field(0x17, ascii("2026-12-30"));
    const bytes = encodeMotd(MOTD);
    assert.equal(toHex(bytes), reply(start + field(0x28, le(5, 2)) + field(0x29, le(0x0203, 2)) + field(0x83, "60310ab3")));
    assert.deepEqual(decodeMotd(bytes), MOTD);
    const only = { ...MOTD, previous: null, next: null };
    assert.equal(toHex(encodeMotd(only)), reply(start + field(0x83, "60310ab3")));
    assert.deepEqual(decodeMotd(encodeMotd(only)), only);
  });

  test("the largest SPMOTD reply fits in one block", () => {
    const largest = { serial: 0xfffe, date: "2026-12-30", previous: 0xfffd, next: 0xffff, text: "█".repeat(4000) };
    const bytes = encodeMotd(largest);
    assert.ok(bytes.length - 5 <= MAX_BLOCK_SIZE);
    assert.deepEqual(decodeMotd(bytes), largest);
  });
});

describe("SPVARS and SPMOTD, with no login", () => {
  const row = (serial: number | null, published = true): MotdRow => ({
    serial,
    text: `Message ${serial}`,
    published,
    publishedAt: serial === null ? null : `2026-12-0${serial}`,
  });
  const tables: Tables = { users: [], apps: [], releases: [] };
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

  beforeEach(() => {
    tables.motds = [row(4, false), row(null, false), row(3), row(1), row(2, false)];
  });

  const vars = (): Promise<Record<string, string>> => {
    client.send("SPVARS\n");
    return client.reply(decodeVars);
  };
  const motd = (command: string): Promise<Motd> => {
    client.send(`${command}\n`);
    return client.reply(decodeMotd);
  };
  const refused = async (command: string, error: string): Promise<void> => {
    client.send(`${command}\n`);
    assert.equal((await client.read(error.length + 2)).toString("latin1"), `${error}\r\n`);
  };

  test("the latest public message, and the way back over one that is not public", async () => {
    assert.deepEqual(await vars(), { MOTD: "3" });
    const latest = { serial: 3, date: "2026-12-03", previous: 1, next: null, text: "Message 3" };
    assert.deepEqual(await motd("SPMOTD"), latest);
    assert.deepEqual(await motd("SPMOTD 3"), latest);
    assert.deepEqual(await motd("SPMOTD 1"), { serial: 1, date: "2026-12-01", previous: null, next: 3, text: "Message 1" });
  });

  test("a serial that is not public gives No MOTD, a malformed one BadQuery_ERROR", async () => {
    for (const serial of [2, 4, 65535]) {
      await refused(`SPMOTD ${serial}`, "No MOTD");
    }
    for (const serial of ["0", "x", "-1", "65536"]) {
      await refused(`SPMOTD ${serial}`, "BadQuery_ERROR");
    }
    assert.deepEqual(await vars(), { MOTD: "3" });
  });

  test("with no public message SPVARS has no MOTD line and SPMOTD gives No MOTD", async () => {
    tables.motds = [row(1, false), row(null, false)];
    assert.deepEqual(await vars(), {});
    await refused("SPMOTD", "No MOTD");
    await refused("SPMOTD x", "BadQuery_ERROR");
  });
});
