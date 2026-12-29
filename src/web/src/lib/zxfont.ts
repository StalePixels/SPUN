// The ZX Spectrum font, characters 32 to 127, 8 bytes each: a byte
// for each row, with the left pixel in the top bit.
const glyphs = Buffer.from(
  [
    'AAAAAAAAAAAgICAgACAAAEhIAAAAAAAASPxISPxIAAAQfFB8FHwQAMTIECBMjAAAIFAgVIh0AAAQIAAAAAAAAAQICAgIBAAA',
    'QCAgICBAAAAAKBB8ECgAAAAQEHwQEAAAAAAAABAQIAAAAAB8AAAAAAAAAAAwMAAAAAQIECBAAAB4jJSkxHgAADBQEBAQfAAA',
    'eIQEeID8AAB4hBgEhHgAABAwUJD8EAAA/ID4BIR4AAB4gPiEhHgAAPwECBAgIAAAeIR4hIR4AAB4hIR8BHgAAAAAIAAAIAAA',
    'ACAAACAgQAAACBAgEAgAAAAAfAB8AAAAAEAgECBAAAB4hAgQABAAAHiUrLyAeAAAeISE/ISEAAD4hPiEhPgAAHiEgICEeAAA',
    '8IiEhIjwAAD8gPiAgPwAAPyA+ICAgAAAeISAnIR4AACEhPyEhIQAAHwQEBAQfAAABAQEhIR4AACIkOCQiIQAAICAgICA/AAA',
    'hMy0hISEAACExKSUjIQAAHiEhISEeAAA+ISE+ICAAAB4hISklHgAAPiEhPiIhAAAeIB4BIR4AAD+EBAQEBAAAISEhISEeAAA',
    'hISEhEgwAACEhISEtEgAAIRIMDBIhAAAgkQoEBAQAAD8CBAgQPwAABwQEBAQHAAAAEAgEAgEAABwEBAQEHAAABA4VBAQEAAA',
    'AAAAAAAA/wAAAAAAAAAAAABwCHiIeAAAQEB4RER4AAAAOEBAQDgAAAgIeIiIeAAAAHCI8IB4AAAYIDAgICAAAAB8hIR8BHgA',
    'gIDwiIiIAAAgAGAgIHAAAAgACAgISDAAQFBgYFBIAAAgICAgIBgAAADQqKioqAAAAPCIiIiIAAAAcIiIiHAAAADwiIjwgIAA',
    'AHiIiHgIDAAAOEBAQEAAAABwgHAI8AAAEDgQEBAMAAAAiIiIiHAAAACIiFBQIAAAAIioqKhQAAAAiFAgUIgAAACIiIh4CHAA',
    'APgQIED4AAAcEGAQEBwAABAQEBAQEAAAcBAMEBBwAAAoUAAAAAAAAAAAAAAAAAAA',
  ].join(''),
  'base64',
);

// The text as raw RGBA pixels, each pixel of the font `scale` pixels wide and high.
export function zxText(text: string, scale: number, [r, g, b]: [number, number, number]) {
  const width = text.length * 8 * scale;
  const height = 8 * scale;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const column = Math.floor(x / scale);
      const code = text.charCodeAt(column >> 3);
      if (code < 32 || code > 127) throw new Error(`"${text}": a character that the font does not have`);
      const row = glyphs[(code - 32) * 8 + Math.floor(y / scale)];
      if (row & (0x80 >> (column & 7))) data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}
