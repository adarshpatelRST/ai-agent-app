import crypto from 'node:crypto';
import zlib from 'node:zlib';

export interface UploadedFilePayload {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

export interface ParsedUploadedDocument {
  filename: string;
  mimeType: string;
  detectedFormat: string;
  magicBytesValid: boolean;
  sha256Short: string;
  sizeKb: number;
  dimensions?: string;
  producerOrSoftware?: string;
  extractedTextSnippet: string;
  extractedFields: {
    legalName: string;
    panNumber: string;
    gstin: string;
    dobOrIncDate: string;
    address: string;
    invoiceNumber: string;
    invoiceDate: string;
    subtotalInr: number;
    totalAmountInr: number;
  };
  tamperingSignals: Array<{
    signal: string;
    severity: 'None' | 'Low' | 'High';
    detail: string;
  }>;
  hasReadableText: boolean;
}

const PAN_FINDER = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/g;
const GSTIN_FINDER = /\b(\d{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/g;
const ISO_DATE_FINDER = /\b(19\d{2}|20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/g;
const DMY_DATE_FINDER = /\b(0?[1-9]|[12]\d|3[01])[-/](0?[1-9]|1[0-2])[-/](19\d{2}|20\d{2})\b/g;
const INVOICE_NO_FINDER = /(?:invoice\s*(?:no|num|number|#)?\s*[:\-]?\s*)([A-Z0-9\/\-]{4,24})/i;

function detectMagicFormat(buf: Buffer, mimeType: string): { format: string; valid: boolean } {
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF') {
    return { format: 'PDF', valid: mimeType === 'application/pdf' || mimeType === '' };
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { format: 'PNG', valid: mimeType.includes('png') || mimeType.startsWith('image/') };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { format: 'JPEG', valid: mimeType.includes('jpeg') || mimeType.includes('jpg') || mimeType.startsWith('image/') };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { format: 'WEBP', valid: mimeType.includes('webp') || mimeType.startsWith('image/') };
  }
  if (mimeType.startsWith('text/') || mimeType === 'application/json' || mimeType === 'image/svg+xml') {
    return { format: 'TEXT', valid: true };
  }
  return { format: 'UNKNOWN', valid: false };
}

function readPngDimensions(buf: Buffer): string | undefined {
  if (buf.length >= 24 && buf.subarray(12, 16).toString('ascii') === 'IHDR') {
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    return `${w} × ${h} px`;
  }
  return undefined;
}

function readJpegDimensions(buf: Buffer): string | undefined {
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      const h = buf.readUInt16BE(offset + 5);
      const w = buf.readUInt16BE(offset + 7);
      return `${w} × ${h} px`;
    }
    if (offset + 4 >= buf.length) break;
    const segLen = buf.readUInt16BE(offset + 2);
    if (segLen < 2) break;
    offset += 2 + segLen;
  }
  return undefined;
}

function extractPdfTextAndMeta(buf: Buffer): { text: string; producer?: string; creator?: string } {
  const latin = buf.toString('latin1');
  const producerMatch = /\/Producer\s*\(([^)]{1,120})\)/.exec(latin);
  const creatorMatch = /\/Creator\s*\(([^)]{1,120})\)/.exec(latin);

  const chunks: string[] = [];

  // Extract uncompressed PDF literal strings inside (...) from text blocks
  const collectStrings = (src: string) => {
    const regex = /\(([^()\\]{2,140})\)/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(src)) !== null) {
      const cleaned = m[1].replace(/[^\x20-\x7E]/g, ' ').trim();
      if (cleaned.length >= 2 && /[a-zA-Z0-9]/.test(cleaned)) {
        chunks.push(cleaned);
      }
    }
  };

  collectStrings(latin);

  // Decompress FlateDecode streams to read standard PDF text content
  let searchPos = 0;
  let streamCount = 0;
  while (streamCount < 40) {
    const streamIdx = latin.indexOf('stream', searchPos);
    if (streamIdx === -1) break;
    let dataStart = streamIdx + 6;
    if (latin[dataStart] === '\r' && latin[dataStart + 1] === '\n') dataStart += 2;
    else if (latin[dataStart] === '\n') dataStart += 1;
    const endIdx = latin.indexOf('endstream', dataStart);
    if (endIdx === -1) break;

    const slice = buf.subarray(dataStart, endIdx);
    try {
      const inflated = zlib.inflateSync(slice).toString('latin1');
      collectStrings(inflated);
    } catch {
      // Non-flate or image stream; skip safely
    }
    searchPos = endIdx + 9;
    streamCount++;
  }

  return {
    text: chunks.join(' ').replace(/\s+/g, ' ').trim(),
    producer: producerMatch?.[1]?.replace(/[^\x20-\x7E]/g, '').trim(),
    creator: creatorMatch?.[1]?.replace(/[^\x20-\x7E]/g, '').trim(),
  };
}

function normalizeDateToIso(raw: string): string {
  const iso = /^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(raw.trim());
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw.trim());
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return raw;
}

function parseAmounts(text: string): { subtotalInr: number; totalAmountInr: number } {
  const totalRegex = /(?:grand\s*total|total\s*amount|invoice\s*total|net\s*payable|total)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i;
  const subRegex = /(?:sub\s*total|taxable\s*value|subtotal)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i;

  const totalMatch = totalRegex.exec(text);
  const subMatch = subRegex.exec(text);

  const parseNum = (s?: string) => (s ? Number(s.replace(/,/g, '')) || 0 : 0);
  const totalAmountInr = parseNum(totalMatch?.[1]);
  const subtotalInr = parseNum(subMatch?.[1]);
  return { subtotalInr, totalAmountInr };
}

function parseLabeledValue(text: string, labelPattern: RegExp): string | undefined {
  const m = labelPattern.exec(text);
  return m?.[1]?.trim();
}

/**
 * Inspects an uploaded file's real binary headers, metadata, dimensions, and
 * readable text/PDF streams so uploaded documents are genuinely analyzed.
 */
export function inspectUploadedDocument(file: UploadedFilePayload): ParsedUploadedDocument {
  const buf = Buffer.from(file.base64, 'base64');
  const sha256Short = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
  const sizeKb = Math.max(1, Math.round(buf.length / 1024));
  const magic = detectMagicFormat(buf, file.mimeType);

  let dimensions: string | undefined;
  let producerOrSoftware: string | undefined;
  let extractedText = '';

  let rawTextForLabels = '';

  if (magic.format === 'PNG') {
    dimensions = readPngDimensions(buf);
    const ascii = buf.toString('latin1');
    const swMatch = /(Adobe Photoshop[^ \x00-\x1f]{0,40}|GIMP[^ \x00-\x1f]{0,30}|Canva|Illustrator|Skia|Figma)/i.exec(ascii);
    if (swMatch) producerOrSoftware = swMatch[1];
  } else if (magic.format === 'JPEG') {
    dimensions = readJpegDimensions(buf);
    const ascii = buf.toString('latin1');
    const swMatch = /(Adobe Photoshop[^ \x00-\x1f]{0,40}|GIMP[^ \x00-\x1f]{0,30}|Canva|Illustrator|Lightroom)/i.exec(ascii);
    if (swMatch) producerOrSoftware = swMatch[1];
  } else if (magic.format === 'PDF') {
    const pdf = extractPdfTextAndMeta(buf);
    extractedText = pdf.text;
    rawTextForLabels = pdf.text;
    producerOrSoftware = [pdf.producer, pdf.creator].filter(Boolean).join(' / ') || undefined;
  } else if (magic.format === 'TEXT') {
    rawTextForLabels = buf.toString('utf8');
    extractedText = rawTextForLabels.replace(/\s+/g, ' ').trim();
  }

  // Fallback scan for any readable UTF-8/XMP text in images if still empty
  const textForRegex = extractedText || buf.toString('latin1').replace(/[^\x20-\x7E]/g, ' ');
  const hasReadableText = extractedText.length >= 12;

  const gstMatches = Array.from(textForRegex.matchAll(GSTIN_FINDER)).map((m) => m[1]);
  const panMatches = Array.from(textForRegex.matchAll(PAN_FINDER)).map((m) => m[1]);
  const isoDates = Array.from(textForRegex.matchAll(ISO_DATE_FINDER)).map((m) => normalizeDateToIso(m[0]));
  const dmyDates = Array.from(textForRegex.matchAll(DMY_DATE_FINDER)).map((m) => normalizeDateToIso(m[0]));
  const allDates = [...isoDates, ...dmyDates];

  const gstin = gstMatches[0] ?? 'Not detected';
  const panNumber = panMatches[0] ?? (gstin !== 'Not detected' ? gstin.slice(2, 12) : 'Not detected');
  const invMatch = INVOICE_NO_FINDER.exec(extractedText);
  const { subtotalInr, totalAmountInr } = parseAmounts(extractedText);

  const nameFromText =
    parseLabeledValue(rawTextForLabels, /(?:company|vendor|legal\s*name|bill\s*to|name)\s*[:\-]\s*([^\r\n:]{3,60})/i) ??
    file.filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

  const addrFromText =
    parseLabeledValue(rawTextForLabels, /(?:address|location)\s*[:\-]\s*([^\r\n:]{6,90})/i) ??
    (hasReadableText ? 'Not explicitly labeled in document text' : 'Visual scan required (image raster)');

  const tamperingSignals: ParsedUploadedDocument['tamperingSignals'] = [];

  if (!magic.valid) {
    tamperingSignals.push({
      signal: 'File Extension / Magic-Byte Mismatch',
      severity: 'High',
      detail: `Declared MIME "${file.mimeType || 'unknown'}" does not match binary header (${magic.format}) for ${file.filename}.`,
    });
  }

  if (producerOrSoftware && /(photoshop|gimp|canva|illustrator)/i.test(producerOrSoftware)) {
    tamperingSignals.push({
      signal: 'Image Editor Software Signature',
      severity: 'High',
      detail: `File metadata contains "${producerOrSoftware}", indicating manual graphic editing rather than ERP/camera capture.`,
    });
  }

  if (subtotalInr > 0 && totalAmountInr > 0) {
    const expected18 = Math.round(subtotalInr * 1.18);
    const diffRatio = Math.abs(totalAmountInr - subtotalInr) / subtotalInr;
    if (totalAmountInr < subtotalInr || (diffRatio > 0.01 && Math.abs(expected18 - totalAmountInr) > 5 && diffRatio > 0.3)) {
      tamperingSignals.push({
        signal: 'Tax / Total Arithmetic Anomaly',
        severity: 'High',
        detail: `Extracted subtotal ₹${subtotalInr.toLocaleString('en-IN')} vs. total ₹${totalAmountInr.toLocaleString('en-IN')} is outside expected GST bounds.`,
      });
    }
  }

  if (tamperingSignals.length === 0) {
    tamperingSignals.push({
      signal: 'Binary Container & Metadata Verified',
      severity: 'None',
      detail: `${magic.format} (${sizeKb} KB${dimensions ? `, ${dimensions}` : ''}, SHA-256 ${sha256Short})${producerOrSoftware ? ` generated by ${producerOrSoftware}` : ''} shows no editor tampering markers.`,
    });
  }

  return {
    filename: file.filename,
    mimeType: file.mimeType,
    detectedFormat: magic.format,
    magicBytesValid: magic.valid,
    sha256Short,
    sizeKb,
    dimensions,
    producerOrSoftware,
    extractedTextSnippet: extractedText.slice(0, 320),
    extractedFields: {
      legalName: nameFromText,
      panNumber,
      gstin,
      dobOrIncDate: allDates[1] ?? allDates[0] ?? 'Not detected',
      address: addrFromText,
      invoiceNumber: invMatch?.[1] ?? (hasReadableText ? 'Not detected' : 'N/A'),
      invoiceDate: allDates[0] ?? 'Not detected',
      subtotalInr,
      totalAmountInr,
    },
    tamperingSignals,
    hasReadableText,
  };
}
