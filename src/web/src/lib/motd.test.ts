import { describe, expect, it } from "vitest";
import { checkMotd, MOTD_MAX, motdState, serialToPublish } from "./motd";

const ASCII = Array.from({ length: 0x5f }, (_, i) => String.fromCharCode(0x20 + i)).join("");
const BOXES = "░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀";

describe("checkMotd", () => {
  it("takes every character of the client's font", () => {
    const text = `${ASCII.replace(/[\^`]/g, "")}\n↑£©Çüé½¼¡«»${BOXES}`;
    expect(checkMotd(text)).toEqual({ ok: true, text });
    expect(BOXES).toHaveLength(48);
  });

  it("refuses the others, each named once", () => {
    expect(checkMotd("^a`b^\t\0\x7fàÉ€😀·")).toEqual({
      ok: false,
      error: { code: "motd.invalidCharacters", chars: ["^", "`", "\t", "\0", "\x7f", "à", "É", "€", "😀", "·"] },
    });
    expect(checkMotd("a\rb")).toMatchObject({ ok: false, error: { code: "motd.invalidCharacters", chars: ["\r"] } });
  });

  it("counts the characters after CR LF becomes LF", () => {
    const lines = "\r\n".repeat(MOTD_MAX);
    expect(checkMotd(lines)).toEqual({ ok: true, text: "\n".repeat(MOTD_MAX) });
    const length = { ok: false, error: { code: "motd.length", min: 1, max: MOTD_MAX } };
    expect(checkMotd(`${lines}x`)).toEqual(length);
    expect(checkMotd("")).toEqual(length);
    expect(checkMotd("█".repeat(MOTD_MAX))).toMatchObject({ ok: true });
  });
});

describe("serialToPublish", () => {
  it("starts at 1, then gives the highest serial plus one, also to an older draft", () => {
    expect(serialToPublish(1, [{ id: 1, serial: null }])).toBe(1);
    const rows = [
      { id: 1, serial: null },
      { id: 2, serial: 7 },
      { id: 3, serial: 3 },
    ];
    expect(serialToPublish(1, rows)).toBe(8);
  });

  it("keeps the serial of a message that was public before", () => {
    expect(serialToPublish(3, [{ id: 2, serial: 7 }, { id: 3, serial: 3 }])).toBe(3);
  });
});

describe("motdState", () => {
  it("is a draft until the first publish", () => {
    expect(motdState({ serial: null, published: false })).toBe("draft");
    expect(motdState({ serial: 1, published: true })).toBe("public");
    expect(motdState({ serial: 1, published: false })).toBe("notPublic");
  });
});
