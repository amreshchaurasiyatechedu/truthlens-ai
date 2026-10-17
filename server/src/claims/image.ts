import { HttpError } from "../middleware/index.js";
import { inflateSync } from "node:zlib";

const MAX_IMAGE_PIXELS = 16_000_000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_PNG_DECODED_BYTES = 64 * 1024 * 1024;

export type ImageCheck = {
  name: string;
  status: "passed" | "failed" | "info" | "completed" | "not-requested" | "not-configured" | "unavailable";
  details: string;
};

export type ImageInspection = {
  format: "JPEG" | "PNG" | "WebP" | "Unknown";
  width: number | null;
  height: number | null;
  fileSizeBytes: number;
  metadata: {
    capturedAt: string | null;
    cameraMake: string | null;
    cameraModel: string | null;
    software: string | null;
  };
  checks: ImageCheck[];
};

export function hasImageSignature(mime: string, bytes: Buffer): boolean {
  if (mime === "image/png") {
    return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mime === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === "image/webp") {
    return bytes.length >= 12
      && bytes.toString("ascii", 0, 4) === "RIFF"
      && bytes.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readTiffMetadata(bytes: Buffer, start: number): ImageInspection["metadata"] {
  const empty = { capturedAt: null, cameraMake: null, cameraModel: null, software: null };
  if (start < 0 || start + 8 > bytes.length) return empty;
  const byteOrder = bytes.toString("ascii", start, start + 2);
  if (byteOrder !== "II" && byteOrder !== "MM") return empty;
  const little = byteOrder === "II";
  const u16 = (offset: number) => offset >= 0 && offset + 2 <= bytes.length
    ? (little ? bytes.readUInt16LE(offset) : bytes.readUInt16BE(offset))
    : null;
  const u32 = (offset: number) => offset >= 0 && offset + 4 <= bytes.length
    ? (little ? bytes.readUInt32LE(offset) : bytes.readUInt32BE(offset))
    : null;
  if (u16(start + 2) !== 42) return empty;
  const firstIfd = u32(start + 4);
  if (firstIfd === null) return empty;
  const base = start;
  const offsets = [base + firstIfd];
  const values = new Map<number, string>();
  for (let directoryIndex = 0; directoryIndex < offsets.length && directoryIndex < 2; directoryIndex += 1) {
    const directory = offsets[directoryIndex];
    const count = u16(directory);
    if (count === null || count > 512) continue;
    for (let index = 0; index < count; index += 1) {
      const entry = directory + 2 + index * 12;
      const tag = u16(entry);
      const type = u16(entry + 2);
      const itemCount = u32(entry + 4);
      if (tag === null || type === null || itemCount === null) continue;
      if (tag === 0x8769 && type === 4) {
        const exifOffset = u32(entry + 8);
        if (exifOffset !== null && offsets.length < 2) offsets.push(base + exifOffset);
      }
      const tagNames: Record<number, string> = {
        0x010f: "cameraMake",
        0x0110: "cameraModel",
        0x0131: "software",
        0x9003: "capturedAt",
        0x0132: "capturedAt",
      };
      if (!tagNames[tag] || type !== 2 || itemCount === 0 || itemCount > 512) continue;
      const dataOffset = itemCount <= 4 ? entry + 8 : base + (u32(entry + 8) ?? bytes.length);
      if (dataOffset < base || dataOffset + itemCount > bytes.length) continue;
      const value = bytes.toString("ascii", dataOffset, dataOffset + itemCount).replace(/\0+$/, "").trim();
      if (value) values.set(tag, value);
    }
  }
  return {
    cameraMake: values.get(0x010f) ?? null,
    cameraModel: values.get(0x0110) ?? null,
    software: values.get(0x0131) ?? null,
    capturedAt: values.get(0x9003) ?? values.get(0x0132) ?? null,
  };
}

function inspectPng(bytes: Buffer): { integrity: boolean; width: number | null; height: number | null; metadata: ImageInspection["metadata"] } {
  let offset = PNG_SIGNATURE.length;
  let width: number | null = null;
  let height: number | null = null;
  let integrity = true;
  let foundHeader = false;
  let foundImageData = false;
  let foundEnd = false;
  const imageData: Buffer[] = [];
  let metadata: ImageInspection["metadata"] = { capturedAt: null, cameraMake: null, cameraModel: null, software: null };
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (end > bytes.length || length > 4_000_000) {
      integrity = false;
      break;
    }
    const dataStart = offset + 8;
    const data = bytes.subarray(dataStart, dataStart + length);
    const actualCrc = bytes.readUInt32BE(dataStart + length);
    if (crc32(bytes.subarray(offset + 4, dataStart + length)) !== actualCrc) integrity = false;
    if (!foundHeader) {
      if (type !== "IHDR" || length !== 13) integrity = false;
      else {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
        foundHeader = true;
      }
    } else if (type === "IHDR") {
      integrity = false;
    }
    if (type === "IDAT") {
      foundImageData = true;
      imageData.push(data);
    }
    if (type === "tEXt") {
      const separator = data.indexOf(0);
      if (separator >= 0) {
        const key = data.toString("latin1", 0, separator).toLowerCase();
        const value = data.toString("latin1", separator + 1).replace(/\0/g, "").trim();
        if (key === "software") metadata.software = value.slice(0, 200);
        if (key === "creation time" || key === "date:create") metadata.capturedAt = value.slice(0, 100);
      }
    }
    offset = end;
    if (type === "IEND") {
      foundEnd = length === 0 && offset === bytes.length && foundImageData;
      break;
    }
  }
  if (foundEnd && width && height) {
    try {
      const header = bytes.subarray(PNG_SIGNATURE.length + 8, PNG_SIGNATURE.length + 21);
      const colorType = header[9];
      const channelsByColorType: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
      const channels = channelsByColorType[colorType];
      const bitDepth = header[8];
      const allowedBitDepths: Record<number, number[]> = {
        0: [1, 2, 4, 8, 16],
        2: [8, 16],
        3: [1, 2, 4, 8],
        4: [8, 16],
        6: [8, 16],
      };
      if (!channels || !allowedBitDepths[colorType]?.includes(bitDepth) || header[10] !== 0 || header[11] !== 0 || header[12] > 1) {
        integrity = false;
      }
      const decoded = inflateSync(Buffer.concat(imageData), { maxOutputLength: MAX_PNG_DECODED_BYTES });
      if (decoded.length === 0) integrity = false;
      if (header[12] === 0 && channels && allowedBitDepths[colorType]?.includes(bitDepth)) {
        const rowBytes = Math.ceil(width * channels * bitDepth / 8) + 1;
        if (decoded.length !== rowBytes * height) {
          integrity = false;
        } else {
          for (let row = 0; row < height; row += 1) {
            if (decoded[row * rowBytes] > 4) integrity = false;
          }
        }
      }
    } catch {
      integrity = false;
    }
  }
  return { integrity: integrity && foundHeader && foundEnd, width, height, metadata };
}

function inspectJpeg(bytes: Buffer): { integrity: boolean; width: number | null; height: number | null; metadata: ImageInspection["metadata"] } {
  let offset = 2;
  let width: number | null = null;
  let height: number | null = null;
  let metadata: ImageInspection["metadata"] = { capturedAt: null, cameraMake: null, cameraModel: null, software: null };
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === 0xda) {
      if (offset + 2 > bytes.length) break;
      const scanLength = bytes.readUInt16BE(offset);
      const scanStart = offset + scanLength;
      const endsWithMarker = bytes.length >= 2 && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
      return { integrity: scanLength >= 6 && scanStart < bytes.length - 2 && endsWithMarker, width, height, metadata };
    }
    if (marker === 0xd9 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) break;
    const segmentLength = bytes.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;
    const dataStart = offset + 2;
    const dataEnd = offset + segmentLength;
    if ((marker === 0xe1) && bytes.toString("ascii", dataStart, dataStart + 6) === "Exif\0\0") {
      metadata = readTiffMetadata(bytes.subarray(0, dataEnd), dataStart + 6);
    }
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && segmentLength >= 7) {
      height = bytes.readUInt16BE(dataStart + 1);
      width = bytes.readUInt16BE(dataStart + 3);
    }
    offset += segmentLength;
  }
  return { integrity: false, width, height, metadata };
}

function inspectWebp(bytes: Buffer): { integrity: boolean; width: number | null; height: number | null; metadata: ImageInspection["metadata"] } {
  const declaredSize = bytes.readUInt32LE(4);
  let offset = 12;
  let width: number | null = null;
  let height: number | null = null;
  let integrity = declaredSize === bytes.length - 8;
  let hasImageChunk = false;
  let metadata: ImageInspection["metadata"] = { capturedAt: null, cameraMake: null, cameraModel: null, software: null };
  while (offset + 8 <= bytes.length) {
    const type = bytes.toString("ascii", offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const end = dataStart + length;
    const paddedEnd = end + (length % 2);
    if (end > bytes.length || paddedEnd > bytes.length) {
      integrity = false;
      break;
    }
    const data = bytes.subarray(dataStart, end);
    if (type === "VP8X" && length >= 10) {
      width = 1 + data.readUIntLE(4, 3);
      height = 1 + data.readUIntLE(7, 3);
    } else if (type === "VP8 " && length >= 10 && data[3] === 0x9d && data[4] === 0x01 && data[5] === 0x2a) {
      width = data.readUInt16LE(6) & 0x3fff;
      height = data.readUInt16LE(8) & 0x3fff;
      hasImageChunk = true;
    } else if (type === "VP8L" && length >= 5 && data[0] === 0x2f) {
      width = 1 + data[1] + ((data[2] & 0x3f) << 8);
      height = 1 + (data[2] >> 6) + (data[3] << 2) + ((data[4] & 0x0f) << 10);
      hasImageChunk = true;
    } else if (type === "EXIF") {
      const exifStart = data.toString("ascii", 0, 6) === "Exif\0\0" ? dataStart + 6 : dataStart;
      metadata = readTiffMetadata(bytes.subarray(0, end), exifStart);
    }
    offset = paddedEnd;
  }
  return { integrity: integrity && offset === bytes.length && hasImageChunk, width, height, metadata };
}

export function inspectImage(mime: string, bytes: Buffer): ImageInspection {
  const format = mime === "image/jpeg" ? "JPEG" : mime === "image/png" ? "PNG" : mime === "image/webp" ? "WebP" : "Unknown";
  const signatureValid = hasImageSignature(mime, bytes);
  const structural = signatureValid
    ? format === "PNG" ? inspectPng(bytes) : format === "JPEG" ? inspectJpeg(bytes) : inspectWebp(bytes)
    : { integrity: false, width: null, height: null, metadata: { capturedAt: null, cameraMake: null, cameraModel: null, software: null } };
  const dimensionsAvailable = structural.width !== null && structural.height !== null && structural.width > 0 && structural.height > 0;
  const pixelCount = dimensionsAvailable ? structural.width! * structural.height! : 0;
  const dimensionsSafe = dimensionsAvailable && pixelCount <= MAX_IMAGE_PIXELS && structural.width! <= 20_000 && structural.height! <= 20_000;
  const checks: ImageCheck[] = [
    { name: "File signature", status: signatureValid ? "passed" : "failed", details: signatureValid ? `The file signature matches ${format}.` : `The bytes do not match the declared ${mime} format.` },
    { name: "Container integrity", status: structural.integrity ? "passed" : "failed", details: structural.integrity ? "Required image container markers and chunk boundaries are present." : "The image container is truncated, malformed, or missing required markers." },
    { name: "Dimensions and pixel limit", status: dimensionsSafe ? "passed" : dimensionsAvailable ? "failed" : "unavailable", details: dimensionsSafe ? `${structural.width} × ${structural.height} pixels (${pixelCount.toLocaleString()} total).` : dimensionsAvailable ? "The image exceeds the configured dimension or pixel-count safety limit." : "Image dimensions could not be read from the file structure." },
    { name: "Embedded metadata", status: "info", details: Object.values(structural.metadata).some(Boolean) ? "Metadata fields were found; they are user-editable and do not prove authenticity." : "No supported camera or capture metadata was found. Metadata can be removed or edited." },
  ];
  return { format, width: structural.width, height: structural.height, fileSizeBytes: bytes.length, metadata: structural.metadata, checks };
}

export function assertImageIntegrity(inspection: ImageInspection): void {
  if (inspection.checks.some((check) => check.name === "File signature" && check.status === "failed") ||
      inspection.checks.some((check) => check.name === "Container integrity" && check.status === "failed") ||
      inspection.checks.some((check) => check.name === "Dimensions and pixel limit" && check.status !== "passed")) {
    throw new HttpError(400, "The uploaded image failed local integrity or size checks. Choose a valid, supported JPG, PNG, or WebP image.");
  }
}
