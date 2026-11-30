import { describe, expect, it } from "vitest";
import { checkCoreMoves, coreMoves } from "./cores";

const RESERVED = ["next", "ql", "QL1024"];

describe("coreMoves", () => {
  it("installs each .core folder at the root to /machines, without the extension", () => {
    expect(coreMoves(["README.TXT", "MyCore.CORE/core.bit", "zx48.core/", "Mixed.Core\\core.cfg"])).toEqual([
      { folder: "MyCore.CORE", to: "/machines/MyCore" },
      { folder: "zx48.core", to: "/machines/zx48" },
      { folder: "Mixed.Core", to: "/machines/Mixed" },
    ]);
  });

  it("lists a folder once, whatever entries and spellings the zip holds for it", () => {
    expect(
      coreMoves(["MyCore.core/", "MyCore.core/core.bit", "MyCore.core/sub/x.cfg", "MYCORE.CORE/core.cfg", "MyCore.core\\y"]),
    ).toEqual([{ folder: "MyCore.core", to: "/machines/MyCore" }]);
  });

  it("leaves out root files, folders below the root, short names and other extensions", () => {
    expect(
      coreMoves(["x.core", "MY.CORE", "apps/x.core/core.bit", ".core/core.bit", "x.cores/a", "x.core.bak/a", "core/a"]),
    ).toEqual([]);
  });
});

describe("checkCoreMoves", () => {
  it("accepts names that are not reserved", () => {
    expect(checkCoreMoves(coreMoves(["MyCore.core/core.bit", "nextish.core/core.bit"]), RESERVED)).toBeNull();
    expect(checkCoreMoves([], RESERVED)).toBeNull();
  });

  it("refuses the names in the list, in any case, and names each clash", () => {
    expect(checkCoreMoves(coreMoves(["Next.core/a", "mine.core/a", "QL.CORE/a", "ql1024.Core/a"]), RESERVED)).toEqual({
      code: "file.coreNameTaken",
      names: ["Next", "QL", "ql1024"],
    });
  });

  it("reserves no core with an empty list", () => {
    expect(checkCoreMoves(coreMoves(["next.core/a"]), [])).toBeNull();
  });

  it("accepts a reserved name the app has an override for, in any case, and only that name", () => {
    expect(checkCoreMoves(coreMoves(["NEXT.core/a", "ql.core/a"]), RESERVED, ["next", "ql"])).toBeNull();
    expect(checkCoreMoves(coreMoves(["next.core/a", "ql.core/a"]), RESERVED, ["next"])).toEqual({
      code: "file.coreNameTaken",
      names: ["ql"],
    });
  });

  it("refuses a name that ends with a dot or a space before .core, override or not", () => {
    expect(
      checkCoreMoves(coreMoves(["next .core/a", "next..core/a", "mine.core/a", "tool .CORE/a"]), RESERVED, ["next"]),
    ).toEqual({
      code: "file.coreNameEnd",
      names: ["next ", "next.", "tool "],
    });
  });
});
