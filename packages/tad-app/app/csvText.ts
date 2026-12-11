import { TextDecoder } from "util";
import type { CsvReadOptions } from "reltab";

type Encoding = "utf-8" | "utf-16le" | "utf-16be" | "gb18030" | "latin-1";

export interface CsvText {
  text: string;
  encoding: Encoding;
  bom: Buffer;
}

const utf8Bom = Buffer.from([0xef, 0xbb, 0xbf]);
const utf16leBom = Buffer.from([0xff, 0xfe]);
const utf16beBom = Buffer.from([0xfe, 0xff]);

export function decodeCsvText(bytes: Buffer, requested?: CsvReadOptions["encoding"], partial = false): CsvText {
  const starts = (bom: Buffer) => bytes.subarray(0, bom.length).equals(bom);
  const read = (encoding: Encoding, signature?: Buffer): CsvText => {
    const bom = signature && starts(signature) ? signature : Buffer.alloc(0);
    const data = bytes.subarray(bom.length);
    const text = encoding === "latin-1" ? data.toString("latin1")
      : new TextDecoder(encoding, { fatal: true, ignoreBOM: true }).decode(data, { stream: partial });
    return { text, encoding, bom };
  };

  if (requested === "utf-16") {
    return starts(utf16beBom) ? read("utf-16be", utf16beBom) : read("utf-16le", utf16leBom);
  }
  if (!requested) {
    if (starts(utf16beBom)) return read("utf-16be", utf16beBom);
    if (starts(utf16leBom)) return read("utf-16le", utf16leBom);
  }
  if (requested) return read(requested, requested === "utf-8" ? utf8Bom : undefined);
  try {
    return read("utf-8", utf8Bom);
  } catch (err) {
    if (starts(utf8Bom)) throw err;
    try {
      const legacy = read("gb18030");
      if (/[\u3400-\u4dbf\u4e00-\u9fff][\s\S]*[\u3400-\u4dbf\u4e00-\u9fff]/.test(legacy.text)) return legacy;
    } catch {
      // The single-byte fallback also serves files that aren't Chinese.
    }
    return read("latin-1");
  }
}
