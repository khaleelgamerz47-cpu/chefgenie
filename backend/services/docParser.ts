import zlib from 'node:zlib';
import type { DocumentChunkMetadata } from '../types.ts';
import { extractTextWithGeminiOcr } from './gemini.ts';

interface ExtractedPage {
  pageNumber: number;
  section: string;
  text: string;
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<w:tab[^>]*\/>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function inflateZipEntry(buffer: Buffer, localHeaderOffset: number, method: number, compressedSize: number): string | null {
  if (localHeaderOffset + 30 > buffer.length) return null;
  if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;
  const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
  const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
  const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + compressedSize;
  if (compressedSize <= 0 || dataEnd > buffer.length) return null;
  const slice = buffer.subarray(dataStart, dataEnd);
  const xmlBuf = method === 8 ? zlib.inflateRawSync(slice) : method === 0 ? slice : null;
  return xmlBuf ? xmlBuf.toString('utf8') : null;
}

/**
 * DOCX XML text extractor (unzips word/document.xml from OOXML buffer using Node zlib).
 * Reads the ZIP Central Directory first so files using data descriptors (compressedSize === 0
 * in local headers, common in Word / python-docx) extract reliably.
 */
function extractDocxText(buffer: Buffer): string {
  // 1) Central Directory lookup via End of Central Directory (0x06054b50)
  const minEocdOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minEocdOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset !== -1) {
    const cdSize = buffer.readUInt32LE(eocdOffset + 12);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    const cdEnd = Math.min(buffer.length, cdOffset + cdSize);
    let pos = cdOffset;
    while (pos + 46 <= cdEnd) {
      if (buffer.readUInt32LE(pos) !== 0x02014b50) break;
      const method = buffer.readUInt16LE(pos + 10);
      const compressedSize = buffer.readUInt32LE(pos + 20);
      const nameLen = buffer.readUInt16LE(pos + 28);
      const extraLen = buffer.readUInt16LE(pos + 30);
      const commentLen = buffer.readUInt16LE(pos + 32);
      const localHeaderOffset = buffer.readUInt32LE(pos + 42);
      const nameEnd = pos + 46 + nameLen;
      if (nameEnd > buffer.length) break;
      const fileName = buffer.toString('utf8', pos + 46, nameEnd);
      if (fileName === 'word/document.xml') {
        const xml = inflateZipEntry(buffer, localHeaderOffset, method, compressedSize);
        if (xml) {
          return decodeXmlEntities(xml);
        }
      }
      pos = nameEnd + extraLen + commentLen;
    }
  }

  // 2) Fallback: sequential local file header scan (0x04034b50)
  let offset = 0;
  while (offset + 30 <= buffer.length) {
    const signature = buffer.readUInt32LE(offset);
    if (signature !== 0x04034b50) break;
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const fileName = buffer.toString('utf8', offset + 30, offset + 30 + fileNameLen);
    const dataStart = offset + 30 + fileNameLen + extraLen;
    const dataEnd = dataStart + compressedSize;
    if (compressedSize <= 0 || dataEnd > buffer.length) break;

    if (fileName === 'word/document.xml') {
      const slice = buffer.subarray(dataStart, dataEnd);
      const xmlBuf = method === 8 ? zlib.inflateRawSync(slice) : slice;
      return decodeXmlEntities(xmlBuf.toString('utf8'));
    }
    offset = dataEnd;
  }
  return '';
}

export async function extractDocumentText(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<{ text: string; ocrApplied: boolean }> {
  const lowerName = params.fileName.toLowerCase();
  const mime = params.mimeType.toLowerCase();

  if (
    mime.startsWith('text/') ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.json')
  ) {
    return { text: params.buffer.toString('utf8').trim(), ocrApplied: false };
  }

  if (
    lowerName.endsWith('.docx') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    try {
      const extracted = extractDocxText(params.buffer);
      if (extracted.length > 20) {
        return { text: extracted, ocrApplied: false };
      }
    } catch {
      // fall through to error/empty check
    }
    throw new Error('Could not parse DOCX contents. Please upload a valid DOCX, PDF, TXT, or image file.');
  }

  if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    const base64Data = params.buffer.toString('base64');
    const text = await extractTextWithGeminiOcr({
      mimeType: 'application/pdf',
      base64Data,
      modality: 'document',
    });
    return { text, ocrApplied: true };
  }

  if (mime.startsWith('image/')) {
    const base64Data = params.buffer.toString('base64');
    const text = await extractTextWithGeminiOcr({
      mimeType: mime,
      base64Data,
      modality: 'image',
    });
    return { text, ocrApplied: true };
  }

  throw new Error('Unsupported file format. Supported formats: TXT, MD, CSV, DOCX, PDF, PNG, JPG, WEBP.');
}

function splitIntoPages(rawText: string): ExtractedPage[] {
  const clean = rawText.replace(/\r\n/g, '\n').trim();
  const pageRegex = /\[Page\s+(\d+)\]/gi;
  const matches = Array.from(clean.matchAll(pageRegex));

  if (matches.length > 0) {
    const pages: ExtractedPage[] = [];
    for (let i = 0; i < matches.length; i++) {
      const pageNum = Number(matches[i][1]);
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index ?? clean.length : clean.length;
      const segment = clean.slice(start, end).trim();
      if (segment) {
        pages.push({ pageNumber: pageNum || i + 1, section: `Page ${pageNum || i + 1}`, text: segment });
      }
    }
    if (pages.length > 0) return pages;
  }

  // Automatic page segmentation by ~1800 characters
  const pages: ExtractedPage[] = [];
  let cursor = 0;
  let pageNumber = 1;
  while (cursor < clean.length) {
    const slice = clean.slice(cursor, cursor + 1800).trim();
    if (slice) {
      pages.push({ pageNumber, section: `Section ${pageNumber}`, text: slice });
    }
    cursor += 1800;
    pageNumber += 1;
  }
  return pages;
}

export function chunkDocumentText(params: {
  documentId: string;
  documentName: string;
  userId: string | null;
  scope: 'public' | 'user';
  cuisine: string;
  recipeCategory: string;
  dietaryTags: string[];
  rawText: string;
}): { chunks: DocumentChunkMetadata[]; pageCount: number } {
  const pages = splitIntoPages(params.rawText);
  const chunks: DocumentChunkMetadata[] = [];
  const now = new Date().toISOString();

  for (const page of pages) {
    const paragraphs = page.text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    let buffer = '';
    let chunkIdx = 1;

    const flush = (sectionHeading: string) => {
      const trimmed = buffer.trim();
      if (trimmed.length < 25) return;
      chunks.push({
        chunkId: `${params.documentId}-p${page.pageNumber}-c${chunkIdx++}`,
        documentId: params.documentId,
        documentName: params.documentName,
        userId: params.userId,
        scope: params.scope,
        pageNumber: page.pageNumber,
        section: sectionHeading,
        cuisine: params.cuisine,
        recipeCategory: params.recipeCategory,
        dietaryTags: params.dietaryTags,
        text: trimmed,
        tokenEstimate: Math.ceil(trimmed.split(/\s+/).length * 1.3),
        createdAt: now,
      });
    };

    let currentSection = page.section;
    for (const para of paragraphs) {
      if (para.length < 80 && (para.startsWith('#') || /^section\s+\d+/i.test(para) || para.endsWith(':'))) {
        if (buffer.length > 150) {
          flush(currentSection);
          buffer = '';
        }
        currentSection = para.replace(/^#+\s*/, '').trim();
        continue;
      }

      if ((buffer + '\n\n' + para).length > 850) {
        flush(currentSection);
        // Small semantic overlap from end of previous buffer
        const overlap = buffer.slice(-120).trim();
        buffer = overlap ? `${overlap} ${para}` : para;
      } else {
        buffer = buffer ? `${buffer}\n\n${para}` : para;
      }
    }
    flush(currentSection);
  }

  return { chunks, pageCount: Math.max(1, pages.length) };
}

/**
 * Extracts distinct recipe titles & count from uploaded document text.
 * Supports numbered headings ("1. Classic Masala Maggi"), "Recipe N: Title",
 * Markdown headings ("## Title"), and falls back to counting distinct Ingredients blocks.
 */
export function extractTrainedRecipesFromText(rawText: string): { count: number; titles: string[] } {
  const clean = rawText.replace(/\r\n/g, '\n');
  const lines = clean.split('\n').map((l) => l.trim());
  const titleSet = new Map<string, string>();

  const ignorePattern = /^(contents|section\s+\d+|general\b|notes?\b|tips?\b|ingredients\b|instructions\b|preparation\b|method\b|directions\b|steps?\b|summary\b|introduction\b|table of contents)/i;

  const normalizeKey = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length > 90) continue;

    // 1) "Recipe 1: Title" or "Recipe #1 - Title"
    const recPrefix = line.match(/^recipe\s*#?\s*\d+\s*[:.\-–]\s*(.+)$/i);
    if (recPrefix) {
      const candidate = recPrefix[1].trim();
      if (candidate.length >= 3 && !ignorePattern.test(candidate)) {
        const key = normalizeKey(candidate);
        if (key && !titleSet.has(key)) titleSet.set(key, candidate);
      }
      continue;
    }

    // 2) Markdown heading "# Title" / "## Title" / "### Title" followed within ~10 lines by Ingredients
    const mdHeading = line.match(/^#{1,3}\s+(?:\d+[.)]\s*)?(.+)$/);
    if (mdHeading) {
      const candidate = mdHeading[1].trim();
      const nearby = lines.slice(i + 1, i + 12).join(' ');
      if (
        candidate.length >= 3 &&
        !ignorePattern.test(candidate) &&
        /\b(ingredients|servings|prep|cook|minutes)\b/i.test(nearby)
      ) {
        const key = normalizeKey(candidate);
        if (key && !titleSet.has(key)) titleSet.set(key, candidate);
      }
      continue;
    }

    // 3) Numbered recipe heading "1. Classic Masala Maggi" (must be followed closely by Ingredients/Servings/Time)
    const numHeading = line.match(/^\d{1,3}[.)]\s+([A-Z][^\n]{2,75})$/);
    if (numHeading) {
      const candidate = numHeading[1].trim();
      const nearby = lines.slice(i + 1, i + 8).join(' ');
      if (
        !ignorePattern.test(candidate) &&
        /\b(ingredients|servings|minutes|min|prep|easy|medium|hard)\b/i.test(nearby)
      ) {
        const key = normalizeKey(candidate);
        if (key && !titleSet.has(key)) titleSet.set(key, candidate);
      }
    }
  }

  if (titleSet.size > 0) {
    const titles = Array.from(titleSet.values());
    return { count: titles.length, titles };
  }

  // Fallback: count explicit "Ingredients" headings/blocks
  const ingredientMatches = clean.match(/^\s*ingredients\s*:?\s*$/gim) ?? [];
  return { count: ingredientMatches.length, titles: [] };
}

