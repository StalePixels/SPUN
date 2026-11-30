import { describe, expect, it } from "vitest";
import { checkDotMoves, dotMoves } from "./dotcommands";

const RESERVED = ["LS", "NBNGET", "$", "NextPiUI"];

describe("dotMoves", () => {
  it("moves each .dot file at the root to C:/dot, without the extension", () => {
    expect(dotMoves(["README.TXT", "spun.dot", "WIFI.DOT", "Mixed.Dot"])).toEqual([
      { file: "spun.dot", to: "C:/dot/spun" },
      { file: "WIFI.DOT", to: "C:/dot/WIFI" },
      { file: "Mixed.Dot", to: "C:/dot/Mixed" },
    ]);
  });

  it("leaves out entries below the root, directories and other extensions", () => {
    expect(
      dotMoves(["bin/spun.dot", "a/b/c.DOT", "tools.dot/", "spun.dotx", "spun.dot.bak", "dot", "spundot", ".dot"]),
    ).toEqual([]);
  });

  it("lists a name only once when the zip holds it twice", () => {
    expect(dotMoves(["spun.dot", "spun.dot"])).toEqual([{ file: "spun.dot", to: "C:/dot/spun" }]);
  });
});

describe("checkDotMoves", () => {
  it("accepts names that are not reserved", () => {
    expect(checkDotMoves(dotMoves(["mytool.dot", "spunky.dot"]), RESERVED)).toBeNull();
    expect(checkDotMoves([], RESERVED)).toBeNull();
  });

  it("refuses the names in the list and spun, in any case, and names each clash", () => {
    expect(checkDotMoves(dotMoves(["ls.dot", "mine.dot", "Nbnget.DOT", "$.dot", "SPUN.dot", "nextpiui.dot"]), RESERVED)).toEqual({
      code: "file.dotCommandTaken",
      names: ["ls", "Nbnget", "$", "SPUN", "nextpiui"],
    });
  });

  it("refuses spun and spunzip with an empty list", () => {
    expect(checkDotMoves(dotMoves(["spun.dot", "SpunZip.dot", "ls.dot"]), [])).toEqual({
      code: "file.dotCommandTaken",
      names: ["spun", "SpunZip"],
    });
  });

  it("accepts a reserved name the app has an override for, in any case, and only that name", () => {
    expect(checkDotMoves(dotMoves(["SPUN.DOT", "nbnget.dot"]), RESERVED, ["spun", "nbnget"])).toBeNull();
    expect(checkDotMoves(dotMoves(["spun.dot", "ls.dot"]), RESERVED, ["spun"])).toEqual({
      code: "file.dotCommandTaken",
      names: ["ls"],
    });
  });

  it("ignores an override for a name that is not reserved", () => {
    expect(checkDotMoves(dotMoves(["mytool.dot"]), RESERVED, ["mytool"])).toBeNull();
  });

  it("refuses a name that ends with a dot or a space before .dot, override or not", () => {
    expect(checkDotMoves(dotMoves(["LS .dot", "ls..dot", "mine.dot", "tool .DOT"]), RESERVED, ["ls"])).toEqual({
      code: "file.dotNameEnd",
      names: ["LS ", "ls.", "tool "],
    });
  });

  it("ignores reserved names below the root", () => {
    expect(checkDotMoves(dotMoves(["dot/LS.DOT", "bin/unzip.dot"]), RESERVED)).toBeNull();
  });
});
