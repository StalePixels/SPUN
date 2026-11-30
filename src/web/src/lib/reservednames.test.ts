import { describe, expect, it } from "vitest";
import {
  BUILT_IN_RESERVED,
  checkNameForm,
  checkOverrideName,
  checkReservedName,
  NAME_MAX,
  parseNameKind,
  reservedList,
} from "./reservednames";

describe("parseNameKind", () => {
  it("takes dot and core only", () => {
    expect(parseNameKind("dot")).toBe("dot");
    expect(parseNameKind("core")).toBe("core");
    expect(parseNameKind("DOT")).toBeNull();
    expect(parseNameKind("")).toBeNull();
  });
});

describe("reservedList", () => {
  it("puts spun and spunzip before the dot names of the table, and nothing before the core names", () => {
    expect(reservedList("dot", ["LS"])).toEqual(["spun", "spunzip", "LS"]);
    expect(reservedList("core", ["next"])).toEqual(["next"]);
    expect(BUILT_IN_RESERVED.core).toEqual([]);
  });
});

describe("checkNameForm", () => {
  it("takes a name with spaces round it and keeps its case", () => {
    expect(checkNameForm("dot", " NextPiUI ")).toEqual({ ok: true, name: "NextPiUI" });
    expect(checkNameForm("core", "ql1024")).toEqual({ ok: true, name: "ql1024" });
    expect(checkNameForm("dot", "$")).toEqual({ ok: true, name: "$" });
  });

  it("refuses an empty name", () => {
    expect(checkNameForm("dot", "  ")).toEqual({ ok: false, error: { code: "dotName.missing" } });
    expect(checkNameForm("core", "")).toEqual({ ok: false, error: { code: "coreName.missing" } });
  });

  it("refuses a path", () => {
    expect(checkNameForm("dot", "dot/ls")).toEqual({ ok: false, error: { code: "dotName.invalidCharacters" } });
    expect(checkNameForm("core", "a\\b")).toEqual({ ok: false, error: { code: "coreName.invalidCharacters" } });
  });

  it("refuses a name longer than the column", () => {
    expect(checkNameForm("dot", "a".repeat(NAME_MAX)).ok).toBe(true);
    expect(checkNameForm("dot", "a".repeat(NAME_MAX + 1))).toEqual({
      ok: false,
      error: { code: "dotName.length", max: NAME_MAX },
    });
  });

  it("refuses a name that ends with a dot or a space", () => {
    expect(checkNameForm("dot", "ls.")).toEqual({ ok: false, error: { code: "dotName.nameEnd" } });
    expect(checkNameForm("core", "next .")).toEqual({ ok: false, error: { code: "coreName.nameEnd" } });
  });
});

describe("checkReservedName", () => {
  it("takes a name that is not reserved", () => {
    expect(checkReservedName("dot", "Mytool", ["LS"])).toEqual({ ok: true, name: "Mytool" });
  });

  it("refuses a name already in the list, or spun, in any case", () => {
    expect(checkReservedName("dot", "ls", ["LS"])).toEqual({ ok: false, error: { code: "reservedName.taken" } });
    expect(checkReservedName("dot", "SpunZip", [])).toEqual({ ok: false, error: { code: "reservedName.taken" } });
    expect(checkReservedName("core", "NEXT", ["next"])).toEqual({ ok: false, error: { code: "reservedName.taken" } });
  });

  it("keeps the kinds apart", () => {
    expect(checkReservedName("core", "spun", [])).toEqual({ ok: true, name: "spun" });
  });

  it("checks the form first", () => {
    expect(checkReservedName("core", "next.", ["next"])).toEqual({ ok: false, error: { code: "coreName.nameEnd" } });
  });
});

describe("checkOverrideName", () => {
  it("takes any name of the right form and stores it in lower case", () => {
    expect(checkOverrideName("dot", " SPUN ")).toEqual({ ok: true, name: "spun" });
    expect(checkOverrideName("dot", "mytool")).toEqual({ ok: true, name: "mytool" });
    expect(checkOverrideName("core", "Ql1024")).toEqual({ ok: true, name: "ql1024" });
  });

  it("refuses a name of the wrong form", () => {
    expect(checkOverrideName("dot", "")).toEqual({ ok: false, error: { code: "dotName.missing" } });
    expect(checkOverrideName("core", "next.")).toEqual({ ok: false, error: { code: "coreName.nameEnd" } });
  });
});
