import type { Problem } from "./problems";
import { reservedList, sameName } from "./reservednames";

export type CoreMove = { folder: string; to: string };

// .spun extracts each .core folder at the root of the zip to /machines on the install drive.
// FAT folds case, so two spellings of one folder are one core.
export function coreMoves(entries: string[]): CoreMove[] {
  const seen = new Set<string>();
  const moves: CoreMove[] = [];
  for (const entry of entries) {
    const parts = entry.split(/[/\\]/);
    const folder = parts[0];
    if (parts.length < 2 || !/^.+\.core$/i.test(folder) || seen.has(folder.toLowerCase())) {
      continue;
    }
    seen.add(folder.toLowerCase());
    moves.push({ folder, to: `/machines/${folder.slice(0, -5)}` });
  }
  return moves;
}

// FAT drops a dot or a space at the end of a name, so "next .core" would land on next.
export function checkCoreMoves(moves: CoreMove[], reserved: string[], overrides: string[] = []): Problem | null {
  const names = moves.map((move) => move.folder.slice(0, -5));
  const badEnds = names.filter((name) => /[. ]$/.test(name));
  if (badEnds.length > 0) {
    return { code: "file.coreNameEnd", names: badEnds };
  }
  const blocked = reservedList("core", reserved).filter((name) => !overrides.some((allowed) => sameName(allowed, name)));
  const taken = names.filter((name) => blocked.some((other) => sameName(other, name)));
  return taken.length > 0 ? { code: "file.coreNameTaken", names: taken } : null;
}
