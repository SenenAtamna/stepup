// Client-side text extractor for legacy binary .doc (Microsoft Word 97-2003) files
// Scans the raw binary data for printable runs of Hebrew (Windows-1255/UTF-16LE) and English characters.

export function extractTextFromDocBinary(arrayBuffer: ArrayBuffer): string {
  const bytes = new Uint8Array(arrayBuffer);
  const len = bytes.length;
  let resultText = "";

  // 1. Try UTF-16LE scan (Standard for modern MS Word files saved as .doc)
  let i = 0;
  let currentString = "";
  
  while (i < len - 1) {
    const b1 = bytes[i];
    const b2 = bytes[i + 1];
    
    // b2 === 0x00: ASCII character (space, punctuation, English letter, digit)
    // b2 === 0x05: Hebrew Unicode character (range U+0590 to U+05FF)
    const isAscii = (b2 === 0x00 && (b1 === 0x09 || b1 === 0x0A || b1 === 0x0D || (b1 >= 0x20 && b1 <= 0x7E)));
    const isHebrew = (b2 === 0x05 && b1 >= 0x90 && b1 <= 0xFA);
    
    if (isAscii || isHebrew) {
      const char = isHebrew 
        ? String.fromCharCode((b2 << 8) | b1) 
        : String.fromCharCode(b1);
      currentString += char;
      i += 2;
    } else {
      if (currentString.length >= 4) {
        resultText += currentString + "\n";
      }
      currentString = "";
      i += 2;
    }
  }
  if (currentString.length >= 4) {
    resultText += currentString + "\n";
  }

  // If we extracted a reasonable amount of text, clean and return it
  if (resultText.trim().length > 40) {
    return cleanExtractedText(resultText);
  }

  // 2. Try Windows-1255 (Single-byte encoding) scan as backup
  resultText = "";
  currentString = "";
  i = 0;

  const decodeWin1255Char = (b: number): string => {
    if (b >= 0xE0 && b <= 0xFA) {
      return String.fromCharCode(0x05D0 + (b - 0xE0)); // Map to Hebrew Unicode range
    }
    if (b === 0x09 || b === 0x0A || b === 0x0D || (b >= 0x20 && b <= 0x7E)) {
      return String.fromCharCode(b);
    }
    return '';
  };

  while (i < len) {
    const b = bytes[i];
    const char = decodeWin1255Char(b);
    if (char) {
      currentString += char;
    } else {
      if (currentString.length >= 4) {
        resultText += currentString + "\n";
      }
      currentString = "";
    }
    i++;
  }
  if (currentString.length >= 4) {
    resultText += currentString + "\n";
  }

  return cleanExtractedText(resultText);
}

function cleanExtractedText(text: string): string {
  const lines = text.split("\n");
  const cleanedLines = lines
    .map(line => line.trim())
    .filter(line => {
      if (line.length < 3) return false;
      // Filter out common Word file layout metadata words
      if (
        line.includes("Normal.dotm") || 
        line.includes("Microsoft Word") || 
        line.includes("Title") || 
        line.includes("Creator") ||
        line.startsWith("WordDocument") ||
        line.includes("DocumentSummaryInformation")
      ) {
        return false;
      }
      // Require at least one Hebrew or English letter
      return /[a-zA-Z\u0590-\u05FF]/.test(line);
    });

  return cleanedLines.join("\n");
}

/** Extract plain text from PDF, Word, or plain-text document files. */
export async function extractTextFromDocumentFile(file: File): Promise<string | null> {
  if (file.type === 'text/plain' || file.name.endsWith('.txt')) {
    return file.text();
  }

  if (file.name.endsWith('.pdf') || file.type === 'application/pdf') {
    const { extractTextFromPdfBlob } = await import('@/utils/google-drive');
    return extractTextFromPdfBlob(file);
  }

  if (file.name.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const mammoth = await import('mammoth');
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    return result.value || null;
  }

  if (file.name.endsWith('.doc') || file.type === 'application/msword') {
    const arrayBuffer = await file.arrayBuffer();
    const text = extractTextFromDocBinary(arrayBuffer);
    return text.trim().length > 0 ? text : null;
  }

  return null;
}
