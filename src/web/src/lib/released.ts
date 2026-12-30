import "server-only";
import { and, isNull, lte, sql, type SQL } from "drizzle-orm";
import type { AnyMySqlColumn } from "drizzle-orm/mysql-core";
import { releases } from "@/db/schema";
import { db } from "./db";

// A datetime column keeps UTC. now() would be in the session's time zone.
export const utcNow = sql`utc_timestamp()`;

// The rule SPUNServer uses (isOut in src/server/src/mysqlCatalogue.ts): not deleted, and its
// release date has come. The owner's and the admin's pages show the other releases too.
export function isOut(release: { deletedAt: AnyMySqlColumn; releaseDate: AnyMySqlColumn }): SQL | undefined {
  return and(isNull(release.deletedAt), lte(release.releaseDate, utcNow));
}

// For the mark on a release that is not out yet, by the same clock as the rule.
export async function databaseUtcNow(): Promise<Date> {
  const [row] = await db()
    .select({ now: sql`${utcNow}`.mapWith(releases.releaseDate) })
    .from(sql`dual`);
  return row.now;
}
