import { describe, expect, it } from "vitest";
import { coreMoves } from "./cores";
import { dotMoves } from "./dotcommands";
import { installDirEmpty } from "./installdir";

const empty = (entries: string[]) => installDirEmpty(entries, dotMoves(entries), coreMoves(entries));

describe("installDirEmpty", () => {
  it("is true when every entry is a root .dot file or inside a root .core folder", () => {
    expect(empty(["WIFI.DOT"])).toBe(true);
    expect(empty(["wifi.dot", "LS.Dot"])).toBe(true);
    expect(empty(["MyCore.core/", "MyCore.core/core.bit", "MYCORE.CORE\\core.cfg"])).toBe(true);
    expect(empty(["WIFI.DOT", "zx48.core/core.bit", "other.CORE/sub/x.cfg"])).toBe(true);
  });

  it("is false when any other entry is there, a directory entry included", () => {
    expect(empty(["WIFI.DOT", "README.TXT"])).toBe(false);
    expect(empty(["zx48.core/core.bit", "docs/"])).toBe(false);
    expect(empty(["WIFI.DOT", "bin/LS.DOT"])).toBe(false);
    expect(empty(["zx48.core/core.bit", "zx48.core.txt"])).toBe(false);
    expect(empty(["README.TXT"])).toBe(false);
  });
});
