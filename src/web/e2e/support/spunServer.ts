import { Socket } from "node:net";

// A minimal SPUNServer client for the category and dependency commands: sends one command
// line and decodes the reply block (NBN reply, SPUN format 1). The tag
// numbers are in src/server/src/codec.ts. The e2e server listens on 48129.
const HOST = process.env.E2E_SPUN_HOST ?? "127.0.0.1";
const PORT = Number(process.env.E2E_SPUN_PORT ?? 48129);

const LONG_TAG = 0x80;
const Tag = {
  total: 0x01,
  page: 0x02,
  pages: 0x03,
  app: 0x10,
  appId: 0x11,
  serial: 0x14,
  date: 0x17,
  category: 0x19,
  categoryEntry: 0x20,
  slug: 0x21,
  dependsCount: 0x22,
  minCore: 0x23,
  parent: 0x27,
  previous: 0x28,
  next: 0x29,
  motd: 0x83,
  vars: 0x84,
};

type Field = { tag: number; value: Buffer };

function fields(bytes: Buffer): Field[] {
  const out: Field[] = [];
  let at = 0;
  while (at < bytes.length) {
    const tag = bytes[at];
    const head = tag >= LONG_TAG ? 3 : 2;
    const length = tag >= LONG_TAG ? bytes[at + 1] | (bytes[at + 2] << 8) : bytes[at + 1];
    out.push({ tag, value: bytes.subarray(at + head, at + head + length) });
    at += head + length;
  }
  return out;
}

const number = (value: Buffer) => value.readUIntLE(0, Math.min(value.length, 4));

// The raw bytes the server sends until it closes the connection.
async function exchange(command: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = new Socket();
    socket.setTimeout(10_000, () => socket.destroy(new Error(`Timeout on ${command}`)));
    socket.on("data", (chunk) => {
      chunks.push(chunk);
      const all = Buffer.concat(chunks);
      if (all[0] === 2 && all.length >= 4 && all.length >= 5 + (all[2] | (all[3] << 8))) socket.end();
      if (all[0] !== 2 && all.includes(10)) socket.end();
    });
    socket.on("error", reject);
    socket.on("close", () => resolve(Buffer.concat(chunks)));
    socket.connect(PORT, HOST, () => socket.write(`${command}\n`));
  });
}

// Opens connections and keeps them; gives how many the server left open.
export async function openConnections(count: number): Promise<number> {
  const sockets = await Promise.all(
    Array.from(
      { length: count },
      () =>
        new Promise<Socket>((resolve, reject) => {
          const socket = new Socket();
          socket.on("error", () => {});
          socket.once("error", reject);
          socket.connect(PORT, HOST, () => resolve(socket));
          socket.resume();
        }),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const open = sockets.filter((socket) => !socket.destroyed && !socket.readableEnded).length;
  for (const socket of sockets) socket.destroy();
  return open;
}

// False when the server closes the connection without an answer.
export async function spunAnswers(): Promise<boolean> {
  return exchange("SPLIST").then(
    (bytes) => bytes.length > 0,
    () => false,
  );
}

export type Counts = { total: number; page: number; pages: number };
export type SpunReply =
  | ({
      error: null;
      categories: { slug: string; name: string; parent: string | null }[];
      apps: string[];
      ids: string[];
      dependsCount: number | null;
      minCore: number | null;
    } & Counts)
  | { error: string };

export async function spun(command: string): Promise<SpunReply> {
  const raw = await exchange(command);
  if (raw[0] !== 2) return { error: raw.toString("latin1").trim() };
  const size = raw[2] | (raw[3] << 8);
  const top = fields(raw.subarray(4, 4 + size));
  const counts: Counts = { total: 0, page: 0, pages: 0 };
  const categories: { slug: string; name: string; parent: string | null }[] = [];
  const apps: string[] = [];
  const ids: string[] = [];
  let dependsCount: number | null = null;
  let minCore: number | null = null;
  for (const { tag, value } of top) {
    if (tag === Tag.appId) ids.push(value.toString("latin1"));
    if (tag === Tag.dependsCount) dependsCount = number(value);
    if (tag === Tag.minCore) minCore = number(value);
    if (tag === Tag.total) counts.total = number(value);
    if (tag === Tag.page) counts.page = number(value);
    if (tag === Tag.pages) counts.pages = number(value);
    if (tag === Tag.categoryEntry) {
      const entry = fields(value);
      const get = (t: number) => entry.find((f) => f.tag === t)?.value.toString("latin1") ?? "";
      categories.push({ slug: get(Tag.slug), name: get(Tag.category), parent: get(Tag.parent) || null });
    }
    if (tag === Tag.app) apps.push(fields(value).find((f) => f.tag === Tag.appId)?.value.toString("latin1") ?? "");
  }
  return { error: null, ...counts, categories, apps, ids, dependsCount, minCore };
}

// The fields of a reply by tag, or the error line.
async function reply(command: string): Promise<Map<number, Buffer> | string> {
  const raw = await exchange(command);
  if (raw[0] !== 2) return raw.toString("latin1").trim();
  return new Map(fields(raw.subarray(4, 4 + raw.readUInt16LE(2))).map(({ tag, value }) => [tag, value]));
}

export async function spunVars(): Promise<string> {
  const got = await reply("SPVARS");
  if (typeof got === "string") throw new Error(`Server said ${got}`);
  return got.get(Tag.vars)?.toString("latin1") ?? "";
}

// text has one character for each byte, not converted to Unicode.
export type SpunMotd = { serial: number; date: string; previous: number | null; next: number | null; text: string };

export async function spunMotd(serial?: number): Promise<SpunMotd | string> {
  const got = await reply(serial === undefined ? "SPMOTD" : `SPMOTD ${serial}`);
  if (typeof got === "string") return got;
  const optional = (tag: number) => {
    const value = got.get(tag);
    return value ? number(value) : null;
  };
  return {
    serial: optional(Tag.serial) ?? 0,
    date: got.get(Tag.date)?.toString("latin1") ?? "",
    previous: optional(Tag.previous),
    next: optional(Tag.next),
    text: got.get(Tag.motd)?.toString("latin1") ?? "",
  };
}

const HEADER = 11;

// Downloads a file as .spun does, with a "!" for the header and for each block; true when it arrived whole.
// The "!" after the last block is what SPUNServer counts as a download.
export async function spunGet(file: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    let data = Buffer.alloc(0);
    let started = false;
    let whole = 0;
    let blocks: number[] = [];
    const socket = new Socket();
    socket.setTimeout(10_000, () => socket.destroy(new Error(`Timeout on GET ${file}`)));
    socket.on("data", (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (!started) {
        if (data[0] !== 2) return void (data.includes(10) && socket.end());
        const nameEnd = data.indexOf(0, HEADER);
        if (data.length < HEADER || nameEnd === -1) return;
        const [size, count, last] = [data.readUInt32LE(1), data.readUInt32LE(5), data.readUInt16LE(9)];
        const block = count === 0 ? 0 : (size - last) / count;
        blocks = [...Array<number>(count).fill(block), last];
        data = data.subarray(nameEnd + 1);
        started = true;
        socket.write("!\r\n");
      }
      while (whole < blocks.length && data.length >= blocks[whole] + 1) {
        data = data.subarray(blocks[whole] + 1);
        whole++;
        socket.write("!\r\n");
        if (whole === blocks.length) socket.end();
      }
    });
    socket.on("error", reject);
    socket.on("close", () => resolve(started && whole === blocks.length));
    socket.connect(PORT, HOST, () => socket.write(`GET ${file}\n`));
  });
}
