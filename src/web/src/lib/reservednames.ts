import type { Problem } from "./problems";

export const NAME_KINDS = ["dot", "core"] as const;

export type NameKind = (typeof NAME_KINDS)[number];

export type NameLists = Record<NameKind, string[]>;

export const NAME_MAX = 16;

// SPUN's own dot commands. They are reserved in code, so no admin can remove them.
export const BUILT_IN_RESERVED: NameLists = { dot: ["spun", "spunzip"], core: [] };

export function parseNameKind(value: string): NameKind | null {
  return (NAME_KINDS as readonly string[]).includes(value) ? (value as NameKind) : null;
}

export function reservedList(kind: NameKind, table: string[]): string[] {
  return [...BUILT_IN_RESERVED[kind], ...table];
}

export function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export type NameCheck = { ok: true; name: string } | { ok: false; error: Problem };

// The name of a root .dot file or .core folder, without the extension. FAT drops a dot or a space at the end.
export function checkNameForm(kind: NameKind, input: string): NameCheck {
  const name = input.trim();
  if (name === "") {
    return { ok: false, error: { code: `${kind}Name.missing` } };
  }
  if (/[/\\]/.test(name)) {
    return { ok: false, error: { code: `${kind}Name.invalidCharacters` } };
  }
  if (name.length > NAME_MAX) {
    return { ok: false, error: { code: `${kind}Name.length`, max: NAME_MAX } };
  }
  if (/[. ]$/.test(name)) {
    return { ok: false, error: { code: `${kind}Name.nameEnd` } };
  }
  return { ok: true, name };
}

export function checkReservedName(kind: NameKind, input: string, table: string[]): NameCheck {
  const checked = checkNameForm(kind, input);
  if (!checked.ok) {
    return checked;
  }
  return reservedList(kind, table).some((name) => sameName(name, checked.name))
    ? { ok: false, error: { code: "reservedName.taken" } }
    : checked;
}

export function checkOverrideName(kind: NameKind, input: string): NameCheck {
  const checked = checkNameForm(kind, input);
  return checked.ok ? { ok: true, name: checked.name.toLowerCase() } : checked;
}
