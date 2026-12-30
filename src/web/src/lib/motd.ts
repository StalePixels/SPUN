import type { Problem } from "./problems";
import { invalidCharacters, lineFeeds } from "./rules";

export const MOTD_MAX = 4000;

// The characters of the client's font. SPUNServer converts them to its bytes (src/server/src/charset.ts).
const MOTD_CHAR =
  /[\n\x20-\x5d\x5f\x61-\x7e↑£©Çüé½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀]/;

export type MotdCheck = { ok: true; text: string } | { ok: false; error: Problem };

export function checkMotd(input: string): MotdCheck {
  const text = lineFeeds(input);
  const bad = invalidCharacters(text, MOTD_CHAR);
  if (bad.length > 0) {
    return { ok: false, error: { code: "motd.invalidCharacters", chars: bad } };
  }
  if (text.length < 1 || text.length > MOTD_MAX) {
    return { ok: false, error: { code: "motd.length", min: 1, max: MOTD_MAX } };
  }
  return { ok: true, text };
}

// A message keeps the serial of its first publish.
export function serialToPublish(id: number, rows: { id: number; serial: number | null }[]): number {
  const own = rows.find((row) => row.id === id)?.serial;
  return own ?? Math.max(0, ...rows.map((row) => row.serial ?? 0)) + 1;
}

export type MotdState = "draft" | "public" | "notPublic";

export function motdState(motd: { serial: number | null; published: boolean }): MotdState {
  if (motd.serial === null) return "draft";
  return motd.published ? "public" : "notPublic";
}
