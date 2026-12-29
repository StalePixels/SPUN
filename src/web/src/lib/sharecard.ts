import sharp, { type OverlayOptions } from "sharp";
import { zxText } from "./zxfont";

// The picture that other sites show for a link to SPUN: a screenshot, and text beside it.
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

// 256x192 at three times its size, with an equal margin.
const AREA = { left: 27, top: 27, width: 768, height: 576 };
const COLUMN = { left: 822, width: 352 };
const WHITE: Colour = [255, 255, 255];
const CYAN: Colour = [0, 255, 255];
const YELLOW: Colour = [255, 255, 0];

type Colour = [number, number, number];

// A word longer than a line is cut.
export function wrapWords(text: string, columns: number): string[] {
  const words = text.split(" ").flatMap((word) => word.match(new RegExp(`.{1,${columns}}`, "g")) ?? []);
  const lines: string[] = [];
  for (const word of words) {
    const line = `${lines.at(-1)} ${word}`;
    if (lines.length > 0 && line.length <= columns) {
      lines[lines.length - 1] = line;
    } else {
      lines.push(word);
    }
  }
  return lines;
}

// The largest size at which the longest word fits. The font is 8x8, so a size is a multiple of 8.
export function textSize(text: string, sizes: number[]): number {
  const longest = Math.max(...text.split(" ").map((word) => word.length));
  return sizes.find((size) => longest * size <= COLUMN.width) ?? sizes[sizes.length - 1];
}

function textLayers(text: string, sizes: number[], colour: Colour, top: number): OverlayOptions[] {
  const size = textSize(text, sizes);
  return wrapWords(text, Math.floor(COLUMN.width / size)).map((line, i) => {
    const { data, width, height } = zxText(line, size / 8, colour);
    return { input: data, raw: { width, height, channels: 4 }, left: COLUMN.left, top: top + i * (size + Math.floor(size / 2)) };
  });
}

// The largest whole multiple that fits, so every pixel stays square.
async function pictureLayer(png: Buffer): Promise<OverlayOptions> {
  const { width, height } = await sharp(png).metadata();
  const scale = Math.max(1, Math.floor(Math.min(AREA.width / width, AREA.height / height)));
  const input = await sharp(png)
    .resize(width * scale, height * scale, { kernel: "nearest", fit: "fill" })
    .png()
    .toBuffer();
  return {
    input,
    left: AREA.left + Math.floor((AREA.width - width * scale) / 2),
    top: AREA.top + Math.floor((AREA.height - height * scale) / 2),
  };
}

export async function drawCard({ picture, title, line, footer }: { picture: Buffer; title: string; line: string; footer: string }): Promise<Buffer> {
  return sharp({ create: { width: CARD_WIDTH, height: CARD_HEIGHT, channels: 3, background: "#000000" } })
    .composite([
      await pictureLayer(picture),
      ...textLayers(title, [32, 24, 16], WHITE, 35),
      ...textLayers(line, [24, 16], CYAN, 480),
      ...textLayers(footer, [24], YELLOW, 571),
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
}
