"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const imageSize = require("./index");

function pngHeader(width, height) {
  const input = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(input);
  input.writeUInt32BE(width, 16);
  input.writeUInt32BE(height, 20);
  return input;
}

test("reads PNG dimensions from a buffer", () => {
  assert.deepEqual(imageSize(pngHeader(320, 180)), {
    width: 320,
    height: 180,
    type: "png",
  });
});

test("reads PNG dimensions from a file path", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "image-size-safe-"));
  const file = path.join(directory, "asset.png");
  try {
    fs.writeFileSync(file, pngHeader(1024, 1024));
    assert.deepEqual(imageSize(file), {
      width: 1024,
      height: 1024,
      type: "png",
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("rejects malformed image data without looping", () => {
  const malformed = Buffer.from("icns00000000", "ascii");
  assert.throws(() => imageSize(malformed), /unsupported image type/);
});