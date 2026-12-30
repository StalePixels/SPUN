import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkDepends,
  checkVisibility,
  dependsFromText,
  DEPENDS_MAX,
  appLimitFor,
  catalogueHref,
  parseWithout,
  searchOf,
  invalidCharacters,
  canCreateApp,
  categoryLabel,
  categoryTree,
  checkCategoryParent,
  checkTags,
  gmtOffset,
  hasLiveSubcategories,
  searchTerms,
  TAGS_MAX,
  CHANGELOG_MAX,
  categoriesToLink,
  checkCategoryChoice,
  checkCategoryName,
  checkCategorySlug,
  checkAlias,
  checkArticle,
  canChangeTerms,
  checkChangelog,
  checkTermsText,
  currentTermsOf,
  isLiveTerms,
  mustAcceptTerms,
  termsState,
  TERMS_MAX,
  checkInstallDir,
  checkCategoryInstallDir,
  checkRequiredInstallDir,
  parseSpecificity,
  suggestInstallDir,
  withParentInstallDirs,
  checkPublishAt,
  checkReleaseDate,
  checkReleaseText,
  parseLimit,
  parseUploadLimit,
  uploadLimitBytes,
  releaseBodyMax,
  megabytesText,
  MAX_UPLOAD_BYTES,
  checkDescription,
  DESCRIPTION_MAX,
  lineFeeds,
  checkKeyName,
  checkTitle,
  checkUsernameInput,
  checkVersion,
  checkVersionUnused,
  formatDay,
  isoTime,
  releaseTimes,
  isValidSlug,
  parseFeatureId,
  parsePage,
  parseQuery,
  parseSerial,
  releaseFileName,
  RESERVED_PATHS,
  usernameKey,
  MOTD_COLUMNS,
  wrapText,
} from "./rules";

describe("slug rules", () => {
  it("accepts the URL-safe base64 alphabet", () => {
    expect(isValidSlug("Az09-_xY")).toBe(true);
    expect(checkUsernameInput("Az09-_xY")).toBeNull();
  });

  it("rejects other characters", () => {
    for (const bad of ["darran.r", "darran r", "darran/r", "darran+r", "dárranrs"]) {
      expect(isValidSlug(bad)).toBe(false);
      expect(checkUsernameInput(bad)).not.toBeNull();
    }
  });

  it("requires 8 to 16 characters in the UI", () => {
    expect(checkUsernameInput("abcdefg")?.code).toBe("username.length");
    expect(checkUsernameInput("abcdefgh")).toBeNull();
    expect(checkUsernameInput("abcdefghijklmnop")).toBeNull();
    expect(checkUsernameInput("abcdefghijklmnopq")).not.toBeNull();
  });

  it("allows short names outside the UI, up to 16 characters everywhere", () => {
    expect(isValidSlug("D")).toBe(true);
    expect(isValidSlug("abcdefghijklmnop")).toBe(true);
    expect(isValidSlug("abcdefghijklmnopq")).toBe(false);
    expect(isValidSlug("")).toBe(false);
  });

  it("ignores case for uniqueness", () => {
    expect(usernameKey("Darran")).toBe(usernameKey("darran"));
    expect(usernameKey("Darran")).not.toBe(usernameKey("Darran2"));
  });
});

describe("file name from serial", () => {
  it("gives 4 lowercase hex digits", () => {
    expect(releaseFileName("k3x9qa", 1)).toBe("k3x9qa-0001.zip");
    expect(releaseFileName("k3x9qa", 0xabc)).toBe("k3x9qa-0abc.zip");
    expect(releaseFileName("k3x9qa", 65535)).toBe("k3x9qa-ffff.zip");
  });

  it("rejects serials outside 1 to 65535", () => {
    expect(() => releaseFileName("k3x9qa", 0)).toThrow(RangeError);
    expect(() => releaseFileName("k3x9qa", 65536)).toThrow(RangeError);
  });
});

describe("release date", () => {
  it("is now when it is empty", () => {
    expect(checkReleaseDate("")).toEqual({ ok: true, releasedAt: null });
  });

  it("takes a day as its 00:00 UTC, and a UTC time to the second, in the past and the future", () => {
    for (const [input, iso] of [
      ["2026-09-26", "2026-09-26T00:00:00.000Z"],
      ["1965-01-01", "1965-01-01T00:00:00.000Z"],
      ["2999-12-31", "2999-12-31T00:00:00.000Z"],
      ["2024-02-29", "2024-02-29T00:00:00.000Z"],
      ["2026-09-26T18:30:15Z", "2026-09-26T18:30:15.000Z"],
      ["2999-01-01T23:59:59Z", "2999-01-01T23:59:59.000Z"],
    ]) {
      expect(checkReleaseDate(input), input).toEqual({ ok: true, releasedAt: new Date(iso) });
    }
  });

  it("rejects a date or time that does not exist, and every other form", () => {
    for (const input of [
      "2026-02-30",
      "2026-13-01",
      "2026-02-30T10:00:00Z",
      "2026-09-26T24:00:00Z",
      "2026-09-26T10:60:00Z",
      "26-09-01",
      "2026-09-26T10:00Z",
      "2026-09-26T10:00:00",
      "2026-09-26T10:00:00.000Z",
      "2026-09-26T10:00:00+01:00",
      "2026-09-26 10:00:00",
      "+010000-01-01T00:00:00Z",
      " 2026-09-26",
      "today",
    ]) {
      expect(checkReleaseDate(input), input).toEqual({ ok: false, error: { code: "releaseDate.invalid" } });
    }
  });

  it("goes out as the UTC day, and as the time in the form the API takes", () => {
    expect(releaseTimes(new Date("2026-09-26T23:30:15.678Z"))).toEqual({
      releaseDate: "2026-09-26",
      releasedAt: "2026-09-26T23:30:15Z",
    });
    expect(checkReleaseDate(isoTime(new Date("2026-09-26T23:30:15Z")))).toEqual({
      ok: true,
      releasedAt: new Date("2026-09-26T23:30:15Z"),
    });
  });
});

describe("checkReleaseText", () => {
  it("accepts a version with no date and no changelog, and a full set", () => {
    expect(checkReleaseText("1.0", "", "")).toBeNull();
    expect(checkReleaseText("1.0", "2999-09-26T10:00:00Z", "Fixes.\r\nMore.")).toBeNull();
  });

  it("checks the version, then the date, then the changelog", () => {
    expect(checkReleaseText("", "2026-02-30", "\u00e9")).toMatchObject({ code: "version.length" });
    expect(checkReleaseText("1 0", "", "")).toMatchObject({ code: "version.invalidCharacters" });
    expect(checkReleaseText("1.0", "2026-02-30", "\u00e9")).toEqual({ code: "releaseDate.invalid" });
    expect(checkReleaseText("1.0", "", "\u00e9")).toMatchObject({ code: "changelog.invalidCharacters" });
    expect(checkReleaseText("1.0", "", "x".repeat(CHANGELOG_MAX + 1))).toMatchObject({ code: "changelog.length" });
  });
});

describe("parseSerial", () => {
  it("accepts 1 to 65535 in plain decimal", () => {
    expect(parseSerial("1")).toBe(1);
    expect(parseSerial("65535")).toBe(65535);
  });

  it("rejects anything else", () => {
    for (const bad of ["", "0", "01", "65536", "99999", "100000", "-1", "1.0", "1e2", "0x1", " 1", "a"]) {
      expect(parseSerial(bad)).toBeNull();
    }
  });
});

describe("parsePage", () => {
  it("accepts a plain positive number", () => {
    expect(parsePage("1")).toBe(1);
    expect(parsePage("2")).toBe(2);
    expect(parsePage("150")).toBe(150);
  });

  it("gives page 1 when the value is missing, zero, negative or not a number", () => {
    for (const bad of [undefined, "", "0", "00", "-1", "-5", "abc", "2abc", "1.5", "1e2", " 2", "01", "9999999999"]) {
      expect(parsePage(bad), String(bad)).toBe(1);
    }
  });

  it("gives page 1 when the parameter is repeated", () => {
    expect(parsePage(["2", "3"])).toBe(1);
  });
});

describe("parseQuery", () => {
  it("keeps the text as it is, and gives empty text when it is missing or repeated", () => {
    expect(parseQuery("Next Test")).toBe("Next Test");
    expect(parseQuery(undefined)).toBe("");
    expect(parseQuery(["a", "b"])).toBe("");
  });
});

describe("searchOf", () => {
  it("gives the query string of a page's searchParams, keeping repeats and order", () => {
    expect(searchOf({})).toBe("");
    expect(searchOf({ q: undefined })).toBe("");
    expect(searchOf({ q: "a b", page: "2" })).toBe("?q=a+b&page=2");
    expect(searchOf({ q: ["x", "y"], other: "" })).toBe("?q=x&q=y&other=");
  });
});

describe("catalogueHref", () => {
  it("leaves out page 1 and an empty search", () => {
    expect(catalogueHref("/", "", 1)).toBe("/");
    expect(catalogueHref("/games.md", "", 1)).toBe("/games.md");
  });

  it("keeps the search on every page", () => {
    expect(catalogueHref("/", "", 2)).toBe("/?page=2");
    expect(catalogueHref("/games", "a&b c", 1)).toBe("/games?q=a%26b+c");
    expect(catalogueHref("/index.md", "zx", 3)).toBe("/index.md?q=zx&page=3");
  });

  it("keeps the sub-categories that are left out", () => {
    expect(catalogueHref("/catalogue/games", "", 1, ["rts"])).toBe("/catalogue/games?without=rts");
    expect(catalogueHref("/catalogue/games", "zx", 2, ["enhancers", "rts"])).toBe("/catalogue/games?q=zx&page=2&without=enhancers,rts");
    expect(parseWithout("rts,nope,enhancers,rts", ["enhancers", "puzzle", "rts"])).toEqual(["enhancers", "rts"]);
    expect(parseWithout(undefined, ["rts"])).toEqual([]);
    expect(parseWithout(["rts", "rts"], ["rts"])).toEqual([]);
  });

  it("encodes the # of a tag, so it is not the URL's fragment", () => {
    expect(catalogueHref("/catalogue", "#rts", 1)).toBe("/catalogue?q=%23rts");
    expect(catalogueHref("/catalogue", "#2 #rts", 2)).toBe("/catalogue?q=%232+%23rts&page=2");
    expect(searchOf({ q: "#2 #rts" })).toBe("?q=%232+%23rts");
  });
});

describe("formatDay", () => {
  it("shows the stored day without a shift", () => {
    expect(formatDay("2026-09-26")).toBe("26 Sep 2026");
    expect(formatDay("1982-01-01")).toBe("1 Jan 1982");
    expect(formatDay("1999-12-31")).toBe("31 Dec 1999");
  });
});

describe("zip size limit", () => {
  it("takes a whole number of MB above the default, up to 80", () => {
    expect(parseUploadLimit(" 5 ")).toEqual({ ok: true, mb: 5 });
    expect(parseUploadLimit("80")).toEqual({ ok: true, mb: 80 });
  });

  it("refuses an empty value, the default or less, more than 80, and fractions", () => {
    expect(parseUploadLimit("")).toEqual({ ok: false, error: { code: "uploadLimit.missing" } });
    const range = { ok: false, error: { code: "uploadLimit.range", min: 5, max: 80 } };
    expect(parseUploadLimit("4")).toEqual(range);
    expect(parseUploadLimit("81")).toEqual(range);
    expect(parseUploadLimit("4.5")).toEqual(range);
    expect(parseUploadLimit("ten")).toEqual(range);
  });

  it("gives the user's own limit in bytes, or the default", () => {
    expect(uploadLimitBytes(null)).toBe(MAX_UPLOAD_BYTES);
    expect(uploadLimitBytes(10)).toBe(10 * 1024 * 1024);
    expect(megabytesText(uploadLimitBytes(10))).toBe("10 MB");
  });

  it("allows 64 KB of form fields in a release body, within the upper bound", () => {
    expect(releaseBodyMax(1000, null)).toBe(1000 + 64 * 1024);
    expect(releaseBodyMax(1000, 2000)).toBe(2000);
  });
});

describe("app limit", () => {
  it("reads an empty value as no limit and a whole number as the limit", () => {
    expect(parseLimit("")).toEqual({ ok: true, limit: null });
    expect(parseLimit(" 3 ")).toEqual({ ok: true, limit: 3 });
    expect(parseLimit("0")).toEqual({ ok: true, limit: 0 });
  });

  it("rejects other values", () => {
    expect(parseLimit("-1")).toEqual({ ok: false, error: { code: "limit.notNumber" } });
    expect(parseLimit("2.5").ok).toBe(false);
    expect(parseLimit("ten").ok).toBe(false);
    expect(parseLimit("4294967296").ok).toBe(false);
  });

  it("uses the user's own limit before the default", () => {
    expect(appLimitFor(5, 2)).toBe(5);
    expect(appLimitFor(null, 2)).toBe(2);
    expect(appLimitFor(null, null)).toBeNull();
  });

  it("allows a new app only below the limit", () => {
    expect(canCreateApp(1, 2)).toBe(true);
    expect(canCreateApp(2, 2)).toBe(false);
    expect(canCreateApp(100, null)).toBe(true);
  });
});

describe("invalid characters", () => {
  it("lists each character the rule does not allow, once, emoji whole", () => {
    expect(invalidCharacters("caf\u00e9 \u00e9 \u{1F600}", /[a-z]/)).toEqual(["\u00e9", " ", "\u{1F600}"]);
    expect(invalidCharacters("abc", /[a-z]/)).toEqual([]);
  });
});

describe("problem codes", () => {
  it("names the rejected characters", () => {
    expect(checkTitle("Caf\u00e9 \u{1F600}")).toEqual({
      code: "title.invalidCharacters",
      chars: ["\u00e9", "\u{1F600}"],
    });
    expect(checkDescription("tab\there")).toEqual({
      code: "description.invalidCharacters",
      chars: ["\t"],
    });
    expect(checkVersion("1.0 beta")).toEqual({ code: "version.invalidCharacters", chars: [" "] });
    expect(checkUsernameInput("Bad Name!")).toEqual({
      code: "username.invalidCharacters",
      chars: [" ", "!"],
    });
  });

  it("gives the length bounds", () => {
    expect(checkTitle("")).toEqual({ code: "title.length", min: 1, max: 32 });
    expect(checkVersion("x".repeat(17))).toEqual({ code: "version.length", min: 1, max: 16 });
  });
});

describe("checkKeyName", () => {
  it("has the rules of an app title, with codes of its own", () => {
    expect(checkKeyName("My agent")).toBeNull();
    expect(checkKeyName("x".repeat(32))).toBeNull();
    expect(checkKeyName("")).toEqual({ code: "keyName.length", min: 1, max: 32 });
    expect(checkKeyName("x".repeat(33))).toEqual({ code: "keyName.length", min: 1, max: 32 });
    expect(checkKeyName("Caf\u00e9")).toEqual({ code: "keyName.invalidCharacters", chars: ["\u00e9"] });
  });
});

describe("version already used", () => {
  it("refuses a version that the app already has, in any case", () => {
    expect(checkVersionUnused("1.0", ["0.9", "1.0"])).toEqual({ code: "version.taken" });
    expect(checkVersionUnused("1.0-BETA", ["1.0-beta"])).toEqual({ code: "version.taken" });
  });

  it("accepts a new version", () => {
    expect(checkVersionUnused("1.1", ["0.9", "1.0"])).toBeNull();
    expect(checkVersionUnused("1.0", [])).toBeNull();
  });
});

describe("checkDescription", () => {
  it("accepts line breaks, counted as one character after lineFeeds", () => {
    const lines = "a\r\n".repeat(DESCRIPTION_MAX / 2);
    expect(lines.length).toBe(DESCRIPTION_MAX * 1.5);
    expect(lineFeeds(lines)).toBe("a\n".repeat(DESCRIPTION_MAX / 2));
    expect(checkDescription(lineFeeds(lines))).toBeNull();
  });

  it("rejects a CR that lineFeeds did not remove", () => {
    expect(checkDescription("a\rb")).toEqual({ code: "description.invalidCharacters", chars: ["\r"] });
  });
});

describe("checkChangelog", () => {
  it("changes CR LF to LF before the length check", () => {
    const lines = "a\r\n".repeat(CHANGELOG_MAX / 2);
    expect(lines.length).toBe(CHANGELOG_MAX * 1.5);
    expect(checkChangelog(lines)).toEqual({ ok: true, changelog: "a\n".repeat(CHANGELOG_MAX / 2) });
  });

  it("passes exactly 1024 bytes and fails 1025", () => {
    expect(checkChangelog("x".repeat(1024))).toEqual({ ok: true, changelog: "x".repeat(1024) });
    expect(checkChangelog("x".repeat(1025))).toEqual({
      ok: false,
      error: { code: "changelog.length", max: 1024 },
    });
  });

  it("refuses a tab or a non-ASCII character", () => {
    expect(checkChangelog("one\ttwo")).toEqual({
      ok: false,
      error: { code: "changelog.invalidCharacters", chars: ["\t"] },
    });
    expect(checkChangelog("café")).toEqual({
      ok: false,
      error: { code: "changelog.invalidCharacters", chars: ["é"] },
    });
  });

  it("keeps line breaks", () => {
    expect(checkChangelog("Fixed\nAdded")).toEqual({ ok: true, changelog: "Fixed\nAdded" });
  });

  it("gives null for an empty changelog", () => {
    expect(checkChangelog("")).toEqual({ ok: true, changelog: null });
  });
});

describe("checkCategorySlug", () => {
  it("accepts lowercase letters, digits and hyphens", () => {
    expect(checkCategorySlug("games")).toBeNull();
    expect(checkCategorySlug("sys-tool2")).toBeNull();
    expect(checkCategorySlug("apps")).toBeNull();
  });

  it("names the rejected characters", () => {
    expect(checkCategorySlug("Games")).toEqual({ code: "category.invalidCharacters", chars: ["G"] });
    expect(checkCategorySlug("sys tool_")).toEqual({ code: "category.invalidCharacters", chars: [" ", "_"] });
    expect(checkCategorySlug("demo.md")).toEqual({ code: "category.invalidCharacters", chars: ["."] });
    expect(checkCategorySlug("caf\u00e9")).toEqual({ code: "category.invalidCharacters", chars: ["\u00e9"] });
  });

  it("allows 1 to 16 characters", () => {
    expect(checkCategorySlug("a")).toBeNull();
    expect(checkCategorySlug("a".repeat(16))).toBeNull();
    expect(checkCategorySlug("a".repeat(7))).toBeNull();
    expect(checkCategorySlug("")).toEqual({ code: "category.length", min: 1, max: 16 });
    expect(checkCategorySlug("a".repeat(17))).toEqual({ code: "category.length", min: 1, max: 16 });
  });

  it("refuses the form of an app id, 6 lowercase letters and digits, and accepts the live slugs", () => {
    for (const slug of ["abc123", "games1", "123456", "system"]) {
      expect(checkCategorySlug(slug), slug).toEqual({ code: "category.appIdForm" });
    }
    for (const slug of ["apps", "games", "demos", "music", "basic", "systool", "other", "abc-12", "abc1234", "abc12"]) {
      expect(checkCategorySlug(slug), slug).toBeNull();
    }
  });

  it.each(RESERVED_PATHS)("refuses the reserved name %s", (name) => {
    expect(checkCategorySlug(name)).toEqual({ code: "category.reserved" });
  });

  it("refuses a reserved alias", () => {
    expect(checkCategorySlug("featured")).toEqual({ code: "category.reserved" });
  });
});

describe("RESERVED_PATHS", () => {
  it("matches the top-level folders of the app, except apps and [category], plus index", () => {
    const appDir = path.join(__dirname, "..", "app");
    const folders = readdirSync(appDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => name !== "apps" && name !== "[category]");
    expect(RESERVED_PATHS.filter((name) => name !== "index").sort()).toEqual(folders.sort());
  });
});

describe("checkCategoryName", () => {
  it("accepts printable ASCII, 1 to 32 characters", () => {
    expect(checkCategoryName("System tools")).toBeNull();
    expect(checkCategoryName("x".repeat(32))).toBeNull();
  });

  it("refuses an empty or a long name", () => {
    expect(checkCategoryName("")).toEqual({ code: "category.length", min: 1, max: 32 });
    expect(checkCategoryName("x".repeat(33))).toEqual({ code: "category.length", min: 1, max: 32 });
  });

  it("names the rejected characters", () => {
    expect(checkCategoryName("Tab\there \u{1F600}")).toEqual({
      code: "category.invalidCharacters",
      chars: ["\t", "\u{1F600}"],
    });
  });
});

describe("checkCategoryChoice", () => {
  const top = (id: number) => ({ id, parentId: null });

  it("keeps only live categories", () => {
    expect(checkCategoryChoice([1, 3, 9], [top(1), top(2), top(3)])).toEqual({ ok: true, ids: [1, 3] });
  });

  it("refuses a choice with no live category", () => {
    expect(checkCategoryChoice([], [top(1), top(2)])).toEqual({ ok: false, error: { code: "category.missing" } });
    expect(checkCategoryChoice([9, Number.NaN], [top(1), top(2)])).toEqual({ ok: false, error: { code: "category.missing" } });
  });

  it("leaves out the category above a chosen sub-category", () => {
    const live = [top(1), { id: 3, parentId: 1 }, top(2)];
    expect(checkCategoryChoice([1, 2, 3], live)).toEqual({ ok: true, ids: [3, 2] });
    expect(checkCategoryChoice([1, 2], live)).toEqual({ ok: true, ids: [1, 2] });
  });
});

describe("checkRequiredInstallDir", () => {
  it("refuses an empty directory, and passes the rest through checkInstallDir", () => {
    expect(checkRequiredInstallDir(" ")).toEqual({ ok: false, error: { code: "installDir.missing" } });
    expect(checkRequiredInstallDir("apps\\x\\")).toEqual({ ok: true, installDir: "/apps/x" });
    expect(checkRequiredInstallDir("/sys")).toEqual({ ok: false, error: { code: "installDir.banned" } });
  });
});

describe("checkCategoryInstallDir", () => {
  it("allows the root, and passes the rest through checkRequiredInstallDir", () => {
    expect(checkCategoryInstallDir(" / ", false)).toEqual({ ok: true, installDir: "/" });
    expect(checkCategoryInstallDir("\\", false)).toEqual({ ok: true, installDir: "/" });
    expect(checkCategoryInstallDir(" ", false)).toEqual({ ok: false, error: { code: "installDir.missing" } });
    expect(checkCategoryInstallDir("cores/", false)).toEqual({ ok: true, installDir: "/cores" });
    expect(checkCategoryInstallDir("/machines", false)).toEqual({ ok: false, error: { code: "installDir.banned" } });
  });

  it("lets only a sub-category have none", () => {
    expect(checkCategoryInstallDir(" ", true)).toEqual({ ok: true, installDir: "" });
    expect(checkCategoryInstallDir("games/rts/", true)).toEqual({ ok: true, installDir: "/games/rts" });
    expect(checkCategoryInstallDir("/sys", true)).toEqual({ ok: false, error: { code: "installDir.banned" } });
  });
});

describe("parseSpecificity", () => {
  it("reads a whole number, and empty as 0", () => {
    expect(parseSpecificity(" 3 ")).toEqual({ ok: true, specificity: 3 });
    expect(parseSpecificity("")).toEqual({ ok: true, specificity: 0 });
    expect(parseSpecificity("65535")).toEqual({ ok: true, specificity: 65535 });
  });

  it("refuses anything else", () => {
    for (const input of ["-1", "1.5", "x", "65536"]) {
      expect(parseSpecificity(input), input).toEqual({
        ok: false,
        error: { code: "category.specificity", max: 65535 },
      });
    }
  });
});

describe("suggestInstallDir", () => {
  it("picks the path of the highest specificity", () => {
    expect(
      suggestInstallDir(
        [
          { installDir: "/apps/longer/path", specificity: 1 },
          { installDir: "/games", specificity: 2 },
        ],
        "",
      ),
    ).toBe("/games");
  });

  it("picks the longest path on a tie, whatever the order", () => {
    const tied = [
      { installDir: "/games", specificity: 2 },
      { installDir: "/apps/system", specificity: 2 },
      { installDir: "/demos", specificity: 2 },
    ];
    expect(suggestInstallDir(tied, "")).toBe("/apps/system");
    expect(suggestInstallDir([...tied].reverse(), "")).toBe("/apps/system");
  });

  it("has no suggestion with no category", () => {
    expect(suggestInstallDir([], "My App")).toBeNull();
  });

  it("puts the title's slug under the category's path", () => {
    const games = [{ installDir: "/games", specificity: 1 }];
    expect(suggestInstallDir(games, "Jet Set Willy")).toBe("/games/jet-set-willy");
    expect(suggestInstallDir(games, "  R-Type: DX!! ")).toBe("/games/r-type-dx");
    expect(suggestInstallDir(games, "Café ~ 2")).toBe("/games/caf-2");
    expect(suggestInstallDir(games, "!!!")).toBe("/games");
  });

  it("cuts the slug so the path fits, with no dash at the end", () => {
    const deep = [{ installDir: `/${"d".repeat(56)}`, specificity: 1 }];
    expect(suggestInstallDir(deep, "Manic Miner Two")).toBe(`/${"d".repeat(56)}/manic`);
    const full = [{ installDir: `/${"d".repeat(63)}`, specificity: 1 }];
    expect(suggestInstallDir(full, "Manic Miner")).toBe(`/${"d".repeat(63)}`);
  });

  it("puts the slug at the root for a category with the root as its path", () => {
    const root = [{ installDir: "/", specificity: 65535 }];
    expect(suggestInstallDir(root, "Atari ST")).toBe("/atari-st");
    expect(suggestInstallDir(root, "x".repeat(70))).toBe(`/${"x".repeat(63)}`);
    expect(suggestInstallDir(root, "!!!")).toBeNull();
  });
});

describe("checkInstallDir", () => {
  const stored = (input: string) => {
    const result = checkInstallDir(input);
    return result.ok ? result.installDir : result.error.code;
  };

  it("stores empty and whitespace-only input as no suggestion", () => {
    expect(stored("")).toBeNull();
    expect(stored("   ")).toBeNull();
    expect(stored("\t ")).toBeNull();
  });

  it("normalises backslashes, the leading slash, repeated slashes and the trailing slash", () => {
    expect(stored("apps\\wifi\\spun")).toBe("/apps/wifi/spun");
    expect(stored("/apps/wifi/spun/")).toBe("/apps/wifi/spun");
    expect(stored("apps//wifi///spun")).toBe("/apps/wifi/spun");
    expect(stored("\\\\apps\\/wifi\\")).toBe("/apps/wifi");
    expect(stored("/Games/My App")).toBe("/Games/My App");
  });

  it("refuses drive letters and any colon", () => {
    expect(stored("C:/apps")).toBe("installDir.drive");
    expect(stored("c:apps")).toBe("installDir.drive");
    expect(stored("/apps/a:b")).toBe("installDir.drive");
  });

  it("refuses . and .. path parts, but not dots inside names", () => {
    expect(stored("/apps/./spun")).toBe("installDir.dots");
    expect(stored("/apps/../sys")).toBe("installDir.dots");
    expect(stored("..")).toBe("installDir.dots");
    expect(stored("apps\\..")).toBe("installDir.dots");
    expect(stored("/apps/v1.0/.spun")).toBe("/apps/v1.0/.spun");
  });

  it("refuses characters FAT does not allow and anything outside printable ASCII, and names each bad one", () => {
    for (const char of ['"', "*", "?", "<", ">", "|", "~", "\x00", "\x1f", "\x7f"]) {
      expect(checkInstallDir(`/apps/a${char}b`)).toEqual({
        ok: false,
        error: { code: "installDir.invalidCharacters", chars: [char] },
      });
    }
    expect(checkInstallDir("/apps/café/✓")).toEqual({
      ok: false,
      error: { code: "installDir.invalidCharacters", chars: ["é", "✓"] },
    });
    expect(checkInstallDir("/a*b?c*")).toEqual({
      ok: false,
      error: { code: "installDir.invalidCharacters", chars: ["*", "?"] },
    });
  });

  it("refuses /, and /nextzxos, /sys, /dot and /machines with everything under them, in any case", () => {
    for (const input of [
      "/",
      "\\",
      "//",
      "/nextzxos",
      "/NextZXOS/",
      "/sys",
      "/sys/foo",
      "sys\\foo",
      "/dot",
      "/DOT/x",
      "/machines",
      "/Machines/next",
      "/dot ",
    ]) {
      expect(stored(input)).toBe("installDir.banned");
    }
  });

  it("refuses a part that ends with a dot or a space, and the 8.3 alias of a banned directory", () => {
    for (const input of ["/dot.", "/sys.", "/nextzxos.", "/dot /x", "/ dot /x", "/apps/v1./x", "/apps/x.."]) {
      expect(stored(input)).toBe("installDir.partEnd");
    }
    expect(stored("/NEXTZX~1")).toBe("installDir.invalidCharacters");
    expect(stored("/ dot")).toBe("/ dot");
  });

  it("allows names that only start like a banned directory", () => {
    expect(stored("/system")).toBe("/system");
    expect(stored("/dots/x")).toBe("/dots/x");
    expect(stored("/apps/sys")).toBe("/apps/sys");
  });

  it("allows 64 characters, measured after normalising", () => {
    const dir = `/${"a".repeat(63)}`;
    expect(stored(dir)).toBe(dir);
    expect(stored(`${dir}/`)).toBe(dir);
    expect(stored(`//${"a".repeat(63)}//`)).toBe(dir);
    expect(checkInstallDir(`/${"a".repeat(64)}`)).toEqual({ ok: false, error: { code: "installDir.length", max: 64 } });
  });
});

describe("checkAlias", () => {
  it("accepts a-z, 0-9, - and _, and stores the lowercase form", () => {
    expect(checkAlias("promoted")).toEqual({ ok: true, alias: "promoted" });
    expect(checkAlias("Spun-WiFi_2")).toEqual({ ok: true, alias: "spun-wifi_2" });
  });

  it("refuses other characters, and names each one", () => {
    expect(checkAlias("my app.x")).toEqual({ ok: false, error: { code: "alias.invalidCharacters", chars: [" ", "."] } });
    expect(checkAlias("café")).toEqual({ ok: false, error: { code: "alias.invalidCharacters", chars: ["é"] } });
    expect(checkAlias("a/b")).toEqual({ ok: false, error: { code: "alias.invalidCharacters", chars: ["/"] } });
  });

  it("needs 1 to 16 characters", () => {
    expect(checkAlias("")).toEqual({ ok: false, error: { code: "alias.length", min: 1, max: 16 } });
    expect(checkAlias("a")).toEqual({ ok: true, alias: "a" });
    expect(checkAlias("a".repeat(16))).toEqual({ ok: true, alias: "a".repeat(16) });
    expect(checkAlias("a".repeat(17))).toEqual({ ok: false, error: { code: "alias.length", min: 1, max: 16 } });
  });

  it("refuses a reserved alias in any case", () => {
    expect(checkAlias("featured")).toEqual({ ok: false, error: { code: "alias.reserved" } });
    expect(checkAlias("Featured")).toEqual({ ok: false, error: { code: "alias.reserved" } });
  });
});

describe("checkArticle", () => {
  it("needs 1 to 1024 characters", () => {
    const error = { ok: false, error: { code: "feature.articleLength", min: 1, max: 1024 } };
    expect(checkArticle("")).toEqual(error);
    expect(checkArticle("a".repeat(1025))).toEqual(error);
    expect(checkArticle("a")).toEqual({ ok: true, article: "a" });
    expect(checkArticle("a".repeat(1024))).toEqual({ ok: true, article: "a".repeat(1024) });
  });

  it("stores CR LF as LF, and counts it as one character", () => {
    expect(checkArticle("one\r\ntwo")).toEqual({ ok: true, article: "one\ntwo" });
    expect(checkArticle(`${"a".repeat(1022)}\r\n`)).toEqual({ ok: true, article: `${"a".repeat(1022)}\n` });
  });
});

describe("checkPublishAt", () => {
  const now = new Date("2026-10-05T12:00:00.000Z");
  const past = new Date("2026-10-05T11:59:00.000Z");
  const future = new Date("2026-10-05T12:01:00.000Z");

  it("gives no time for an empty field", () => {
    expect(checkPublishAt("", null, now)).toEqual({ ok: true, publishAt: null });
    expect(checkPublishAt("", past, now)).toEqual({ ok: true, publishAt: null });
  });

  it("takes a future time", () => {
    expect(checkPublishAt(future.toISOString(), null, now)).toEqual({ ok: true, publishAt: future });
    expect(checkPublishAt(future.toISOString(), past, now)).toEqual({ ok: true, publishAt: future });
  });

  it("refuses a changed time in the past", () => {
    const error = { ok: false, error: { code: "feature.publishPast" } };
    expect(checkPublishAt(past.toISOString(), null, now)).toEqual(error);
    expect(checkPublishAt(past.toISOString(), new Date("2026-10-01T00:00:00.000Z"), now)).toEqual(error);
  });

  it("keeps a stored time in the past that did not change", () => {
    expect(checkPublishAt(past.toISOString(), past, now)).toEqual({ ok: true, publishAt: past });
  });

  it("refuses a time that is not UTC or not real", () => {
    const error = { ok: false, error: { code: "feature.publishInvalid" } };
    for (const input of ["tomorrow", "2026-10-06T12:00", "2026-10-06 12:00:00Z", "2026-13-06T12:00:00.000Z"]) {
      expect(checkPublishAt(input, null, now), input).toEqual(error);
    }
  });
});

describe("parseFeatureId", () => {
  it("accepts only a plain positive number", () => {
    expect(parseFeatureId("1")).toBe(1);
    expect(parseFeatureId("42")).toBe(42);
    for (const value of ["", "0", "01", "-1", "1.5", "new", "1e3"]) {
      expect(parseFeatureId(value), value).toBeNull();
    }
  });
});

describe("checkTermsText", () => {
  it(`needs 1 to ${TERMS_MAX} characters, and stores CR LF as LF`, () => {
    const error = { ok: false, error: { code: "terms.textLength", min: 1, max: TERMS_MAX } };
    expect(checkTermsText("")).toEqual(error);
    expect(checkTermsText("a".repeat(TERMS_MAX + 1))).toEqual(error);
    expect(checkTermsText("a".repeat(TERMS_MAX))).toEqual({ ok: true, text: "a".repeat(TERMS_MAX) });
    expect(checkTermsText("one\r\ntwo")).toEqual({ ok: true, text: "one\ntwo" });
  });
});

describe("T&C versions", () => {
  const now = new Date("2026-10-07T12:00:00.000Z");
  const earlier = new Date("2026-10-01T00:00:00.000Z");
  const later = new Date("2026-10-08T00:00:00.000Z");
  const version = (id: number, published: boolean, publishAt: Date | null, deletedAt: Date | null = null) => ({
    id,
    published,
    publishAt,
    deletedAt,
  });

  it("is live when published and its time has passed, and not deleted", () => {
    expect(isLiveTerms(version(1, true, earlier), now)).toBe(true);
    expect(isLiveTerms(version(1, true, now), now)).toBe(true);
    expect(isLiveTerms(version(1, true, later), now)).toBe(false);
    expect(isLiveTerms(version(1, false, earlier), now)).toBe(false);
    expect(isLiveTerms(version(1, false, null), now)).toBe(false);
    expect(isLiveTerms(version(1, true, earlier, now), now)).toBe(false);
  });

  it("makes the live version published last the current one", () => {
    expect(currentTermsOf([], now)).toBeNull();
    const old = version(1, true, earlier);
    const recent = version(2, true, new Date("2026-10-05T00:00:00.000Z"));
    expect(currentTermsOf([recent, old], now)).toBe(recent);
    expect(currentTermsOf([old, recent], now)).toBe(recent);
    expect(currentTermsOf([old, recent, version(3, true, later)], now)).toBe(recent);
    expect(currentTermsOf([old, recent, version(4, false, now)], now)).toBe(recent);
    expect(currentTermsOf([old, version(5, true, now, now)], now)).toBe(old);
    expect(currentTermsOf([version(6, true, later), version(7, false, null)], now)).toBeNull();
  });

  it("takes the higher id of two versions published at the same time", () => {
    const first = version(8, true, earlier);
    const second = version(9, true, earlier);
    expect(currentTermsOf([second, first], now)).toBe(second);
    expect(currentTermsOf([first, second], now)).toBe(second);
  });

  it("asks a user to accept only when a version is current and the user accepted another or none", () => {
    expect(mustAcceptTerms(null, null)).toBe(false);
    expect(mustAcceptTerms(3, null)).toBe(false);
    expect(mustAcceptTerms(3, 3)).toBe(false);
    expect(mustAcceptTerms(null, 3)).toBe(true);
    expect(mustAcceptTerms(2, 3)).toBe(true);
  });

  it("lets a draft or a scheduled version change, and never a live one", () => {
    expect(canChangeTerms(version(1, false, null), now)).toBe(true);
    expect(canChangeTerms(version(1, false, earlier), now)).toBe(true);
    expect(canChangeTerms(version(1, true, later), now)).toBe(true);
    expect(canChangeTerms(version(1, true, earlier), now)).toBe(false);
    expect(canChangeTerms(version(1, true, now), now)).toBe(false);
  });

  it("names the state of each version", () => {
    expect(termsState(version(1, false, null), 2, now)).toBe("draft");
    expect(termsState(version(1, false, earlier), 2, now)).toBe("draft");
    expect(termsState(version(1, true, later), 2, now)).toBe("scheduled");
    expect(termsState(version(2, true, now), 2, now)).toBe("current");
    expect(termsState(version(1, true, earlier), 2, now)).toBe("past");
  });
});

describe("checkDepends", () => {
  const live = new Set(["abc123", "def456", "ghi789"]);

  it("accepts live app ids, lowercases them and drops repeats in their first order", () => {
    expect(checkDepends("zzz999", ["DEF456", "abc123", "def456", " ", ""], live)).toEqual({
      ok: true,
      ids: ["def456", "abc123"],
    });
  });

  it("accepts an empty list", () => {
    expect(checkDepends("zzz999", [], live)).toEqual({ ok: true, ids: [] });
  });

  it("refuses the app itself", () => {
    expect(checkDepends("abc123", ["ABC123"], live)).toEqual({ ok: false, error: { code: "depends.self" } });
  });

  it("names every id that is not a live app, or not in the form of an id", () => {
    expect(checkDepends("zzz999", ["abc123", "nope00", "my-alias", "abc12"], live)).toEqual({
      ok: false,
      error: { code: "depends.unknown", names: ["nope00", "my-alias", "abc12"] },
    });
  });

  it(`allows at most ${DEPENDS_MAX}`, () => {
    const ids = Array.from({ length: DEPENDS_MAX + 1 }, (_, i) => `a${String(i).padStart(5, "0")}`);
    const many = new Set(ids);
    expect(checkDepends("zzz999", ids.slice(0, DEPENDS_MAX), many).ok).toBe(true);
    expect(checkDepends("zzz999", ids, many)).toEqual({
      ok: false,
      error: { code: "depends.tooMany", max: DEPENDS_MAX },
    });
  });
});

describe("dependsFromText", () => {
  it("splits at spaces, commas and new lines", () => {
    expect(dependsFromText(" abc123, def456\nghi789\r\n ")).toEqual(["abc123", "def456", "ghi789"]);
    expect(dependsFromText("")).toEqual([]);
  });
});

describe("checkVisibility", () => {
  it("reads empty as listed", () => {
    expect(checkVisibility("")).toEqual({ ok: true, visibility: "listed" });
  });

  it("takes the three states", () => {
    for (const visibility of ["listed", "unlisted", "secret"]) {
      expect(checkVisibility(visibility)).toEqual({ ok: true, visibility });
    }
  });

  it("refuses any other value with its code", () => {
    for (const input of ["Listed", "hidden", "true", " listed"]) {
      expect(checkVisibility(input), input).toEqual({ ok: false, error: { code: "visibility.unknown" } });
    }
  });
});

describe("checkTags", () => {
  it("puts a # before each tag, in lowercase, and drops repeats", () => {
    expect(checkTags("RTS, #remaster\r\n2-Player ##rts,,")).toEqual({ ok: true, tags: "#rts #remaster #2-player" });
    expect(checkTags("#rts#co-op")).toEqual({ ok: true, tags: "#rts #co-op" });
  });

  it("reads its own output unchanged, and no tags as empty", () => {
    expect(checkTags("#rts #2-player")).toEqual({ ok: true, tags: "#rts #2-player" });
    expect(checkTags("")).toEqual({ ok: true, tags: "" });
    expect(checkTags(" #,\n# ")).toEqual({ ok: true, tags: "" });
  });

  it("names the characters a tag cannot have", () => {
    expect(checkTags("r_ts, caf\u00e9 a.b")).toEqual({
      ok: false,
      error: { code: "tags.invalidCharacters", chars: ["_", "\u00e9", "."] },
    });
  });

  it("limits the stored text, not the typed text", () => {
    const fits = "a".repeat(TAGS_MAX - 1);
    expect(checkTags(`${fits}  ,  ${fits}`)).toEqual({ ok: true, tags: `#${fits}` });
    expect(checkTags(`${fits}a`)).toEqual({ ok: false, error: { code: "tags.length", max: TAGS_MAX } });
  });
});

describe("gmtOffset", () => {
  it("has a sign, the hours, and the minutes only when there are any", () => {
    expect([0, 60, 345, 780, -210, -480].map(gmtOffset)).toEqual(["GMT+0", "GMT+1", "GMT+5:45", "GMT+13", "GMT-3:30", "GMT-8"]);
    expect(gmtOffset(-0)).toBe("GMT+0");
  });
});

describe("searchTerms", () => {
  it("makes each tag and each run of text between tags a term", () => {
    expect(searchTerms("#2 #rts")).toEqual(["#2", "#rts"]);
    expect(searchTerms("#2#RTS")).toEqual(["#2", "#RTS"]);
    expect(searchTerms("tank battle #rts")).toEqual(["tank battle", "#rts"]);
    expect(searchTerms("tank #2-player  battle ")).toEqual(["tank", "#2-player", "battle"]);
  });

  it("leaves out punctuation between tags", () => {
    expect(searchTerms("#2, #rts")).toEqual(["#2", "#rts"]);
    expect(searchTerms("& #2 + #rts!")).toEqual(["#2", "#rts"]);
  });

  it("keeps a search with no tag as one phrase", () => {
    expect(searchTerms("...")).toEqual(["..."]);
    expect(searchTerms("tank battle")).toEqual(["tank battle"]);
    expect(searchTerms("C# tips")).toEqual(["C# tips"]);
    expect(searchTerms("#")).toEqual(["#"]);
  });

  it("gives the text itself when nothing is left", () => {
    expect(searchTerms("")).toEqual([""]);
    expect(searchTerms("  ")).toEqual(["  "]);
  });
});

describe("sub-categories", () => {
  const row = (id: number, parentId: number | null = null, deletedAt: Date | null = null) => ({
    id,
    parentId,
    name: `C${id}`,
    deletedAt,
  });
  const gone = new Date(0);
  const ids = (rows: { id: number }[]) => rows.map(({ id }) => id);

  it("links the sub-categories only of the category that is open", () => {
    const all = [row(1), row(3, 1), row(4, 1), row(2), row(5, 2)];
    expect(ids(categoriesToLink(all, null))).toEqual([1, 2]);
    expect(ids(categoriesToLink(all, 1))).toEqual([1, 3, 4, 2]);
    expect(ids(categoriesToLink(all, 4))).toEqual([1, 3, 4, 2]);
    expect(ids(categoriesToLink(all, 2))).toEqual([1, 2, 5]);
  });

  it("suggests the parent's directory for a sub-category with none", () => {
    const games = { id: 1, parentId: null, installDir: "/games", specificity: 5 };
    const rts = { id: 2, parentId: 1, installDir: "", specificity: 0 };
    const puzzle = { id: 3, parentId: 1, installDir: "/games/puzzle", specificity: 9 };
    const tools = { id: 4, parentId: null, installDir: "/tools", specificity: 2 };
    const rows = withParentInstallDirs([games, rts, puzzle, tools]);
    expect(rows).toEqual([games, { ...rts, installDir: "/games", specificity: 5 }, puzzle, tools]);
    expect(suggestInstallDir([rows[1], rows[3]], "Dune")).toBe("/games/dune");
    expect(suggestInstallDir([rts], "Dune"), "no parent in the rows").toBeNull();
  });

  it("lists each top-level category, then its sub-categories, in the order of the rows", () => {
    expect(ids(categoryTree([row(5, 2), row(1), row(4, 1), row(2), row(3, 1)]))).toEqual([1, 4, 3, 2, 5]);
  });

  it("lists every row once, also under a parent that is missing or is a sub-category", () => {
    expect(ids(categoryTree([row(1), row(2, 9), row(3, 1), row(4, 3)]))).toEqual([1, 3, 2, 4]);
  });

  it("labels a sub-category with its parent", () => {
    const rows = [row(1), row(2, 1)];
    expect(rows.map((one) => categoryLabel(one, rows))).toEqual(["C1", "C1 / C2"]);
  });

  it("takes no parent, or another live top-level category", () => {
    const rows = [row(1), row(2), row(3, 1)];
    expect(checkCategoryParent(null, null, rows)).toBeNull();
    expect(checkCategoryParent(null, 1, rows)).toBeNull();
    expect(checkCategoryParent(2, 1, rows)).toBeNull();
    expect(checkCategoryParent(3, 1, rows)).toBeNull();
    expect(checkCategoryParent(1, null, rows)).toBeNull();
  });

  it("refuses a parent that is unknown, deleted, a sub-category or the category itself", () => {
    const rows = [row(1), row(2, null, gone), row(3, 1), row(4)];
    for (const parent of [9, Number.NaN, 2, 3, 4]) {
      expect(checkCategoryParent(4, parent, rows), String(parent)).toEqual({ code: "category.parent" });
    }
  });

  it("refuses a parent for a category with live sub-categories only", () => {
    expect(checkCategoryParent(1, 2, [row(1), row(2), row(3, 1)])).toEqual({ code: "category.hasSubcategories" });
    const deleted = [row(1), row(2), row(3, 1, gone)];
    expect(checkCategoryParent(1, 2, deleted)).toBeNull();
    expect(hasLiveSubcategories(1, deleted)).toBe(false);
    expect(hasLiveSubcategories(null, deleted)).toBe(false);
  });
});

describe("wrapText", () => {
  const wrap = (text: string) => wrapText(text, 5);

  it("breaks at the last space that fits, and that space goes", () => {
    expect(wrap("ab cd ef")).toEqual(["ab cd", "ef"]);
    expect(wrap("ab cdef")).toEqual(["ab", "cdef"]);
    expect(wrap("abcde fg")).toEqual(["abcde", "fg"]);
    expect(wrap("abcde  fg")).toEqual(["abcde", " fg"]);
  });

  it("cuts a word that is longer than a line, also after a space at the start of the line", () => {
    expect(wrap("abcdefgh")).toEqual(["abcde", "fgh"]);
    expect(wrap(" abcdefgh")).toEqual([" abcd", "efgh"]);
  });

  it("a line feed ends a line, and only an empty line in between shows", () => {
    expect(wrap("ab\n\ncd\n")).toEqual(["ab", "", "cd"]);
    expect(wrap("abcde\nfg")).toEqual(["abcde", "fg"]);
    expect(wrap("abcde \nfg")).toEqual(["abcde", "", "fg"]);
    expect(wrap("\n\n")).toEqual(["", ""]);
    expect(wrap("")).toEqual([]);
  });

  it("counts a box character as one column", () => {
    expect(wrapText("═".repeat(MOTD_COLUMNS + 1), MOTD_COLUMNS)).toEqual(["═".repeat(MOTD_COLUMNS), "═"]);
  });
});
