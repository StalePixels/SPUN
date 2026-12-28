import { createHmac } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { Socket } from "node:net";

// A stand-in for NBN:ID's check, POST /token/nbnid, and a Next that logs in to the e2e SPUNServer
// with its key. NBNID_* in src/server/.env.e2e name this address and these credentials.
const PORT = Number(process.env.E2E_NBNID_PORT ?? 48131);
const CLIENT_ID = "spun-e2e";
const CLIENT_SECRET = "stand-in-secret";
const KEY_ID = "0011223344556677";
const KEY = Buffer.from("00112233445566778899aabbccddeeff", "hex");

const sign = (nonce: string, key: Buffer) =>
  createHmac("sha256", key).update(`NBNID1 ${CLIENT_ID} ${nonce}`).digest("hex");

// Every good signature belongs to the account sub.
export async function startNbnid(): Promise<{ sub: string; close: () => Promise<void> }> {
  const basic = `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`;
  const server = createServer((req, res) => {
    let text = "";
    req.on("data", (chunk) => (text += chunk));
    req.on("end", () => {
      const { id, nonce, mac } = JSON.parse(text) as Record<string, string>;
      const [status, answer] =
        req.headers.authorization !== basic
          ? [401, { error: "invalid_client" }]
          : id === KEY_ID && mac === sign(nonce, KEY)
            ? [200, { sub: standIn.sub }]
            : [403, { error: "invalid_key" }];
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(answer));
    });
  });
  server.listen(PORT);
  await once(server, "listening");
  const standIn = {
    sub: "",
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
  return standIn;
}

export type NextReply = { error: string | null; nonce: string; removed: string[]; missing: string[] };

// One connection to the e2e SPUNServer. The tag numbers are in src/server/src/codec.ts.
export class Next {
  private readonly socket = new Socket();
  private data = Buffer.alloc(0);

  static async connect(): Promise<Next> {
    const next = new Next();
    next.socket.on("data", (chunk) => (next.data = Buffer.concat([next.data, chunk])));
    next.socket.setTimeout(10_000, () => next.socket.destroy(new Error("Timeout on SPUNServer")));
    next.socket.connect(Number(process.env.E2E_SPUN_PORT ?? 48129), process.env.E2E_SPUN_HOST ?? "127.0.0.1");
    await once(next.socket, "connect");
    return next;
  }

  async send(command: string): Promise<NextReply> {
    this.socket.write(`${command}\n`);
    let size = this.replySize();
    while (size === null) {
      await once(this.socket, "data");
      size = this.replySize();
    }
    const raw = this.data.subarray(0, size);
    this.data = this.data.subarray(size);
    const reply: NextReply = { error: null, nonce: "", removed: [], missing: [] };
    if (raw[0] !== 2) return { ...reply, error: raw.toString("latin1").trim() };
    for (let at = 4; at < raw.length - 1; at += 2 + raw[at + 1]) {
      const value = raw.subarray(at + 2, at + 2 + raw[at + 1]).toString("latin1");
      if (raw[at] === 0x24) reply.nonce = value;
      if (raw[at] === 0x25) reply.removed.push(value);
      if (raw[at] === 0x26) reply.missing.push(value);
    }
    return reply;
  }

  // The answer to SPSIGN. With wrongKey, the signature is not the paired key's.
  async logIn(wrongKey = false): Promise<NextReply> {
    const { nonce } = await this.send(`SPAUTH ${KEY_ID}`);
    return this.send(`SPSIGN ${sign(nonce, wrongKey ? Buffer.alloc(16) : KEY)}`);
  }

  close(): void {
    this.socket.destroy();
  }

  private replySize(): number | null {
    if (this.data.length === 0) return null;
    if (this.data[0] !== 2) return this.data.includes(10) ? this.data.indexOf(10) + 1 : null;
    const size = this.data.length < 4 ? Infinity : 5 + this.data.readUInt16LE(2);
    return this.data.length >= size ? size : null;
  }
}
