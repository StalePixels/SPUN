import { createHmac } from "node:crypto";
import { once } from "node:events";
import * as http from "node:http";
import type * as net from "node:net";

export const CLIENT_ID = "spun-test";
export const CLIENT_SECRET = "stand-in-secret";
export const KEY_ID = "0011223344556677";
export const KEY = Buffer.from("00112233445566778899aabbccddeeff", "hex");

export const sign = (nonce: string, key = KEY): string =>
  createHmac("sha256", key).update(`NBNID1 ${CLIENT_ID} ${nonce}`).digest("hex");

export interface StandIn {
  url: string;
  requests: { authorization: string | undefined; body: Record<string, string> }[];
  // The account of KEY_ID, or the answer to give in place of the check; "hang" never answers.
  sub: string;
  answer: { status: number; body: string } | "hang" | null;
  close(): void;
}

// NBN:ID's POST /token/nbnid, as its nbnid plugin documents it, with one paired key.
export async function startNbnid(): Promise<StandIn> {
  const server = http.createServer((req, res) => {
    let text = "";
    req.on("data", (chunk) => (text += chunk));
    req.on("end", () => {
      const body = JSON.parse(text) as Record<string, string>;
      const authorization = req.headers.authorization;
      standIn.requests.push({ authorization, body });
      const reply = (status: number, answer: string): void => {
        res.writeHead(status, { "content-type": "application/json" }).end(answer);
      };
      if (standIn.answer === "hang") return;
      if (standIn.answer) return reply(standIn.answer.status, standIn.answer.body);
      const basic = `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`;
      if (authorization !== basic) return reply(401, '{"error":"invalid_client"}');
      if (body.id !== KEY_ID || body.mac !== sign(body.nonce)) return reply(403, '{"error":"invalid_key"}');
      reply(200, JSON.stringify({ sub: standIn.sub }));
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const standIn: StandIn = {
    url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}/token/nbnid`,
    requests: [],
    sub: "sub-1",
    answer: null,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
  return standIn;
}
