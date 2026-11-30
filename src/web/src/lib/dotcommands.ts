import type { Problem } from "./problems";
import { reservedList, sameName } from "./reservednames";

export type DotMove = { file: string; to: string };

// .spun moves each .dot file at the root of the zip to C:/dot after an install.
export function dotMoves(entries: string[]): DotMove[] {
  return [...new Set(entries)]
    .filter((file) => !file.includes("/") && /^.+\.dot$/i.test(file))
    .map((file) => ({ file, to: `C:/dot/${file.slice(0, -4)}` }));
}

// FAT drops a dot or a space at the end of a name, so "LS .dot" would land on LS.
export function checkDotMoves(moves: DotMove[], reserved: string[], overrides: string[] = []): Problem | null {
  const names = moves.map((move) => move.file.slice(0, -4));
  const badEnds = names.filter((name) => /[. ]$/.test(name));
  if (badEnds.length > 0) {
    return { code: "file.dotNameEnd", names: badEnds };
  }
  const blocked = reservedList("dot", reserved).filter((name) => !overrides.some((allowed) => sameName(allowed, name)));
  const taken = names.filter((name) => blocked.some((other) => sameName(other, name)));
  return taken.length > 0 ? { code: "file.dotCommandTaken", names: taken } : null;
}
