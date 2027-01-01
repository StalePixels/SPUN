import { describe, expect, it } from "vitest";
import { adminAppFilter, adminAppsHref, apiAppFilter, appsHref, NO_CATEGORY, parseAppFilter, parseOwnAppFilter } from "./appfilter";

const parse = (params: Record<string, string | string[]>) => parseAppFilter(params, ["StalePixels"], ["games"]);
const none = { q: "", owner: "", category: "", visibility: "", status: "live", page: 1 };

describe("parseAppFilter", () => {
  it("shows every live app when there are no parameters", () => {
    expect(parse({})).toEqual(none);
  });

  it("reads each parameter, and the owner in any case", () => {
    expect(
      parse({ q: " jet ", owner: "stalepixels", category: "games", visibility: "secret", status: "all", page: "3" }),
    ).toEqual({ q: "jet", owner: "StalePixels", category: "games", visibility: "secret", status: "all", page: 3 });
    expect(parse({ category: NO_CATEGORY }).category).toBe(NO_CATEGORY);
  });

  it("ignores values that are not in their lists, and repeated parameters", () => {
    expect(parse({ owner: "nobody", category: "nope", visibility: "x", status: "x", page: "0" })).toEqual(none);
    expect(parse({ q: ["a", "b"], status: ["all", "live"] })).toEqual(none);
  });
});

describe("parseOwnAppFilter", () => {
  it("reads the search, category and visibility only", () => {
    expect(
      parseOwnAppFilter({ q: "jet", category: "games", visibility: "secret", owner: "x", status: "deleted" }, ["games"]),
    ).toEqual({ q: "jet", category: "games", visibility: "secret" });
  });
});

describe("apiAppFilter", () => {
  const categories = [{ id: 7, slug: "games" }];

  it("takes a category by its id, not its slug", () => {
    expect(apiAppFilter({ category: "7" }, categories).category).toBe("games");
    expect(apiAppFilter({ category: NO_CATEGORY }, categories).category).toBe(NO_CATEGORY);
    expect(apiAppFilter({ category: "games" }, categories).category).toBe("");
    expect(apiAppFilter({}, categories)).toEqual({ q: "", category: "", visibility: "" });
  });
});

describe("adminAppFilter", () => {
  it("takes a category by its id, and the owner, status and page too", () => {
    const filter = (params: Record<string, string>) => adminAppFilter(params, ["StalePixels"], [{ id: 7, slug: "games" }]);
    expect(filter({ category: "7", owner: "stalepixels", status: "deleted", page: "2" })).toEqual({
      ...none,
      category: "games",
      owner: "StalePixels",
      status: "deleted",
      page: 2,
    });
    expect(filter({ category: "games" })).toEqual(none);
  });
});

describe("appsHref", () => {
  it("puts the filters on the publisher's list", () => {
    expect(appsHref("/publish", {})).toBe("/publish");
    expect(appsHref("/publish", { q: "jet", visibility: "secret" })).toBe("/publish?q=jet&visibility=secret");
  });
});

describe("adminAppsHref", () => {
  it("leaves out empty filters, the live status and page 1", () => {
    expect(adminAppsHref({})).toBe("/admin/apps");
    expect(adminAppsHref({ q: "", owner: "", status: "live" })).toBe("/admin/apps");
  });

  it("keeps the filters on every page", () => {
    expect(adminAppsHref({ q: "a&b", owner: "StalePixels", status: "deleted" }, 2)).toBe(
      "/admin/apps?q=a%26b&owner=StalePixels&status=deleted&page=2",
    );
  });
});
