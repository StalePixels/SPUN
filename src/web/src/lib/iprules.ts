import "server-only";
import { lt, sql } from "drizzle-orm";
import { ipRefusals, ipRules } from "@/db/schema";
import { RuleCache, type AddressLimit } from "./addresses";
import type { AddressDeps } from "./apigate";
import { db } from "./db";
import { errorCode } from "./dberrors";
import { actionFor, addressText, parseRules, type NetworkRule } from "./networks";
import { REFUSAL_DAYS, RefusalLog, type Refusal } from "./refusallog";

// The message of a database error has the values of the query, which must not reach the log.
export function withoutValues(err: unknown): Error {
  return new Error(`IP query failed: ${errorCode(err)}`);
}

function failed(what: string): (err: unknown) => void {
  return (err) => console.error(`${what}: ${errorCode(err)}`);
}

export async function readRules(): Promise<NetworkRule[]> {
  return parseRules(await db().select({ network: ipRules.network, action: ipRules.action }).from(ipRules));
}

export const oldRefusal = lt(ipRefusals.lastAt, sql`now() - interval ${sql.raw(String(REFUSAL_DAYS))} day`);

async function writeRefusals(refusals: Refusal<AddressLimit>[]): Promise<void> {
  await db()
    .insert(ipRefusals)
    .values(
      refusals.map(({ address, limit, count, firstMs, lastMs }) => ({
        address,
        limit,
        refusals: count,
        lastAt: new Date(lastMs),
        createdAt: new Date(firstMs),
      })),
    )
    .onDuplicateKeyUpdate({ set: { refusals: sql`refusals + values(refusals)`, lastAt: sql`values(last_at)` } });
  await db().delete(ipRefusals).where(oldRefusal);
}

const cache = new RuleCache(readRules, failed("IP rules not read"));
const refusals = new RefusalLog(writeRefusals, failed("IP refusals not written"));

export async function isDenied(ip: string): Promise<boolean> {
  return actionFor(await cache.rules(), ip) === "deny";
}

export const addressDeps: AddressDeps = {
  isAllowed: async (ip) => actionFor(await cache.rules(), ip) === "allow",
  refused: (ip, limit) => {
    const address = addressText(ip);
    if (address !== null) {
      refusals.add(address, limit);
    }
  },
};
