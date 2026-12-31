import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { runChefAgentStream } from '../agents/orchestrator.ts';
import { config, hasGeminiKey, isSupabaseConfigured } from '../config.ts';
import {
  type AuthRequest,
  clearSessionCookie,
  hashPassword,
  optionalAuth,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  signToken,
  toSafeUser,
  verifyPassword,
} from '../services/auth.ts';
import { db } from '../services/db.ts';
import {
  formatGeminiError,
  generateMultimodalJson,
  generateStructuredJson,
  generateText,
  transcribeAudioWithGemini,
} from '../services/gemini.ts';
import { classifyIngredientCategory, generateGroceryItemsFromPlan } from '../services/grocery.ts';
import { getCachedImage, resolveRecipeImage } from '../services/recipeImages.ts';
import { getTrendingIndiaRecipes } from '../services/trendingIndia.ts';
import { getPersonalizedRecommendations } from '../services/recommendations.ts';
import type { DayPlan, GroceryCategory, MealPlan, TrainedRecipe } from '../types.ts';

export const apiRouter = express.Router();

// Simple in-memory sliding-window rate limiter
const rateBuckets = new Map<string, number[]>();
function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${req.ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

const authLimiter = createRateLimiter(30, 60_000);
const aiLimiter = createRateLimiter(25, 60_000);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes },
});

const GroceryCategorySchema = z.enum([
  'Vegetables',
  'Fruits',
  'Dairy',
  'Grains',
  'Spices',
  'Meat and seafood',
  'Other groceries',
]);

const PlannedMealSchema = z.object({
  name: z.string().min(1),
  recipeId: z.string().optional(),
  preparationTime: z.number().min(1).max(300),
  estimatedCalories: z.number().min(20).max(3000),
  protein: z.number().min(0).max(200).optional(),
  carbs: z.number().min(0).max(400).optional(),
  fat: z.number().min(0).max(200).optional(),
  ingredients: z.array(z.string()).min(1),
  instructions: z.array(z.string()).min(1),
  estimatedCost: z.number().min(0).optional(),
  dietaryNotes: z.string().optional(),
});

const DayPlanSchema = z.object({
  day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
  meals: z.object({
    breakfast: PlannedMealSchema,
    lunch: PlannedMealSchema,
    snacks: PlannedMealSchema,
    dinner: PlannedMealSchema,
  }),
});

const WeeklyMealPlanResponseSchema = z.object({
  weeklyPlan: z.array(DayPlanSchema).length(7),
  summary: z.object({
    totalDays: z.number(),
    avgDailyCalories: z.number(),
    estimatedWeeklyCost: z.number(),
    dietaryPreference: z.string(),
    proteinFocus: z.string().optional(),
  }),
});

// --- Health & Status ---
apiRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ChefGenie API',
    geminiConfigured: hasGeminiKey(),
    searchMode: 'gemini-google-search',
    databaseConfigured: isSupabaseConfigured(),
    databaseMode: db.isSupabaseActive()
      ? 'supabase'
      : isSupabaseConfigured()
        ? 'supabase-initializing'
        : 'unconfigured',
    databaseStatus: db.getSupabaseDiagnosticCode(),
    geminiModel: config.geminiModel,
    timestamp: new Date().toISOString(),
  });
});

// --- Live Recipe Image Endpoints (SSRF-safe tokenized cache) ---
const imageSearchLimiter = createRateLimiter(60, 60_000);

apiRouter.get('/recipe-image/search', imageSearchLimiter, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q || q.length < 2 || q.length > 120) {
    res.status(400).json({ error: 'Valid dish query required.' });
    return;
  }
  const resolved = await resolveRecipeImage({ dishTitle: q, verifyWithVision: true });
  if (!resolved) {
    res.json({ imageUrl: null, dishTitle: q });
    return;
  }
  res.json(resolved);
});

const STATIC_DISH_FILES: Array<{ keywords: string[]; assetPath: string }> = [
  { keywords: ['masala dosa', 'dosa'], assetPath: '/assets/trending/masala-dosa.jpg' },
  { keywords: ['butter chicken', 'murgh makhani'], assetPath: '/assets/trending/butter-chicken.jpg' },
  { keywords: ['paneer butter masala', 'paneer makhani'], assetPath: '/assets/trending/paneer-butter-masala.jpg' },
  { keywords: ['hyderabadi biryani', 'biryani'], assetPath: '/assets/trending/hyderabadi-biryani.jpg' },
  { keywords: ['chole bhature', 'chana bhatura'], assetPath: '/assets/trending/chole-bhature.jpg' },
  { keywords: ['pav bhaji'], assetPath: '/assets/trending/pav-bhaji.jpg' },
  { keywords: ['palak paneer', 'saag paneer'], assetPath: '/assets/trending/palak-paneer.jpg' },
  { keywords: ['dal makhani', 'daal makhani'], assetPath: '/assets/trending/dal-makhani.jpg' },
  { keywords: ['pani puri', 'golgappa', 'puchka'], assetPath: '/assets/trending/pani-puri.jpg' },
  { keywords: ['samosa'], assetPath: '/assets/trending/samosa.jpg' },
  { keywords: ['aloo paratha', 'paratha'], assetPath: '/assets/trending/aloo-paratha.jpg' },
  { keywords: ['vada pav', 'wada pav'], assetPath: '/assets/trending/vada-pav.jpg' },
  { keywords: ['idli'], assetPath: '/assets/trending/idli.jpg' },
  { keywords: ['gulab jamun'], assetPath: '/assets/trending/gulab-jamun.jpg' },
  { keywords: ['paneer tikka'], assetPath: '/assets/recipes/recipe_paneer_tikka_1798520480296.jpg' },
  { keywords: ['poha'], assetPath: '/assets/recipes/recipe_vegetable_poha_1798520480209.jpg' },
  { keywords: ['pulao', 'pulav'], assetPath: '/assets/recipes/recipe_vegetable_pulao_1798520477795.jpg' },
];

function findStaticDishAsset(dishTitle: string): string | null {
  const norm = dishTitle.toLowerCase().trim();
  for (const item of STATIC_DISH_FILES) {
    if (item.keywords.some((kw) => norm.includes(kw))) {
      return item.assetPath;
    }
  }
  return null;
}

apiRouter.get('/recipe-image/:token', async (req, res) => {
  const token = String(req.params.token);
  let entry = getCachedImage(token);

  const dishQuery = typeof req.query.dish === 'string' ? req.query.dish.trim().slice(0, 120) : '';

  // If cache reset across serverless invocations and caller passed ?dish=..., transparently re-hydrate
  if (!entry && dishQuery.length >= 2) {
    const rehydrated = await resolveRecipeImage({ dishTitle: dishQuery }).catch(() => null);
    if (rehydrated?.imageUrl) {
      const m = rehydrated.imageUrl.match(/\/api\/recipe-image\/([^?]+)/);
      if (m?.[1]) entry = getCachedImage(m[1]);
    }
  }

  if (!entry && dishQuery.length >= 2) {
    const staticAsset = findStaticDishAsset(dishQuery);
    if (staticAsset) {
      const rel = staticAsset.replace(/^\/+/, '');
      const candidates = [
        path.resolve(process.cwd(), 'public', rel),
        path.resolve(process.cwd(), 'dist', rel),
      ];
      const diskFile = candidates.find((p) => fs.existsSync(p));
      if (diskFile) {
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.sendFile(diskFile);
        return;
      }
      res.redirect(302, staticAsset);
      return;
    }
  }

  if (!entry) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', entry.contentType);
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(entry.buffer);
});

// --- Auth & Admin Bootstrap ---
apiRouter.get('/auth/status', (_req, res) => {
  res.json({
    geminiConfigured: hasGeminiKey(),
    modelName: config.geminiModel,
  });
});

apiRouter.post('/auth/register', authLimiter, async (req, res) => {
  const sysCfg = db.getSystemConfig();
  if (!sysCfg.allowRegistration) {
    db.logSecurityEvent({
      actorEmail: String(req.body?.email || 'unknown'),
      category: 'auth',
      action: 'register_blocked',
      status: 'blocked',
      detail: 'Public registration is currently disabled by administrator configuration.',
    });
    res.status(403).json({ error: 'New account registration is currently disabled by the administrator.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(80),
    email: z.string().email().max(120),
    password: z.string().min(6).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration fields.' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  if (db.findUserByEmail(email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const now = new Date().toISOString();
  const user = db.createUser({
    id: db.newId('usr'),
    name: parsed.data.name.trim(),
    email,
    passwordHash: hashPassword(parsed.data.password),
    role: 'student',
    createdAt: now,
    lastActiveAt: now,
  });
  // Initialize default user preferences
  db.upsertPreferences({
    userId: user.id,
    dietaryPreference: 'Vegetarian',
    cuisinePreferences: ['Indian', 'Mediterranean'],
    allergies: [],
    fitnessGoal: 'Balanced Nutrition',
    dailyCalorieTarget: 2000,
    maxCookingTime: 35,
    weeklyBudget: 65,
    currency: 'USD',
    defaultServings: 2,
    skillLevel: 'Beginner',
    strictDocumentOnly: sysCfg.defaultStrictDocumentOnly,
    strictDocumentId: null,
    updatedAt: now,
  });
  db.logSecurityEvent({
    actorId: user.id,
    actorEmail: user.email,
    category: 'auth',
    action: 'user_registered',
    status: 'success',
    detail: 'New user account created.',
  });
  await db.flushAsync();
  const safeUser = toSafeUser(user);
  const token = signToken(safeUser);
  setSessionCookie(res, token);
  res.status(201).json({ user: safeUser, token });
});

apiRouter.post('/auth/login', authLimiter, async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email and password.' });
    return;
  }
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const user = await db.findUserByEmailLive(normalizedEmail);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    db.logSecurityEvent({
      actorEmail: normalizedEmail,
      category: 'auth',
      action: 'login_failed',
      status: 'blocked',
      detail: 'Invalid email or password.',
    });
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (user.disabled) {
    db.logSecurityEvent({
      actorId: user.id,
      actorEmail: user.email,
      category: 'auth',
      action: 'login_blocked_disabled',
      status: 'blocked',
      detail: 'Login rejected because account is disabled.',
    });
    res.status(403).json({ error: 'This account has been disabled by an administrator.' });
    return;
  }
  db.updateUser(user.id, { lastActiveAt: new Date().toISOString() });
  db.logSecurityEvent({
    actorId: user.id,
    actorEmail: user.email,
    category: 'auth',
    action: 'login_success',
    status: 'success',
    detail: `Signed in as ${user.role}.`,
  });
  const safeUser = toSafeUser(user);
  const token = signToken(safeUser);
  setSessionCookie(res, token);
  res.json({ user: safeUser, token });
});

apiRouter.post('/auth/claim-admin', authLimiter, async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80),
    email: z.string().email().max(120),
    password: z.string().min(8).max(128),
    setupSecret: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin setup input.' });
    return;
  }

  if (!config.adminSetupSecret) {
    db.logSecurityEvent({
      actorEmail: parsed.data.email.trim().toLowerCase(),
      category: 'security',
      action: 'claim_admin_blocked',
      status: 'blocked',
      detail: 'Blocked claim-admin call because ADMIN_SETUP_SECRET is not set.',
    });
    res.status(403).json({ error: 'Admin account setup is disabled on this server.' });
    return;
  }
  const provided = Buffer.from(parsed.data.setupSecret ?? '', 'utf8');
  const expected = Buffer.from(config.adminSetupSecret, 'utf8');
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    db.logSecurityEvent({
      actorEmail: parsed.data.email.trim().toLowerCase(),
      category: 'security',
      action: 'claim_admin_invalid_secret',
      status: 'blocked',
      detail: 'Invalid ADMIN_SETUP_SECRET supplied.',
    });
    res.status(403).json({ error: 'Invalid admin setup credentials.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const existing = db.findUserByEmail(email);
  const now = new Date().toISOString();
  let user;
  if (existing) {
    user = db.updateUser(existing.id, {
      role: 'admin',
      passwordHash: hashPassword(parsed.data.password),
      lastActiveAt: now,
    })!;
  } else {
    user = db.createUser({
      id: db.newId('usr'),
      name: parsed.data.name.trim(),
      email,
      passwordHash: hashPassword(parsed.data.password),
      role: 'admin',
      createdAt: now,
      lastActiveAt: now,
    });
  }
  db.claimAdmin(email);
  db.logSecurityEvent({
    actorId: user.id,
    actorEmail: user.email,
    category: 'security',
    action: 'admin_claimed',
    status: 'success',
    detail: 'Admin role provisioned via setup secret.',
  });
  await db.flushAsync();
  const safeUser = toSafeUser(user);
  const token = signToken(safeUser);
  setSessionCookie(res, token);
  res.status(201).json({ user: safeUser, token });
});

apiRouter.post('/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  const liveUser = await db.findUserByIdLive(req.user!.id);
  const effectiveUser = liveUser
    ? {
        id: liveUser.id,
        name: liveUser.name,
        email: liveUser.email,
        role: liveUser.role,
        disabled: liveUser.disabled,
        createdAt: liveUser.createdAt,
        lastActiveAt: liveUser.lastActiveAt,
      }
    : req.user!;
  const sysCfg = db.getSystemConfig();
  const prefs = db.getPreferences(effectiveUser.id);
  const locked = Boolean(sysCfg.defaultStrictDocumentOnly);
  res.json({
    user: effectiveUser,
    preferences: {
      ...prefs,
      strictDocumentOnly: locked ? true : prefs.strictDocumentOnly,
      strictDocumentId: locked ? (sysCfg.activeTrainingDocumentId ?? null) : (prefs.strictDocumentId ?? null),
      strictDocumentLocked: locked,
      activeTrainingDocumentId: sysCfg.activeTrainingDocumentId ?? null,
    },
  });
});

apiRouter.get('/training/public', (_req, res) => {
  const summary = db.getAdminTrainingSummary();
  const sysCfg = db.getSystemConfig();
  res.json({
    ...summary,
    strictDocumentOnly: sysCfg.defaultStrictDocumentOnly,
    activeTrainingDocumentId: sysCfg.activeTrainingDocumentId ?? null,
  });
});

// --- Preferences ---
apiRouter.get('/preferences', requireAuth, (req: AuthRequest, res) => {
  const sysCfg = db.getSystemConfig();
  const prefs = db.getPreferences(req.user!.id);
  const locked = Boolean(sysCfg.defaultStrictDocumentOnly);
  res.json({
    ...prefs,
    strictDocumentOnly: locked ? true : prefs.strictDocumentOnly,
    strictDocumentId: locked ? (sysCfg.activeTrainingDocumentId ?? null) : (prefs.strictDocumentId ?? null),
    strictDocumentLocked: locked,
    activeTrainingDocumentId: sysCfg.activeTrainingDocumentId ?? null,
  });
});

apiRouter.put('/preferences', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    dietaryPreference: z.string().min(1).max(60),
    cuisinePreferences: z.array(z.string().max(40)).max(12),
    allergies: z.array(z.string().max(40)).max(20),
    fitnessGoal: z.string().min(1).max(80),
    dailyCalorieTarget: z.number().min(800).max(6000),
    maxCookingTime: z.number().min(5).max(240),
    weeklyBudget: z.number().min(10).max(2000),
    currency: z.string().min(3).max(5),
    defaultServings: z.number().min(1).max(16),
    skillLevel: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Professional']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid preferences.' });
    return;
  }
  const updated = db.upsertPreferences({
    ...parsed.data,
    strictDocumentOnly: false,
    strictDocumentId: null,
    userId: req.user!.id,
    updatedAt: new Date().toISOString(),
  });
  await db.flushAsync();
  res.json({
    ...updated,
    strictDocumentLocked: false,
    activeTrainingDocumentId: null,
  });
});

// --- Recipes & Recommendations ---
apiRouter.get('/recipes', optionalAuth, (req: AuthRequest, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q : undefined;
  const cuisine = typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined;
  const dietary = typeof req.query.dietary === 'string' ? req.query.dietary : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const maxTime = req.query.maxTime ? Number(req.query.maxTime) : undefined;
  const maxCost = req.query.maxCost ? Number(req.query.maxCost) : undefined;
  const ingredientsRaw = typeof req.query.ingredients === 'string' ? req.query.ingredients : '';
  const ingredients = ingredientsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const excludeAllergens = req.user ? db.getPreferences(req.user.id).allergies : [];
  const recipes = db.searchRecipes({
    query,
    cuisine,
    dietary,
    category,
    maxTime: Number.isFinite(maxTime) ? maxTime : undefined,
    maxCost: Number.isFinite(maxCost) ? maxCost : undefined,
    ingredients,
    excludeAllergens: req.query.ignoreAllergies === 'true' ? [] : excludeAllergens,
  });
  res.json({ recipes, total: recipes.length });
});

apiRouter.get('/recipes/recommendations/me', requireAuth, (req: AuthRequest, res) => {
  const limit = req.query.limit ? Math.min(20, Number(req.query.limit)) : 8;
  const recommendations = getPersonalizedRecommendations(req.user!.id, limit);
  res.json({ recommendations, preferences: db.getPreferences(req.user!.id) });
});

apiRouter.get('/recipes/:id', optionalAuth, (req: AuthRequest, res) => {
  const recipe = db.getRecipeById(String(req.params.id));
  if (!recipe) {
    res.status(404).json({ error: 'Recipe not found.' });
    return;
  }
  const saved = req.user
    ? db.getSavedRecipes(req.user.id).some((s) => s.recipeId === recipe.id)
    : false;
  res.json({ recipe, isSaved: saved });
});

apiRouter.post('/recipes/:id/rate', requireAuth, (req: AuthRequest, res) => {
  const recipe = db.getRecipeById(String(req.params.id));
  if (!recipe) {
    res.status(404).json({ error: 'Recipe not found.' });
    return;
  }
  const schema = z.object({
    rating: z.number().min(1).max(5),
    comment: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    return;
  }
  const entry = db.addOrUpdateRating(req.user!.id, recipe.id, parsed.data.rating, parsed.data.comment ?? '');
  res.json({ rating: entry, updatedRecipe: db.getRecipeById(recipe.id) });
});

apiRouter.post('/recipes/:id/modify', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const recipe = db.getRecipeById(String(req.params.id));
  if (!recipe) {
    res.status(404).json({ error: 'Recipe not found.' });
    return;
  }
  const schema = z.object({
    targetTimeMinutes: z.number().min(10).max(180).optional(),
    targetServings: z.number().min(1).max(12).optional(),
    budgetGoal: z.string().max(60).optional(),
    dietaryAdaptation: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid modification constraints.' });
    return;
  }
  try {
    const result = await generateStructuredJson<{
      adaptedTitle: string;
      changesSummary: string[];
      estimatedTotalTime: number;
      estimatedCostPerServing: number;
      ingredients: string[];
      instructions: string[];
      notes: string;
    }>({
      prompt: `Adapt this recipe based on constraints:\nRecipe: ${recipe.title}\nOriginal Time: ${recipe.totalTime}m, Servings: ${recipe.servings}\nIngredients: ${recipe.ingredients.map((i) => `${i.quantity} ${i.name}`).join(', ')}\nSteps: ${recipe.instructions.join(' | ')}\nConstraints: ${JSON.stringify(parsed.data)}`,
      thinkingLevel: 'low',
      schema: {
        type: 'object',
        properties: {
          adaptedTitle: { type: 'string' },
          changesSummary: { type: 'array', items: { type: 'string' } },
          estimatedTotalTime: { type: 'number' },
          estimatedCostPerServing: { type: 'number' },
          ingredients: { type: 'array', items: { type: 'string' } },
          instructions: { type: 'array', items: { type: 'string' } },
          notes: { type: 'string' },
        },
        required: [
          'adaptedTitle',
          'changesSummary',
          'estimatedTotalTime',
          'estimatedCostPerServing',
          'ingredients',
          'instructions',
          'notes',
        ],
      },
    });
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});

// --- Saved Recipes ---
apiRouter.get('/saved-recipes', requireAuth, (req: AuthRequest, res) => {
  const saved = db.getSavedRecipes(req.user!.id);
  const enriched = saved
    .map((s) => {
      const recipe = db.getRecipeById(s.recipeId);
      return recipe ? { ...s, recipe } : null;
    })
    .filter(Boolean);
  res.json({ items: enriched });
});

apiRouter.post('/saved-recipes', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    recipeId: z.string().min(1),
    collection: z.string().min(1).max(60).optional(),
    notes: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid recipeId required.' });
    return;
  }
  const recipe = db.getRecipeById(parsed.data.recipeId);
  if (!recipe) {
    res.status(404).json({ error: 'Recipe not found.' });
    return;
  }
  const item = db.saveRecipe(req.user!.id, recipe.id, parsed.data.collection || 'Favorites', parsed.data.notes || '');
  await db.flushAsync();
  res.status(201).json({ item, recipe });
});

apiRouter.delete('/saved-recipes/:recipeId', requireAuth, async (req: AuthRequest, res) => {
  const deleted = db.deleteSavedRecipe(req.user!.id, String(req.params.recipeId));
  await db.flushAsync();
  res.json({ deleted });
});

// --- Conversations & SSE Streaming Chat ---
apiRouter.get('/conversations', requireAuth, (req: AuthRequest, res) => {
  const search = typeof req.query.q === 'string' ? req.query.q : undefined;
  res.json({ conversations: db.getConversations(req.user!.id, search) });
});

apiRouter.post('/conversations', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({ title: z.string().min(1).max(120).optional() });
  const parsed = schema.safeParse(req.body ?? {});
  const conv = db.createConversation(req.user!.id, parsed.success ? parsed.data.title : 'New Cooking Chat');
  res.status(201).json({ conversation: conv });
});

apiRouter.patch('/conversations/:id', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({ title: z.string().min(1).max(120) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Title must be 1–120 characters.' });
    return;
  }
  const updated = db.updateConversation(req.user!.id, String(req.params.id), { title: parsed.data.title.trim() });
  if (!updated) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ conversation: updated });
});

apiRouter.delete('/conversations/:id', requireAuth, (req: AuthRequest, res) => {
  const deleted = db.deleteConversation(req.user!.id, String(req.params.id));
  res.json({ deleted });
});

apiRouter.get('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
  const conv = db.getConversation(req.user!.id, String(req.params.id));
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ conversation: conv, messages: db.getMessages(req.user!.id, conv.id) });
});

apiRouter.post('/conversations/:id/summarize', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const conv = db.getConversation(req.user!.id, String(req.params.id));
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const msgs = db.getMessages(req.user!.id, conv.id);
  if (msgs.length === 0) {
    res.json({ summary: 'No messages to summarize yet.' });
    return;
  }
  try {
    const transcript = msgs.slice(-16).map((m) => `${m.role}: ${m.content}`).join('\n');
    const summary = await generateText({
      prompt: `Summarize this cooking conversation in 2–3 concise sentences capturing user ingredients, dietary constraints, and recommended dishes:\n\n${transcript}`,
      thinkingLevel: 'minimal',
    });
    const updated = db.updateConversation(req.user!.id, conv.id, { summary: summary.trim() });
    res.json({ summary: updated?.summary ?? summary.trim() });
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});

apiRouter.post('/chat/stream', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({
    conversationId: z.string().optional(),
    message: z.string().min(1).max(2000),
    language: z.enum(['en', 'hi', 'kn']).optional(),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(4000),
        })
      )
      .max(12)
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a message.' });
    return;
  }

  const currentUser = req.user;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const sendEvent = (event: string, data: unknown) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  if (!currentUser) {
    const guestConvId = 'guest';
    sendEvent('session', {
      conversationId: guestConvId,
      title: parsed.data.message.trim().slice(0, 48),
      userMessageId: `guest-u-${Date.now()}`,
    });

    try {
      const result = await runChefAgentStream({
        userId: 'guest',
        conversationId: guestConvId,
        guestHistory: parsed.data.history,
        userMessage: parsed.data.message.trim(),
        language: parsed.data.language ?? 'en',
        onEvent: ({ type, data }) => sendEvent(type, data),
      });

      sendEvent('done', {
        message: {
          id: `guest-a-${Date.now()}`,
          conversationId: guestConvId,
          role: 'assistant',
          content: result.fullText,
          citations: [],
          webSources: result.webSources,
          followUps: result.followUps,
          recipeCards: result.recipeCards,
          toolTraces: result.toolTraces,
          agentUsed: result.agentUsed,
          groundingLabel: result.groundingLabel,
          createdAt: new Date().toISOString(),
        },
      });
      res.end();
    } catch (err) {
      const msg = formatGeminiError(err);
      sendEvent('error', { error: msg });
      res.end();
    }
    return;
  }

  let conv = parsed.data.conversationId
    ? db.getConversation(currentUser.id, parsed.data.conversationId)
    : undefined;
  const trimmedMsg = parsed.data.message.trim();
  const autoTitle = trimmedMsg.slice(0, 52) + (trimmedMsg.length > 52 ? '...' : '');
  if (!conv) {
    conv = db.createConversation(currentUser.id, autoTitle);
  } else if (conv.messageCount === 0 && (conv.title === 'New Cooking Chat' || conv.title === 'New Chat')) {
    db.updateConversation(currentUser.id, conv.id, { title: autoTitle });
    conv.title = autoTitle;
  }

  const userMsg = db.addMessage({
    id: db.newId('msg'),
    conversationId: conv.id,
    userId: currentUser.id,
    role: 'user',
    content: trimmedMsg,
    createdAt: new Date().toISOString(),
  });

  sendEvent('session', { conversationId: conv.id, title: conv.title, userMessageId: userMsg.id });

  try {
    const result = await runChefAgentStream({
      userId: currentUser.id,
      conversationId: conv.id,
      userMessage: trimmedMsg,
      language: parsed.data.language ?? 'en',
      onEvent: ({ type, data }) => sendEvent(type, data),
    });

    const assistantMsg = db.addMessage({
      id: db.newId('msg'),
      conversationId: conv.id,
      userId: currentUser.id,
      role: 'assistant',
      content: result.fullText,
      citations: [],
      webSources: result.webSources,
      followUps: result.followUps,
      recipeCards: result.recipeCards,
      toolTraces: result.toolTraces,
      agentUsed: result.agentUsed,
      groundingLabel: result.groundingLabel,
      createdAt: new Date().toISOString(),
    });
    await db.flushAsync();

    sendEvent('done', { message: assistantMsg });
    res.end();
  } catch (err) {
    const msg = formatGeminiError(err);
    sendEvent('error', { error: msg });
    res.end();
  }
});

// --- AI Weekly Meal Planner ---
apiRouter.get('/meal-plans', requireAuth, (req: AuthRequest, res) => {
  res.json({ plans: db.getMealPlans(req.user!.id) });
});

apiRouter.post('/meal-plans/generate', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().min(2).max(100).optional(),
    dietaryPreference: z.string().min(1).max(60),
    cuisinePreference: z.string().min(1).max(80),
    allergies: z.array(z.string().max(40)).optional(),
    servings: z.number().min(1).max(12),
    maxCookingTime: z.number().min(10).max(180),
    weeklyBudget: z.number().min(10).max(2000),
    dailyCalorieTarget: z.number().min(1000).max(5000),
    fitnessGoal: z.string().min(1).max(80),
    availableIngredients: z.array(z.string().max(40)).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid meal plan input.' });
    return;
  }

  const input = parsed.data;
  const allergies = input.allergies ?? db.getPreferences(req.user!.id).allergies;

  const jsonSchema = {
    type: 'object',
    properties: {
      weeklyPlan: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            day: {
              type: 'string',
              enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
            },
            meals: {
              type: 'object',
              properties: {
                breakfast: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    preparationTime: { type: 'number' },
                    estimatedCalories: { type: 'number' },
                    protein: { type: 'number' },
                    carbs: { type: 'number' },
                    fat: { type: 'number' },
                    ingredients: { type: 'array', items: { type: 'string' } },
                    instructions: { type: 'array', items: { type: 'string' } },
                    estimatedCost: { type: 'number' },
                  },
                  required: ['name', 'preparationTime', 'estimatedCalories', 'ingredients', 'instructions'],
                },
                lunch: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    preparationTime: { type: 'number' },
                    estimatedCalories: { type: 'number' },
                    protein: { type: 'number' },
                    carbs: { type: 'number' },
                    fat: { type: 'number' },
                    ingredients: { type: 'array', items: { type: 'string' } },
                    instructions: { type: 'array', items: { type: 'string' } },
                    estimatedCost: { type: 'number' },
                  },
                  required: ['name', 'preparationTime', 'estimatedCalories', 'ingredients', 'instructions'],
                },
                snacks: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    preparationTime: { type: 'number' },
                    estimatedCalories: { type: 'number' },
                    protein: { type: 'number' },
                    carbs: { type: 'number' },
                    fat: { type: 'number' },
                    ingredients: { type: 'array', items: { type: 'string' } },
                    instructions: { type: 'array', items: { type: 'string' } },
                    estimatedCost: { type: 'number' },
                  },
                  required: ['name', 'preparationTime', 'estimatedCalories', 'ingredients', 'instructions'],
                },
                dinner: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    preparationTime: { type: 'number' },
                    estimatedCalories: { type: 'number' },
                    protein: { type: 'number' },
                    carbs: { type: 'number' },
                    fat: { type: 'number' },
                    ingredients: { type: 'array', items: { type: 'string' } },
                    instructions: { type: 'array', items: { type: 'string' } },
                    estimatedCost: { type: 'number' },
                  },
                  required: ['name', 'preparationTime', 'estimatedCalories', 'ingredients', 'instructions'],
                },
              },
              required: ['breakfast', 'lunch', 'snacks', 'dinner'],
            },
          },
          required: ['day', 'meals'],
        },
      },
      summary: {
        type: 'object',
        properties: {
          totalDays: { type: 'number' },
          avgDailyCalories: { type: 'number' },
          estimatedWeeklyCost: { type: 'number' },
          dietaryPreference: { type: 'string' },
          proteinFocus: { type: 'string' },
        },
        required: ['totalDays', 'avgDailyCalories', 'estimatedWeeklyCost', 'dietaryPreference'],
      },
    },
    required: ['weeklyPlan', 'summary'],
  };

  try {
    const start = Date.now();
    const rawPlan = await generateStructuredJson<unknown>({
      systemInstruction:
        'You are a precision culinary meal planning architect. Produce realistic, varied, delicious 7-day meal plans (Monday through Sunday) strictly obeying dietary rules and allergen exclusions. Keep ingredients concise and instructions practical (3–4 short steps per meal). Return valid JSON matching the exact schema.',
      prompt: `Generate a complete 7-day meal plan (Monday–Sunday) with Breakfast, Lunch, Snacks, and Dinner.
- Dietary preference: ${input.dietaryPreference}
- Cuisine focus: ${input.cuisinePreference}
- Allergies (STRICTLY EXCLUDE): ${allergies.join(', ') || 'None'}
- Servings per meal: ${input.servings}
- Max prep/cook time per meal: ${input.maxCookingTime} minutes
- Weekly budget target: $${input.weeklyBudget}
- Daily calorie target: ~${input.dailyCalorieTarget} kcal
- Fitness goal: ${input.fitnessGoal}
- Available pantry ingredients to prioritize: ${(input.availableIngredients ?? []).join(', ') || 'Standard pantry staples'}`,
      schema: jsonSchema,
      thinkingLevel: 'low',
    });

    const validated = WeeklyMealPlanResponseSchema.safeParse(rawPlan);
    if (!validated.success) {
      res.status(502).json({
        error: 'Generated meal plan failed strict schema validation. Please try again.',
        details: validated.error.issues.slice(0, 3),
      });
      return;
    }

    const now = new Date().toISOString();
    const plan: MealPlan = {
      id: db.newId('plan'),
      userId: req.user!.id,
      title: input.title?.trim() || `${input.dietaryPreference} ${input.cuisinePreference} Week`,
      weekStart: now.slice(0, 10),
      dietaryPreference: input.dietaryPreference,
      cuisinePreference: input.cuisinePreference,
      allergies,
      servings: input.servings,
      weeklyBudget: input.weeklyBudget,
      fitnessGoal: input.fitnessGoal,
      dailyCalorieTarget: input.dailyCalorieTarget,
      weeklyPlan: validated.data.weeklyPlan as DayPlan[],
      summary: validated.data.summary,
      createdAt: now,
      updatedAt: now,
    };

    db.saveMealPlan(plan);
    db.logAgentAction({
      userId: req.user!.id,
      agentName: 'Meal Planning Agent',
      intent: 'generate_weekly_meal_plan',
      toolName: 'generateMealPlan',
      argumentsSummary: `${input.dietaryPreference} / ${input.cuisinePreference} / ${input.dailyCalorieTarget} kcal`,
      status: 'success',
      durationMs: Date.now() - start,
    });

    res.status(201).json({ plan });
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});

apiRouter.post('/meal-plans/:id/regenerate-meal', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const plan = db.getMealPlanById(req.user!.id, String(req.params.id));
  if (!plan) {
    res.status(404).json({ error: 'Meal plan not found.' });
    return;
  }
  const schema = z.object({
    day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
    slot: z.enum(['breakfast', 'lunch', 'snacks', 'dinner']),
    preferenceNote: z.string().max(200).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid day or meal slot.' });
    return;
  }
  const targetDay = plan.weeklyPlan.find((d) => d.day === parsed.data.day);
  if (!targetDay) {
    res.status(404).json({ error: 'Day not found in meal plan.' });
    return;
  }
  const previousName = targetDay.meals[parsed.data.slot].name;

  try {
    const replacement = await generateStructuredJson<z.infer<typeof PlannedMealSchema>>({
      prompt: `Replace "${previousName}" for ${parsed.data.day} ${parsed.data.slot} with a DIFFERENT dish.
Dietary preference: ${plan.dietaryPreference}
Cuisine: ${plan.cuisinePreference}
Allergies (STRICTLY EXCLUDE): ${plan.allergies.join(', ') || 'None'}
Servings: ${plan.servings}
User request: ${parsed.data.preferenceNote || 'Make it fresh, balanced, and practical.'}`,
      thinkingLevel: 'low',
      schema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          preparationTime: { type: 'number' },
          estimatedCalories: { type: 'number' },
          protein: { type: 'number' },
          carbs: { type: 'number' },
          fat: { type: 'number' },
          ingredients: { type: 'array', items: { type: 'string' } },
          instructions: { type: 'array', items: { type: 'string' } },
          estimatedCost: { type: 'number' },
        },
        required: ['name', 'preparationTime', 'estimatedCalories', 'ingredients', 'instructions'],
      },
    });
    const validated = PlannedMealSchema.parse(replacement);
    targetDay.meals[parsed.data.slot] = validated;
    const totalCal = plan.weeklyPlan.reduce(
      (sum, d) =>
        sum +
        d.meals.breakfast.estimatedCalories +
        d.meals.lunch.estimatedCalories +
        d.meals.snacks.estimatedCalories +
        d.meals.dinner.estimatedCalories,
      0
    );
    plan.summary.avgDailyCalories = Math.round(totalCal / 7);
    plan.updatedAt = new Date().toISOString();
    db.saveMealPlan(plan);
    res.json({ plan });
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});

apiRouter.delete('/meal-plans/:id', requireAuth, (req: AuthRequest, res) => {
  res.json({ deleted: db.deleteMealPlan(req.user!.id, String(req.params.id)) });
});

// --- AI Nutrition Estimator ---
apiRouter.post('/nutrition/estimate', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({
    dishName: z.string().max(120).optional(),
    ingredientsText: z.string().min(3).max(2000),
    servings: z.number().min(1).max(20),
    cookingMethod: z.string().min(1).max(60),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please list ingredients and quantities.' });
    return;
  }

  try {
    const result = await generateStructuredJson<{
      dishLabel: string;
      perServing: {
        calories: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
        fiberG: number;
        sodiumMg: number;
        sugarG: number;
      };
      micronutrientHighlights: string[];
      healthNotes: string[];
      breakdown: Array<{ ingredient: string; estimatedCalories: number; proteinG: number }>;
      disclaimer: string;
    }>({
      prompt: `Estimate nutrition for this dish. Label values carefully as AI-generated estimates (not medically verified lab values).
Dish: ${parsed.data.dishName || 'Custom Dish'}
Servings: ${parsed.data.servings}
Cooking method: ${parsed.data.cookingMethod}
Ingredients:
${parsed.data.ingredientsText}`,
      thinkingLevel: 'low',
      schema: {
        type: 'object',
        properties: {
          dishLabel: { type: 'string' },
          perServing: {
            type: 'object',
            properties: {
              calories: { type: 'number' },
              proteinG: { type: 'number' },
              carbsG: { type: 'number' },
              fatG: { type: 'number' },
              fiberG: { type: 'number' },
              sodiumMg: { type: 'number' },
              sugarG: { type: 'number' },
            },
            required: ['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG', 'sodiumMg', 'sugarG'],
          },
          micronutrientHighlights: { type: 'array', items: { type: 'string' } },
          healthNotes: { type: 'array', items: { type: 'string' } },
          breakdown: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                ingredient: { type: 'string' },
                estimatedCalories: { type: 'number' },
                proteinG: { type: 'number' },
              },
              required: ['ingredient', 'estimatedCalories', 'proteinG'],
            },
          },
          disclaimer: { type: 'string' },
        },
        required: ['dishLabel', 'perServing', 'micronutrientHighlights', 'healthNotes', 'breakdown', 'disclaimer'],
      },
    });
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});

// --- AI Ingredient Substitution ---
apiRouter.post('/substitutions', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({
    ingredient: z.string().min(1).max(100),
    recipeContext: z.string().max(180).optional(),
    dietaryPreference: z.string().max(60).optional(),
    allergies: z.array(z.string().max(40)).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please specify an ingredient to substitute.' });
    return;
  }

  const userAllergies = parsed.data.allergies ?? (req.user ? db.getPreferences(req.user.id).allergies : []);

  try {
    const result = await generateStructuredJson<{
      originalIngredient: string;
      substitutes: Array<{
        name: string;
        ratio: string;
        tasteMatch: string;
        textureMatch: string;
        nutritionComparison: string;
        cookingTip: string;
        dietaryFit: string;
      }>;
    }>({
      prompt: `Suggest 4 practical culinary ingredient substitutes for "${parsed.data.ingredient}".
Recipe context: ${parsed.data.recipeContext || 'General cooking'}
Dietary requirement: ${parsed.data.dietaryPreference || 'Flexible'}
Allergies to strictly avoid: ${userAllergies.join(', ') || 'None'}
Use global culinary science best practices.`,
      thinkingLevel: 'low',
      schema: {
        type: 'object',
        properties: {
          originalIngredient: { type: 'string' },
          substitutes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                ratio: { type: 'string' },
                tasteMatch: { type: 'string' },
                textureMatch: { type: 'string' },
                nutritionComparison: { type: 'string' },
                cookingTip: { type: 'string' },
                dietaryFit: { type: 'string' },
              },
              required: ['name', 'ratio', 'tasteMatch', 'textureMatch', 'nutritionComparison', 'cookingTip', 'dietaryFit'],
            },
          },
        },
        required: ['originalIngredient', 'substitutes'],
      },
    });
    res.json({ ...result, citations: [] });
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});

const EXT_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  bmp: 'image/bmp',
};

function resolveUploadedImageMime(file: Express.Multer.File): string | null {
  const mime = (file.mimetype || '').toLowerCase().trim();
  if (mime.startsWith('image/')) return mime;
  const ext = file.originalname?.split('.').pop()?.toLowerCase() || '';
  return EXT_MIME_MAP[ext] ?? null;
}

// --- AI Food Image Recognition ---
apiRouter.post('/vision/analyze', optionalAuth, aiLimiter, upload.single('image'), async (req: AuthRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Please upload a food image (PNG, JPG, or WEBP).' });
    return;
  }
  const detectedMime = resolveUploadedImageMime(req.file);
  if (!detectedMime) {
    res.status(400).json({ error: 'Uploaded file must be a valid image (JPG, PNG, WEBP, HEIC).' });
    return;
  }

  try {
    const start = Date.now();
    const rawLang = typeof req.body?.language === 'string' ? req.body.language : 'en';
    const language: 'en' | 'hi' | 'kn' =
      rawLang === 'hi' || rawLang === 'kn' ? rawLang : 'en';
    const langInstruction =
      language === 'hi'
        ? 'Write ALL text fields (dishName, foodCategory, cuisine, servings, visibleIngredients, possibleHiddenIngredients, keyIngredientsWithAmounts, equipment, cookingSteps, chefTips, uncertaintyNotes, suggestedRecipeIdeas) in clear, natural Hindi (Devanagari). Keep englishDishName in canonical English.'
        : language === 'kn'
          ? 'Write ALL text fields (dishName, foodCategory, cuisine, servings, visibleIngredients, possibleHiddenIngredients, keyIngredientsWithAmounts, equipment, cookingSteps, chefTips, uncertaintyNotes, suggestedRecipeIdeas) in clear, natural Kannada script. Keep englishDishName in canonical English.'
          : 'Write all fields in clear, natural English.';

    const analysis = await generateMultimodalJson<{
      dishName: string;
      englishDishName: string;
      foodCategory: string;
      cuisine: string;
      confidenceLevel: 'High' | 'Moderate' | 'Low';
      prepTimeMinutes: number;
      cookTimeMinutes: number;
      difficulty: 'Easy' | 'Medium' | 'Hard';
      servings: string;
      visibleIngredients: string[];
      possibleHiddenIngredients: string[];
      keyIngredientsWithAmounts: string[];
      equipment: string[];
      cookingSteps: string[];
      chefTips: string[];
      estimatedCaloriesRange: string;
      uncertaintyNotes: string;
      suggestedRecipeIdeas: string[];
    }>({
      modality: 'image',
      mimeType: detectedMime,
      base64Data: req.file.buffer.toString('base64'),
      systemInstruction:
        'You are an expert culinary computer-vision chef. Identify the dish or visible ingredients accurately, provide practical step-by-step cooking details to recreate it at home, and honestly acknowledge visual uncertainty.',
      prompt: `Analyze this food photograph. ${langInstruction}
Return:
1) Exact likely dish name & canonical English dish name, food category, cuisine origin, and confidence level.
2) Estimated prepTimeMinutes, cookTimeMinutes, difficulty, servings, and rough calories per serving.
3) Clearly visible ingredients, possible hidden ingredients (oils/spices/sauces), and keyIngredientsWithAmounts to cook it at home.
4) Essential equipment, clear numbered cookingSteps (5–8 actionable steps), and 2–3 helpful chefTips.
5) Honest uncertaintyNotes and 3 suggestedRecipeIdeas.`,
      schema: {
        type: 'object',
        properties: {
          dishName: { type: 'string' },
          englishDishName: { type: 'string' },
          foodCategory: { type: 'string' },
          cuisine: { type: 'string' },
          confidenceLevel: { type: 'string', enum: ['High', 'Moderate', 'Low'] },
          prepTimeMinutes: { type: 'integer' },
          cookTimeMinutes: { type: 'integer' },
          difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
          servings: { type: 'string' },
          visibleIngredients: { type: 'array', items: { type: 'string' } },
          possibleHiddenIngredients: { type: 'array', items: { type: 'string' } },
          keyIngredientsWithAmounts: { type: 'array', items: { type: 'string' } },
          equipment: { type: 'array', items: { type: 'string' } },
          cookingSteps: { type: 'array', items: { type: 'string' } },
          chefTips: { type: 'array', items: { type: 'string' } },
          estimatedCaloriesRange: { type: 'string' },
          uncertaintyNotes: { type: 'string' },
          suggestedRecipeIdeas: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'dishName',
          'englishDishName',
          'foodCategory',
          'cuisine',
          'confidenceLevel',
          'prepTimeMinutes',
          'cookTimeMinutes',
          'difficulty',
          'servings',
          'visibleIngredients',
          'possibleHiddenIngredients',
          'keyIngredientsWithAmounts',
          'equipment',
          'cookingSteps',
          'chefTips',
          'estimatedCaloriesRange',
          'uncertaintyNotes',
          'suggestedRecipeIdeas',
        ],
      },
    });

    const toArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : [];

    const normalizedAnalysis = {
      dishName: String(analysis?.dishName || 'Analyzed Dish').trim(),
      englishDishName: String(analysis?.englishDishName || analysis?.dishName || 'Analyzed Dish').trim(),
      foodCategory: String(analysis?.foodCategory || 'Main Dish').trim(),
      cuisine: String(analysis?.cuisine || 'Global').trim(),
      confidenceLevel:
        analysis?.confidenceLevel === 'High' ||
        analysis?.confidenceLevel === 'Moderate' ||
        analysis?.confidenceLevel === 'Low'
          ? analysis.confidenceLevel
          : ('Moderate' as const),
      prepTimeMinutes: Number.isFinite(analysis?.prepTimeMinutes) ? analysis.prepTimeMinutes : 15,
      cookTimeMinutes: Number.isFinite(analysis?.cookTimeMinutes) ? analysis.cookTimeMinutes : 25,
      difficulty:
        analysis?.difficulty === 'Easy' ||
        analysis?.difficulty === 'Medium' ||
        analysis?.difficulty === 'Hard'
          ? analysis.difficulty
          : ('Medium' as const),
      servings: String(analysis?.servings || '2–4 servings').trim(),
      visibleIngredients: toArr(analysis?.visibleIngredients),
      possibleHiddenIngredients: toArr(analysis?.possibleHiddenIngredients),
      keyIngredientsWithAmounts: toArr(analysis?.keyIngredientsWithAmounts),
      equipment: toArr(analysis?.equipment),
      cookingSteps: toArr(analysis?.cookingSteps),
      chefTips: toArr(analysis?.chefTips),
      estimatedCaloriesRange: String(analysis?.estimatedCaloriesRange || '300–450 kcal').trim(),
      uncertaintyNotes: String(
        analysis?.uncertaintyNotes ||
          'Visual estimates may vary depending on cooking fats and exact portion sizes.'
      ).trim(),
      suggestedRecipeIdeas: toArr(analysis?.suggestedRecipeIdeas),
    };

    const matchedRecipes =
      normalizedAnalysis.visibleIngredients.length > 0 || normalizedAnalysis.englishDishName
        ? db.searchRecipes({
            query: normalizedAnalysis.englishDishName,
            ingredients: normalizedAnalysis.visibleIngredients.slice(0, 4),
            excludeAllergens: req.user ? db.getPreferences(req.user.id).allergies : [],
            limit: 4,
          })
        : [];

    if (req.user) {
      db.logAgentAction({
        userId: req.user.id,
        agentName: 'Image Recognition Agent',
        intent: 'food_image_analysis',
        toolName: 'analyzeFoodImage',
        argumentsSummary: `${req.file.originalname} (${req.file.mimetype})`,
        status: 'success',
        durationMs: Date.now() - start,
      });
    }

    res.json({ analysis: normalizedAnalysis, matchedRecipes: matchedRecipes ?? [] });
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});

// --- Voice Audio Transcription (Universal Mic Dictation Fallback) ---
apiRouter.post('/voice/transcribe', optionalAuth, aiLimiter, upload.single('audio'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No audio recording uploaded.' });
    return;
  }
  const mime = req.file.mimetype || 'audio/webm';
  if (!mime.startsWith('audio/') && mime !== 'video/webm') {
    res.status(400).json({ error: 'Uploaded file must be an audio recording.' });
    return;
  }
  try {
    const rawLang = typeof req.body?.language === 'string' ? req.body.language : 'en';
    const language: 'en' | 'hi' | 'kn' =
      rawLang === 'hi' || rawLang === 'kn' ? rawLang : 'en';
    const text = await transcribeAudioWithGemini({
      mimeType: mime === 'video/webm' ? 'audio/webm' : mime,
      base64Data: req.file.buffer.toString('base64'),
      language,
    });
    res.json({ text });
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});

// --- Grocery Lists ---
apiRouter.get('/grocery-lists', requireAuth, (req: AuthRequest, res) => {
  res.json({ lists: db.getGroceryLists(req.user!.id) });
});

apiRouter.post('/grocery-lists/generate', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({ mealPlanId: z.string().optional(), title: z.string().max(100).optional() });
  const parsed = schema.safeParse(req.body ?? {});
  const plans = db.getMealPlans(req.user!.id);
  const targetPlan = parsed.success && parsed.data.mealPlanId
    ? plans.find((p) => p.id === parsed.data.mealPlanId)
    : plans[0];

  if (!targetPlan) {
    res.status(404).json({ error: 'No saved meal plan found. Create a weekly meal plan first.' });
    return;
  }

  const pantry = db.getPantry(req.user!.id);
  const { items, estimatedTotalBudget } = generateGroceryItemsFromPlan(targetPlan, pantry);
  const now = new Date().toISOString();
  const list = db.saveGroceryList({
    id: db.newId('glist'),
    userId: req.user!.id,
    mealPlanId: targetPlan.id,
    title: parsed.success && parsed.data.title ? parsed.data.title : `${targetPlan.title} — Shopping List`,
    items,
    estimatedTotalBudget,
    currency: db.getPreferences(req.user!.id).currency,
    createdAt: now,
    updatedAt: now,
  });

  res.status(201).json({ list });
});

apiRouter.put('/grocery-lists/:id', requireAuth, (req: AuthRequest, res) => {
  const existing = db.getGroceryLists(req.user!.id).find((l) => l.id === String(req.params.id));
  if (!existing) {
    res.status(404).json({ error: 'Grocery list not found.' });
    return;
  }
  const schema = z.object({
    title: z.string().min(1).max(100).optional(),
    items: z
      .array(
        z.object({
          id: z.string(),
          name: z.string().min(1),
          quantity: z.string(),
          category: GroceryCategorySchema,
          estimatedCost: z.number().min(0),
          checked: z.boolean(),
          sourceMeals: z.array(z.string()),
          inPantry: z.boolean().optional(),
        })
      )
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid grocery list update.' });
    return;
  }
  const items = parsed.data.items ?? existing.items;
  const updated = db.saveGroceryList({
    ...existing,
    title: parsed.data.title ?? existing.title,
    items,
    estimatedTotalBudget: Number(items.reduce((s, i) => s + (i.inPantry ? 0 : i.estimatedCost), 0).toFixed(2)),
    updatedAt: new Date().toISOString(),
  });
  res.json({ list: updated });
});

apiRouter.delete('/grocery-lists/:id', requireAuth, (req: AuthRequest, res) => {
  res.json({ deleted: db.deleteGroceryList(req.user!.id, String(req.params.id)) });
});

// --- Pantry Management ---
apiRouter.get('/pantry', requireAuth, (req: AuthRequest, res) => {
  res.json({ items: db.getPantry(req.user!.id) });
});

apiRouter.post('/pantry', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    id: z.string().optional(),
    name: z.string().min(1).max(80),
    quantity: z.string().min(1).max(40),
    unit: z.string().max(30).optional(),
    category: GroceryCategorySchema.optional(),
    expiryDate: z.string().max(20).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pantry item.' });
    return;
  }
  const category: GroceryCategory =
    parsed.data.category ?? classifyIngredientCategory(parsed.data.name);
  const item = db.upsertPantryItem({
    id: parsed.data.id || db.newId('pantry'),
    userId: req.user!.id,
    name: parsed.data.name.trim(),
    quantity: parsed.data.quantity.trim(),
    unit: (parsed.data.unit || '').trim(),
    category,
    expiryDate: parsed.data.expiryDate || undefined,
    updatedAt: new Date().toISOString(),
  });
  res.status(201).json({ item });
});

apiRouter.delete('/pantry/:id', requireAuth, (req: AuthRequest, res) => {
  res.json({ deleted: db.deletePantryItem(req.user!.id, String(req.params.id)) });
});

// --- Checkpoints & Mentor Verification ---
apiRouter.get('/checkpoints', requireAdmin, (_req, res) => {
  res.json({
    checkpoints: db.getCheckpoints(),
    reviews: db.getMentorReviews(),
  });
});

apiRouter.put('/checkpoints/:num/submit', requireAdmin, (req: AuthRequest, res) => {
  const num = Number(req.params.num);
  if (![1, 2, 3, 4, 5].includes(num)) {
    res.status(400).json({ error: 'Checkpoint number must be between 1 and 5.' });
    return;
  }
  const schema = z.object({
    evidenceNotes: z.string().min(5).max(1500),
    testResultsSummary: z.string().min(3).max(1000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please include evidence notes and test results summary.' });
    return;
  }
  const updated = db.updateCheckpoint(num, {
    status: 'Pending Verification',
    studentId: req.user!.id,
    studentName: req.user!.name,
    evidenceNotes: parsed.data.evidenceNotes,
    testResultsSummary: parsed.data.testResultsSummary,
    submittedAt: new Date().toISOString(),
  });
  res.json({ checkpoint: updated });
});

apiRouter.post('/checkpoints/:num/review', requireAdmin, (req: AuthRequest, res) => {
  const num = Number(req.params.num) as 1 | 2 | 3 | 4 | 5;
  if (![1, 2, 3, 4, 5].includes(num)) {
    res.status(400).json({ error: 'Checkpoint number must be between 1 and 5.' });
    return;
  }
  const schema = z.object({
    decision: z.enum(['Verified', 'Needs Improvement']),
    comments: z.string().min(3).max(1500),
    improvementSuggestions: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please include review decision and comments.' });
    return;
  }
  const checkpoint = db.updateCheckpoint(num, { status: parsed.data.decision });
  if (!checkpoint) {
    res.status(404).json({ error: 'Checkpoint not found.' });
    return;
  }
  const review = db.addMentorReview({
    id: db.newId('rev'),
    checkpointNumber: num,
    submissionId: checkpoint.id,
    mentorId: req.user!.id,
    mentorName: req.user!.name,
    decision: parsed.data.decision,
    comments: parsed.data.comments,
    improvementSuggestions: parsed.data.improvementSuggestions || '',
    createdAt: new Date().toISOString(),
  });
  res.json({ checkpoint, review });
});

// --- Support Tickets (Signed-in Users) ---
apiRouter.get('/support/mine', requireAuth, (req: AuthRequest, res) => {
  const all = db.getSupportTickets();
  res.json({
    tickets: all.filter((t) => t.userId === req.user!.id || t.category === 'Broadcast Notice'),
  });
});

apiRouter.post('/support', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    subject: z.string().min(3).max(120),
    category: z.enum(['Recipe Question', 'Account & Access', 'Bug Report', 'Feature Request']),
    message: z.string().min(5).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please provide subject and message.' });
    return;
  }
  const ticket = db.createSupportTicket({
    userId: req.user!.id,
    userName: req.user!.name,
    userEmail: req.user!.email,
    subject: parsed.data.subject.trim(),
    category: parsed.data.category,
    status: 'Open',
    message: parsed.data.message.trim(),
  });
  res.status(201).json({ ticket });
});

// --- Admin Panel (Strictly Admin Only) ---
apiRouter.get('/admin/stats', requireAdmin, (_req, res) => {
  res.json({
    stats: {
      ...db.getAdminStats(),
      geminiConfigured: hasGeminiKey(),
      activeModel: db.getSystemConfig().aiModel || config.geminiModel,
      embeddingModel: config.geminiEmbeddingModel,
    },
    logs: db.getAgentLogs(60),
    securityLogs: db.getSecurityLogs(40),
    checkpoints: db.getCheckpoints(),
    config: db.getSystemConfig(),
  });
});

// 1) Users & Accounts
apiRouter.get('/admin/users', requireAdmin, (_req, res) => {
  const users = db.raw.users.map((u) => {
    const safe = toSafeUser(u);
    return {
      ...safe,
      conversations: db.raw.conversations.filter((c) => c.userId === u.id).length,
      documents: db.raw.documents.filter((d) => d.userId === u.id).length,
      mealPlans: db.raw.mealPlans.filter((p) => p.userId === u.id).length,
      savedRecipes: db.raw.savedRecipes.filter((s) => s.userId === u.id).length,
    };
  });
  res.json({ users });
});

apiRouter.patch('/admin/users/:id/role', requireAdmin, (req: AuthRequest, res) => {
  const schema = z.object({ role: z.enum(['student', 'mentor', 'admin']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }
  const target = db.findUserById(String(req.params.id));
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.id === req.user!.id && parsed.data.role !== 'admin') {
    const adminCount = db.raw.users.filter((u) => u.role === 'admin' && !u.disabled).length;
    if (adminCount <= 1) {
      res.status(400).json({ error: 'Cannot remove admin role from the only active administrator.' });
      return;
    }
  }
  const updated = db.updateUser(target.id, { role: parsed.data.role })!;
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'user_management',
    action: 'role_updated',
    target: target.email,
    status: 'success',
    detail: `Changed role from ${target.role} to ${parsed.data.role}.`,
  });
  res.json({ user: toSafeUser(updated) });
});

apiRouter.patch('/admin/users/:id/status', requireAdmin, (req: AuthRequest, res) => {
  const schema = z.object({ disabled: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status flag.' });
    return;
  }
  const target = db.findUserById(String(req.params.id));
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.id === req.user!.id && parsed.data.disabled) {
    res.status(400).json({ error: 'You cannot disable your own active administrator account.' });
    return;
  }
  const updated = db.updateUser(target.id, { disabled: parsed.data.disabled })!;
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'user_management',
    action: parsed.data.disabled ? 'account_disabled' : 'account_enabled',
    target: target.email,
    status: 'success',
    detail: parsed.data.disabled ? 'Account suspended by admin.' : 'Account re-enabled by admin.',
  });
  res.json({ user: toSafeUser(updated) });
});

apiRouter.delete('/admin/users/:id', requireAdmin, (req: AuthRequest, res) => {
  const target = db.findUserById(String(req.params.id));
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.id === req.user!.id) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    return;
  }
  const result = db.deleteUserAccount(target.id);
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'user_management',
    action: 'user_deleted',
    target: target.email,
    status: 'success',
    detail: `Deleted account and ${result.deletedDocIds.length} private document(s).`,
  });
  res.json({ deleted: result.deleted });
});

// 2) Content & Catalog + Chatbot Recipe Training
apiRouter.get('/admin/content', requireAdmin, (_req, res) => {
  res.json({
    recipes: db.getRecipes(),
    trainedRecipes: db.getTrainedRecipes(),
    documents: db.raw.documents,
    trainingSummary: db.getAdminTrainingSummary(),
  });
});

const TrainedRecipeBodySchema = z.object({
  title: z.string().min(2).max(120),
  cuisine: z.string().min(2).max(60),
  category: z.string().min(2).max(60),
  prepTime: z.number().min(0).max(360),
  cookTime: z.number().min(0).max(360),
  servings: z.number().min(1).max(24),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  dietaryTags: z.array(z.string().max(40)).max(12),
  ingredientsText: z.string().min(3).max(4000),
  instructionsText: z.string().min(5).max(8000),
  notes: z.string().max(1500).optional(),
});

apiRouter.post('/admin/training/recipes', requireAdmin, async (req: AuthRequest, res) => {
  const parsed = TrainedRecipeBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid trained recipe details.' });
    return;
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  const ingredients = d.ingredientsText
    .split(/\n/)
    .map((s) => s.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
  const instructions = d.instructionsText
    .split(/\n/)
    .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
    .filter(Boolean);

  if (ingredients.length === 0 || instructions.length === 0) {
    res.status(400).json({ error: 'Please include at least one ingredient and one cooking step.' });
    return;
  }

  const entry: TrainedRecipe = {
    id: db.newId('tr'),
    title: d.title.trim(),
    cuisine: d.cuisine.trim(),
    category: d.category.trim(),
    prepTime: d.prepTime,
    cookTime: d.cookTime,
    servings: d.servings,
    difficulty: d.difficulty,
    dietaryTags: d.dietaryTags.map((t) => t.trim()).filter(Boolean),
    ingredients,
    instructions,
    notes: d.notes?.trim() || undefined,
    createdBy: req.user!.email,
    createdAt: now,
    updatedAt: now,
  };

  db.upsertTrainedRecipe(entry);
  db.syncTrainedRecipesDocument();
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'content',
    action: 'chatbot_recipe_trained',
    target: entry.title,
    status: 'success',
    detail: `Saved recipe "${entry.title}" (${entry.cuisine}, ${entry.ingredients.length} ingredients).`,
  });
  await db.flushAsync();
  res.status(201).json({
    trainedRecipe: entry,
    document: null,
    trainingSummary: db.getAdminTrainingSummary(),
  });
});

apiRouter.put('/admin/training/recipes/:id', requireAdmin, async (req: AuthRequest, res) => {
  const existing = db.getTrainedRecipeById(String(req.params.id));
  if (!existing) {
    res.status(404).json({ error: 'Trained recipe not found.' });
    return;
  }
  const parsed = TrainedRecipeBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid trained recipe details.' });
    return;
  }
  const d = parsed.data;
  const ingredients = d.ingredientsText
    .split(/\n/)
    .map((s) => s.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
  const instructions = d.instructionsText
    .split(/\n/)
    .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
    .filter(Boolean);

  if (ingredients.length === 0 || instructions.length === 0) {
    res.status(400).json({ error: 'Please include at least one ingredient and one cooking step.' });
    return;
  }

  const updated: TrainedRecipe = {
    ...existing,
    title: d.title.trim(),
    cuisine: d.cuisine.trim(),
    category: d.category.trim(),
    prepTime: d.prepTime,
    cookTime: d.cookTime,
    servings: d.servings,
    difficulty: d.difficulty,
    dietaryTags: d.dietaryTags.map((t) => t.trim()).filter(Boolean),
    ingredients,
    instructions,
    notes: d.notes?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };

  db.upsertTrainedRecipe(updated);
  db.syncTrainedRecipesDocument();
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'content',
    action: 'chatbot_recipe_updated',
    target: updated.title,
    status: 'success',
    detail: `Updated recipe "${updated.title}".`,
  });
  await db.flushAsync();
  res.json({
    trainedRecipe: updated,
    document: null,
    trainingSummary: db.getAdminTrainingSummary(),
  });
});

apiRouter.delete('/admin/training/recipes/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = db.getTrainedRecipeById(id);
  if (!existing) {
    res.status(404).json({ error: 'Trained recipe not found.' });
    return;
  }
  db.deleteTrainedRecipe(id);
  db.syncTrainedRecipesDocument();
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'content',
    action: 'chatbot_recipe_removed',
    target: existing.title,
    status: 'success',
    detail: `Removed recipe "${existing.title}".`,
  });
  await db.flushAsync();
  res.json({ deleted: true, trainingSummary: db.getAdminTrainingSummary() });
});

apiRouter.post('/admin/recipes', requireAdmin, async (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().min(2).max(120),
    description: z.string().min(5).max(500),
    cuisine: z.string().min(2).max(60),
    category: z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Dessert', 'Side']),
    dietaryTags: z.array(z.string().max(40)).max(10),
    prepTime: z.number().min(1).max(240),
    cookTime: z.number().min(0).max(240),
    servings: z.number().min(1).max(16),
    difficulty: z.enum(['Easy', 'Medium', 'Hard']),
    calories: z.number().min(20).max(3000),
    ingredientsText: z.string().min(3).max(2000),
    instructionsText: z.string().min(5).max(4000),
    trainInChatbot: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recipe details.' });
    return;
  }
  const d = parsed.data;
  const id = db.newId('rec');
  const slug = `${d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${id.slice(-4)}`;
  const rawIngredients = d.ingredientsText
    .split(/\n|,/)
    .map((line) => line.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
  const ingredients = rawIngredients.map((name) => ({
    name,
    quantity: 'As needed',
    category: classifyIngredientCategory(name),
  }));
  const instructions = d.instructionsText
    .split(/\n+/)
    .map((line) => line.replace(/^\d+[.)]\s*/, '').trim())
    .filter(Boolean);
  const now = new Date().toISOString();

  const recipe = db.addRecipe({
    id,
    slug,
    title: d.title.trim(),
    description: d.description.trim(),
    cuisine: d.cuisine.trim(),
    category: d.category,
    dietaryTags: d.dietaryTags,
    allergens: [],
    prepTime: d.prepTime,
    cookTime: d.cookTime,
    totalTime: d.prepTime + d.cookTime,
    servings: d.servings,
    difficulty: d.difficulty,
    estimatedCostPerServing: 2.5,
    ingredients,
    instructions,
    nutrition: {
      calories: d.calories,
      protein: 14,
      carbs: 42,
      fat: 11,
      fiber: 6,
      sourceLabel: 'Reference Estimate',
    },
    tips: [],
    ratingAvg: 5.0,
    ratingCount: 1,
    source: 'Admin Catalog Entry',
    createdAt: now,
  });

  if (d.trainInChatbot !== false && rawIngredients.length > 0 && instructions.length > 0) {
    const trainedEntry: TrainedRecipe = {
      id: db.newId('tr'),
      title: recipe.title,
      cuisine: recipe.cuisine,
      category: recipe.category,
      prepTime: recipe.prepTime,
      cookTime: recipe.cookTime,
      servings: recipe.servings,
      difficulty: recipe.difficulty,
      dietaryTags: recipe.dietaryTags,
      ingredients: rawIngredients,
      instructions,
      notes: recipe.description,
      createdBy: req.user!.email,
      createdAt: now,
      updatedAt: now,
    };
    db.upsertTrainedRecipe(trainedEntry);
    db.syncTrainedRecipesDocument();
  }

  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'content',
    action: 'recipe_created',
    target: recipe.title,
    status: 'success',
    detail: `Added catalog recipe (${recipe.cuisine}, ${recipe.category})${d.trainInChatbot !== false ? ' and trained chatbot' : ''}.`,
  });
  await db.flushAsync();
  res.status(201).json({ recipe, trainingSummary: db.getAdminTrainingSummary() });
});

apiRouter.delete('/admin/recipes/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = db.getRecipeById(id);
  const deleted = db.deleteRecipe(id);
  if (!deleted) {
    res.status(404).json({ error: 'Recipe not found.' });
    return;
  }
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'content',
    action: 'recipe_deleted',
    target: existing?.title || id,
    status: 'success',
    detail: 'Removed recipe from catalog.',
  });
  await db.flushAsync();
  res.json({ deleted: true });
});

// 3) Support & Messaging
apiRouter.get('/admin/support', requireAdmin, (_req, res) => {
  const userLookup = new Map(db.raw.users.map((u) => [u.id, u]));
  const recentConversations = [...db.raw.conversations]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 40)
    .map((c) => {
      const owner = userLookup.get(c.userId);
      return {
        id: c.id,
        title: c.title,
        userName: owner?.name || 'Unknown User',
        userEmail: owner?.email || c.userId,
        messageCount: c.messageCount,
        summary: c.summary,
        updatedAt: c.updatedAt,
      };
    });
  res.json({
    tickets: db.getSupportTickets(),
    conversations: recentConversations,
  });
});

apiRouter.post('/admin/support', requireAdmin, (req: AuthRequest, res) => {
  const schema = z.object({
    subject: z.string().min(3).max(120),
    category: z.enum(['Recipe Question', 'Account & Access', 'Bug Report', 'Feature Request', 'Broadcast Notice']),
    message: z.string().min(3).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message payload.' });
    return;
  }
  const ticket = db.createSupportTicket({
    userId: req.user!.id,
    userName: req.user!.name,
    userEmail: req.user!.email,
    subject: parsed.data.subject.trim(),
    category: parsed.data.category,
    status: parsed.data.category === 'Broadcast Notice' ? 'Resolved' : 'Open',
    message: parsed.data.message.trim(),
    adminReply: parsed.data.category === 'Broadcast Notice' ? 'Published to users' : undefined,
    repliedBy: parsed.data.category === 'Broadcast Notice' ? req.user!.name : undefined,
    repliedAt: parsed.data.category === 'Broadcast Notice' ? new Date().toISOString() : undefined,
  });
  res.status(201).json({ ticket });
});

apiRouter.patch('/admin/support/:id', requireAdmin, (req: AuthRequest, res) => {
  const schema = z.object({
    status: z.enum(['Open', 'In Review', 'Resolved']).optional(),
    adminReply: z.string().max(2000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ticket update.' });
    return;
  }
  const updated = db.updateSupportTicket(String(req.params.id), {
    ...(parsed.data.status ? { status: parsed.data.status } : {}),
    ...(parsed.data.adminReply !== undefined
      ? {
          adminReply: parsed.data.adminReply.trim(),
          repliedBy: req.user!.name,
          repliedAt: new Date().toISOString(),
        }
      : {}),
  });
  if (!updated) {
    res.status(404).json({ error: 'Support ticket not found.' });
    return;
  }
  res.json({ ticket: updated });
});

// 4) System Configuration & Data Tools
apiRouter.get('/admin/config', requireAdmin, (_req, res) => {
  res.json({ config: db.getSystemConfig() });
});

apiRouter.put('/admin/config', requireAdmin, async (req: AuthRequest, res) => {
  const schema = z.object({
    allowRegistration: z.boolean(),
    defaultStrictDocumentOnly: z.boolean(),
    activeTrainingDocumentId: z.string().nullable().optional(),
    maxUploadMb: z.number().min(1).max(50),
    aiModel: z.enum(['gemini-helium', 'gemini-3.5-flash-lite']),
    maintenanceNotice: z.string().max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid system configuration.' });
    return;
  }
  if (parsed.data.activeTrainingDocumentId) {
    const doc = db.getDocumentById(parsed.data.activeTrainingDocumentId);
    if (!doc) {
      res.status(404).json({ error: 'Selected active training document was not found.' });
      return;
    }
  }
  const updated = db.updateSystemConfig({
    ...parsed.data,
    activeTrainingDocumentId:
      parsed.data.activeTrainingDocumentId !== undefined
        ? parsed.data.activeTrainingDocumentId
        : (db.getSystemConfig().activeTrainingDocumentId ?? null),
    updatedBy: req.user!.email,
  });
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'config',
    action: 'system_config_updated',
    status: 'success',
    detail: `Updated system settings (registration=${updated.allowRegistration}, strictEnforced=${updated.defaultStrictDocumentOnly}, activeTrainingDoc=${updated.activeTrainingDocumentId || 'all'}, model=${updated.aiModel}).`,
  });
  await db.flushAsync();
  res.json({ config: updated });
});

apiRouter.get('/admin/export', requireAdmin, (req: AuthRequest, res) => {
  const snapshot = {
    exportedAt: new Date().toISOString(),
    exportedBy: req.user!.email,
    users: db.raw.users.map(toSafeUser),
    recipes: db.raw.recipes,
    documents: db.raw.documents,
    conversations: db.raw.conversations,
    mealPlans: db.raw.mealPlans,
    groceryLists: db.raw.groceryLists,
    pantryIngredients: db.raw.pantryIngredients,
    checkpointSubmissions: db.raw.checkpointSubmissions,
    systemConfig: db.getSystemConfig(),
    supportTickets: db.getSupportTickets(),
  };
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'data_tools',
    action: 'database_export',
    status: 'success',
    detail: 'Exported sanitized workspace snapshot (password hashes excluded).',
  });
  res.json(snapshot);
});

apiRouter.post('/admin/tools/cleanup-test-users', requireAdmin, (req: AuthRequest, res) => {
  const resClean = db.cleanupSmokeTestUsers();
  db.logSecurityEvent({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    category: 'data_tools',
    action: 'cleanup_test_users',
    status: 'success',
    detail: `Removed ${resClean.removedUsers} test account(s).`,
  });
  res.json(resClean);
});

apiRouter.post('/admin/tools/flush-db', requireAdmin, async (req: AuthRequest, res) => {
  try {
    if (isSupabaseConfigured()) {
      await db.flushAsync();
      await db.forceSyncToSupabase();
    } else {
      db.flushSync();
    }
    db.logSecurityEvent({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'data_tools',
      action: 'flush_store',
      status: 'success',
      detail: isSupabaseConfigured()
        ? 'Synchronized all collections to Supabase PostgreSQL.'
        : 'Saved store snapshot (Supabase secrets not configured yet).',
    });
    await db.flushAsync();
    res.json({
      flushed: true,
      mode: isSupabaseConfigured() ? 'supabase' : 'awaiting-supabase',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to synchronize database.',
    });
  }
});

// 5) Audit Logs & Security
apiRouter.get('/admin/audit', requireAdmin, (_req, res) => {
  const stats = db.getAdminStats();
  res.json({
    securityLogs: db.getSecurityLogs(120),
    agentLogs: db.getAgentLogs(120),
    securityPosture: {
      geminiKeyConfigured: hasGeminiKey(),
      geminiServerSideOnly: true,
      passwordHashing: 'scrypt (16-byte random salt, 64-byte key)',
      sessionSigning: process.env.JWT_SECRET || process.env.SESSION_SECRET ? 'Configured Env Secret (HMAC-SHA256)' : 'Runtime Ephemeral HMAC-SHA256',
      helmetSecurityHeaders: true,
      adminSetupLocked: !config.adminSetupSecret,
      allowRegistration: db.getSystemConfig().allowRegistration,
      defaultStrictDocumentOnly: db.getSystemConfig().defaultStrictDocumentOnly,
      adminCount: stats.adminUsers,
      disabledCount: stats.disabledUsers,
    },
  });
});

// Public non-sensitive platform overview stats for landing/dashboard preview
apiRouter.get('/overview/stats', optionalAuth, (req: AuthRequest, res) => {
  const userId = req.user?.id;
  const training = db.getAdminTrainingSummary();
  const sysCfg = db.getSystemConfig();
  res.json({
    totalRecipes: db.getRecipes().length,
    adminTrainedRecipes: training.adminTrainedRecipes,
    adminTrainedDocs: training.adminTrainedDocs,
    activeTrainingDocNames: training.activeTrainingDocNames,
    strictDocumentOnly: sysCfg.defaultStrictDocumentOnly,
    knowledgeDocs: db.getAccessibleDocuments(userId).length,
    knowledgeChunks: db.getAccessibleChunks(userId).length,
    savedRecipes: userId ? db.getSavedRecipes(userId).length : 0,
    pantryItems: userId ? db.getPantry(userId).length : 0,
    mealPlans: userId ? db.getMealPlans(userId).length : 0,
    groceryLists: userId ? db.getGroceryLists(userId).length : 0,
    conversations: userId ? db.getConversations(userId).length : 0,
    verifiedCheckpoints: db.getCheckpoints().filter((c) => c.status === 'Verified').length,
    totalCheckpoints: 5,
    maintenanceNotice: sysCfg.maintenanceNotice,
  });
});

// --- Hourly Live Trending Indian Recipes (10–12 dishes, 1-hour cache) ---
apiRouter.get('/trending/india', async (req, res) => {
  try {
    const force = req.query.refresh === 'true';
    const rawLang = typeof req.query.lang === 'string' ? req.query.lang : 'en';
    const lang: 'en' | 'hi' | 'kn' = rawLang === 'hi' || rawLang === 'kn' ? rawLang : 'en';
    const data = await getTrendingIndiaRecipes(force, lang);
    res.setHeader(
      'Cache-Control',
      force ? 'no-store' : 'public, max-age=300, s-maxage=3600, stale-while-revalidate=600'
    );
    res.json(data);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to load trending Indian recipes.',
    });
  }
});

// --- Cook With What You Have: AI Ingredient-to-Recipe Matcher ---
apiRouter.post('/ingredients/suggest', optionalAuth, aiLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({
    ingredients: z.array(z.string().min(1).max(60)).min(1).max(30),
    dietaryPreference: z.string().max(60).optional(),
    mealType: z.string().max(60).optional(),
    maxTime: z.number().min(5).max(240).optional(),
    language: z.enum(['en', 'hi', 'kn']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select or enter at least one ingredient.' });
    return;
  }

  const language = parsed.data.language ?? 'en';
  const langRule =
    language === 'hi'
      ? 'Write title, description, matchedIngredients, missingIngredients, and quickSteps in clear Hindi (Devanagari). Keep englishTitle in canonical English.'
      : language === 'kn'
        ? 'Write title, description, matchedIngredients, missingIngredients, and quickSteps in clear Kannada script. Keep englishTitle in canonical English.'
        : 'Write all fields in clear, natural English.';

  const userAllergies = req.user ? db.getPreferences(req.user.id).allergies : [];
  const ingredientsList = parsed.data.ingredients.map((i) => i.trim()).filter(Boolean);

  try {
    const result = await generateStructuredJson<{
      recipes: Array<{
        title: string;
        englishTitle: string;
        cuisine: string;
        prepTime: number;
        cookTime: number;
        difficulty: 'Easy' | 'Medium' | 'Hard';
        estimatedCalories: number;
        matchScore: number;
        description: string;
        matchedIngredients: string[];
        missingIngredients: string[];
        quickSteps: string[];
      }>;
    }>({
      prompt: `A home cook has these ingredients on hand: ${ingredientsList.join(', ')}.
Preferences:
- Dietary: ${parsed.data.dietaryPreference || 'Flexible'}
- Meal type: ${parsed.data.mealType || 'Any'}
- Max cooking time: ${parsed.data.maxTime ? `${parsed.data.maxTime} minutes` : 'Flexible'}
- Allergies (STRICTLY AVOID): ${userAllergies.join(', ') || 'None'}

Suggest 6 real, delicious, practical recipes they can make primarily with those ingredients (mix Indian and global dishes where relevant).
${langRule}
"englishTitle" MUST be the exact canonical English name of a real dish (e.g. "Aloo Gobi", "Vegetable Fried Rice", "Masala Omelette", "Tomato Pasta", "Dal Tadka").`,
      thinkingLevel: 'minimal',
      schema: {
        type: 'object',
        properties: {
          recipes: {
            type: 'array',
            minItems: 4,
            maxItems: 6,
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                englishTitle: { type: 'string' },
                cuisine: { type: 'string' },
                prepTime: { type: 'integer' },
                cookTime: { type: 'integer' },
                difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
                estimatedCalories: { type: 'integer' },
                matchScore: { type: 'integer' },
                description: { type: 'string' },
                matchedIngredients: { type: 'array', items: { type: 'string' } },
                missingIngredients: { type: 'array', items: { type: 'string' } },
                quickSteps: { type: 'array', items: { type: 'string' } },
              },
              required: [
                'title',
                'englishTitle',
                'cuisine',
                'prepTime',
                'cookTime',
                'difficulty',
                'estimatedCalories',
                'matchScore',
                'description',
                'matchedIngredients',
                'missingIngredients',
                'quickSteps',
              ],
            },
          },
        },
        required: ['recipes'],
      },
    });

    const enriched = await Promise.all(
      (result.recipes ?? []).slice(0, 6).map(async (r, idx) => {
        const img = await resolveRecipeImage({
          dishTitle: r.englishTitle,
          verifyWithVision: true,
        }).catch(() => null);
        return {
          id: `ing-${idx}-${r.englishTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          ...r,
          matchScore: Math.max(40, Math.min(100, r.matchScore || 80)),
          imageUrl: img?.imageUrl ?? null,
          sourceUrl: img?.sourceUrl ?? null,
        };
      })
    );

    res.json({
      ingredientsUsed: ingredientsList,
      recipes: enriched,
    });
  } catch (err) {
    res.status(502).json({ error: formatGeminiError(err) });
  }
});
