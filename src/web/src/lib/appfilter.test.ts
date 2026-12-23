import { describe, expect, it } from "vitest";
import { adminAppsHref, NO_CATEGORY, parseAppFilter } from "./appfilter";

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
