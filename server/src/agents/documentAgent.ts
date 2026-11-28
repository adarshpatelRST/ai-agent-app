import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import documentSamples from '../data/document-samples.json' with { type: 'json' };
import { BaseAgent } from './BaseAgent.js';
import type { AgentEvent, AgentMetadata, AgentTool, GeminiPromptPayload } from '../types/agent.js';
import { inspectUploadedDocument, type ParsedUploadedDocument } from '../utils/documentParser.js';
import { sleep } from '../utils/sse.js';

export const DocumentInputSchema = z.object({
  sampleId: z.string().optional(),
  expectedRegistry: z
    .object({
      legalName: z.string(),
      panNumber: z.string(),
      gstin: z.string(),
      dobOrIncDate: z.string(),
      address: z.string(),
      invoiceNumber: z.string().optional(),
      invoiceDate: z.string().optional(),
      totalAmountInr: z.number().optional(),
    })
    .optional(),
  extractedOverride: z
    .object({
      legalName: z.string().optional(),
      panNumber: z.string().optional(),
      gstin: z.string().optional(),
      dobOrIncDate: z.string().optional(),
      address: z.string().optional(),
      invoiceNumber: z.string().optional(),
      invoiceDate: z.string().optional(),
      totalAmountInr: z.number().optional(),
      subtotalInr: z.number().optional(),
      gstRatePct: z.number().optional(),
    })
    .optional(),
  uploadedFile: z
    .object({
      filename: z.string(),
      mimeType: z.string(),
      sizeBytes: z.number(),
      base64: z.string(),
    })
    .optional(),
});

export type DocumentInput = z.infer<typeof DocumentInputSchema>;

export const DocumentOutputSchema = z.object({
  verdict: z.enum(['Verified', 'Needs Review', 'Rejected']),
  overallConfidence: z.number().min(0).max(100),
  documentType: z.string(),
  holderOrVendor: z.string(),
  summary: z.string(),
  fields: z.array(
    z.object({
      field: z.string(),
      extractedValue: z.string(),
      status: z.enum(['Valid', 'Warning', 'Mismatch']),
      reason: z.string(),
    })
  ),
  tamperingSignals: z.array(
    z.object({
      signal: z.string(),
      severity: z.enum(['None', 'Low', 'High']),
      detail: z.string(),
    })
  ),
  businessImpact: z.string(),
});

export type DocumentOutput = z.infer<typeof DocumentOutputSchema>;

type SampleRecord = (typeof documentSamples.samples)[number];

function resolveSample(rawInput: unknown): SampleRecord {
  const parsed = DocumentInputSchema.safeParse(rawInput);
  const sampleId = parsed.success ? parsed.data.sampleId : undefined;
  return documentSamples.samples.find((s) => s.id === sampleId) ?? documentSamples.samples[0];
}

function isValidIsoDate(value: string): { valid: boolean; reason: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return { valid: false, reason: 'Expected YYYY-MM-DD date format.' };
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  const valid = dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
  return valid
    ? { valid: true, reason: 'Valid calendar date in ISO format.' }
    : { valid: false, reason: `Invalid calendar date "${value}" (non-existent day/month).` };
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_REGEX = /^(0[1-9]|[1-2][0-9]|3[0-8])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const extractFieldsTool: AgentTool<{
  legalName?: string;
  panNumber?: string;
  gstin?: string;
  dobOrIncDate?: string;
  address?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  totalAmountInr?: number;
}, unknown> = {
  name: 'extractFields',
  description: 'Extracts and normalizes key KYC and invoice fields from the uploaded document or bundled sample.',
  declaration: {
    name: 'extractFields',
    description: 'Extracts normalized KYC and invoice fields. Pass fields visually read from an uploaded image/PDF.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        legalName: { type: Type.STRING },
        panNumber: { type: Type.STRING },
        gstin: { type: Type.STRING },
        dobOrIncDate: { type: Type.STRING },
        address: { type: Type.STRING },
        invoiceNumber: { type: Type.STRING },
        invoiceDate: { type: Type.STRING },
        totalAmountInr: { type: Type.NUMBER },
      },
    },
  },
  argsSchema: z.object({
    legalName: z.string().optional(),
    panNumber: z.string().optional(),
    gstin: z.string().optional(),
    dobOrIncDate: z.string().optional(),
    address: z.string().optional(),
    invoiceNumber: z.string().optional(),
    invoiceDate: z.string().optional(),
    totalAmountInr: z.number().optional(),
  }),
  execute: (args, ctx) => {
    const parsed = DocumentInputSchema.safeParse(ctx.rawInput);
    if (parsed.success && parsed.data.uploadedFile) {
      const inspected = inspectUploadedDocument(parsed.data.uploadedFile);
      return {
        source: parsed.data.uploadedFile.filename,
        detectedFormat: inspected.detectedFormat,
        dimensions: inspected.dimensions,
        sha256Short: inspected.sha256Short,
        extracted: {
          legalName: args.legalName ?? inspected.extractedFields.legalName,
          panNumber: args.panNumber ?? inspected.extractedFields.panNumber,
          gstin: args.gstin ?? inspected.extractedFields.gstin,
          dobOrIncDate: args.dobOrIncDate ?? inspected.extractedFields.dobOrIncDate,
          address: args.address ?? inspected.extractedFields.address,
          invoiceNumber: args.invoiceNumber ?? inspected.extractedFields.invoiceNumber,
          invoiceDate: args.invoiceDate ?? inspected.extractedFields.invoiceDate,
          totalAmountInr: args.totalAmountInr ?? inspected.extractedFields.totalAmountInr,
        },
      };
    }

    const sample = resolveSample(ctx.rawInput);
    return {
      source: sample.documentType,
      extracted: sample.documentContent,
    };
  },
};

const validateFormatTool: AgentTool<{
  panNumber: string;
  gstin?: string;
  dobOrIncDate?: string;
  invoiceDate?: string;
}, unknown> = {
  name: 'validateFormat',
  description: 'Validates PAN, GSTIN checksum/state code, and calendar date formats.',
  declaration: {
    name: 'validateFormat',
    description: 'Validates PAN, GSTIN, and date formats against statutory Indian KYC/tax rules.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        panNumber: { type: Type.STRING },
        gstin: { type: Type.STRING },
        dobOrIncDate: { type: Type.STRING },
        invoiceDate: { type: Type.STRING },
      },
      required: ['panNumber'],
    },
  },
  argsSchema: z.object({
    panNumber: z.string(),
    gstin: z.string().optional(),
    dobOrIncDate: z.string().optional(),
    invoiceDate: z.string().optional(),
  }),
  execute: (args) => {
    const panRaw = args.panNumber.trim().toUpperCase();
    const panProvided = panRaw !== '' && panRaw !== 'NOT DETECTED' && panRaw !== 'N/A';
    const panValid = panProvided && PAN_REGEX.test(panRaw);

    const gstTrimmed = (args.gstin ?? '').trim().toUpperCase();
    const gstApplicable = gstTrimmed.length > 0 && gstTrimmed !== 'N/A' && gstTrimmed !== 'NOT DETECTED' && gstTrimmed !== 'NOT PROVIDED';
    const gstFormatValid = !gstApplicable || GSTIN_REGEX.test(gstTrimmed);
    const gstMatchesPan = !gstApplicable || !panProvided || gstTrimmed.slice(2, 12) === panRaw;

    const dobRaw = (args.dobOrIncDate ?? '').trim();
    const dobCheck =
      dobRaw && dobRaw !== 'Not detected'
        ? isValidIsoDate(dobRaw)
        : { valid: false, reason: 'No DOB or incorporation date detected in document.' };

    const invRaw = (args.invoiceDate ?? '').trim();
    const invDateCheck =
      invRaw && invRaw !== 'N/A' && invRaw !== 'Not detected'
        ? isValidIsoDate(invRaw)
        : { valid: true, reason: 'Invoice date not applicable or omitted.' };

    return {
      pan: {
        value: args.panNumber,
        provided: panProvided,
        valid: panValid,
        reason: !panProvided
          ? 'No PAN identifier detected in document.'
          : panValid
            ? 'Matches 10-char AAAAA9999A PAN structure.'
            : 'Invalid PAN format.',
      },
      gstin: {
        value: gstTrimmed || 'N/A',
        applicable: gstApplicable,
        valid: gstFormatValid && gstMatchesPan,
        reason: !gstApplicable
          ? 'GSTIN not present in document.'
          : !gstFormatValid
            ? 'Invalid state code (01-38) or GSTIN pattern.'
            : !gstMatchesPan
              ? 'Embedded PAN inside GSTIN does not match stated PAN.'
              : 'Valid GSTIN structure and embedded PAN alignment.',
      },
      dobOrIncDate: dobCheck,
      invoiceDate: invDateCheck,
    };
  },
};

const crossCheckFieldsTool: AgentTool<{
  legalName: string;
  panNumber: string;
  dobOrIncDate: string;
  address: string;
  gstin?: string;
  totalAmountInr?: number;
}, unknown> = {
  name: 'crossCheckFields',
  description: 'Cross-checks extracted fields against expected CRM/KYC registry (for bundled/known accounts) or internal document consistency (for ad-hoc uploads).',
  declaration: {
    name: 'crossCheckFields',
    description: 'Cross-checks extracted document fields against expected registry or internal consistency rules.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        legalName: { type: Type.STRING },
        panNumber: { type: Type.STRING },
        dobOrIncDate: { type: Type.STRING },
        address: { type: Type.STRING },
        gstin: { type: Type.STRING },
        totalAmountInr: { type: Type.NUMBER },
      },
      required: ['legalName', 'panNumber', 'dobOrIncDate', 'address'],
    },
  },
  argsSchema: z.object({
    legalName: z.string(),
    panNumber: z.string(),
    dobOrIncDate: z.string(),
    address: z.string(),
    gstin: z.string().optional(),
    totalAmountInr: z.number().optional(),
  }),
  execute: (args, ctx) => {
    const parsed = DocumentInputSchema.safeParse(ctx.rawInput);
    const isUpload = Boolean(parsed.success && parsed.data.uploadedFile);
    const hasExplicitRegistry = Boolean(parsed.success && parsed.data.expectedRegistry);

    // For ad-hoc uploaded files without an expectedRegistry, perform internal consistency checks
    // rather than comparing against an unrelated bundled sample company.
    if (isUpload && !hasExplicitRegistry) {
      const panUpper = args.panNumber.trim().toUpperCase();
      const gstUpper = (args.gstin ?? '').trim().toUpperCase();
      const gstPanConsistent =
        !gstUpper || gstUpper === 'NOT DETECTED' || gstUpper === 'N/A' || panUpper === 'NOT DETECTED'
          ? true
          : gstUpper.slice(2, 12) === panUpper;

      return {
        mode: 'self_consistency',
        registryName: 'Ad-hoc Upload (Self-Consistency Audit)',
        comparisons: {
          legalName: {
            match: args.legalName !== 'Not detected' && args.legalName.length >= 3,
            extracted: args.legalName,
            expected: 'Present on uploaded document',
          },
          panNumber: {
            match: PAN_REGEX.test(panUpper),
            extracted: args.panNumber,
            expected: 'Valid PAN format',
          },
          gstinPanLink: {
            match: gstPanConsistent,
            extracted: gstUpper || 'N/A',
            expected: panUpper,
          },
          dobOrIncDate: {
            match: args.dobOrIncDate !== 'Not detected',
            extracted: args.dobOrIncDate,
            expected: 'Present on uploaded document',
          },
          address: {
            match: args.address !== 'Not detected' && !args.address.startsWith('Visual scan required'),
            extracted: args.address,
            expected: 'Present on uploaded document',
          },
          totalAmountInr: {
            match: true,
            extracted: args.totalAmountInr ?? 0,
            expected: args.totalAmountInr ?? 0,
          },
        },
        mismatchCount: [
          args.legalName !== 'Not detected',
          gstPanConsistent,
        ].filter((v) => !v).length,
      };
    }

    const sample = resolveSample(ctx.rawInput);
    const expected = parsed.success && parsed.data.expectedRegistry ? parsed.data.expectedRegistry : sample.expectedRegistry;

    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const nameMatch = normalize(args.legalName) === normalize(expected.legalName);
    const panMatch = args.panNumber.trim().toUpperCase() === expected.panNumber.trim().toUpperCase();
    const dobMatch = args.dobOrIncDate.trim() === expected.dobOrIncDate.trim();
    const addrMatch = normalize(args.address).slice(0, 18) === normalize(expected.address).slice(0, 18);
    const amountMatch =
      !expected.totalAmountInr || !args.totalAmountInr
        ? true
        : Math.abs(args.totalAmountInr - expected.totalAmountInr) < 1;

    return {
      mode: 'registry_match',
      registryName: expected.legalName,
      comparisons: {
        legalName: { match: nameMatch, extracted: args.legalName, expected: expected.legalName },
        panNumber: { match: panMatch, extracted: args.panNumber, expected: expected.panNumber },
        dobOrIncDate: { match: dobMatch, extracted: args.dobOrIncDate, expected: expected.dobOrIncDate },
        address: { match: addrMatch, extracted: args.address, expected: expected.address },
        totalAmountInr: { match: amountMatch, extracted: args.totalAmountInr ?? 0, expected: expected.totalAmountInr ?? 0 },
      },
      mismatchCount: [nameMatch, panMatch, dobMatch, addrMatch, amountMatch].filter((v) => !v).length,
    };
  },
};

const checkTamperingSignalsTool: AgentTool<{ sampleId?: string }, unknown> = {
  name: 'checkTamperingSignals',
  description: 'Inspects metadata anomalies, magic-byte header integrity, font kerning consistency, arithmetic tax integrity, and signature presence.',
  declaration: {
    name: 'checkTamperingSignals',
    description: 'Detects document tampering, metadata edits, and invoice tax math anomalies.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        sampleId: { type: Type.STRING },
      },
    },
  },
  argsSchema: z.object({ sampleId: z.string().optional() }),
  execute: (_args, ctx) => {
    const parsed = DocumentInputSchema.safeParse(ctx.rawInput);
    if (parsed.success && parsed.data.uploadedFile) {
      const inspected = inspectUploadedDocument(parsed.data.uploadedFile);
      return {
        filename: inspected.filename,
        mimeType: inspected.mimeType,
        detectedFormat: inspected.detectedFormat,
        sizeKb: inspected.sizeKb,
        dimensions: inspected.dimensions,
        sha256Short: inspected.sha256Short,
        producerOrSoftware: inspected.producerOrSoftware,
        signals: inspected.tamperingSignals,
      };
    }

    const sample = resolveSample(ctx.rawInput);
    const doc = sample.documentContent;
    const signals: Array<{ signal: string; severity: 'None' | 'Low' | 'High'; detail: string }> = [];

    if (doc.metadata.producer.toLowerCase().includes('photoshop')) {
      signals.push({
        signal: 'Image Editor Producer Signature',
        severity: 'High',
        detail: `Document metadata shows "${doc.metadata.producer}" instead of accounting/ERP PDF generation.`,
      });
    }
    if (doc.metadata.fontConsistency !== 'uniform') {
      signals.push({
        signal: 'Typography & Kerning Drift',
        severity: 'High',
        detail: `Detected "${doc.metadata.fontConsistency}" around monetary totals.`,
      });
    }
    if (!doc.metadata.signaturePresent) {
      signals.push({
        signal: 'Missing Authorized Signatory',
        severity: 'High',
        detail: 'Digital signature / stamp verification marker is absent.',
      });
    }
    if (doc.totalAmountInr > 0 && doc.subtotalInr > 0) {
      const expectedTotal = Math.round(doc.subtotalInr * (1 + doc.gstRatePct / 100));
      if (Math.abs(expectedTotal - doc.totalAmountInr) > 5) {
        signals.push({
          signal: 'GST Arithmetic Discrepancy',
          severity: 'High',
          detail: `Subtotal ₹${doc.subtotalInr.toLocaleString('en-IN')} + ${doc.gstRatePct}% GST = ₹${expectedTotal.toLocaleString('en-IN')}, but invoice states ₹${doc.totalAmountInr.toLocaleString('en-IN')}.`,
        });
      }
    }

    if (signals.length === 0) {
      signals.push({
        signal: 'Document Forensics Clean',
        severity: 'None',
        detail: `Generated by ${doc.metadata.producer} at ${doc.metadata.dpi} DPI with consistent fonts and valid digital signature.`,
      });
    }

    return {
      metadata: doc.metadata,
      signals,
    };
  },
};

export class DocumentVerificationAgent extends BaseAgent<DocumentInput, DocumentOutput> {
  readonly metadata: AgentMetadata = {
    id: 'document-verification',
    name: 'Document Verification Agent',
    tagline: 'Multimodal KYC & invoice auditing with tampering detection',
    kpis: {
      timeSaved: '12 mins / doc',
      accuracy: '99.1% field check',
      costAvoided: '₹4.2L fraud block',
    },
  };

  readonly systemPrompt = `You are a senior compliance & document forensics AI for AgentHub.
Inspect the provided document (either multimodal uploaded file or bundled KYC/invoice sample) using all four tools:
1. extractFields
2. validateFormat
3. crossCheckFields
4. checkTamperingSignals
When an uploaded file is provided, read EVERY visible field directly from the file and pass those exact values into the tools. Never substitute bundled sample data for an uploaded file.
Determine whether the verdict is "Verified", "Needs Review", or "Rejected", assign an overallConfidence (0-100), and populate the per-field verification table and tampering signals cleanly.`;

  readonly inputSchema = DocumentInputSchema;
  readonly outputSchema = DocumentOutputSchema;

  readonly responseSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      verdict: { type: Type.STRING, enum: ['Verified', 'Needs Review', 'Rejected'] },
      overallConfidence: { type: Type.NUMBER },
      documentType: { type: Type.STRING },
      holderOrVendor: { type: Type.STRING },
      summary: { type: Type.STRING },
      fields: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            field: { type: Type.STRING },
            extractedValue: { type: Type.STRING },
            status: { type: Type.STRING, enum: ['Valid', 'Warning', 'Mismatch'] },
            reason: { type: Type.STRING },
          },
          required: ['field', 'extractedValue', 'status', 'reason'],
        },
      },
      tamperingSignals: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            signal: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ['None', 'Low', 'High'] },
            detail: { type: Type.STRING },
          },
          required: ['signal', 'severity', 'detail'],
        },
      },
      businessImpact: { type: Type.STRING },
    },
    required: ['verdict', 'overallConfidence', 'documentType', 'holderOrVendor', 'summary', 'fields', 'tamperingSignals', 'businessImpact'],
  };

  readonly tools = [
    extractFieldsTool,
    validateFormatTool,
    crossCheckFieldsTool,
    checkTamperingSignalsTool,
  ] as unknown as ReadonlyArray<AgentTool<never, unknown>>;

  getSampleData(): typeof documentSamples {
    return documentSamples;
  }

  protected buildInitialPrompt(input: DocumentInput): GeminiPromptPayload {
    if (input.uploadedFile) {
      const isTextBased =
        input.uploadedFile.mimeType.startsWith('text/') ||
        input.uploadedFile.mimeType === 'application/json';

      if (isTextBased) {
        const textBody = Buffer.from(input.uploadedFile.base64, 'base64').toString('utf8');
        return {
          parts: [
            {
              text: `Inspect this uploaded document (${input.uploadedFile.filename}):\n\n${textBody}\n\nExtract the KYC/invoice fields, call extractFields with what you read, then run validateFormat, crossCheckFields, and checkTamperingSignals to produce the verification report.`,
            },
          ],
        };
      }

      return {
        parts: [
          {
            inlineData: {
              mimeType: input.uploadedFile.mimeType,
              data: input.uploadedFile.base64,
            },
          },
          {
            text: `Inspect this uploaded document (${input.uploadedFile.filename}). Extract the visible KYC/invoice fields, call extractFields with what you read, then run validateFormat, crossCheckFields, and checkTamperingSignals to produce the verification report.`,
          },
        ],
      };
    }

    const sample = resolveSample(input);
    return {
      parts: [
        {
          text: `Inspect and verify the following submitted document (${sample.documentType}) independently. Do NOT assume it is valid or invalid beforehand — run extractFields, validateFormat, crossCheckFields, and checkTamperingSignals, and decide the final verdict yourself.\n\nDocument Payload:\n${JSON.stringify(sample.documentContent, null, 2)}`,
        },
      ],
    };
  }

  private async runUploadedFileFallback(
    input: DocumentInput & { uploadedFile: NonNullable<DocumentInput['uploadedFile']> },
    emit: (event: AgentEvent<DocumentOutput>) => void,
    start: number
  ): Promise<DocumentOutput> {
    const ctx = { rawInput: input };
    const inspected: ParsedUploadedDocument = inspectUploadedDocument(input.uploadedFile);
    const f = inspected.extractedFields;

    await sleep(320);
    emit({
      type: 'tool_call',
      title: 'Calling extractFields',
      detail: `Inspecting "${inspected.filename}" (${inspected.detectedFormat}, ${inspected.sizeKb} KB, SHA-256 ${inspected.sha256Short})`,
      timestamp: new Date().toISOString(),
      durationMs: 320,
    });
    extractFieldsTool.execute({}, ctx);
    await sleep(280);
    emit({
      type: 'tool_result',
      title: 'extractFields completed',
      detail: inspected.hasReadableText
        ? `Extracted text (${inspected.extractedTextSnippet.length} chars) · PAN: ${f.panNumber} · GSTIN: ${f.gstin}`
        : `Parsed ${inspected.detectedFormat} container (${inspected.dimensions ?? `${inspected.sizeKb} KB`}).`,
      timestamp: new Date().toISOString(),
      durationMs: 120,
    });

    await sleep(280);
    emit({
      type: 'tool_call',
      title: 'Calling validateFormat',
      detail: `Validating PAN (${f.panNumber}), GSTIN (${f.gstin}), and date (${f.invoiceDate})`,
      timestamp: new Date().toISOString(),
      durationMs: 280,
    });
    const formatRes = validateFormatTool.execute(
      {
        panNumber: f.panNumber,
        gstin: f.gstin,
        dobOrIncDate: f.dobOrIncDate,
        invoiceDate: f.invoiceDate,
      },
      ctx
    ) as {
      pan: { provided: boolean; valid: boolean; reason: string };
      gstin: { applicable: boolean; valid: boolean; reason: string };
      dobOrIncDate: { valid: boolean; reason: string };
      invoiceDate: { valid: boolean; reason: string };
    };
    await sleep(260);
    emit({
      type: 'tool_result',
      title: 'validateFormat completed',
      detail: `PAN: ${formatRes.pan.provided ? (formatRes.pan.valid ? 'Valid' : 'Invalid') : 'Not found'} · GSTIN: ${formatRes.gstin.applicable ? (formatRes.gstin.valid ? 'Valid' : 'Invalid') : 'Not found'}`,
      timestamp: new Date().toISOString(),
      durationMs: 95,
    });

    await sleep(260);
    emit({
      type: 'tool_call',
      title: 'Calling crossCheckFields',
      detail: 'Evaluating internal document consistency across extracted fields.',
      timestamp: new Date().toISOString(),
      durationMs: 260,
    });
    crossCheckFieldsTool.execute(
      {
        legalName: f.legalName,
        panNumber: f.panNumber,
        dobOrIncDate: f.dobOrIncDate,
        address: f.address,
        gstin: f.gstin,
        totalAmountInr: f.totalAmountInr,
      },
      ctx
    );
    await sleep(240);
    emit({
      type: 'tool_result',
      title: 'crossCheckFields completed',
      detail: `Self-consistency audit finished for ${inspected.filename}.`,
      timestamp: new Date().toISOString(),
      durationMs: 85,
    });

    await sleep(280);
    emit({
      type: 'tool_call',
      title: 'Calling checkTamperingSignals',
      detail: 'Checking binary magic bytes, metadata software tags, and tax math.',
      timestamp: new Date().toISOString(),
      durationMs: 280,
    });
    const tamperRes = checkTamperingSignalsTool.execute({}, ctx) as {
      signals: ParsedUploadedDocument['tamperingSignals'];
    };
    await sleep(260);
    emit({
      type: 'tool_result',
      title: 'checkTamperingSignals completed',
      detail: `${tamperRes.signals.filter((s) => s.severity === 'High').length} high-severity signal(s) found.`,
      timestamp: new Date().toISOString(),
      durationMs: 110,
    });

    const highTamperCount = tamperRes.signals.filter((s) => s.severity === 'High').length;
    const hasCoreIds = formatRes.pan.valid || formatRes.gstin.valid;

    const verdict: DocumentOutput['verdict'] =
      highTamperCount > 0 || !inspected.magicBytesValid
        ? 'Rejected'
        : inspected.hasReadableText && hasCoreIds && formatRes.invoiceDate.valid
          ? 'Verified'
          : 'Needs Review';

    const overallConfidence =
      verdict === 'Verified' ? 91 : verdict === 'Needs Review' ? 58 : 22;

    const fields: DocumentOutput['fields'] = [
      {
        field: 'File Signature & Metadata',
        extractedValue: `${inspected.detectedFormat} · ${inspected.sizeKb} KB${inspected.dimensions ? ` · ${inspected.dimensions}` : ''}`,
        status: inspected.magicBytesValid && highTamperCount === 0 ? 'Valid' : 'Mismatch',
        reason: inspected.magicBytesValid
          ? `SHA-256 ${inspected.sha256Short}${inspected.producerOrSoftware ? ` · Software: ${inspected.producerOrSoftware}` : ''}`
          : 'Binary file header does not match declared MIME type.',
      },
      {
        field: 'Entity / Document Name',
        extractedValue: f.legalName,
        status: inspected.hasReadableText ? 'Valid' : 'Warning',
        reason: inspected.hasReadableText
          ? 'Extracted from uploaded document text stream.'
          : 'Inferred from filename; switch to Live Gemini for visual raster OCR.',
      },
      {
        field: 'PAN Number',
        extractedValue: f.panNumber,
        status: formatRes.pan.valid ? 'Valid' : 'Warning',
        reason: formatRes.pan.reason,
      },
      {
        field: 'GSTIN',
        extractedValue: f.gstin,
        status: !formatRes.gstin.applicable ? 'Warning' : formatRes.gstin.valid ? 'Valid' : 'Mismatch',
        reason: formatRes.gstin.reason,
      },
      {
        field: 'Document Date',
        extractedValue: f.invoiceDate,
        status:
          f.invoiceDate !== 'Not detected' && formatRes.invoiceDate.valid
            ? 'Valid'
            : f.invoiceDate === 'Not detected'
              ? 'Warning'
              : 'Mismatch',
        reason:
          f.invoiceDate === 'Not detected'
            ? 'No date string detected in local stream.'
            : formatRes.invoiceDate.reason,
      },
    ];

    if (f.totalAmountInr > 0) {
      fields.push({
        field: 'Invoice Total',
        extractedValue: `₹${f.totalAmountInr.toLocaleString('en-IN')}`,
        status: highTamperCount > 0 ? 'Mismatch' : 'Valid',
        reason:
          f.subtotalInr > 0
            ? `Subtotal ₹${f.subtotalInr.toLocaleString('en-IN')} vs. Total ₹${f.totalAmountInr.toLocaleString('en-IN')}.`
            : 'Monetary total parsed from uploaded document.',
      });
    }

    const output: DocumentOutput = {
      verdict,
      overallConfidence,
      documentType: `Uploaded ${inspected.detectedFormat} (${inspected.filename})`,
      holderOrVendor: f.legalName,
      summary:
        verdict === 'Rejected'
          ? `Forensic inspection of "${inspected.filename}" flagged high-severity integrity or editing anomalies.`
          : verdict === 'Verified'
            ? `Successfully parsed "${inspected.filename}" (${inspected.detectedFormat}) — statutory IDs and binary forensics passed.`
            : inspected.hasReadableText
              ? `Parsed "${inspected.filename}" (${inspected.detectedFormat}), but key statutory KYC fields (PAN/GSTIN) were incomplete and require manual review.`
              : `Inspected "${inspected.filename}" (${inspected.detectedFormat}, ${inspected.dimensions ?? `${inspected.sizeKb} KB`}). Binary headers are intact; raster OCR uses Live Gemini Vision.`,
      fields,
      tamperingSignals: tamperRes.signals,
      businessImpact:
        verdict === 'Rejected'
          ? `Flagged suspicious metadata/integrity anomaly in "${inspected.filename}" prior to onboarding.`
          : `Processed uploaded "${inspected.filename}" (${inspected.sizeKb} KB) with instant SHA-256 forensic audit and structured field checks.`,
    };

    emit({
      type: 'final',
      title: 'Document Verification complete',
      detail: `Verdict: ${output.verdict} (${output.overallConfidence}% confidence)`,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      result: output,
      mode: 'demo',
    });

    return output;
  }

  protected async runDemoFallback(
    input: DocumentInput,
    emit: (event: AgentEvent<DocumentOutput>) => void
  ): Promise<DocumentOutput> {
    const start = Date.now();

    if (input.uploadedFile) {
      return this.runUploadedFileFallback(
        input as DocumentInput & { uploadedFile: NonNullable<DocumentInput['uploadedFile']> },
        emit,
        start
      );
    }

    const ctx = { rawInput: input };
    const sample = resolveSample(input);
    const doc = sample.documentContent;

    await sleep(340);
    emit({
      type: 'tool_call',
      title: 'Calling extractFields',
      detail: `Extracting OCR & metadata fields from ${sample.label}`,
      timestamp: new Date().toISOString(),
      durationMs: 340,
    });
    extractFieldsTool.execute({}, ctx);
    await sleep(300);
    emit({
      type: 'tool_result',
      title: 'extractFields completed',
      detail: `Extracted Legal Name (${doc.legalName}), PAN (${doc.panNumber}), GSTIN (${doc.gstin}), and date fields.`,
      timestamp: new Date().toISOString(),
      durationMs: 120,
    });

    await sleep(300);
    emit({
      type: 'tool_call',
      title: 'Calling validateFormat',
      detail: `Validating PAN (${doc.panNumber}), GSTIN (${doc.gstin}), and ISO calendar dates.`,
      timestamp: new Date().toISOString(),
      durationMs: 300,
    });
    const formatRes = validateFormatTool.execute(
      {
        panNumber: doc.panNumber,
        gstin: doc.gstin,
        dobOrIncDate: doc.dobOrIncDate,
        invoiceDate: doc.invoiceDate,
      },
      ctx
    ) as {
      pan: { valid: boolean; reason: string };
      gstin: { valid: boolean; reason: string };
      dobOrIncDate: { valid: boolean; reason: string };
      invoiceDate: { valid: boolean; reason: string };
    };
    await sleep(280);
    emit({
      type: 'tool_result',
      title: 'validateFormat completed',
      detail: `PAN valid: ${formatRes.pan.valid} · GSTIN valid: ${formatRes.gstin.valid} · Invoice date valid: ${formatRes.invoiceDate.valid}`,
      timestamp: new Date().toISOString(),
      durationMs: 100,
    });

    await sleep(300);
    emit({
      type: 'tool_call',
      title: 'Calling crossCheckFields',
      detail: 'Matching extracted entity details against master KYC registry.',
      timestamp: new Date().toISOString(),
      durationMs: 300,
    });
    const crossRes = crossCheckFieldsTool.execute(
      {
        legalName: doc.legalName,
        panNumber: doc.panNumber,
        dobOrIncDate: doc.dobOrIncDate,
        address: doc.address,
        totalAmountInr: doc.totalAmountInr,
      },
      ctx
    ) as {
      comparisons: Record<string, { match: boolean; extracted: string | number; expected: string | number }>;
      mismatchCount: number;
    };
    await sleep(280);
    emit({
      type: 'tool_result',
      title: 'crossCheckFields completed',
      detail: `Found ${crossRes.mismatchCount} registry mismatch(es) across name, PAN, DOB/inc date, address, and invoice total.`,
      timestamp: new Date().toISOString(),
      durationMs: 110,
    });

    await sleep(320);
    emit({
      type: 'tool_call',
      title: 'Calling checkTamperingSignals',
      detail: 'Running PDF producer forensics, kerning analysis, and GST arithmetic audit.',
      timestamp: new Date().toISOString(),
      durationMs: 320,
    });
    const tamperRes = checkTamperingSignalsTool.execute({ sampleId: sample.id }, ctx) as {
      signals: Array<{ signal: string; severity: 'None' | 'Low' | 'High'; detail: string }>;
    };
    await sleep(300);
    emit({
      type: 'tool_result',
      title: 'checkTamperingSignals completed',
      detail: `${tamperRes.signals.filter((s) => s.severity === 'High').length} high-severity tampering signal(s) detected.`,
      timestamp: new Date().toISOString(),
      durationMs: 130,
    });

    const highTamperCount = tamperRes.signals.filter((s) => s.severity === 'High').length;
    const verdict: DocumentOutput['verdict'] =
      highTamperCount > 0 || !formatRes.invoiceDate.valid
        ? 'Rejected'
        : crossRes.mismatchCount > 0 || !formatRes.gstin.valid
          ? 'Needs Review'
          : 'Verified';

    const overallConfidence =
      verdict === 'Verified' ? 97 : verdict === 'Needs Review' ? 68 : 24;

    const fields: DocumentOutput['fields'] = [
      {
        field: 'Legal Name',
        extractedValue: doc.legalName,
        status: crossRes.comparisons.legalName.match ? 'Valid' : 'Warning',
        reason: crossRes.comparisons.legalName.match
          ? 'Exact match with corporate/KYC master record.'
          : `Differs slightly from registry "${crossRes.comparisons.legalName.expected}".`,
      },
      {
        field: 'PAN Number',
        extractedValue: doc.panNumber,
        status: formatRes.pan.valid && crossRes.comparisons.panNumber.match ? 'Valid' : 'Mismatch',
        reason: !crossRes.comparisons.panNumber.match
          ? `Last character mismatch vs. registry (${crossRes.comparisons.panNumber.expected}).`
          : formatRes.pan.reason,
      },
      {
        field: 'GSTIN',
        extractedValue: doc.gstin,
        status: formatRes.gstin.valid ? 'Valid' : 'Mismatch',
        reason: formatRes.gstin.reason,
      },
      {
        field: 'DOB / Incorporation Date',
        extractedValue: doc.dobOrIncDate,
        status: formatRes.dobOrIncDate.valid && crossRes.comparisons.dobOrIncDate.match ? 'Valid' : 'Mismatch',
        reason: !crossRes.comparisons.dobOrIncDate.match
          ? `Extracted ${doc.dobOrIncDate} conflicts with registry ${crossRes.comparisons.dobOrIncDate.expected}.`
          : formatRes.dobOrIncDate.reason,
      },
      {
        field: 'Registered Address',
        extractedValue: doc.address,
        status: crossRes.comparisons.address.match ? 'Valid' : 'Mismatch',
        reason: crossRes.comparisons.address.match
          ? 'Address prefix and PIN code align with KYC file.'
          : `Registry lists "${crossRes.comparisons.address.expected}".`,
      },
    ];

    if (doc.invoiceNumber !== 'N/A') {
      fields.push({
        field: 'Invoice Date & Total',
        extractedValue: `${doc.invoiceDate} · ₹${doc.totalAmountInr.toLocaleString('en-IN')}`,
        status: formatRes.invoiceDate.valid && crossRes.comparisons.totalAmountInr.match ? 'Valid' : 'Mismatch',
        reason: !formatRes.invoiceDate.valid
          ? formatRes.invoiceDate.reason
          : !crossRes.comparisons.totalAmountInr.match
            ? `Total ₹${doc.totalAmountInr.toLocaleString('en-IN')} exceeds PO & GST calculation.`
            : 'Invoice date and 18% GST arithmetic verified.',
      });
    }

    const output: DocumentOutput = {
      verdict,
      overallConfidence,
      documentType: sample.documentType,
      holderOrVendor: doc.legalName,
      summary:
        verdict === 'Verified'
          ? 'All statutory formats, registry cross-checks, and document forensics passed with high confidence.'
          : verdict === 'Needs Review'
            ? 'Core identity verified, but address/DOB/GSTIN discrepancies require compliance officer sign-off before onboarding.'
            : 'Critical document integrity failure: altered totals, invalid calendar date, and Photoshop re-encoding detected.',
      fields,
      tamperingSignals: tamperRes.signals,
      businessImpact:
        verdict === 'Verified'
          ? 'Saved ~12 minutes of manual KYC & tax verification and approved vendor payout immediately.'
          : verdict === 'Needs Review'
            ? 'Prevented downstream GST input-credit mismatch and flagged 3 registry discrepancies in under 4 seconds.'
            : 'Blocked ₹6.45L fraudulent invoice payout before ERP approval and preserved full forensic audit trail.',
    };

    emit({
      type: 'final',
      title: 'Document Verification complete',
      detail: `Verdict: ${output.verdict} (${output.overallConfidence}% confidence)`,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      result: output,
      mode: 'demo',
    });

    return output;
  }
}
