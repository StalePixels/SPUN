import { alias, MySqlDialect } from "drizzle-orm/mysql-core";
import { describe, expect, it, vi } from "vitest";
import { releases } from "@/db/schema";
import { isPublic } from "./catalogue";
import { isOut } from "./released";

vi.mock("server-only", () => ({}));
vi.stubEnv("DATABASE_URL", "mysql://nobody@127.0.0.1/none");

const text = (condition: ReturnType<typeof isOut>) => new MySqlDialect().sqlToQuery(condition!);

describe("isOut", () => {
  it("needs a release that is not deleted and has a date that has come, by the database's UTC clock", () => {
    expect(text(isOut(releases))).toMatchObject({
      sql: "(`releases`.`deleted_at` is null and `releases`.`release_date` <= utc_timestamp())",
      params: [],
    });
  });

  it("names the alias of the table it is given", () => {
    expect(text(isOut(alias(releases, "live"))).sql).toBe(
      "(`live`.`deleted_at` is null and `live`.`release_date` <= utc_timestamp())",
    );
  });
});

describe("isPublic", () => {
  it("needs a release that is out", () => {
    expect(text(isPublic()).sql).toContain("`live`.`deleted_at` is null and `live`.`release_date` <= utc_timestamp()");
  });
});

describe("the release date column", () => {
  it("keeps the UTC time in both directions, in any time zone", () => {
    const zone = process.env.TZ;
    try {
      for (const tz of ["UTC", "Pacific/Auckland", "America/Los_Angeles"]) {
        process.env.TZ = tz;
        expect(releases.releaseDate.mapToDriverValue(new Date("2026-07-01T23:30:15Z"))).toMatch(/^2026-07-01 23:30:15(\.000)?$/);
        expect(releases.releaseDate.mapFromDriverValue("1965-07-01 23:30:15")).toEqual(new Date("1965-07-01T23:30:15Z"));
      }
    } finally {
      if (zone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = zone;
      }
    }
  });
});
