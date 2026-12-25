import { inflateRawSync } from "node:zlib";

const ZIP_LOCAL_HEADER = 0x04034b50;
const ZIP_CENTRAL_HEADER = 0x02014b50;
const ZIP_END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const MAX_CENTRAL_DIRECTORY_SCAN = 65_557;
const INVALID_DOCUMENT_MARKERS = ["undefined", "[object Object]", "__INTERNAL_METADATA__"];

export type QaFileVerification = {
  ok: true;
  byteLength: number;
  documentXmlBytes: number;
  hebrewTextFound: boolean;
};

function extractDocumentXml(buffer: Buffer): Buffer {
  if (buffer.length < 22) throw new Error("קובץ DOCX קצר מכדי להכיל ZIP תקין");
  const start = Math.max(0, buffer.length - MAX_CENTRAL_DIRECTORY_SCAN);
  let endOffset = -1;
  for (let offset = buffer.length - 22; offset >= start; offset -= 1) {
    if (buffer.readUInt32LE(offset) === ZIP_END_OF_CENTRAL_DIRECTORY) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error("לא נמצאה חתימת ZIP מרכזית בקובץ DOCX");

  const entryCount = buffer.readUInt16LE(endOffset + 10);
  const centralDirectoryOffset = buffer.readUInt32LE(endOffset + 16);
  let cursor = centralDirectoryOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (
      cursor + 46 > buffer.length ||
      buffer.readUInt32LE(cursor) !== ZIP_CENTRAL_HEADER
    ) {
      throw new Error("מבנה ZIP מרכזי פגום בקובץ DOCX");
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString("utf8");

    if (name === "word/document.xml") {
      if (
        localHeaderOffset + 30 > buffer.length ||
        buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_HEADER
      ) {
        throw new Error("כותרת הקובץ word/document.xml פגומה");
      }
      const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
      const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
      if (compressed.length !== compressedSize) {
        throw new Error("תוכן word/document.xml נקטע");
      }
      if (method === 0) return Buffer.from(compressed);
      if (method === 8) return inflateRawSync(compressed);
      throw new Error(`שיטת דחיסה לא נתמכת ב-DOCX: ${method}`);
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error("קובץ DOCX אינו מכיל word/document.xml");
}

export function verifyDocxBuffer(
  input: Buffer | Uint8Array,
  options: { expectedStrings?: string[] } = {},
): QaFileVerification {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (!buffer.length) throw new Error("קובץ DOCX ריק");
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new Error("קובץ DOCX אינו מתחיל בחתימת ZIP תקינה");
  }

  const xml = extractDocumentXml(buffer).toString("utf8");
  for (const marker of INVALID_DOCUMENT_MARKERS) {
    if (xml.includes(marker)) throw new Error(`נמצא בקובץ DOCX תוכן פסול: ${marker}`);
  }
  const visibleText = xml
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|amp|lt|gt|quot|apos);/gi, (entity, hex, decimal) => {
      if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
      if (decimal) return String.fromCodePoint(Number.parseInt(decimal, 10));
      return { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" }[entity] ?? entity;
    });
  if (!/[\u0590-\u05ff]/u.test(visibleText)) {
    throw new Error("לא נמצא טקסט עברי בקובץ DOCX");
  }
  for (const expected of options.expectedStrings ?? []) {
    if (!visibleText.includes(expected)) {
      throw new Error(`הטקסט המצופה לא נמצא בקובץ DOCX: ${expected}`);
    }
  }

  return {
    ok: true,
    byteLength: buffer.length,
    documentXmlBytes: Buffer.byteLength(xml),
    hebrewTextFound: true,
  };
}

function parseCsvRow(line: string): string[] {
  const values: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      values.push(value);
      value = "";
    } else {
      value += char;
    }
  }
  if (quoted) throw new Error("שורת CSV מכילה מרכאות לא סגורות");
  values.push(value);
  return values;
}

export function verifyCsvText(
  csvText: string,
  expectedHeaders: string[] = [],
): { ok: true; rows: number; headers: string[] } {
  if (!csvText.trim()) throw new Error("קובץ CSV ריק");
  if (/\bundefined\b/i.test(csvText) || csvText.includes("[object Object]")) {
    throw new Error("קובץ CSV מכיל ערך לא תקין");
  }
  const lines = csvText.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error("קובץ CSV חייב לכלול כותרות ולפחות שורת נתונים");
  const headers = parseCsvRow(lines[0]).map((header) => header.trim());
  if (!headers.length || headers.some((header) => !header)) {
    throw new Error("כותרות קובץ CSV חסרות");
  }
  if (
    expectedHeaders.length &&
    (headers.length !== expectedHeaders.length ||
      headers.some((header, index) => header !== expectedHeaders[index]))
  ) {
    throw new Error("כותרות קובץ CSV אינן תואמות לכותרות המצופות");
  }
  const hasDataRow = lines.slice(1).some((line) =>
    parseCsvRow(line).some((cell) => cell.trim().length > 0),
  );
  if (!hasDataRow) throw new Error("קובץ CSV אינו מכיל שורת נתונים");
  return { ok: true, rows: lines.length - 1, headers };
}
