"use strict";

const fs = require("node:fs");

const MAX_INPUT_SIZE = 512 * 1024;

function ascii(input, start, end) {
  return Buffer.from(input.subarray(start, end)).toString("ascii");
}

function ensure(input, minimum, type) {
  if (input.length < minimum) {
    throw new TypeError(`truncated ${type} image`);
  }
}

function png(input) {
  ensure(input, 24, "PNG");
  return {
    width: input.readUInt32BE(16),
    height: input.readUInt32BE(20),
    type: "png",
  };
}

function gif(input) {
  ensure(input, 10, "GIF");
  return {
    width: input.readUInt16LE(6),
    height: input.readUInt16LE(8),
    type: "gif",
  };
}

function bmp(input) {
  ensure(input, 26, "BMP");
  return {
    width: Math.abs(input.readInt32LE(18)),
    height: Math.abs(input.readInt32LE(22)),
    type: "bmp",
  };
}

function ico(input) {
  ensure(input, 8, "ICO");
  return {
    width: input[6] || 256,
    height: input[7] || 256,
    type: "ico",
  };
}

function psd(input) {
  ensure(input, 22, "PSD");
  return {
    width: input.readUInt32BE(18),
    height: input.readUInt32BE(14),
    type: "psd",
  };
}

function jpeg(input) {
  ensure(input, 4, "JPEG");
  const startOfFrame = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);
  let offset = 2;

  while (offset + 3 < input.length) {
    if (input[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < input.length && input[offset] === 0xff) offset += 1;
    const marker = input[offset++];
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    ensure(input.subarray(offset), 2, "JPEG");
    const segmentLength = input.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > input.length) {
      throw new TypeError("invalid JPEG segment length");
    }
    if (startOfFrame.has(marker)) {
      ensure(input.subarray(offset), 7, "JPEG");
      return {
        width: input.readUInt16BE(offset + 5),
        height: input.readUInt16BE(offset + 3),
        type: "jpg",
      };
    }
    offset += segmentLength;
  }

  throw new TypeError("JPEG dimensions not found");
}

function webp(input) {
  ensure(input, 30, "WebP");
  const chunk = ascii(input, 12, 16);
  if (chunk === "VP8X") {
    return {
      width: 1 + input.readUIntLE(24, 3),
      height: 1 + input.readUIntLE(27, 3),
      type: "webp",
    };
  }
  if (chunk === "VP8L") {
    ensure(input, 25, "WebP");
    if (input[20] !== 0x2f) throw new TypeError("invalid WebP lossless header");
    const bits = input.readUInt32LE(21);
    return {
      width: 1 + (bits & 0x3fff),
      height: 1 + ((bits >>> 14) & 0x3fff),
      type: "webp",
    };
  }
  if (chunk === "VP8 " && input[23] === 0x9d && input[24] === 0x01 && input[25] === 0x2a) {
    return {
      width: input.readUInt16LE(26) & 0x3fff,
      height: input.readUInt16LE(28) & 0x3fff,
      type: "webp",
    };
  }
  throw new TypeError("unsupported WebP encoding");
}

function svg(input) {
  const source = input.toString("utf8", 0, MAX_INPUT_SIZE);
  const root = source.match(/<svg\b[^>]*>/i)?.[0];
  if (!root) throw new TypeError("invalid SVG image");

  const width = root.match(/\bwidth\s*=\s*["']?([\d.]+)/i);
  const height = root.match(/\bheight\s*=\s*["']?([\d.]+)/i);
  if (width && height) {
    return { width: Number(width[1]), height: Number(height[1]), type: "svg" };
  }

  const viewBox = root.match(/\bviewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (viewBox) {
    return { width: Number(viewBox[1]), height: Number(viewBox[2]), type: "svg" };
  }
  throw new TypeError("SVG dimensions not found");
}

function calculate(rawInput) {
  const input = Buffer.isBuffer(rawInput)
    ? rawInput
    : Buffer.from(rawInput.buffer, rawInput.byteOffset, rawInput.byteLength);

  if (input.length > MAX_INPUT_SIZE) {
    throw new TypeError("image header exceeds maximum input size");
  }
  if (input.length >= 24 && input.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return png(input);
  if (input.length >= 10 && /^GIF8[79]a$/.test(ascii(input, 0, 6))) return gif(input);
  if (input.length >= 2 && input[0] === 0xff && input[1] === 0xd8) return jpeg(input);
  if (input.length >= 30 && ascii(input, 0, 4) === "RIFF" && ascii(input, 8, 12) === "WEBP") return webp(input);
  if (input.length >= 26 && ascii(input, 0, 2) === "BM") return bmp(input);
  if (input.length >= 8 && input.readUInt16LE(0) === 0 && [1, 2].includes(input.readUInt16LE(2))) return ico(input);
  if (input.length >= 22 && ascii(input, 0, 4) === "8BPS") return psd(input);
  if (input.length >= 5 && /^\s*<svg\b/i.test(input.toString("utf8", 0, Math.min(input.length, 256)))) return svg(input);
  throw new TypeError("unsupported image type");
}

function imageSize(input) {
  if (typeof input === "string") {
    const descriptor = fs.openSync(input, "r");
    try {
      const length = Math.min(fs.fstatSync(descriptor).size, MAX_INPUT_SIZE);
      if (length === 0) throw new TypeError("empty image file");
      const data = Buffer.allocUnsafe(length);
      fs.readSync(descriptor, data, 0, length, 0);
      return calculate(data);
    } finally {
      fs.closeSync(descriptor);
    }
  }
  if (input instanceof Uint8Array) return calculate(input);
  throw new TypeError("input must be a Uint8Array or file path");
}

module.exports = imageSize;
module.exports.default = imageSize;
module.exports.imageSize = imageSize;