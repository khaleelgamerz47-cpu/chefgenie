import { GoogleGenAI } from '@google/genai';
import { config, getGeminiApiKey, hasGeminiKey } from '../config.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

export function getAiClient(): GoogleGenAI {
  const key = getGeminiApiKey();
  if (!key) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: 60000,
      },
    });
    cachedKey = key;
  }
  return cachedClient;
}

export async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function formatGeminiError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    return 'Gemini API key issue detected. Please check your API key in Settings > Secrets.';
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return 'Gemini API rate limit reached. Please try again shortly or check your quota in Settings > Secrets.';
  }
  if (message.includes('503') || message.includes('UNAVAILABLE') || message.includes('high demand')) {
    return 'The AI model is temporarily busy. Please click Retry in a few seconds.';
  }
  if (message.includes('NOT_FOUND') || message.includes('404')) {
    return `Configured Gemini model (${config.geminiModel}) was not found. Check GEMINI_MODEL configuration.`;
  }
  return message;
}

export async function withGeminiFallback<T>(
  fn: (model: string) => Promise<T>,
  preferredModel = config.geminiModel
): Promise<T> {
  const models =
    preferredModel === config.geminiFallbackModel
      ? [preferredModel]
      : [preferredModel, config.geminiFallbackModel];

  let lastErr: unknown;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      return await fn(model);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isFallbackable =
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('timed out') ||
        msg.includes('timeout') ||
        msg.includes('NOT_FOUND') ||
        msg.includes('404');
      if (!isFallbackable || i === models.length - 1) {
        throw err;
      }
      console.info(`[ChefGenie] Switching from ${model} to fallback model due to: ${msg.slice(0, 140)}`);
    }
  }
  throw lastErr;
}

export async function withGeminiRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function generateText(params: {
  prompt: string;
  systemInstruction?: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
}): Promise<string> {
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  const ai = getAiClient();
  const interaction = await withGeminiFallback((model) =>
    withTimeout(
      ai.interactions.create({
        model,
        input: params.prompt,
        system_instruction: params.systemInstruction,
        generation_config: params.thinkingLevel ? { thinking_level: params.thinkingLevel } : undefined,
        store: false,
      }),
      35000,
      `Gemini (${model})`
    )
  );
  return interaction.output_text ?? '';
}

export async function generateStructuredJson<T>(params: {
  prompt: string;
  systemInstruction?: string;
  schema: Record<string, unknown>;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
}): Promise<T> {
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  const ai = getAiClient();
  const interaction = await withGeminiFallback((model) =>
    withTimeout(
      ai.interactions.create({
        model,
        input: params.prompt,
        system_instruction: params.systemInstruction,
        generation_config: params.thinkingLevel ? { thinking_level: params.thinkingLevel } : undefined,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
        store: false,
      }),
      35000,
      `Gemini (${model})`
    )
  );

  const raw = (interaction.output_text ?? '').trim();
  if (!raw) {
    throw new Error('Model returned an empty JSON response.');
  }
  return JSON.parse(raw) as T;
}

export async function generateMultimodalJson<T>(params: {
  mimeType: string;
  base64Data: string;
  prompt: string;
  systemInstruction?: string;
  schema: Record<string, unknown>;
  modality?: 'image' | 'document';
}): Promise<T> {
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  const ai = getAiClient();
  const interaction = await withGeminiFallback((model) =>
    withTimeout(
      ai.interactions.create({
        model,
        input: [
          {
            type: params.modality || 'image',
            mime_type: params.mimeType,
            data: params.base64Data,
          },
          {
            type: 'text',
            text: params.prompt,
          },
        ],
        system_instruction: params.systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
        store: false,
      }),
      35000,
      `Gemini (${model})`
    )
  );
  const raw = (interaction.output_text ?? '').trim();
  if (!raw) {
    throw new Error('Model returned an empty multimodal JSON response.');
  }
  return JSON.parse(raw) as T;
}

export async function extractTextWithGeminiOcr(params: {
  mimeType: string;
  base64Data: string;
  modality: 'image' | 'document';
}): Promise<string> {
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_API_KEY is not configured for OCR extraction.');
  }
  const ai = getAiClient();
  const interaction = await withGeminiFallback((model) =>
    withTimeout(
      ai.interactions.create({
        model,
        input: [
          {
            type: params.modality,
            mime_type: params.mimeType,
            data: params.base64Data,
          },
          {
            type: 'text',
            text: 'Extract all legible text from this document/image accurately. Preserve headings, sections, page breaks (using "[Page X]" markers if multiple pages are visible), ingredient lists, quantities, and cooking steps. Return plain text only.',
          },
        ],
        generation_config: { thinking_level: 'low' },
        store: false,
      }),
      35000,
      `Gemini (${model})`
    )
  );
  return (interaction.output_text ?? '').trim();
}

export async function transcribeAudioWithGemini(params: {
  mimeType: string;
  base64Data: string;
  language?: 'en' | 'hi' | 'kn';
}): Promise<string> {
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_API_KEY is not configured for voice transcription.');
  }
  const cleanMime = (params.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const langHint =
    params.language === 'hi'
      ? 'Transcribe spoken words accurately in Hindi (Devanagari script) or English if spoken in English.'
      : params.language === 'kn'
        ? 'Transcribe spoken words accurately in Kannada script or English if spoken in English.'
        : 'Transcribe spoken words accurately in clear English.';

  const ai = getAiClient();
  const interaction = await withGeminiFallback((model) =>
    withTimeout(
      ai.interactions.create({
        model,
        input: [
          {
            type: 'audio',
            mime_type: cleanMime,
            data: params.base64Data,
          },
          {
            type: 'text',
            text: `Transcribe the exact spoken words from this audio clip verbatim as plain text with no commentary or quotation marks. ${langHint} Do NOT invent or guess any words if nothing is clearly spoken. If the audio contains only silence or ambient noise without human speech, output literally [SILENCE].`,
          },
        ],
        generation_config: { thinking_level: 'minimal' },
        store: false,
      }),
      25000,
      `Gemini (${model})`
    )
  );
  const rawText = (interaction.output_text ?? '').trim();
  if (!rawText || /^(\[?silence\]?|\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?|no speech.*)$/i.test(rawText)) {
    return '';
  }
  return rawText;
}

export async function embedTexts(texts: string[]): Promise<{
  vectors: number[][];
  model: string;
  dimension: number;
  usedFallback: boolean;
}> {
  if (texts.length === 0) {
    return { vectors: [], model: config.geminiEmbeddingModel, dimension: 0, usedFallback: false };
  }
  if (!hasGeminiKey()) {
    return {
      vectors: texts.map((t) => buildLexicalHashVector(t, 256)),
      model: 'local-lexical-hash-v1',
      dimension: 256,
      usedFallback: true,
    };
  }
  try {
    const ai = getAiClient();
    const res = await ai.models.embedContent({
      model: config.geminiEmbeddingModel,
      contents: texts,
    });
    const embeddings = (res.embeddings ?? [])
      .map((item) => item.values ?? [])
      .filter((arr) => arr.length > 0);
    if (embeddings.length === texts.length && embeddings[0]?.length) {
      return {
        vectors: embeddings,
        model: config.geminiEmbeddingModel,
        dimension: embeddings[0].length,
        usedFallback: false,
      };
    }
  } catch {
    // Graceful fallback keeps document search & RAG evaluation working if embedding endpoint quota/config fails
  }
  return {
    vectors: texts.map((t) => buildLexicalHashVector(t, 256)),
    model: 'local-lexical-hash-v1',
    dimension: 256,
    usedFallback: true,
  };
}

/** Deterministic normalized feature-hash vector for offline/fallback cosine retrieval */
export function buildLexicalHashVector(text: string, dims = 256): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);

  for (const token of tokens) {
    let h = 2166136261;
    for (let i = 0; i < token.length; i++) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  let norm = 0;
  for (let i = 0; i < dims; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dims; i++) {
      vec[i] /= norm;
    }
  }
  return vec;
}
