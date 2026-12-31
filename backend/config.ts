import crypto from 'node:crypto';
import path from 'node:path';

const ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');

function cleanEnv(val: string | undefined): string {
  const trimmed = (val || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

const isVercel = Boolean(process.env.VERCEL);

function normalizeGeminiModel(raw: string | undefined, fallback: string): string {
  const cleaned = cleanEnv(raw).replace(/^models\//i, '');
  if (!cleaned || !/^[a-z0-9][a-z0-9._-]*$/i.test(cleaned) || /\s/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl:
    process.env.APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000'),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: normalizeGeminiModel(process.env.GEMINI_MODEL, 'gemini-3.5-flash-lite'),
  geminiFallbackModel: 'gemini-helium',
  geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2',
  mongodbUri: process.env.MONGODB_URI || '',
  pineconeApiKey: process.env.PINECONE_API_KEY || '',
  pineconeIndexName: process.env.PINECONE_INDEX_NAME || '',
  pineconeIndexHost: process.env.PINECONE_INDEX_HOST || '',
  pineconeNamespace: process.env.PINECONE_NAMESPACE || 'chefgenie-knowledge',
  jwtSecret: process.env.JWT_SECRET || process.env.SESSION_SECRET || ephemeralSessionSecret,
  adminSetupSecret: process.env.ADMIN_SETUP_SECRET || '',
  supabaseUrl: cleanEnv(process.env.SUPABASE_URL)
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, ''),
  supabaseServiceRoleKey: cleanEnv(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_API_KEY
  ),
  dataDir: isVercel ? '/tmp/chefgenie-data' : path.resolve(process.cwd(), 'data'),
  uploadDir: isVercel
    ? '/tmp/chefgenie-uploads'
    : path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'data/uploads'),
  maxUploadBytes: Math.max(1, Number(process.env.MAX_UPLOAD_MB || 10)) * 1024 * 1024,
  sessionTtlMs: 7 * 24 * 60 * 60 * 1000,
};

export function isSupabaseConfigured(): boolean {
  return Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}

export function getGeminiApiKey(): string {
  const candidates = [
    process.env.API_KEY,
    process.env.GEMINI1_API_KEY,
    process.env.GEMINI_1_API_KEY,
    process.env['gemini1 api key'],
    process.env['GEMINI1 API KEY'],
    process.env.GEMINI_API_KEY,
  ];
  for (const val of candidates) {
    if (val && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

export function hasGeminiKey(): boolean {
  return getGeminiApiKey().length > 0;
}
