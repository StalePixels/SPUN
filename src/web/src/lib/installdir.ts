import type { CoreMove } from "./cores";
import type { DotMove } from "./dotcommands";

// .spun moves root .dot files to C:/dot and root .core folders to /machines; nothing else would stay in the app's directory.
export function installDirEmpty(entries: string[], dots: DotMove[], cores: CoreMove[]): boolean {
  const dotFiles = new Set(dots.map((move) => move.file));
  const coreFolders = new Set(cores.map((move) => move.folder.toLowerCase()));
  return entries.every((entry) => dotFiles.has(entry) || coreFolders.has(entry.split(/[/\\]/)[0].toLowerCase()));
}
