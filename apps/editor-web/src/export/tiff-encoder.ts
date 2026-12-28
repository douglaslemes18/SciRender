/**
 * Pure TypeScript, zero-dependency baseline TIFF 6.0 (uncompressed RGB, 300/600 DPI)
 * and PostScript Level 3 EPS (RGB or CMYK colorimage) encoders.
 *
 * Output files open natively in Adobe Photoshop, Illustrator, GIMP, ImageJ/Fiji,
 * LaTeX (`graphicx`), and meet strict journal DPI metadata tags.
 */

function compositeRgbaOnWhite(
  rgba: Uint8ClampedArray,
  pixelCount: number
): Uint8Array {
  const rgb = new Uint8Array(pixelCount * 3);
  for (let i = 0; i < pixelCount; i++) {
    const si = i * 4;
    const di = i * 3;
    const a = (rgba[si + 3] ?? 255) / 255;
    const inv = 1 - a;
    rgb[di] = Math.round((rgba[si] ?? 255) * a + 255 * inv);
    rgb[di + 1] = Math.round((rgba[si + 1] ?? 255) * a + 255 * inv);
    rgb[di + 2] = Math.round((rgba[si + 2] ?? 255) * a + 255 * inv);
  }
  return rgb;
}

/**
 * Encodes RGBA ImageData into a standards-compliant baseline RGB TIFF 6.0 Blob
 * with physical DPI metadata (`XResolution`, `YResolution`, `ResolutionUnit=2` inch).
 */
export function encodeRgbaToTiffBlob(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  dpi: number
): Blob {
  const pixelCount = width * height;
  const rgb = compositeRgbaOnWhite(rgba, pixelCount);
  const softwareStr = 'SciRender Local Studio\0';
  const softwareBytes = new TextEncoder().encode(softwareStr);

  // Header (8) + IFD (2 + 12*12 + 4 = 150) + extra values + pixel data
  const numEntries = 12;
  const ifdOffset = 8;
  const ifdSize = 2 + numEntries * 12 + 4;
  let cursor = ifdOffset + ifdSize;

  const bitsOffset = cursor; // 3 shorts = 6 bytes
  cursor += 6;
  const xResOffset = cursor; // 2 uint32 = 8 bytes
  cursor += 8;
  const yResOffset = cursor; // 2 uint32 = 8 bytes
  cursor += 8;
  const softwareOffset = cursor;
  cursor += softwareBytes.length + (softwareBytes.length % 2); // word-aligned
  const pixelOffset = cursor;

  const totalSize = pixelOffset + rgb.length;
  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // Little-endian TIFF header ("II", 42, IFD offset)
  bytes[0] = 0x49;
  bytes[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  let pos = ifdOffset;
  view.setUint16(pos, numEntries, true);
  pos += 2;

  const writeEntry = (
    tag: number,
    type: number,
    count: number,
    valueOrOffset: number
  ) => {
    view.setUint16(pos, tag, true);
    view.setUint16(pos + 2, type, true);
    view.setUint32(pos + 4, count, true);
    if (type === 3 && count === 1) {
      view.setUint16(pos + 8, valueOrOffset, true);
      view.setUint16(pos + 10, 0, true);
    } else {
      view.setUint32(pos + 8, valueOrOffset, true);
    }
    pos += 12;
  };

  // TIFF tags MUST be written in ascending tag order
  writeEntry(256, 4, 1, width); // ImageWidth (LONG)
  writeEntry(257, 4, 1, height); // ImageLength (LONG)
  writeEntry(258, 3, 3, bitsOffset); // BitsPerSample (3x SHORT = 8,8,8)
  writeEntry(259, 3, 1, 1); // Compression (1 = uncompressed)
  writeEntry(262, 3, 1, 2); // PhotometricInterpretation (2 = RGB)
  writeEntry(273, 4, 1, pixelOffset); // StripOffsets
  writeEntry(277, 3, 1, 3); // SamplesPerPixel
  writeEntry(278, 4, 1, height); // RowsPerStrip
  writeEntry(279, 4, 1, rgb.length); // StripByteCounts
  writeEntry(282, 5, 1, xResOffset); // XResolution (RATIONAL)
  writeEntry(283, 5, 1, yResOffset); // YResolution (RATIONAL)
  writeEntry(296, 3, 1, 2); // ResolutionUnit (2 = inch)
  view.setUint32(pos, 0, true); // Next IFD = none

  // BitsPerSample = 8, 8, 8
  view.setUint16(bitsOffset, 8, true);
  view.setUint16(bitsOffset + 2, 8, true);
  view.setUint16(bitsOffset + 4, 8, true);

  // XResolution & YResolution rationals
  const dpiInt = Math.max(1, Math.round(dpi));
  view.setUint32(xResOffset, dpiInt, true);
  view.setUint32(xResOffset + 4, 1, true);
  view.setUint32(yResOffset, dpiInt, true);
  view.setUint32(yResOffset + 4, 1, true);

  bytes.set(softwareBytes, softwareOffset);
  bytes.set(rgb, pixelOffset);

  return new Blob([buf], { type: 'image/tiff' });
}

const HEX_CHARS = '0123456789ABCDEF';

function byteToHex(b: number): string {
  return HEX_CHARS[(b >> 4) & 0x0f]! + HEX_CHARS[b & 0x0f]!;
}

/**
 * Encodes RGBA ImageData into a PostScript Level 3 EPS file (`%!PS-Adobe-3.0 EPSF-3.0`)
 * sized in exact PostScript points (`1 pt = 1/72 in`), supporting either `rgb` or
 * true 4-channel `cmyk` (`colorimage`) for strict journal print pipelines.
 */
export function encodeRgbaToEpsBlob(
  rgba: Uint8ClampedArray,
  widthPx: number,
  heightPx: number,
  widthPt: number,
  heightPt: number,
  title: string,
  colorMode: 'rgb' | 'cmyk' = 'cmyk'
): Blob {
  const safeTitle = title.replace(/[\r\n()]+/g, ' ').slice(0, 80);
  const wPt = Math.max(1, Math.round(widthPt * 100) / 100);
  const hPt = Math.max(1, Math.round(heightPt * 100) / 100);
  const channels = colorMode === 'cmyk' ? 4 : 3;

  const chunks: string[] = [
    '%!PS-Adobe-3.0 EPSF-3.0\n',
    `%%BoundingBox: 0 0 ${Math.ceil(wPt)} ${Math.ceil(hPt)}\n`,
    `%%HiResBoundingBox: 0 0 ${wPt} ${hPt}\n`,
    `%%Title: (${safeTitle})\n`,
    '%%Creator: SciRender Local Studio\n',
    '%%LanguageLevel: 3\n',
    '%%Pages: 1\n',
    `%%DocumentProcessColors: ${colorMode === 'cmyk' ? 'Cyan Magenta Yellow Black' : ''}\n`,
    '%%EndComments\n',
    'gsave\n',
    `${wPt} ${hPt} scale\n`,
    `/picstr ${widthPx * channels} string def\n`,
    `${widthPx} ${heightPx} 8 [${widthPx} 0 0 -${heightPx} 0 ${heightPx}]\n`,
    '{ currentfile picstr readhexstring pop }\n',
    `false ${channels} colorimage\n`
  ];

  // Emit hex scanlines wrapped at 76 chars per PostScript convention
  let line = '';
  const flushLine = () => {
    if (line.length > 0) {
      chunks.push(line + '\n');
      line = '';
    }
  };

  for (let i = 0; i < widthPx * heightPx; i++) {
    const si = i * 4;
    const a = (rgba[si + 3] ?? 255) / 255;
    const inv = 1 - a;
    const r = ((rgba[si] ?? 255) * a + 255 * inv) / 255;
    const g = ((rgba[si + 1] ?? 255) * a + 255 * inv) / 255;
    const b = ((rgba[si + 2] ?? 255) * a + 255 * inv) / 255;

    if (colorMode === 'cmyk') {
      const k = 1 - Math.max(r, g, b);
      let c = 0;
      let m = 0;
      let y = 0;
      if (k < 0.9999) {
        c = (1 - r - k) / (1 - k);
        m = (1 - g - k) / (1 - k);
        y = (1 - b - k) / (1 - k);
      }
      line +=
        byteToHex(Math.round(c * 255)) +
        byteToHex(Math.round(m * 255)) +
        byteToHex(Math.round(y * 255)) +
        byteToHex(Math.round(k * 255));
    } else {
      line +=
        byteToHex(Math.round(r * 255)) +
        byteToHex(Math.round(g * 255)) +
        byteToHex(Math.round(b * 255));
    }

    if (line.length >= 76) {
      flushLine();
    }
  }
  flushLine();
  chunks.push('\ngrestore\nshowpage\n%%EOF\n');

  return new Blob(chunks, { type: 'application/postscript' });
}
