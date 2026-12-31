import { config, hasGeminiKey } from '../config.ts';
import { db } from '../services/db.ts';
import { formatGeminiError, getAiClient, withGeminiFallback, withTimeout } from '../services/gemini.ts';
import { resolveRecipeImages } from '../services/recipeImages.ts';
import type { ToolCallTrace, WebSource } from '../types.ts';

export type SupportedLanguage = 'en' | 'hi' | 'kn';

export interface ChatRecipeCard {
  id: string;
  title: string;
  cuisine: string;
  totalTime: number;
  calories: number;
  dietaryTags: string[];
  imageUrl?: string;
  sourceUrl?: string;
  isWebRecipe?: boolean;
}

const LANGUAGE_INSTRUCTIONS: Record<SupportedLanguage, string> = {
  en: 'Respond in clear, natural English.',
  hi: 'Respond completely in clear, natural Hindi (Devanagari script) — including heading, ingredients, steps, tips, and follow-up suggestions. Keep "englishDish" inside CHEFGENIE_META in English.',
  kn: 'Respond completely in clear, natural Kannada (Kannada script) — including heading, ingredients, steps, tips, and follow-up suggestions. Keep "englishDish" inside CHEFGENIE_META in English.',
};

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function extractWebSourcesFromSteps(steps: unknown): WebSource[] {
  const seen = new Set<string>();
  const sources: WebSource[] = [];
  if (!Array.isArray(steps)) return sources;

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const typedStep = step as {
      type?: string;
      content?: Array<{
        type?: string;
        annotations?: Array<{ type?: string; url?: string; title?: string }>;
      }>;
    };
    if (typedStep.type !== 'model_output') continue;
    for (const block of typedStep.content ?? []) {
      if (block.type !== 'text') continue;
      for (const ann of block.annotations ?? []) {
        if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
          try {
            const parsed = new URL(ann.url);
            if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
          } catch {
            continue;
          }
          seen.add(ann.url);
          sources.push({
            url: ann.url,
            title: ann.title || getDomain(ann.url),
            domain: getDomain(ann.url),
          });
        }
      }
    }
  }
  return sources.slice(0, 8);
}

function parseMetaTrailer(rawText: string): {
  cleanText: string;
  englishDish: string;
  displayDish: string;
  imageSearchQueries: string[];
  followUps: string[];
} {
  let cleanText = rawText;
  let englishDish = '';
  let displayDish = '';
  let imageSearchQueries: string[] = [];
  let followUps: string[] = [];

  const metaRegex = /<!--\s*CHEFGENIE_META:\s*(\{[\s\S]*?\})\s*-->/i;
  const match = cleanText.match(metaRegex);
  if (match?.[1]) {
    cleanText = cleanText.replace(metaRegex, '').trim();
    try {
      const parsed = JSON.parse(match[1]) as {
        englishDish?: unknown;
        displayDish?: unknown;
        imageSearchQueries?: unknown;
        dishes?: unknown;
        followUps?: unknown;
      };
      if (typeof parsed.englishDish === 'string' && parsed.englishDish.trim().length >= 2) {
        englishDish = parsed.englishDish.trim();
      } else if (Array.isArray(parsed.dishes) && typeof parsed.dishes[0] === 'string') {
        englishDish = parsed.dishes[0].trim();
      }
      if (typeof parsed.displayDish === 'string' && parsed.displayDish.trim().length >= 2) {
        displayDish = parsed.displayDish.trim();
      } else {
        displayDish = englishDish;
      }
      if (Array.isArray(parsed.imageSearchQueries)) {
        imageSearchQueries = parsed.imageSearchQueries
          .filter((q): q is string => typeof q === 'string' && q.trim().length >= 3)
          .map((q) => q.trim())
          .slice(0, 4);
      }
      if (Array.isArray(parsed.followUps)) {
        followUps = parsed.followUps
          .filter((f): f is string => typeof f === 'string' && f.trim().length >= 4)
          .map((f) => f.trim())
          .slice(0, 3);
      }
    } catch {
      // ignore malformed trailer
    }
  }

  // Fallback heading extraction if trailer omitted
  if (!englishDish) {
    const headingMatch = cleanText.match(/^#{1,3}\s+([^\n#]{3,65})$/m);
    if (headingMatch?.[1]) {
      const cleaned = headingMatch[1].replace(/[*_`]/g, '').trim();
      if (
        !/^(ingredients|instructions|method|steps|directions|tips|notes|nutrition|summary|overview)/i.test(
          cleaned
        ) &&
        /^[\x20-\x7E]+$/.test(cleaned)
      ) {
        englishDish = cleaned;
        displayDish = displayDish || cleaned;
      }
    }
  }

  return {
    cleanText,
    englishDish,
    displayDish: displayDish || englishDish,
    imageSearchQueries,
    followUps,
  };
}

function inferDishFromUserMessage(msg: string): string {
  const cleaned = msg
    .replace(
      /\b(give me|tell me|show me|share|how to make|how do i make|recipe for|recipes for|authentic|traditional|classic|easy|quick|simple|best|restaurant[- ]style|homestyle|homemade|step[- ]by[- ]step|with exact|with ingredients|and tips|please|in hindi|in kannada|in english)\b/gi,
      ' '
    )
    .replace(/[?.!,;:()[\]{}"'`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 3 && cleaned.length <= 45 && /^[a-zA-Z\s-]+$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

function buildDefaultFollowUps(dish: string, language: SupportedLanguage): string[] {
  if (language === 'hi') {
    return dish
      ? [
          `${dish} को कम तेल या हेल्दी कैसे बनाएं?`,
          `${dish} के लिए ग्रोसरी लिस्ट दें`,
          `${dish} के साथ क्या परोसें?`,
        ]
      : ['20 मिनट की झटपट रेसिपी बताएं', 'कैलोरी और पोषण अनुमान बताएं', 'सामग्री के विकल्प बताएं'];
  }
  if (language === 'kn') {
    return dish
      ? [
          `${dish} ಅನ್ನು ಕಡಿಮೆ ಎಣ್ಣೆಯಲ್ಲಿ ಹೇಗೆ ಮಾಡುವುದು?`,
          `${dish} ಗಾಗಿ ದಿನಸಿ ಪಟ್ಟಿ ಕೊಡಿ`,
          `${dish} ಜೊತೆ ಏನು ಬಡಿಸಬಹುದು?`,
        ]
      : ['20 ನಿಮಿಷದ ಸುಲಭ ರೆಸಿಪಿ ಹೇಳಿ', 'ಕ್ಯಾಲೋರಿ ಮತ್ತು ಪೋಷಣೆ ಅಂದಾಜು ಕೊಡಿ', 'ಬದಲಿ ಪದಾರ್ಥಗಳನ್ನು ತಿಳಿಸಿ'];
  }
  return dish
    ? [
        `Make ${dish} healthier or lower-calorie`,
        `Give me a grocery list for ${dish}`,
        `What side dishes pair best with ${dish}?`,
      ]
    : [
        'Suggest a quick 20-minute dinner',
        'Estimate calories and macros per serving',
        'Show smart ingredient substitutions',
      ];
}

export async function runChefAgentStream(params: {
  userId: string;
  conversationId: string;
  userMessage: string;
  language?: SupportedLanguage;
  guestHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  onEvent: (event: { type: string; data: unknown }) => void;
}): Promise<{
  fullText: string;
  citations: [];
  webSources: WebSource[];
  followUps: string[];
  recipeCards: ChatRecipeCard[];
  toolTraces: ToolCallTrace[];
  agentUsed: string;
  groundingLabel: 'Live Web Search' | 'General AI Suggestion';
}> {
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }

  const language: SupportedLanguage = params.language ?? 'en';
  const isGuest = params.userId === 'guest';
  const prefs = isGuest ? null : db.getPreferences(params.userId);
  const pantry = isGuest ? [] : db.getPantry(params.userId);
  const sysConfig = db.getSystemConfig();

  const allMessages: Array<{ role: 'user' | 'assistant'; content: string }> = isGuest
    ? (params.guestHistory ?? []).slice(-6)
    : db.getMessages(params.userId, params.conversationId);

  const priorMessages = (
    allMessages.length > 0 &&
    allMessages[allMessages.length - 1].role === 'user' &&
    allMessages[allMessages.length - 1].content === params.userMessage
      ? allMessages.slice(0, -1)
      : allMessages
  ).slice(-6);

  const agentName = 'ChefGenie Web Chef';
  params.onEvent({ type: 'meta', data: { agentUsed: agentName, intent: 'web_recipe_search' } });

  const userProfileLines: string[] = [];
  if (prefs) {
    if (prefs.dietaryPreference) userProfileLines.push(`Dietary preference: ${prefs.dietaryPreference}`);
    if (prefs.allergies.length > 0) userProfileLines.push(`Allergies (STRICTLY AVOID): ${prefs.allergies.join(', ')}`);
    if (prefs.cuisinePreferences.length > 0) {
      userProfileLines.push(`Preferred cuisines: ${prefs.cuisinePreferences.join(', ')}`);
    }
    if (prefs.maxCookingTime) userProfileLines.push(`Preferred max cooking time: ${prefs.maxCookingTime} min`);
    if (prefs.defaultServings) userProfileLines.push(`Default servings: ${prefs.defaultServings}`);
  }
  if (pantry.length > 0) {
    userProfileLines.push(`Pantry on hand: ${pantry.slice(0, 10).map((p) => p.name).join(', ')}`);
  }

  const systemInstruction = `You are ChefGenie, a fast, precise, professional global culinary assistant.
LANGUAGE RULE: ${LANGUAGE_INSTRUCTIONS[language]}

${userProfileLines.length > 0 ? `User kitchen profile (strictly respect allergies):\n${userProfileLines.map((l) => `- ${l}`).join('\n')}\n` : ''}
RESPONSE FORMAT (Clean, structured, concise Markdown):
- For a recipe request, always provide:
  - \`## Dish Name\` (exact name of the dish requested)
  - A crisp 1-sentence description + one compact summary line with **Prep**, **Cook**, **Servings**, and **Est. Calories**
  - **Ingredients** as exact measured bullet points
  - **Instructions** as clear numbered steps with heat level, timing, and visual cues
  - **Chef Tips & Substitutions** (2–3 short practical bullets)
- For broad discovery questions (e.g., "what can I cook with eggs and rice"), suggest 3–4 authentic dishes clearly and invite the user to pick one for full steps.
- Label all calorie/macro values as estimates.
- Never output raw image URLs, broken markdown images, or HTML tags inside the recipe body.
- At the very end of EVERY response, append this exact single-line HTML comment containing valid JSON (no code fences):
<!-- CHEFGENIE_META: {"englishDish":"Exact Canonical English Dish Name","displayDish":"Dish Name in Selected Language","imageSearchQueries":["Canonical English Dish Name","Shorter Well-Known Base Name"],"followUps":["Follow-up 1","Follow-up 2","Follow-up 3"]} -->
IMPORTANT:
- "englishDish" MUST be the exact canonical English name of the SINGLE dish the user asked about (e.g. "Masala Dosa", "Butter Chicken", "Kung Pao Chicken", "Vegetable Hakka Noodles", "Margherita Pizza", "Bisi Bele Bath", "Shoyu Ramen") — never add adjectives like "Best", "My", "Quick", or "Restaurant Style".
- "imageSearchQueries" should list 1–2 concise, widely-recognized English dish names used on Wikipedia/cookbooks so the exact dish photograph can be fetched and verified (e.g. for "Creamy Garlic Parmesan Fettuccine" -> ["Fettuccine Alfredo", "Garlic Fettuccine"]; for "Veg Hakka Noodles" -> ["Hakka noodles", "Chow mein"]; for "Smoky Paneer Tikka" -> ["Paneer tikka"]).`;

  const historyText = priorMessages
    .map((m) => `${m.role === 'user' ? 'User' : 'ChefGenie'}: ${m.content.slice(0, 1000)}`)
    .join('\n\n');

  const promptInput = historyText
    ? `${historyText}\n\nUser: ${params.userMessage}`
    : params.userMessage;

  const storedModel = sysConfig.aiModel?.trim();
  const preferredModel =
    storedModel && !storedModel.startsWith('gemini-2.5-')
      ? storedModel
      : config.geminiModel;
  const ai = getAiClient();

  try {
    const startMs = Date.now();
    let usedWebSearch = true;
    let interaction;
    try {
      interaction = await withTimeout(
        ai.interactions.create({
          model: preferredModel,
          input: promptInput,
          system_instruction: systemInstruction,
          tools: [{ type: 'google_search' }],
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
        8500,
        `Gemini web search (${preferredModel})`
      );
    } catch {
      usedWebSearch = false;
      interaction = await withGeminiFallback(
        (model) =>
          withTimeout(
            ai.interactions.create({
              model,
              input: promptInput,
              system_instruction: systemInstruction,
              generation_config: { thinking_level: 'minimal' },
              store: false,
            }),
            18000,
            `Gemini (${model})`
          ),
        preferredModel
      );
    }

    const rawText = (interaction.output_text ?? '').trim();
    if (!rawText) {
      throw new Error('The AI returned an empty response. Please try asking again.');
    }

    const groundingLabel: 'Live Web Search' | 'General AI Suggestion' = usedWebSearch
      ? 'Live Web Search'
      : 'General AI Suggestion';
    const webSources = usedWebSearch ? extractWebSourcesFromSteps(interaction.steps) : [];
    const {
      cleanText,
      englishDish: metaDish,
      displayDish: metaDisplay,
      imageSearchQueries,
      followUps: parsedFollowUps,
    } = parseMetaTrailer(rawText);
    const englishDish = metaDish || inferDishFromUserMessage(params.userMessage);
    const displayDish = metaDisplay || englishDish;
    const followUps =
      parsedFollowUps.length > 0 ? parsedFollowUps : buildDefaultFollowUps(displayDish, language);

    // Fetch 1 or 2 strictly verified photos of ONLY the exact requested dish in parallel with streaming
    // Cross-verifies every candidate photo with Gemini vision so zero random/wrong images appear
    const imagePromise = (async (): Promise<ChatRecipeCard[]> => {
      if (!englishDish) return [];
      const images = await resolveRecipeImages({
        dishTitle: englishDish,
        altQueries: imageSearchQueries,
        webSources,
        maxImages: 2,
        verifyWithVision: true,
      }).catch(() => []);

      return images.map((img, idx) => ({
        id: `exact-${idx}-${englishDish.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
        title: displayDish || englishDish,
        cuisine: idx === 0 ? 'Primary Photo' : 'Alternate View',
        totalTime: 0,
        calories: 0,
        dietaryTags: [],
        imageUrl: img.imageUrl,
        sourceUrl: img.sourceUrl,
        isWebRecipe: true,
      }));
    })();

    // Stream answer deltas rapidly for crisp real-time rendering
    const chunkSize = 48;
    for (let i = 0; i < cleanText.length; i += chunkSize) {
      params.onEvent({ type: 'delta', data: { text: cleanText.slice(i, i + chunkSize) } });
      if (i % (chunkSize * 4) === 0) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }

    const recipeCards = await imagePromise;
    const toolTraces: ToolCallTrace[] = [
      {
        toolName: usedWebSearch ? 'google_search' : 'gemini_culinary',
        agentName,
        args: { query: params.userMessage.slice(0, 80), language, dish: englishDish || undefined },
        summary: usedWebSearch
          ? webSources.length > 0
            ? `Grounded with ${webSources.length} web source${webSources.length === 1 ? '' : 's'} · ${recipeCards.length} exact photo${recipeCards.length === 1 ? '' : 's'}`
            : `Live search complete · ${recipeCards.length} exact photo${recipeCards.length === 1 ? '' : 's'}`
          : `Fast culinary response · ${recipeCards.length} exact photo${recipeCards.length === 1 ? '' : 's'}`,
        status: 'ok',
        durationMs: Date.now() - startMs,
      },
    ];

    db.logAgentAction({
      userId: params.userId,
      agentName,
      intent: 'web_recipe_search',
      toolName: usedWebSearch ? 'google_search' : 'gemini_culinary',
      status: 'success',
      durationMs: Date.now() - startMs,
    });

    params.onEvent({
      type: 'sources',
      data: {
        citations: [],
        webSources,
        followUps,
        recipeCards,
        toolTraces,
        groundingLabel,
        agentUsed: agentName,
      },
    });

    return {
      fullText: cleanText,
      citations: [],
      webSources,
      followUps,
      recipeCards,
      toolTraces,
      agentUsed: agentName,
      groundingLabel,
    };
  } catch (err) {
    const formatted = formatGeminiError(err);
    db.logAgentAction({
      userId: params.userId,
      agentName,
      intent: 'web_recipe_search',
      status: 'error',
      durationMs: 0,
      errorMessage: formatted,
    });
    throw new Error(formatted);
  }
}
