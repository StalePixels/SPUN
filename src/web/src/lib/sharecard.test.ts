import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CARD_HEIGHT, CARD_WIDTH, drawCard, textSize, wrapWords } from "./sharecard";

describe("wrapWords", () => {
  it("wraps at spaces, and cuts a word that is longer than a line", () => {
    expect(wrapWords("Jet Set Willy", 8)).toEqual(["Jet Set", "Willy"]);
    expect(wrapWords("a abcdefghij", 4)).toEqual(["a", "abcd", "efgh", "ij"]);
    expect(wrapWords("", 4)).toEqual([]);
  });
});

describe("textSize", () => {
  it("is the largest size at which the longest word fits, else the smallest", () => {
    expect(textSize("Chuckie Egg", [32, 24, 16])).toBe(32);
    expect(textSize("ThirteenChars", [32, 24, 16])).toBe(24);
    expect(textSize("x".repeat(32), [32, 24, 16])).toBe(16);
  });
});

describe("drawCard", () => {
  const card = async (width: number, height: number, title = "Title") => {
    const picture = await sharp({ create: { width, height, channels: 3, background: "#ff0000" } }).png().toBuffer();
    const { data, info } = await sharp(await drawCard({ picture, title, line: "Publisher", footer: "SPUN" }))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([CARD_WIDTH, CARD_HEIGHT]);
    const red = (x: number, y: number) => data[(y * info.width + x) * 3] === 255 && data[(y * info.width + x) * 3 + 1] === 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 3) if (data[i] === 255 && data[i + 1] === 0) count++;
    return { red, count };
  };

  it("shows a 256x192 picture at three times its size, and a 320x256 one at twice, centred", async () => {
    const small = await card(256, 192);
    expect(small.count).toBe(768 * 576);
    expect(small.red(27, 27) && small.red(794, 602)).toBe(true);
    const large = await card(320, 256);
    expect(large.count).toBe(640 * 512);
    expect(large.red(91, 59) && !large.red(90, 59)).toBe(true);
  });

  it("draws the longest title in every printable character", async () => {
    const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
    for (const title of ["W".repeat(32), "a b c d e f g h i j k l m n o p", all.slice(0, 32), all.slice(32, 64), all.slice(63)]) {
      expect((await card(256, 192, title)).count).toBe(768 * 576);
    }
  });
});
