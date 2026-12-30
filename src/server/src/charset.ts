// The characters of the client's font that are not ASCII. The CMS allows the same ones (src/web/src/lib/motd.ts).
const BYTES = new Map<string, number>([
  ["↑", 0x5e],
  ["£", 0x60],
  ["©", 0x7f],
  ["Ç", 0x80],
  ["ü", 0x81],
  ["é", 0x82],
  ["½", 0xab],
  ["¼", 0xac],
  ["¡", 0xad],
  ["«", 0xae],
  ["»", 0xaf],
  ...Array.from(
    "░▒▓│┤╡╢╖╕╣║╗╝╜╛┐" + "└┴┬├─┼╞╟╚╔╩╦╠═╬╧" + "╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀",
    (char, i): [string, number] => [char, 0xb0 + i],
  ),
]);

const CHARS = new Map([...BYTES].map(([char, byte]) => [byte, char]));

const UNKNOWN = 0x3f;

export function clientBytes(text: string): Uint8Array {
  return Uint8Array.from(Array.from(text), (char) => {
    const byte = BYTES.get(char);
    if (byte !== undefined) return byte;
    return /^[\n\x20-\x5d\x5f\x61-\x7e]$/.test(char) ? char.charCodeAt(0) : UNKNOWN;
  });
}

export function clientText(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => CHARS.get(byte) ?? String.fromCharCode(byte)).join("");
}
