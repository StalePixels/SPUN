import { describe, expect, it } from "vitest";
import {
  checkAppChanges,
  checkCategoryChanges,
  checkCategoryFields,
  checkFeatureFields,
  checkPublication,
  checkReleaseChanges,
  checkTermsFields,
  checkUserLimits,
} from "./adminfields";
import { ARTICLE_MAX, UPLOAD_LIMIT_MB_MAX, UPLOAD_LIMIT_MB_MIN } from "./rules";

// The fields that a change writes: the columns of the others stay as they are.
const written = (checked: { ok: boolean; changes?: object }) =>
  Object.entries(checked.changes ?? {})
    .filter(([, value]) => value !== undefined)
    .map(([name]) => name);

const problem = (code: string, more: object = {}) => ({ ok: false, error: { code, ...more } });

describe("checkUserLimits", () => {
  it("writes the fields given and no other", () => {
    expect(written(checkUserLimits({}))).toEqual([]);
    const checked = checkUserLimits({ appLimit: "3", uploadsPerHour: null });
    expect(checked).toEqual({ ok: true, changes: { appLimit: 3, uploadsPerHour: null } });
    expect(written(checked)).toEqual(["appLimit", "uploadsPerHour"]);
  });

  it("reads 0 as a limit, and null as no own limit", () => {
    expect(checkUserLimits({ appLimit: "0", uploadLimitMb: null, requestsPerMinute: "0", uploadsPerHour: "0" })).toEqual({
      ok: true,
      changes: { appLimit: 0, uploadLimitMb: null, requestsPerMinute: 0, uploadsPerHour: 0 },
    });
  });

  it.each([
    [{ appLimit: "" }, problem("limit.missing")],
    [{ appLimit: "-1" }, problem("limit.notNumber")],
    [{ appLimit: "1.5" }, problem("limit.notNumber")],
    [{ uploadLimitMb: "" }, problem("uploadLimit.missing")],
    [{ uploadLimitMb: "1" }, problem("uploadLimit.range", { min: UPLOAD_LIMIT_MB_MIN, max: UPLOAD_LIMIT_MB_MAX })],
    [{ requestsPerMinute: " " }, problem("requestLimit.missing")],
    [{ requestsPerMinute: "x" }, problem("limit.notNumber")],
    [{ uploadsPerHour: "" }, problem("uploadRate.missing")],
    [{ uploadsPerHour: "", appLimit: "" }, problem("limit.missing")],
  ])("refuses %j", (input, expected) => {
    expect(checkUserLimits(input)).toEqual(expected);
  });
});

describe("checkAppChanges", () => {
  const live = [
    { id: 1, parentId: null },
    { id: 2, parentId: 1 },
    { id: 3, parentId: null },
  ];
  const all = {
    title: "My App",
    description: "One\r\nTwo",
    tags: "RTS, 2-player",
    installDir: "apps\\mine\\",
    minCore: "3.01.10",
    categories: [1, 2, 99],
    visibility: "secret",
  };

  it("cleans every field", () => {
    expect(checkAppChanges(all, live)).toEqual({
      ok: true,
      changes: {
        title: "My App",
        description: "One\nTwo",
        tags: "#rts #2-player",
        installDir: "/apps/mine",
        minCore: 0x03010a,
        visibility: "secret",
      },
      categoryIds: [2],
    });
  });

  it("writes the fields given and no other", () => {
    const none = checkAppChanges({}, live);
    expect(none).toMatchObject({ ok: true });
    expect(none).toHaveProperty("categoryIds", undefined);
    expect(written(none)).toEqual([]);
    expect(written(checkAppChanges({ title: "New" }, live))).toEqual(["title"]);
    expect(checkAppChanges({ minCore: "", tags: "", description: "" }, live)).toEqual({
      ok: true,
      changes: { description: "", tags: "", minCore: null },
    });
  });

  it("gives the first problem in the order of the form", () => {
    const bad = { title: "", description: "\t", tags: "a_b", installDir: "", minCore: "x", categories: [], visibility: "x" };
    const order = [
      ["title", "title.length"],
      ["description", "description.invalidCharacters"],
      ["tags", "tags.invalidCharacters"],
      ["installDir", "installDir.missing"],
      ["minCore", "minCore.format"],
      ["categories", "category.missing"],
      ["visibility", "visibility.unknown"],
    ] as const;
    const input: Partial<typeof bad> = { ...bad };
    for (const [field, code] of order) {
      expect(checkAppChanges(input, live)).toMatchObject({ ok: false, error: { code } });
      delete input[field];
    }
    expect(checkAppChanges(input, live)).toMatchObject({ ok: true });
  });
});

describe("checkReleaseChanges", () => {
  it("writes the fields given and no other", () => {
    expect(written(checkReleaseChanges({}))).toEqual([]);
    expect(written(checkReleaseChanges({ changelog: "Fixed." }))).toEqual(["changelog"]);
    expect(checkReleaseChanges({ version: "1.1", releaseDate: "2026-10-02", changelog: "a\r\nb" })).toEqual({
      ok: true,
      changes: { version: "1.1", releasedAt: new Date("2026-10-02T00:00:00Z"), changelog: "a\nb" },
    });
  });

  it("reads an empty date as now and an empty changelog as none", () => {
    expect(checkReleaseChanges({ releaseDate: "", changelog: "" })).toEqual({
      ok: true,
      changes: { releasedAt: null, changelog: null },
    });
  });

  it("gives the first problem in the order of the form", () => {
    expect(checkReleaseChanges({ version: "", releaseDate: "x", changelog: "\t" })).toMatchObject(problem("version.length"));
    expect(checkReleaseChanges({ releaseDate: "x", changelog: "\t" })).toEqual(problem("releaseDate.invalid"));
    expect(checkReleaseChanges({ changelog: "\t" })).toMatchObject(problem("changelog.invalidCharacters"));
  });
});

describe("checkCategoryFields", () => {
  const fields = { slug: "games", name: "Games", parentId: null, installDir: "/games", specificity: "" };

  it("gives every field, with the specificity as a number", () => {
    expect(checkCategoryFields(fields)).toEqual({ ok: true, changes: { ...fields, specificity: 0 } });
  });

  it("lets only a sub-category have no install directory", () => {
    expect(checkCategoryFields({ ...fields, installDir: "" })).toEqual(problem("installDir.missing"));
    expect(checkCategoryFields({ ...fields, parentId: 4, installDir: "" })).toMatchObject({ ok: true, changes: { installDir: "" } });
  });

  it("gives the first problem in the order of the form", () => {
    const bad = { slug: "admin", name: "", parentId: null, installDir: "", specificity: "x" };
    expect(checkCategoryFields(bad)).toEqual(problem("category.reserved"));
    expect(checkCategoryFields({ ...bad, slug: "ok" })).toMatchObject(problem("category.length"));
    expect(checkCategoryFields({ ...bad, slug: "ok", name: "Ok" })).toEqual(problem("installDir.missing"));
    expect(checkCategoryFields({ ...bad, slug: "ok", name: "Ok", installDir: "/ok" })).toMatchObject(problem("category.specificity"));
  });
});

describe("checkCategoryChanges", () => {
  const top = { parentId: null, installDir: "/games" };
  const sub = { parentId: 4, installDir: "" };

  it("writes the fields given and no other", () => {
    expect(written(checkCategoryChanges({}, top))).toEqual([]);
    expect(written(checkCategoryChanges({ name: "New" }, sub))).toEqual(["name"]);
    expect(written(checkCategoryChanges({ parentId: 4 }, top))).toEqual(["parentId"]);
    expect(checkCategoryChanges({ specificity: "7" }, top)).toEqual({ ok: true, changes: { specificity: 7 } });
  });

  it("checks the directory against the parent that the category then has", () => {
    expect(checkCategoryChanges({ parentId: null }, sub)).toEqual(problem("installDir.missing"));
    expect(checkCategoryChanges({ parentId: null, installDir: "/x" }, sub)).toMatchObject({ ok: true });
    expect(checkCategoryChanges({ installDir: "" }, sub)).toMatchObject({ ok: true });
    expect(checkCategoryChanges({ installDir: "" }, top)).toEqual(problem("installDir.missing"));
    expect(checkCategoryChanges({ installDir: "", parentId: 4 }, top)).toMatchObject({ ok: true });
  });
});

describe("checkPublication", () => {
  const now = new Date("2026-10-02T12:00:00Z");
  const past = new Date("2026-10-01T12:00:00Z");
  const future = new Date("2026-10-03T12:00:00Z");
  const draft = { published: false, publishAt: null };
  const live = { published: true, publishAt: past };
  const unpublished = { published: false, publishAt: past };

  it("writes nothing when nothing is given", () => {
    for (const stored of [null, draft, live, unpublished]) {
      expect(written(checkPublication({ publish: false }, stored, now))).toEqual([]);
    }
  });

  it("publishes at the stored time, or now when there is none", () => {
    expect(checkPublication({ publish: true }, null, now)).toEqual({ ok: true, changes: { published: true, publishAt: "now" } });
    expect(checkPublication({ publish: true }, draft, now)).toEqual({ ok: true, changes: { published: true, publishAt: "now" } });
    expect(checkPublication({ publish: true }, unpublished, now)).toEqual({ ok: true, changes: { published: true } });
  });

  it("reads an empty time as now for a published one, and as none for a draft", () => {
    expect(checkPublication({ publishAt: "", publish: false }, live, now)).toEqual({ ok: true, changes: { publishAt: "now" } });
    expect(checkPublication({ publishAt: "", publish: true }, unpublished, now)).toEqual({
      ok: true,
      changes: { published: true, publishAt: "now" },
    });
    for (const stored of [null, draft, unpublished]) {
      expect(checkPublication({ publishAt: "", publish: false }, stored, now)).toEqual({ ok: true, changes: { publishAt: null } });
    }
  });

  it("takes a future time, and a past one only when it is the stored one", () => {
    expect(checkPublication({ publishAt: future.toISOString(), publish: false }, draft, now)).toEqual({
      ok: true,
      changes: { publishAt: future },
    });
    expect(checkPublication({ publishAt: past.toISOString(), publish: true }, draft, now)).toEqual(problem("feature.publishPast"));
    expect(checkPublication({ publishAt: past.toISOString(), publish: true }, unpublished, now)).toEqual({
      ok: true,
      changes: { published: true, publishAt: past },
    });
    expect(checkPublication({ publishAt: "soon", publish: true }, draft, now)).toEqual(problem("feature.publishInvalid"));
  });

  it("checks the text of a feature and of a terms version first, and leaves out a text that is not given", () => {
    const bad = { publishAt: "soon", publish: false };
    expect(checkFeatureFields({ article: "", ...bad }, null, now)).toEqual(problem("feature.articleLength", { min: 1, max: ARTICLE_MAX }));
    expect(checkFeatureFields({ article: "a", ...bad }, null, now)).toEqual(problem("feature.publishInvalid"));
    expect(checkFeatureFields({ article: "a\r\nb", publish: false }, null, now)).toEqual({ ok: true, changes: { article: "a\nb" } });
    expect(written(checkFeatureFields({ article: undefined, publish: true }, unpublished, now))).toEqual(["published"]);
    expect(checkTermsFields({ text: "", ...bad }, null, now)).toMatchObject(problem("terms.textLength"));
    expect(checkTermsFields({ text: "a\r\nb", publish: false }, null, now)).toEqual({ ok: true, changes: { text: "a\nb" } });
    expect(written(checkTermsFields({ text: undefined, publish: false }, live, now))).toEqual([]);
  });
});
