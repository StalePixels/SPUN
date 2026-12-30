import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./categories", () => ({ liveCategories: async () => [{ id: 1, parentId: null }], appCategoryList: async () => [], setAppCategories: async () => {} }));

const { checkAppFields } = await import("./apps");
const { apiAppFields } = await import("./api");

const fields = { title: "My App", description: "", installDir: "/apps/myapp", minCore: "", categories: [1], visibility: "" };

describe("checkAppFields and the minimum core version", () => {
  it("reads an empty minimum core as none", async () => {
    expect(await checkAppFields(fields)).toEqual({ ok: true, installDir: "/apps/myapp", minCore: null, categoryIds: [1], visibility: "listed" });
    expect(await checkAppFields({ ...fields, minCore: "  " })).toMatchObject({ ok: true, minCore: null });
  });

  it("packs a minimum core as a number", async () => {
    expect(await checkAppFields({ ...fields, minCore: "3.1.10" })).toMatchObject({ ok: true, minCore: 0x03010a });
  });

  it("refuses a bad minimum core with its code", async () => {
    expect(await checkAppFields({ ...fields, minCore: "3.01" })).toEqual({ ok: false, error: { code: "minCore.format" } });
    expect(await checkAppFields({ ...fields, minCore: "3.01.256" })).toEqual({ ok: false, error: { code: "minCore.range" } });
  });

  it("checks the other fields first", async () => {
    expect(await checkAppFields({ ...fields, title: "", minCore: "bad" })).toMatchObject({
      ok: false,
      error: { code: "title.length" },
    });
  });
});

describe("checkAppFields and the visibility", () => {
  it("passes a visibility through", async () => {
    expect(await checkAppFields({ ...fields, visibility: "secret" })).toMatchObject({ ok: true, visibility: "secret" });
  });

  it("refuses an unknown visibility after the other fields", async () => {
    expect(await checkAppFields({ ...fields, visibility: "hidden" })).toEqual({ ok: false, error: { code: "visibility.unknown" } });
    expect(await checkAppFields({ ...fields, minCore: "bad", visibility: "hidden" })).toMatchObject({
      error: { code: "minCore.format" },
    });
  });
});

describe("checkAppFields and the tags", () => {
  it("cleans the tags", async () => {
    expect(await checkAppFields({ ...fields, tags: "RTS, 2-player" })).toMatchObject({ ok: true, tags: "#rts #2-player" });
    expect(await checkAppFields({ ...fields, tags: "" })).toMatchObject({ ok: true, tags: "" });
  });

  it("gives no tags when they are left out, so an edit keeps the stored ones", async () => {
    expect(await checkAppFields(fields)).toMatchObject({ ok: true, tags: undefined });
  });

  it("refuses bad tags with their code", async () => {
    expect(await checkAppFields({ ...fields, tags: "a_b" })).toMatchObject({ error: { code: "tags.invalidCharacters" } });
    expect(await checkAppFields({ ...fields, tags: "a".repeat(256) })).toMatchObject({ error: { code: "tags.length" } });
  });
});

describe("apiAppFields and the tags", () => {
  it("passes a string through, and an empty one", () => {
    expect(apiAppFields({ tags: "rts" }).tags).toBe("rts");
    expect(apiAppFields({ tags: "" }).tags).toBe("");
  });

  it("reads a missing value, or one that is not a string, as left out", () => {
    for (const body of [{}, { tags: null }, { tags: ["rts"] }, { tags: 5 }]) {
      expect(apiAppFields(body).tags, JSON.stringify(body)).toBeUndefined();
    }
  });
});
