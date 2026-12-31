import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { config, hasGeminiKey } from '../config.ts';
import { getAiClient, withTimeout } from './gemini.ts';

export interface CachedImageEntry {
  buffer: Buffer;
  contentType: string;
  sourceUrl: string;
  sourceTitle?: string;
  createdAt: number;
}

export interface ResolvedRecipeImage {
  dishTitle: string;
  imageUrl: string;
  sourceUrl: string;
  sourceTitle?: string;
  verifiedByVision?: boolean;
}

const IMAGE_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_CACHE_ENTRIES = 240;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB cap
const FETCH_TIMEOUT_MS = 6500;
const MAX_REDIRECTS = 3;

const imageCache = new Map<string, CachedImageEntry>();
const queryToImagesCache = new Map<
  string,
  { items: Array<{ token: string; sourceUrl: string; sourceTitle?: string; verifiedByVision?: boolean }>; createdAt: number }
>();
const inflightByQuery = new Map<string, Promise<ResolvedRecipeImage[]>>();
const visionVerificationCache = new Map<string, boolean>();

const WIKIMEDIA_USER_AGENT =
  'ChefGenieApp/1.0 (https://chefgenie.app; contact@chefgenie.app) recipe-image-cache';

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (compatible; ChefGenieBot/1.0; +https://chefgenie.app) AppleWebKit/537.36',
  Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
};

const HTML_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (compatible; ChefGenieBot/1.0; +https://chefgenie.app) AppleWebKit/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

const STRIP_MODIFIERS =
  /\b(recipe|recipes|authentic|classic|traditional|homemade|homestyle|easy|quick|simple|best|restaurant|street|dhaba|style|how to make|indian|south indian|north indian|italian|thai|japanese|mexican|chinese|indo-chinese|korean|continental|spicy|crispy|creamy|velvety|healthy|vegan|vegetarian|veg|keto|gluten free|gluten-free|dairy free|dairy-free|low carb|low-carb|high protein|high-protein|for beginners|step by step|dish|food|bowl|plate|smoky|fluffy|fragrant|golden|tangy|savory|zesty|hearty|ultimate|perfect|loaded|fresh|special|original|delicious|rich|aromatic|one pot|one-pot|minute|minutes|mins)\b/gi;

const STOP_WORDS = new Set([
  'the',
  'and',
  'with',
  'for',
  'from',
  'style',
  'in',
  'of',
  'a',
  'an',
  'to',
  'on',
  'at',
  'recipe',
  'dish',
  'food',
  'authentic',
  'classic',
  'easy',
  'quick',
  'homemade',
  'traditional',
  'best',
  'simple',
]);

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateIp(lower.slice(7));
    }
  }
  return false;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;

  if (net.isIP(host)) {
    return isPrivateIp(host) ? null : parsed;
  }

  try {
    const addrs = await dns.lookup(host, { all: true, verbatim: true });
    if (addrs.length === 0) return null;
    for (const addr of addrs) {
      if (isPrivateIp(addr.address)) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function readBodyLimited(res: Response, maxBytes: number): Promise<Buffer | null> {
  const lenHeader = Number(res.headers.get('content-length') || 0);
  if (lenHeader > maxBytes) return null;

  const reader = res.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  return Buffer.concat(chunks);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isValidImageBuffer(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true;
  }
  // AVIF / HEIF: ....ftyp
  if (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) return true;
  return false;
}

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  maxBytes: number,
  retries = 1
): Promise<{ buffer: Buffer; contentType: string; finalUrl: string } | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    let currentUrl = url;
    let shouldRetry = false;
    let retryDelayMs = 350;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const safeUrl = await assertSafePublicUrl(currentUrl);
      if (!safeUrl) return null;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(safeUrl.toString(), {
          headers,
          redirect: 'manual',
          signal: controller.signal,
        });

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location) return null;
          currentUrl = new URL(location, safeUrl).toString();
          continue;
        }

        if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
          const retryAfter = Number(res.headers.get('retry-after') || 0);
          retryDelayMs = retryAfter > 0 ? Math.min(1200, retryAfter * 1000) : 400 * (attempt + 1);
          shouldRetry = true;
          break;
        }

        if (!res.ok) return null;
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const buffer = await readBodyLimited(res, maxBytes);
        if (!buffer) return null;
        return { buffer, contentType, finalUrl: safeUrl.toString() };
      } catch {
        shouldRetry = true;
        retryDelayMs = 350 * (attempt + 1);
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!shouldRetry || attempt === retries) return null;
    await sleep(retryDelayMs);
  }
  return null;
}

function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularizeWord(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('ches') || w.endsWith('shes') || w.endsWith('xes') || w.endsWith('sses')) {
    return w.slice(0, -2);
  }
  if (w.endsWith('oes') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) {
    return w.slice(0, -1);
  }
  return w;
}

function extractCoreTokens(dishName: string): string[] {
  const stripped = dishName
    .replace(STRIP_MODIFIERS, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .toLowerCase()
    .trim();
  const tokens = stripped
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  if (tokens.length > 0) return Array.from(new Set(tokens));
  return Array.from(
    new Set(
      normalizePhrase(dishName)
        .split(' ')
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    )
  );
}

const NON_FOOD_TITLE_RE =
  /\b(list of|cuisine|history of|glossary|category:|template:|file:|menu|logo|icon|map of|flag of|diagram|stamp|poster|coat of arms|signboard|billboard|restaurant|shop|store|stall|cart|vendor|portrait|person|chef|packaging|packet|nutrition|chart|graph|drawing|cartoon|illustration|vector|clipart)\b/i;

function isStrictDishMatch(candidateTitle: string, targetDish: string, coreTokens: string[]): boolean {
  const normCandidate = normalizePhrase(candidateTitle);
  const normTarget = normalizePhrase(targetDish.replace(STRIP_MODIFIERS, ' '));
  if (!normCandidate || coreTokens.length === 0) return false;
  if (NON_FOOD_TITLE_RE.test(candidateTitle)) return false;

  if (normTarget.length >= 4 && normCandidate.includes(normTarget)) {
    return true;
  }

  const candidateWordsRaw = normCandidate.split(' ').filter((w) => w.length >= 3);
  const candidateWords = new Set(candidateWordsRaw);
  const candidateSingular = new Set(candidateWordsRaw.map(singularizeWord));

  const matches = coreTokens.filter((t) => {
    const ts = singularizeWord(t);
    return (
      candidateWords.has(t) ||
      candidateSingular.has(ts) ||
      normCandidate.includes(t) ||
      (ts.length >= 4 && normCandidate.includes(ts))
    );
  }).length;

  if (coreTokens.length === 1) {
    const t0 = coreTokens[0];
    const t0s = singularizeWord(t0);
    return candidateWords.has(t0) || candidateSingular.has(t0s);
  }

  return matches === coreTokens.length;
}

/**
 * Looser candidate recall matcher ONLY used when Gemini visual verification is active
 * to strictly inspect the downloaded image before accepting it.
 */
function isLooseDishCandidate(candidateTitle: string, coreTokens: string[]): boolean {
  const normCandidate = normalizePhrase(candidateTitle);
  if (!normCandidate || coreTokens.length === 0) return false;
  if (NON_FOOD_TITLE_RE.test(candidateTitle)) return false;

  const candidateWordsRaw = normCandidate.split(' ').filter((w) => w.length >= 3);
  const candidateSingular = new Set(candidateWordsRaw.map(singularizeWord));
  const matches = coreTokens.filter((t) => {
    const ts = singularizeWord(t);
    return (
      candidateSingular.has(ts) ||
      normCandidate.includes(t) ||
      (ts.length >= 4 && normCandidate.includes(ts))
    );
  }).length;

  return matches >= Math.max(1, Math.ceil(coreTokens.length / 2));
}

function buildSearchQueries(dishTitle: string, altQueries?: string[]): string[] {
  const list: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const cleaned = q.replace(/\s+/g, ' ').trim();
    const key = normalizePhrase(cleaned);
    if (cleaned.length < 3 || !key || seen.has(key)) return;
    seen.add(key);
    list.push(cleaned);
  };

  add(dishTitle);
  for (const aq of altQueries ?? []) {
    if (typeof aq === 'string') add(aq);
  }

  const core = extractCoreTokens(dishTitle);
  if (core.length > 0) {
    add(core.join(' '));
  }
  // If core dish name is 3+ words (e.g. "creamy garlic parmesan fettuccine" or "hyderabadi chicken dum biryani"),
  // also add last 2 words and first+last 2-word combinations as secondary recall queries.
  if (core.length >= 3) {
    add(core.slice(-2).join(' '));
    add(`${core[0]} ${core[core.length - 1]}`);
  }
  if (core.length === 2) {
    // Also add singular base for dishes like "tacos", "noodles"
    add(core.map(singularizeWord).join(' '));
  }
  return list.slice(0, 5);
}

/**
 * Visually cross-verifies a downloaded image buffer against the exact requested dish
 * using Gemini multimodal structured output. Prevents random/wrong/non-food images.
 */
async function verifyImageMatchesDish(
  entry: CachedImageEntry,
  dishTitle: string,
  altQueries?: string[]
): Promise<{ accepted: boolean; checkedByVision: boolean }> {
  if (!hasGeminiKey()) {
    return { accepted: true, checkedByVision: false };
  }

  const digest = hashBuffer(entry.buffer);
  const dishKey = normalizePhrase(dishTitle);
  const cacheKey = `${digest}::${dishKey}`;
  const cachedVerdict = visionVerificationCache.get(cacheKey);
  if (typeof cachedVerdict === 'boolean') {
    return { accepted: cachedVerdict, checkedByVision: true };
  }

  const mimeType =
    entry.contentType.includes('png')
      ? 'image/png'
      : entry.contentType.includes('webp')
        ? 'image/webp'
        : 'image/jpeg';

  const aliases = (altQueries ?? []).filter((a) => a && a.toLowerCase() !== dishTitle.toLowerCase()).slice(0, 3);
  const aliasNote = aliases.length > 0 ? ` (closely related names: ${aliases.join(', ')})` : '';

  try {
    const ai = getAiClient();
    const interaction = await withTimeout(
      ai.interactions.create({
        model: config.geminiModel,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: entry.buffer.toString('base64'),
          },
          {
            type: 'text',
            text: `Strictly verify whether this photograph clearly shows the prepared dish "${dishTitle}"${aliasNote}.
Rules:
- ACCEPT (isExactDish=true, isRealFoodPhoto=true, confidence>=65) ONLY if the image is a real photograph of that specific cooked dish (or its direct traditional plating/variant).
- REJECT if it shows a DIFFERENT dish, raw uncooked ingredients alone, a restaurant interior/sign/exterior, a menu, a map, a person portrait, a spice jar, packaged box, collage, graphic/illustration, or blurry/unrecognizable photo.
Respond with JSON only.`,
          },
        ],
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isExactDish: { type: 'boolean' },
              isRealFoodPhoto: { type: 'boolean' },
              confidence: { type: 'integer' },
              detectedDish: { type: 'string' },
            },
            required: ['isExactDish', 'isRealFoodPhoto', 'confidence', 'detectedDish'],
          },
        },
        store: false,
      }),
      6500,
      'Recipe image verification'
    );

    const raw = (interaction.output_text ?? '').trim();
    const parsed = JSON.parse(raw) as {
      isExactDish?: boolean;
      isRealFoodPhoto?: boolean;
      confidence?: number;
      detectedDish?: string;
    };
    const accepted =
      Boolean(parsed.isExactDish) &&
      Boolean(parsed.isRealFoodPhoto) &&
      Number(parsed.confidence ?? 0) >= 65;

    if (visionVerificationCache.size > 400) {
      const oldest = visionVerificationCache.keys().next().value;
      if (oldest) visionVerificationCache.delete(oldest);
    }
    visionVerificationCache.set(cacheKey, accepted);
    return { accepted, checkedByVision: true };
  } catch {
    return { accepted: false, checkedByVision: false };
  }
}

function pruneCacheIfNeeded() {
  const now = Date.now();
  for (const [k, v] of imageCache.entries()) {
    if (now - v.createdAt > IMAGE_CACHE_TTL_MS) imageCache.delete(k);
  }
  while (imageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = imageCache.keys().next().value;
    if (!oldestKey) break;
    imageCache.delete(oldestKey);
  }
  for (const [k, v] of queryToImagesCache.entries()) {
    if (now - v.createdAt > IMAGE_CACHE_TTL_MS) queryToImagesCache.delete(k);
  }
}

function hashBuffer(buf: Buffer): string {
  return crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
}

function cacheImageBuffer(
  sourceUrl: string,
  buffer: Buffer,
  contentType: string,
  sourceTitle?: string
): { token: string; hash: string } {
  pruneCacheIfNeeded();
  const id = crypto.randomBytes(12).toString('hex');
  imageCache.set(id, {
    buffer,
    contentType: contentType.split(';')[0] || 'image/jpeg',
    sourceUrl,
    sourceTitle,
    createdAt: Date.now(),
  });
  return { token: id, hash: hashBuffer(buffer) };
}

function isBadImageUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('.svg') ||
    lower.includes('logo') ||
    lower.includes('favicon') ||
    lower.includes('avatar') ||
    lower.includes('sprite') ||
    lower.includes('banner') ||
    lower.includes('icon') ||
    lower.includes('placeholder') ||
    lower.includes('default-image') ||
    lower.includes('watermark') ||
    lower.includes('map') ||
    lower.includes('flag')
  );
}

async function tryDownloadImage(
  url: string,
  sourceTitle?: string,
  seenHashes?: Set<string>
): Promise<{ token: string; sourceUrl: string; sourceTitle?: string } | null> {
  if (isBadImageUrl(url)) return null;
  const headers = url.includes('wikimedia.org')
    ? {
        'User-Agent': WIKIMEDIA_USER_AGENT,
        Accept: 'image/*,*/*;q=0.8',
      }
    : BROWSER_HEADERS;
  const res = await fetchWithTimeout(url, headers, MAX_IMAGE_BYTES);
  if (!res || !res.contentType.startsWith('image/')) return null;
  if (res.contentType.includes('svg') || res.contentType.includes('gif')) return null;
  if (res.buffer.length < 8_000) return null; // skip tiny thumbnails/icons
  if (!isValidImageBuffer(res.buffer)) return null;

  const digest = hashBuffer(res.buffer);
  if (seenHashes?.has(digest)) return null;
  seenHashes?.add(digest);

  const cached = cacheImageBuffer(res.finalUrl, res.buffer, res.contentType, sourceTitle);
  return { token: cached.token, sourceUrl: res.finalUrl, sourceTitle };
}

function extractImageUrlsFromHtml(html: string, baseUrl: string): string[] {
  const candidates: string[] = [];
  const patterns = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      try {
        candidates.push(new URL(m[1].replace(/&amp;/g, '&'), baseUrl).toString());
      } catch {
        // ignore invalid URL
      }
    }
  }
  const jsonLdMatch = html.match(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  if (jsonLdMatch) {
    for (const block of jsonLdMatch.slice(0, 4)) {
      const inner = block
        .replace(/^<script[^>]*>/i, '')
        .replace(/<\/script>$/i, '')
        .trim();
      const imgMatch = inner.match(
        /"image"\s*:\s*(?:"(https:\/\/[^"]+)"|\[\s*"(https:\/\/[^"]+)")/i
      );
      const found = imgMatch?.[1] || imgMatch?.[2];
      if (found) candidates.push(found);
    }
  }
  return Array.from(new Set(candidates)).filter((u) => !isBadImageUrl(u));
}

async function resolveFromGroundedPages(
  dishName: string,
  coreTokens: string[],
  urls: Array<{ url: string; title?: string }>,
  seenHashes: Set<string>,
  needed: number,
  allowLoose = false
): Promise<Array<{ token: string; sourceUrl: string; sourceTitle?: string; strictMatch: boolean }>> {
  const hits: Array<{ token: string; sourceUrl: string; sourceTitle?: string; strictMatch: boolean }> = [];
  for (const entry of urls.slice(0, 6)) {
    if (hits.length >= needed) break;
    const pageDescriptor = `${entry.title || ''} ${entry.url}`;
    const descStrict = isStrictDishMatch(pageDescriptor, dishName, coreTokens);
    const descOk = descStrict || (allowLoose && isLooseDishCandidate(pageDescriptor, coreTokens));
    if (!descOk) continue;

    const res = await fetchWithTimeout(entry.url, HTML_HEADERS, 650_000);
    if (!res || !res.contentType.includes('html')) continue;
    const html = res.buffer.toString('utf8');
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const pageTitle = titleMatch?.[1]?.trim() || entry.title || dishName;
    const titleStrict = isStrictDishMatch(pageTitle, dishName, coreTokens);
    if (!titleStrict && !(allowLoose && isLooseDishCandidate(pageTitle, coreTokens))) continue;

    const imgUrls = extractImageUrlsFromHtml(html, res.finalUrl);
    for (const imgUrl of imgUrls.slice(0, 2)) {
      const downloaded = await tryDownloadImage(imgUrl, pageTitle, seenHashes);
      if (downloaded) {
        hits.push({
          token: downloaded.token,
          sourceUrl: res.finalUrl,
          sourceTitle: pageTitle,
          strictMatch: titleStrict,
        });
        break;
      }
    }
  }
  return hits;
}

async function resolveFromTheMealDbExact(
  dishName: string,
  coreTokens: string[],
  seenHashes: Set<string>,
  needed: number,
  allowLoose = false
): Promise<Array<{ token: string; sourceUrl: string; sourceTitle: string; strictMatch: boolean }>> {
  const cleaned = coreTokens.join(' ').trim();
  if (!cleaned) return [];

  const apiUrl = `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(cleaned)}`;
  const res = await fetchWithTimeout(apiUrl, { 'User-Agent': 'ChefGenieBot/1.0' }, 300_000);
  if (!res || !res.contentType.includes('json')) return [];

  const hits: Array<{ token: string; sourceUrl: string; sourceTitle: string; strictMatch: boolean }> = [];
  try {
    const data = JSON.parse(res.buffer.toString('utf8')) as {
      meals?: Array<{ strMeal: string; strMealThumb?: string; strSource?: string }> | null;
    };
    const meals = (data.meals ?? [])
      .map((m) => ({
        meal: m,
        strict: isStrictDishMatch(m.strMeal, dishName, coreTokens),
        loose: allowLoose && isLooseDishCandidate(m.strMeal, coreTokens),
      }))
      .filter((x) => x.meal.strMealThumb && (x.strict || x.loose))
      .sort((a, b) => {
        if (a.strict !== b.strict) return a.strict ? -1 : 1;
        return Math.abs(a.meal.strMeal.length - dishName.length) - Math.abs(b.meal.strMeal.length - dishName.length);
      });

    for (const { meal, strict } of meals) {
      if (hits.length >= needed) break;
      const downloaded = await tryDownloadImage(meal.strMealThumb!, meal.strMeal, seenHashes);
      if (downloaded) {
        hits.push({
          token: downloaded.token,
          sourceUrl: meal.strSource || 'https://www.themealdb.com',
          sourceTitle: meal.strMeal,
          strictMatch: strict,
        });
      }
    }
  } catch {
    // ignore parse error
  }
  return hits;
}

async function resolveFromWikipediaExact(
  dishName: string,
  coreTokens: string[],
  seenHashes: Set<string>,
  needed: number,
  allowLoose = false
): Promise<Array<{ token: string; sourceUrl: string; sourceTitle: string; strictMatch: boolean }>> {
  const phrase = coreTokens.join(' ').trim();
  if (!phrase) return [];

  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    `${phrase}`
  )}&gsrlimit=6&prop=pageimages|info&inprop=url&pithumbsize=960&format=json`;
  const res = await fetchWithTimeout(
    searchUrl,
    { 'User-Agent': WIKIMEDIA_USER_AGENT },
    300_000
  );
  if (!res || !res.contentType.includes('json')) return [];

  const hits: Array<{ token: string; sourceUrl: string; sourceTitle: string; strictMatch: boolean }> = [];
  try {
    const data = JSON.parse(res.buffer.toString('utf8')) as {
      query?: {
        pages?: Record<
          string,
          {
            title: string;
            index?: number;
            fullurl?: string;
            thumbnail?: { source?: string; width?: number; height?: number };
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages ?? [])
      .map((p) => ({
        page: p,
        strict: isStrictDishMatch(p.title, dishName, coreTokens),
        loose: allowLoose && isLooseDishCandidate(p.title, coreTokens),
      }))
      .filter((x) => x.page.thumbnail?.source && (x.strict || x.loose))
      .sort((a, b) => {
        if (a.strict !== b.strict) return a.strict ? -1 : 1;
        return (a.page.index ?? 99) - (b.page.index ?? 99);
      });

    for (const { page, strict } of pages) {
      if (hits.length >= needed) break;
      const thumbUrl = page.thumbnail!.source!;
      const downloaded = await tryDownloadImage(thumbUrl, page.title, seenHashes);
      if (downloaded) {
        hits.push({
          token: downloaded.token,
          sourceUrl:
            page.fullurl ||
            `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
          sourceTitle: page.title,
          strictMatch: strict,
        });
      }
    }
  } catch {
    // ignore parse error
  }
  return hits;
}

async function resolveFromWikimediaCommonsExact(
  dishName: string,
  coreTokens: string[],
  seenHashes: Set<string>,
  needed: number,
  allowLoose = false
): Promise<Array<{ token: string; sourceUrl: string; sourceTitle: string; strictMatch: boolean }>> {
  const phrase = coreTokens.join(' ').trim();
  if (!phrase) return [];

  const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    `${phrase} filetype:bitmap`
  )}&gsrlimit=10&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=960&format=json`;
  const res = await fetchWithTimeout(
    commonsUrl,
    { 'User-Agent': WIKIMEDIA_USER_AGENT },
    350_000
  );
  if (!res || !res.contentType.includes('json')) return [];

  const hits: Array<{ token: string; sourceUrl: string; sourceTitle: string; strictMatch: boolean }> = [];
  try {
    const data = JSON.parse(res.buffer.toString('utf8')) as {
      query?: {
        pages?: Record<
          string,
          {
            title: string;
            index?: number;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              width?: number;
              height?: number;
              descriptionurl?: string;
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? [])
      .map((p) => {
        const cleanFileTitle = p.title.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '');
        return {
          page: p,
          cleanFileTitle,
          strict: isStrictDishMatch(cleanFileTitle, dishName, coreTokens),
          loose: allowLoose && isLooseDishCandidate(cleanFileTitle, coreTokens),
        };
      })
      .filter((x) => x.strict || x.loose)
      .sort((a, b) => {
        if (a.strict !== b.strict) return a.strict ? -1 : 1;
        return (a.page.index ?? 99) - (b.page.index ?? 99);
      });

    for (const { page, strict } of pages) {
      if (hits.length >= needed) break;
      const info = page.imageinfo?.[0];
      if (!info) continue;
      if (!info.mime || !info.mime.startsWith('image/') || info.mime.includes('svg')) continue;
      if ((info.width ?? 0) < 420 || (info.height ?? 0) < 280) continue;
      const ratio = (info.width ?? 1) / Math.max(1, info.height ?? 1);
      if (ratio < 0.65 || ratio > 2.35) continue;

      const targetUrl = info.thumburl || info.url;
      if (!targetUrl) continue;
      const cleanTitle = page.title.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ');
      const downloaded = await tryDownloadImage(targetUrl, cleanTitle, seenHashes);
      if (downloaded) {
        hits.push({
          token: downloaded.token,
          sourceUrl: info.descriptionurl || 'https://commons.wikimedia.org',
          sourceTitle: cleanTitle,
          strictMatch: strict,
        });
      }
    }
  } catch {
    // ignore parse error
  }
  return hits;
}

/**
 * Returns 1 or 2 strictly verified photographs belonging ONLY to the exact requested dish.
 * When verifyWithVision is enabled (used for every user recipe search), each candidate photo
 * is visually cross-verified with Gemini multimodal vision to guarantee it shows that exact dish.
 */
export async function resolveRecipeImages(params: {
  dishTitle: string;
  altQueries?: string[];
  webSources?: Array<{ url: string; title?: string }>;
  maxImages?: number;
  verifyWithVision?: boolean;
}): Promise<ResolvedRecipeImage[]> {
  const dishTitle = params.dishTitle.trim();
  const maxImages = Math.max(1, Math.min(2, params.maxImages ?? 2));
  const verifyWithVision = Boolean(params.verifyWithVision);
  if (!dishTitle) return [];

  const searchQueries = buildSearchQueries(dishTitle, params.altQueries);
  const primaryTokens = extractCoreTokens(dishTitle);
  if (primaryTokens.length === 0 && searchQueries.length === 0) return [];

  const cacheKey = `${primaryTokens.join(' ')}::${maxImages}::${verifyWithVision ? 'v1' : 't1'}`;
  const cached = queryToImagesCache.get(cacheKey);
  if (cached && Date.now() - cached.createdAt < IMAGE_CACHE_TTL_MS) {
    const valid = cached.items.filter((i) => imageCache.has(i.token));
    if (valid.length > 0) {
      return valid.map((item) => ({
        dishTitle,
        imageUrl: `/api/recipe-image/${item.token}?dish=${encodeURIComponent(dishTitle)}`,
        sourceUrl: item.sourceUrl,
        sourceTitle: item.sourceTitle,
        verifiedByVision: item.verifiedByVision,
      }));
    }
  }

  const inflight = inflightByQuery.get(cacheKey);
  if (inflight) {
    const shared = await inflight;
    return shared.map((item) => ({ ...item, dishTitle }));
  }

  const task = (async (): Promise<ResolvedRecipeImage[]> => {
    const collected: Array<{
      token: string;
      sourceUrl: string;
      sourceTitle?: string;
      verifiedByVision?: boolean;
    }> = [];
    const seenHashes = new Set<string>();
    const testedTokens = new Set<string>();

    const evaluateAndAccept = async (
      candidates: Array<{ token: string; sourceUrl: string; sourceTitle?: string; strictMatch: boolean }>
    ) => {
      const fresh = candidates.filter((c) => !testedTokens.has(c.token));
      for (const c of fresh) testedTokens.add(c.token);
      if (fresh.length === 0 || collected.length >= maxImages) return;

      if (!verifyWithVision) {
        for (const c of fresh) {
          if (collected.length >= maxImages) break;
          if (c.strictMatch) {
            collected.push({
              token: c.token,
              sourceUrl: c.sourceUrl,
              sourceTitle: c.sourceTitle,
              verifiedByVision: false,
            });
          }
        }
        return;
      }

      // Cross-verify candidates visually in parallel against the exact requested dish
      const verdicts = await Promise.all(
        fresh.slice(0, 4).map(async (c) => {
          const entry = imageCache.get(c.token);
          if (!entry) return { c, accepted: false, checkedByVision: false };
          const verdict = await verifyImageMatchesDish(entry, dishTitle, params.altQueries);
          return { c, ...verdict };
        })
      );

      for (const v of verdicts) {
        if (collected.length >= maxImages) break;
        const ok = v.checkedByVision ? v.accepted : v.c.strictMatch;
        if (ok) {
          collected.push({
            token: v.c.token,
            sourceUrl: v.c.sourceUrl,
            sourceTitle: v.c.sourceTitle,
            verifiedByVision: v.checkedByVision && v.accepted,
          });
        }
      }
    };

    const candidateCap = verifyWithVision ? 4 : maxImages;

    // Pass 1: Grounded web recipe pages matching the exact dish
    if (params.webSources && params.webSources.length > 0 && collected.length < maxImages) {
      const pageHits = await resolveFromGroundedPages(
        dishTitle,
        primaryTokens,
        params.webSources,
        seenHashes,
        candidateCap,
        verifyWithVision
      );
      await evaluateAndAccept(pageHits);
    }

    // Pass 2: Strict search across canonical query & alt queries (TheMealDB + Wikipedia + Commons)
    for (const q of searchQueries) {
      if (collected.length >= maxImages) break;
      const tokens = extractCoreTokens(q);
      if (tokens.length === 0) continue;

      const [mealDbHits, wikiHits] = await Promise.all([
        resolveFromTheMealDbExact(q, tokens, seenHashes, 2, false),
        resolveFromWikipediaExact(q, tokens, seenHashes, 2, false),
      ]);
      await evaluateAndAccept([...wikiHits, ...mealDbHits]);

      if (collected.length < maxImages) {
        const commonsHits = await resolveFromWikimediaCommonsExact(q, tokens, seenHashes, 3, false);
        await evaluateAndAccept(commonsHits);
      }
    }

    // Pass 3 (only if vision verification is active and still < maxImages):
    // Gather broader candidates for the canonical dish & let Gemini vision strictly accept/reject each image
    if (verifyWithVision && hasGeminiKey() && collected.length < maxImages) {
      for (const q of searchQueries.slice(0, 3)) {
        if (collected.length >= maxImages) break;
        const tokens = extractCoreTokens(q);
        if (tokens.length === 0) continue;

        const [wikiLoose, commonsLoose] = await Promise.all([
          resolveFromWikipediaExact(q, tokens, seenHashes, 2, true),
          resolveFromWikimediaCommonsExact(q, tokens, seenHashes, 3, true),
        ]);
        await evaluateAndAccept([...wikiLoose, ...commonsLoose]);
      }
    }

    if (collected.length > 0) {
      queryToImagesCache.set(cacheKey, { items: collected, createdAt: Date.now() });
    }

    return collected.map((item) => ({
      dishTitle,
      imageUrl: `/api/recipe-image/${item.token}?dish=${encodeURIComponent(dishTitle)}`,
      sourceUrl: item.sourceUrl,
      sourceTitle: item.sourceTitle,
      verifiedByVision: item.verifiedByVision,
    }));
  })().finally(() => {
    inflightByQuery.delete(cacheKey);
  });

  inflightByQuery.set(cacheKey, task);
  return task;
}

/** Backwards-compatible single-image resolver */
export async function resolveRecipeImage(params: {
  dishTitle: string;
  altQueries?: string[];
  webSources?: Array<{ url: string; title?: string }>;
  verifyWithVision?: boolean;
}): Promise<ResolvedRecipeImage | null> {
  const results = await resolveRecipeImages({ ...params, maxImages: 1 });
  return results[0] ?? null;
}

export function isImageUrlTokenCached(imageUrl: string | null | undefined): boolean {
  if (!imageUrl) return false;
  if (imageUrl.startsWith('/assets/')) return true;
  const m = imageUrl.match(/\/api\/recipe-image\/([a-f0-9]{24})/);
  if (!m?.[1]) return false;
  return Boolean(getCachedImage(m[1]));
}

export function getCachedImage(token: string): CachedImageEntry | null {
  if (!/^[a-f0-9]{24}$/.test(token)) return null;
  const entry = imageCache.get(token);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > IMAGE_CACHE_TTL_MS) {
    imageCache.delete(token);
    return null;
  }
  return entry;
}
