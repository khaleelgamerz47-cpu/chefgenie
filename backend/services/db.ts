import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, isSupabaseConfigured } from '../config.ts';
import type {
  AgentExecutionLog,
  ChatMessage,
  CheckpointSubmission,
  Conversation,
  DatabaseSchema,
  DocumentChunkMetadata,
  GroceryList,
  KnowledgeDocument,
  MealPlan,
  MentorReview,
  PantryIngredient,
  Recipe,
  RecipeRating,
  SavedRecipe,
  SecurityAuditLog,
  SupportTicket,
  SystemConfig,
  TrainedRecipe,
  User,
  UserPreferences,
} from '../types.ts';
import { extractTrainedRecipesFromText } from './docParser.ts';
import { buildSeedKnowledge, SEED_CHECKPOINTS, SEED_RECIPES } from './seedData.ts';
import {
  deleteSupabaseRow,
  deleteSupabaseWhere,
  fetchUserByEmailFromSupabase,
  fetchUserByIdFromSupabase,
  loadDatabaseFromSupabase,
  syncFullDatabaseToSupabase,
  upsertSupabaseBatch,
  upsertSupabaseRow,
} from './supabase.ts';

const DB_FILE = path.join(config.dataDir, 'chefgenie-store.json');

export const ADMIN_TRAINED_RECIPES_DOC_ID = 'doc-admin-trained-recipes';

export const SEED_DOCUMENT_IDS = new Set([
  'doc-indian-guide',
  'doc-traditional-rice',
  'doc-substitutions',
  'doc-nutrition-ref',
]);

function ensureDir(dir: string): void {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch {
    // ignore in read-only serverless environments (e.g. Vercel without Supabase)
  }
}

function createInitialDb(): DatabaseSchema {
  const { documents, chunks } = buildSeedKnowledge();
  return {
    users: [],
    recipes: [...SEED_RECIPES],
    trainedRecipes: [],
    conversations: [],
    messages: [],
    userPreferences: [],
    savedRecipes: [],
    mealPlans: [],
    groceryLists: [],
    pantryIngredients: [],
    documents,
    documentChunksMetadata: chunks,
    recipeRatings: [],
    agentExecutionLogs: [],
    checkpointSubmissions: [...SEED_CHECKPOINTS],
    mentorReviews: [],
    systemConfig: {
      allowRegistration: true,
      defaultStrictDocumentOnly: true,
      activeTrainingDocumentId: null,
      maxUploadMb: Math.round(config.maxUploadBytes / (1024 * 1024)),
      aiModel: config.geminiModel,
      maintenanceNotice: '',
      updatedAt: new Date().toISOString(),
    },
    supportTickets: [],
    securityAuditLogs: [],
    adminBootstrap: {
      claimed: false,
    },
  };
}

class DataStore {
  private state: DatabaseSchema;
  private saveTimer: NodeJS.Timeout | null = null;
  private pendingOps: Set<Promise<void>> = new Set();
  private supabaseReady = false;
  private lastSupabaseError: string | null = null;

  constructor() {
    if (process.env.VERCEL || isSupabaseConfigured()) {
      // Serverless / Supabase mode: never block cold start with local disk writes
      this.state = createInitialDb();
      return;
    }
    ensureDir(config.dataDir);
    ensureDir(config.uploadDir);
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
        const initial = createInitialDb();
        this.state = {
          ...initial,
          ...parsed,
          recipes: parsed.recipes && parsed.recipes.length > 0 ? parsed.recipes : initial.recipes,
          trainedRecipes: parsed.trainedRecipes ?? [],
          documents: parsed.documents && parsed.documents.length > 0 ? parsed.documents : initial.documents,
          documentChunksMetadata:
            parsed.documentChunksMetadata && parsed.documentChunksMetadata.length > 0
              ? parsed.documentChunksMetadata
              : initial.documentChunksMetadata,
          checkpointSubmissions:
            parsed.checkpointSubmissions && parsed.checkpointSubmissions.length > 0
              ? parsed.checkpointSubmissions
              : initial.checkpointSubmissions,
          systemConfig: parsed.systemConfig ?? initial.systemConfig,
          supportTickets: parsed.supportTickets ?? [],
          securityAuditLogs: parsed.securityAuditLogs ?? [],
          adminBootstrap: parsed.adminBootstrap ?? initial.adminBootstrap,
        };
        this.normalizeAdminTrainingDocs();
        this.ensureMissingSeedRecipes();
        this.cleanupSmokeTestUsers();
      } catch {
        this.state = createInitialDb();
        this.flushSync();
      }
    } else {
      this.state = createInitialDb();
      this.flushSync();
    }
  }

  private trackOp(op: Promise<void>): void {
    const wrapped = op
      .then(() => {
        this.lastSupabaseError = null;
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.lastSupabaseError = msg;
        console.error('Supabase persistence error:', msg);
      })
      .finally(() => {
        this.pendingOps.delete(wrapped);
      });
    this.pendingOps.add(wrapped);
  }

  public isSupabaseActive(): boolean {
    return isSupabaseConfigured() && this.supabaseReady;
  }

  public getLastSupabaseError(): string | null {
    return this.lastSupabaseError;
  }

  public getSupabaseDiagnosticCode():
    | 'connected'
    | 'not_configured'
    | 'missing_tables'
    | 'invalid_url'
    | 'invalid_credentials'
    | 'network_error'
    | 'connection_failed' {
    if (!isSupabaseConfigured()) return 'not_configured';
    if (this.supabaseReady) return 'connected';
    const msg = (this.lastSupabaseError || '').toLowerCase();
    if (
      msg.includes('could not find the table') ||
      msg.includes('does not exist') ||
      msg.includes('schema cache') ||
      msg.includes('pgrst205')
    ) {
      return 'missing_tables';
    }
    if (
      msg.includes('invalid supabase url') ||
      msg.includes('must be a valid http') ||
      msg.includes('invalid url') ||
      msg.includes('enotfound') ||
      msg.includes('getaddrinfo')
    ) {
      return 'invalid_url';
    }
    if (
      msg.includes('invalid api key') ||
      msg.includes('jwt') ||
      msg.includes('unauthorized') ||
      msg.includes('401') ||
      msg.includes('permission denied') ||
      msg.includes('forbidden') ||
      msg.includes('403')
    ) {
      return 'invalid_credentials';
    }
    if (
      msg.includes('fetch failed') ||
      msg.includes('timeout') ||
      msg.includes('econnrefused') ||
      msg.includes('econnreset')
    ) {
      return 'network_error';
    }
    return 'connection_failed';
  }

  public getSupabaseSanitizedHint(): string | undefined {
    if (!this.lastSupabaseError) return undefined;
    // Strip any URLs, JWT-like tokens, or Supabase keys before returning
    return this.lastSupabaseError
      .replace(/https?:\/\/[^\s'"]+/gi, '[url]')
      .replace(/eyJ[A-Za-z0-9._-]+/g, '[redacted]')
      .replace(/sb_(secret|publishable)_[A-Za-z0-9_-]+/g, '[redacted]')
      .slice(0, 180);
  }

  public async initFromDatabase(): Promise<void> {
    if (!isSupabaseConfigured()) return;
    try {
      const loaded = await loadDatabaseFromSupabase();
      const initial = createInitialDb();
      if (!loaded) return;

      const hasRecipes = Boolean(loaded.recipes && loaded.recipes.length > 0);
      const hasDocs = Boolean(loaded.documents && loaded.documents.length > 0);
      const hasCheckpoints = Boolean(loaded.checkpointSubmissions && loaded.checkpointSubmissions.length > 0);

      this.state = {
        users: loaded.users ?? [],
        recipes: hasRecipes ? loaded.recipes! : initial.recipes,
        trainedRecipes: loaded.trainedRecipes ?? [],
        conversations: loaded.conversations ?? [],
        messages: loaded.messages ?? [],
        userPreferences: loaded.userPreferences ?? [],
        savedRecipes: loaded.savedRecipes ?? [],
        mealPlans: loaded.mealPlans ?? [],
        groceryLists: loaded.groceryLists ?? [],
        pantryIngredients: loaded.pantryIngredients ?? [],
        documents: hasDocs ? loaded.documents! : initial.documents,
        documentChunksMetadata:
          loaded.documentChunksMetadata && loaded.documentChunksMetadata.length > 0
            ? loaded.documentChunksMetadata
            : initial.documentChunksMetadata,
        recipeRatings: loaded.recipeRatings ?? [],
        agentExecutionLogs: loaded.agentExecutionLogs ?? [],
        checkpointSubmissions: hasCheckpoints ? loaded.checkpointSubmissions! : initial.checkpointSubmissions,
        mentorReviews: loaded.mentorReviews ?? [],
        systemConfig: loaded.systemConfig ?? initial.systemConfig,
        supportTickets: loaded.supportTickets ?? [],
        securityAuditLogs: loaded.securityAuditLogs ?? [],
        adminBootstrap: loaded.adminBootstrap ?? initial.adminBootstrap,
      };

      this.supabaseReady = true;
      this.lastSupabaseError = null;
      const addedMissingSeed = this.ensureMissingSeedRecipes();

      if (!hasRecipes || !hasDocs || !hasCheckpoints || !loaded.systemConfig || addedMissingSeed) {
        await syncFullDatabaseToSupabase(this.state);
      }
      console.log('ChefGenie database initialized from Supabase PostgreSQL.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastSupabaseError = msg;
      this.supabaseReady = false;
      console.error('Failed to initialize Supabase database:', msg);
    }
  }

  public async flushAsync(): Promise<void> {
    if (!isSupabaseConfigured()) {
      this.flushSync();
      return;
    }
    while (this.pendingOps.size > 0) {
      await Promise.allSettled(Array.from(this.pendingOps));
    }
  }

  public async forceSyncToSupabase(): Promise<void> {
    if (!isSupabaseConfigured()) return;
    await syncFullDatabaseToSupabase(this.state);
    this.supabaseReady = true;
    this.lastSupabaseError = null;
  }

  private ensureMissingSeedRecipes(): boolean {
    const existingIds = new Set(this.state.recipes.map((r) => r.id));
    let added = false;
    for (const seed of SEED_RECIPES) {
      if (!existingIds.has(seed.id)) {
        this.state.recipes.push(seed);
        existingIds.add(seed.id);
        added = true;
      }
    }
    if (added && !isSupabaseConfigured()) {
      this.flushSync();
    }
    return added;
  }

  private normalizeAdminTrainingDocs(): void {
    const adminIds = new Set(this.state.users.filter((u) => u.role === 'admin').map((u) => u.id));
    let dirty = false;

    for (const doc of this.state.documents) {
      if (doc.scope === 'user' && doc.userId && adminIds.has(doc.userId)) {
        doc.scope = 'public';
        doc.userId = null;
        dirty = true;
        for (const chunk of this.state.documentChunksMetadata) {
          if (chunk.documentId === doc.id) {
            chunk.scope = 'public';
            chunk.userId = null;
          }
        }
      }
      if (!SEED_DOCUMENT_IDS.has(doc.id) && doc.trainedRecipeCount === undefined) {
        const docText = this.state.documentChunksMetadata
          .filter((c) => c.documentId === doc.id)
          .map((c) => c.text)
          .join('\n\n');
        const extracted = extractTrainedRecipesFromText(docText);
        doc.trainedRecipeCount = extracted.count;
        doc.trainedRecipeTitles = extracted.titles;
        dirty = true;
      }
    }

    if (dirty) {
      this.flushSync();
    }
  }

  private scheduleSave(): void {
    if (isSupabaseConfigured()) return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSync();
    }, 60);
  }

  public flushSync(): void {
    if (isSupabaseConfigured()) return;
    try {
      ensureDir(config.dataDir);
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  public get raw(): DatabaseSchema {
    return this.state;
  }

  public newId(prefix: string): string {
    return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
  }

  // --- Users ---
  public findUserByEmail(email: string): User | undefined {
    const normalized = email.trim().toLowerCase();
    return this.state.users.find((u) => u.email.toLowerCase() === normalized);
  }

  public findUserById(id: string): User | undefined {
    return this.state.users.find((u) => u.id === id);
  }

  public async findUserByEmailLive(email: string): Promise<User | undefined> {
    if (isSupabaseConfigured()) {
      try {
        const fresh = await fetchUserByEmailFromSupabase(email);
        if (fresh) {
          const idx = this.state.users.findIndex((u) => u.id === fresh.id);
          if (idx === -1) this.state.users.push(fresh);
          else this.state.users[idx] = fresh;
          return fresh;
        }
      } catch (err) {
        console.error('Supabase live user lookup failed:', err instanceof Error ? err.message : err);
      }
    }
    return this.findUserByEmail(email);
  }

  public async findUserByIdLive(id: string): Promise<User | undefined> {
    if (isSupabaseConfigured()) {
      try {
        const fresh = await fetchUserByIdFromSupabase(id);
        if (fresh) {
          const idx = this.state.users.findIndex((u) => u.id === fresh.id);
          if (idx === -1) this.state.users.push(fresh);
          else this.state.users[idx] = fresh;
          return fresh;
        }
      } catch (err) {
        console.error('Supabase live user lookup failed:', err instanceof Error ? err.message : err);
      }
    }
    return this.findUserById(id);
  }

  public createUser(user: User): User {
    this.state.users.push(user);
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_users', {
          id: user.id,
          email: user.email.toLowerCase(),
          role: user.role,
          data: user,
          updated_at: user.lastActiveAt || new Date().toISOString(),
        })
      );
    } else {
      this.scheduleSave();
    }
    return user;
  }

  public updateUser(id: string, patch: Partial<User>): User | undefined {
    const idx = this.state.users.findIndex((u) => u.id === id);
    if (idx === -1) return undefined;
    this.state.users[idx] = { ...this.state.users[idx], ...patch };
    const updated = this.state.users[idx];
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_users', {
          id: updated.id,
          email: updated.email.toLowerCase(),
          role: updated.role,
          data: updated,
          updated_at: new Date().toISOString(),
        })
      );
    } else {
      this.scheduleSave();
    }
    return updated;
  }

  public getAdminBootstrapStatus() {
    return {
      claimed: this.state.adminBootstrap.claimed || Boolean(config.adminSetupSecret),
      envOverrideActive: Boolean(config.adminSetupSecret),
      claimedAt: this.state.adminBootstrap.claimedAt,
    };
  }

  public claimAdmin(email: string): void {
    this.state.adminBootstrap = {
      claimed: true,
      claimedAt: new Date().toISOString(),
      adminEmail: email,
    };
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_admin_bootstrap', {
          id: 'default',
          data: this.state.adminBootstrap,
          updated_at: new Date().toISOString(),
        })
      );
    } else {
      this.scheduleSave();
    }
  }

  // --- Preferences ---
  public getPreferences(userId: string): UserPreferences {
    const existing = this.state.userPreferences.find((p) => p.userId === userId);
    if (existing) {
      return {
        ...existing,
        strictDocumentOnly: existing.strictDocumentOnly ?? true,
        strictDocumentId: existing.strictDocumentId ?? null,
      };
    }
    return {
      userId,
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
      strictDocumentOnly: true,
      strictDocumentId: null,
      updatedAt: new Date().toISOString(),
    };
  }

  public upsertPreferences(prefs: UserPreferences): UserPreferences {
    const idx = this.state.userPreferences.findIndex((p) => p.userId === prefs.userId);
    if (idx === -1) {
      this.state.userPreferences.push(prefs);
    } else {
      this.state.userPreferences[idx] = prefs;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_user_preferences', {
          id: prefs.userId,
          data: prefs,
          updated_at: prefs.updatedAt || new Date().toISOString(),
        })
      );
    } else {
      this.scheduleSave();
    }
    return prefs;
  }

  // --- Recipes ---
  public getRecipes(): Recipe[] {
    return this.state.recipes;
  }

  public getRecipeById(id: string): Recipe | undefined {
    return this.state.recipes.find((r) => r.id === id || r.slug === id);
  }

  public addRecipe(recipe: Recipe): Recipe {
    this.state.recipes.unshift(recipe);
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_recipes', {
          id: recipe.id,
          data: recipe,
          updated_at: new Date().toISOString(),
        })
      );
    } else {
      this.flushSync();
    }
    return recipe;
  }

  public deleteRecipe(id: string): boolean {
    const target = this.state.recipes.find((r) => r.id === id || r.slug === id);
    if (!target) return false;
    this.state.recipes = this.state.recipes.filter((r) => r.id !== target.id);
    const removedSaved = this.state.savedRecipes.filter((s) => s.recipeId === target.id);
    this.state.savedRecipes = this.state.savedRecipes.filter((s) => s.recipeId !== target.id);
    if (isSupabaseConfigured()) {
      this.trackOp(deleteSupabaseRow('cg_recipes', target.id));
      for (const s of removedSaved) {
        this.trackOp(deleteSupabaseRow('cg_saved_recipes', s.id));
      }
    } else {
      this.flushSync();
    }
    return true;
  }

  public searchRecipes(params: {
    query?: string;
    cuisine?: string;
    dietary?: string;
    category?: string;
    maxTime?: number;
    ingredients?: string[];
    excludeAllergens?: string[];
    maxCost?: number;
    limit?: number;
  }): Recipe[] {
    const q = (params.query ?? '').trim().toLowerCase();
    const cuisine = (params.cuisine ?? '').trim().toLowerCase();
    const dietary = (params.dietary ?? '').trim().toLowerCase();
    const category = (params.category ?? '').trim().toLowerCase();
    const excluded = (params.excludeAllergens ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean);
    const wantedIngs = (params.ingredients ?? []).map((i) => i.trim().toLowerCase()).filter(Boolean);

    let results = this.state.recipes.filter((r) => {
      if (cuisine && cuisine !== 'all' && !r.cuisine.toLowerCase().includes(cuisine)) return false;
      if (category && category !== 'all' && r.category.toLowerCase() !== category) return false;
      if (dietary && dietary !== 'all' && dietary !== 'none') {
        const hasDiet = r.dietaryTags.some((t) => t.toLowerCase().includes(dietary));
        if (!hasDiet) return false;
      }
      if (params.maxTime && r.totalTime > params.maxTime) return false;
      if (params.maxCost && r.estimatedCostPerServing > params.maxCost) return false;
      if (excluded.length > 0) {
        const conflict = r.allergens.some((a) => excluded.includes(a.toLowerCase()));
        if (conflict) return false;
      }
      if (q) {
        const hay = `${r.title} ${r.description} ${r.cuisine} ${r.category} ${r.dietaryTags.join(' ')} ${r.ingredients.map((i) => i.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (wantedIngs.length > 0) {
      results = results
        .map((r) => {
          const ingText = r.ingredients.map((i) => i.name.toLowerCase()).join(' ');
          const hits = wantedIngs.filter((w) => ingText.includes(w)).length;
          return { r, hits };
        })
        .sort((a, b) => b.hits - a.hits || b.r.ratingAvg - a.r.ratingAvg)
        .map((x) => x.r);
    } else {
      results = [...results].sort((a, b) => b.ratingAvg - a.ratingAvg);
    }

    return params.limit ? results.slice(0, params.limit) : results;
  }

  // --- Ratings ---
  public addOrUpdateRating(userId: string, recipeId: string, rating: number, comment: string): RecipeRating {
    const existingIdx = this.state.recipeRatings.findIndex(
      (x) => x.userId === userId && x.recipeId === recipeId
    );
    const entry: RecipeRating = {
      id: existingIdx === -1 ? this.newId('rate') : this.state.recipeRatings[existingIdx].id,
      userId,
      recipeId,
      rating,
      comment,
      createdAt: new Date().toISOString(),
    };
    if (existingIdx === -1) {
      this.state.recipeRatings.push(entry);
    } else {
      this.state.recipeRatings[existingIdx] = entry;
    }

    // Recompute recipe rating summary
    const recipe = this.state.recipes.find((r) => r.id === recipeId);
    if (recipe) {
      const userRatings = this.state.recipeRatings.filter((x) => x.recipeId === recipeId);
      const sum = userRatings.reduce((acc, r) => acc + r.rating, 0);
      recipe.ratingAvg = Number(((recipe.ratingAvg * Math.max(1, recipe.ratingCount - userRatings.length) + sum) / (Math.max(1, recipe.ratingCount - userRatings.length) + userRatings.length)).toFixed(1));
      recipe.ratingCount = Math.max(recipe.ratingCount, userRatings.length + 10);
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_recipe_ratings', {
          id: entry.id,
          user_id: entry.userId,
          recipe_id: entry.recipeId,
          data: entry,
          updated_at: entry.createdAt,
        })
      );
      if (recipe) {
        this.trackOp(
          upsertSupabaseRow('cg_recipes', {
            id: recipe.id,
            data: recipe,
            updated_at: new Date().toISOString(),
          })
        );
      }
    } else {
      this.scheduleSave();
    }
    return entry;
  }

  public getUserRatings(userId: string): RecipeRating[] {
    return this.state.recipeRatings.filter((r) => r.userId === userId);
  }

  // --- Saved Recipes ---
  public getSavedRecipes(userId: string): SavedRecipe[] {
    return this.state.savedRecipes.filter((s) => s.userId === userId);
  }

  public saveRecipe(userId: string, recipeId: string, collection = 'Favorites', notes = ''): SavedRecipe {
    const existing = this.state.savedRecipes.find((s) => s.userId === userId && s.recipeId === recipeId);
    if (existing) {
      existing.collection = collection;
      existing.notes = notes;
      if (isSupabaseConfigured()) {
        this.trackOp(
          upsertSupabaseRow('cg_saved_recipes', {
            id: existing.id,
            user_id: existing.userId,
            data: existing,
            updated_at: new Date().toISOString(),
          })
        );
      } else {
        this.scheduleSave();
      }
      return existing;
    }
    const item: SavedRecipe = {
      id: this.newId('save'),
      userId,
      recipeId,
      collection,
      notes,
      createdAt: new Date().toISOString(),
    };
    this.state.savedRecipes.unshift(item);
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_saved_recipes', {
          id: item.id,
          user_id: item.userId,
          data: item,
          updated_at: item.createdAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return item;
  }

  public deleteSavedRecipe(userId: string, recipeId: string): boolean {
    const removed = this.state.savedRecipes.filter(
      (s) => s.userId === userId && (s.recipeId === recipeId || s.id === recipeId)
    );
    if (removed.length === 0) return false;
    this.state.savedRecipes = this.state.savedRecipes.filter(
      (s) => !(s.userId === userId && (s.recipeId === recipeId || s.id === recipeId))
    );
    if (isSupabaseConfigured()) {
      for (const s of removed) {
        this.trackOp(deleteSupabaseRow('cg_saved_recipes', s.id));
      }
    } else {
      this.scheduleSave();
    }
    return true;
  }

  // --- Conversations & Messages ---
  public getConversations(userId: string, search?: string): Conversation[] {
    const q = (search ?? '').trim().toLowerCase();
    return this.state.conversations
      .filter((c) => {
        if (c.userId !== userId) return false;
        if (!q) return true;
        if (c.title.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q)) return true;
        return this.state.messages.some(
          (m) => m.conversationId === c.id && m.content.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getConversation(userId: string, id: string): Conversation | undefined {
    return this.state.conversations.find((c) => c.id === id && c.userId === userId);
  }

  public createConversation(userId: string, title = 'New Cooking Chat'): Conversation {
    const now = new Date().toISOString();
    const conv: Conversation = {
      id: this.newId('conv'),
      userId,
      title,
      summary: '',
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.state.conversations.unshift(conv);
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_conversations', {
          id: conv.id,
          user_id: conv.userId,
          data: conv,
          updated_at: conv.updatedAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return conv;
  }

  public updateConversation(userId: string, id: string, patch: Partial<Conversation>): Conversation | undefined {
    const conv = this.state.conversations.find((c) => c.id === id && c.userId === userId);
    if (!conv) return undefined;
    Object.assign(conv, patch, { updatedAt: new Date().toISOString() });
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_conversations', {
          id: conv.id,
          user_id: conv.userId,
          data: conv,
          updated_at: conv.updatedAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return conv;
  }

  public deleteConversation(userId: string, id: string): boolean {
    const before = this.state.conversations.length;
    this.state.conversations = this.state.conversations.filter((c) => !(c.id === id && c.userId === userId));
    this.state.messages = this.state.messages.filter((m) => !(m.conversationId === id && m.userId === userId));
    if (this.state.conversations.length !== before) {
      if (isSupabaseConfigured()) {
        this.trackOp(deleteSupabaseRow('cg_conversations', id));
        this.trackOp(deleteSupabaseWhere('cg_messages', 'conversation_id', id));
      } else {
        this.scheduleSave();
      }
      return true;
    }
    return false;
  }

  public getMessages(userId: string, conversationId: string): ChatMessage[] {
    return this.state.messages
      .filter((m) => m.userId === userId && m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  public addMessage(msg: ChatMessage): ChatMessage {
    this.state.messages.push(msg);
    const conv = this.state.conversations.find((c) => c.id === msg.conversationId && c.userId === msg.userId);
    if (conv) {
      conv.messageCount = this.state.messages.filter((m) => m.conversationId === conv.id).length;
      conv.updatedAt = msg.createdAt;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_messages', {
          id: msg.id,
          conversation_id: msg.conversationId,
          user_id: msg.userId,
          data: msg,
          created_at: msg.createdAt,
        })
      );
      if (conv) {
        this.trackOp(
          upsertSupabaseRow('cg_conversations', {
            id: conv.id,
            user_id: conv.userId,
            data: conv,
            updated_at: conv.updatedAt,
          })
        );
      }
    } else {
      this.scheduleSave();
    }
    return msg;
  }

  // --- Meal Plans ---
  public getMealPlans(userId: string): MealPlan[] {
    return this.state.mealPlans
      .filter((p) => p.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getMealPlanById(userId: string, id: string): MealPlan | undefined {
    return this.state.mealPlans.find((p) => p.userId === userId && p.id === id);
  }

  public saveMealPlan(plan: MealPlan): MealPlan {
    const idx = this.state.mealPlans.findIndex((p) => p.id === plan.id && p.userId === plan.userId);
    if (idx === -1) {
      this.state.mealPlans.unshift(plan);
    } else {
      this.state.mealPlans[idx] = plan;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_meal_plans', {
          id: plan.id,
          user_id: plan.userId,
          data: plan,
          updated_at: plan.updatedAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return plan;
  }

  public deleteMealPlan(userId: string, id: string): boolean {
    const before = this.state.mealPlans.length;
    this.state.mealPlans = this.state.mealPlans.filter((p) => !(p.id === id && p.userId === userId));
    if (this.state.mealPlans.length !== before) {
      if (isSupabaseConfigured()) {
        this.trackOp(deleteSupabaseRow('cg_meal_plans', id));
      } else {
        this.scheduleSave();
      }
      return true;
    }
    return false;
  }

  // --- Grocery Lists ---
  public getGroceryLists(userId: string): GroceryList[] {
    return this.state.groceryLists
      .filter((g) => g.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public saveGroceryList(list: GroceryList): GroceryList {
    const idx = this.state.groceryLists.findIndex((g) => g.id === list.id && g.userId === list.userId);
    if (idx === -1) {
      this.state.groceryLists.unshift(list);
    } else {
      this.state.groceryLists[idx] = list;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_grocery_lists', {
          id: list.id,
          user_id: list.userId,
          data: list,
          updated_at: list.updatedAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return list;
  }

  public deleteGroceryList(userId: string, id: string): boolean {
    const before = this.state.groceryLists.length;
    this.state.groceryLists = this.state.groceryLists.filter((g) => !(g.id === id && g.userId === userId));
    if (this.state.groceryLists.length !== before) {
      if (isSupabaseConfigured()) {
        this.trackOp(deleteSupabaseRow('cg_grocery_lists', id));
      } else {
        this.scheduleSave();
      }
      return true;
    }
    return false;
  }

  // --- Pantry ---
  public getPantry(userId: string): PantryIngredient[] {
    return this.state.pantryIngredients
      .filter((p) => p.userId === userId)
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  }

  public upsertPantryItem(item: PantryIngredient): PantryIngredient {
    const idx = this.state.pantryIngredients.findIndex(
      (p) => p.userId === item.userId && (p.id === item.id || p.name.toLowerCase() === item.name.toLowerCase())
    );
    let saved: PantryIngredient;
    if (idx === -1) {
      this.state.pantryIngredients.push(item);
      saved = item;
    } else {
      saved = { ...this.state.pantryIngredients[idx], ...item, id: this.state.pantryIngredients[idx].id };
      this.state.pantryIngredients[idx] = saved;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_pantry_ingredients', {
          id: saved.id,
          user_id: saved.userId,
          data: saved,
          updated_at: saved.updatedAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return saved;
  }

  public deletePantryItem(userId: string, id: string): boolean {
    const before = this.state.pantryIngredients.length;
    this.state.pantryIngredients = this.state.pantryIngredients.filter((p) => !(p.userId === userId && p.id === id));
    if (this.state.pantryIngredients.length !== before) {
      if (isSupabaseConfigured()) {
        this.trackOp(deleteSupabaseRow('cg_pantry_ingredients', id));
      } else {
        this.scheduleSave();
      }
      return true;
    }
    return false;
  }

  // --- Knowledge Documents & Chunks ---
  public getAccessibleDocuments(userId?: string): KnowledgeDocument[] {
    return this.state.documents
      .filter((d) => d.scope === 'public' || (userId && d.userId === userId))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getDocumentById(id: string): KnowledgeDocument | undefined {
    return this.state.documents.find((d) => d.id === id);
  }

  public saveDocument(doc: KnowledgeDocument): KnowledgeDocument {
    const idx = this.state.documents.findIndex((d) => d.id === doc.id);
    if (idx === -1) {
      this.state.documents.unshift(doc);
    } else {
      this.state.documents[idx] = doc;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_documents', {
          id: doc.id,
          user_id: doc.userId,
          scope: doc.scope,
          data: doc,
          updated_at: doc.updatedAt || new Date().toISOString(),
        })
      );
    } else {
      this.flushSync();
    }
    return doc;
  }

  public replaceDocumentChunks(documentId: string, newChunks: DocumentChunkMetadata[]): void {
    this.state.documentChunksMetadata = this.state.documentChunksMetadata.filter(
      (c) => c.documentId !== documentId
    );
    this.state.documentChunksMetadata.push(...newChunks);
    if (isSupabaseConfigured()) {
      this.trackOp(
        (async () => {
          await deleteSupabaseWhere('cg_document_chunks', 'document_id', documentId);
          if (newChunks.length > 0) {
            await upsertSupabaseBatch(
              'cg_document_chunks',
              newChunks.map((c) => ({
                id: c.chunkId,
                document_id: c.documentId,
                user_id: c.userId,
                scope: c.scope,
                data: c,
                updated_at: c.createdAt || new Date().toISOString(),
              }))
            );
          }
        })()
      );
    } else {
      this.flushSync();
    }
  }

  public getAccessibleChunks(userId?: string): DocumentChunkMetadata[] {
    return this.state.documentChunksMetadata.filter(
      (c) => c.scope === 'public' || (userId && c.userId === userId)
    );
  }

  public deleteDocument(userId: string, isAdmin: boolean, id: string): boolean {
    const doc = this.state.documents.find((d) => d.id === id);
    if (!doc) return false;
    if (doc.scope === 'public' && !isAdmin) return false;
    if (doc.scope === 'user' && doc.userId !== userId && !isAdmin) return false;
    this.state.documents = this.state.documents.filter((d) => d.id !== id);
    this.state.documentChunksMetadata = this.state.documentChunksMetadata.filter((c) => c.documentId !== id);
    let configChanged = false;
    if (this.state.systemConfig?.activeTrainingDocumentId === id) {
      this.state.systemConfig.activeTrainingDocumentId = null;
      this.state.systemConfig.updatedAt = new Date().toISOString();
      configChanged = true;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(deleteSupabaseRow('cg_documents', id));
      this.trackOp(deleteSupabaseWhere('cg_document_chunks', 'document_id', id));
      if (configChanged && this.state.systemConfig) {
        this.trackOp(
          upsertSupabaseRow('cg_system_config', {
            id: 'default',
            data: this.state.systemConfig,
            updated_at: this.state.systemConfig.updatedAt,
          })
        );
      }
    } else {
      this.flushSync();
    }
    return true;
  }

  // --- Agent Execution Logs ---
  public logAgentAction(entry: Omit<AgentExecutionLog, 'id' | 'createdAt'>): AgentExecutionLog {
    const log: AgentExecutionLog = {
      ...entry,
      id: this.newId('alog'),
      createdAt: new Date().toISOString(),
    };
    this.state.agentExecutionLogs.unshift(log);
    if (this.state.agentExecutionLogs.length > 500) {
      this.state.agentExecutionLogs.length = 500;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_agent_logs', {
          id: log.id,
          user_id: log.userId,
          data: log,
          created_at: log.createdAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return log;
  }

  public getAgentLogs(limit = 50): AgentExecutionLog[] {
    return this.state.agentExecutionLogs.slice(0, limit);
  }

  // --- Checkpoints & Mentor Reviews ---
  public getCheckpoints(): CheckpointSubmission[] {
    return [...this.state.checkpointSubmissions].sort((a, b) => a.checkpointNumber - b.checkpointNumber);
  }

  public updateCheckpoint(
    checkpointNumber: number,
    patch: Partial<CheckpointSubmission>
  ): CheckpointSubmission | undefined {
    const idx = this.state.checkpointSubmissions.findIndex((c) => c.checkpointNumber === checkpointNumber);
    if (idx === -1) return undefined;
    const updated: CheckpointSubmission = {
      ...this.state.checkpointSubmissions[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.state.checkpointSubmissions[idx] = updated;
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_checkpoints', {
          id: updated.id,
          data: updated,
          updated_at: updated.updatedAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return updated;
  }

  public addMentorReview(review: MentorReview): MentorReview {
    this.state.mentorReviews.unshift(review);
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_mentor_reviews', {
          id: review.id,
          data: review,
          created_at: review.createdAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return review;
  }

  public getMentorReviews(): MentorReview[] {
    return this.state.mentorReviews;
  }

  // --- System Configuration ---
  public getSystemConfig(): SystemConfig {
    if (!this.state.systemConfig) {
      this.state.systemConfig = {
        allowRegistration: true,
        defaultStrictDocumentOnly: true,
        maxUploadMb: Math.round(config.maxUploadBytes / (1024 * 1024)),
        aiModel: config.geminiModel,
        maintenanceNotice: '',
        updatedAt: new Date().toISOString(),
      };
    }
    return this.state.systemConfig;
  }

  public updateSystemConfig(patch: Partial<SystemConfig>): SystemConfig {
    const next: SystemConfig = {
      ...this.getSystemConfig(),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.state.systemConfig = next;
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_system_config', {
          id: 'default',
          data: next,
          updated_at: next.updatedAt,
        })
      );
    } else {
      this.flushSync();
    }
    return next;
  }

  // --- Support Tickets & Messaging ---
  public getSupportTickets(): SupportTicket[] {
    return [...(this.state.supportTickets ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public createSupportTicket(
    entry: Omit<SupportTicket, 'id' | 'createdAt' | 'updatedAt'>
  ): SupportTicket {
    const now = new Date().toISOString();
    const ticket: SupportTicket = {
      ...entry,
      id: this.newId('sup'),
      createdAt: now,
      updatedAt: now,
    };
    if (!this.state.supportTickets) this.state.supportTickets = [];
    this.state.supportTickets.unshift(ticket);
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_support_tickets', {
          id: ticket.id,
          user_id: ticket.userId ?? null,
          data: ticket,
          updated_at: ticket.updatedAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return ticket;
  }

  public updateSupportTicket(id: string, patch: Partial<SupportTicket>): SupportTicket | undefined {
    const list = this.state.supportTickets ?? [];
    const idx = list.findIndex((t) => t.id === id);
    if (idx === -1) return undefined;
    list[idx] = {
      ...list[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const updated = list[idx];
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_support_tickets', {
          id: updated.id,
          user_id: updated.userId ?? null,
          data: updated,
          updated_at: updated.updatedAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return updated;
  }

  // --- Security & Admin Audit Logs ---
  public logSecurityEvent(entry: Omit<SecurityAuditLog, 'id' | 'createdAt'>): SecurityAuditLog {
    const log: SecurityAuditLog = {
      ...entry,
      id: this.newId('sec'),
      createdAt: new Date().toISOString(),
    };
    if (!this.state.securityAuditLogs) this.state.securityAuditLogs = [];
    this.state.securityAuditLogs.unshift(log);
    if (this.state.securityAuditLogs.length > 500) {
      this.state.securityAuditLogs.length = 500;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_security_logs', {
          id: log.id,
          data: log,
          created_at: log.createdAt,
        })
      );
    } else {
      this.scheduleSave();
    }
    return log;
  }

  public getSecurityLogs(limit = 100): SecurityAuditLog[] {
    return (this.state.securityAuditLogs ?? []).slice(0, limit);
  }

  // --- User Deletion & Cleanup ---
  public deleteUserAccount(userId: string): { deleted: boolean; deletedDocIds: string[] } {
    const exists = this.state.users.some((u) => u.id === userId);
    if (!exists) return { deleted: false, deletedDocIds: [] };
    const deletedDocIds = this.state.documents
      .filter((d) => d.scope === 'user' && d.userId === userId)
      .map((d) => d.id);
    this.state.users = this.state.users.filter((u) => u.id !== userId);
    this.state.userPreferences = this.state.userPreferences.filter((p) => p.userId !== userId);
    this.state.savedRecipes = this.state.savedRecipes.filter((s) => s.userId !== userId);
    this.state.conversations = this.state.conversations.filter((c) => c.userId !== userId);
    this.state.messages = this.state.messages.filter((m) => m.userId !== userId);
    this.state.mealPlans = this.state.mealPlans.filter((p) => p.userId !== userId);
    this.state.groceryLists = this.state.groceryLists.filter((g) => g.userId !== userId);
    this.state.pantryIngredients = this.state.pantryIngredients.filter((p) => p.userId !== userId);
    this.state.documents = this.state.documents.filter((d) => !(d.scope === 'user' && d.userId === userId));
    this.state.documentChunksMetadata = this.state.documentChunksMetadata.filter(
      (c) => !(c.scope === 'user' && c.userId === userId)
    );
    if (isSupabaseConfigured()) {
      this.trackOp(
        (async () => {
          await Promise.all([
            deleteSupabaseRow('cg_users', userId),
            deleteSupabaseRow('cg_user_preferences', userId),
            deleteSupabaseWhere('cg_saved_recipes', 'user_id', userId),
            deleteSupabaseWhere('cg_conversations', 'user_id', userId),
            deleteSupabaseWhere('cg_messages', 'user_id', userId),
            deleteSupabaseWhere('cg_meal_plans', 'user_id', userId),
            deleteSupabaseWhere('cg_grocery_lists', 'user_id', userId),
            deleteSupabaseWhere('cg_pantry_ingredients', 'user_id', userId),
            ...deletedDocIds.map((docId) => deleteSupabaseRow('cg_documents', docId)),
            ...deletedDocIds.map((docId) => deleteSupabaseWhere('cg_document_chunks', 'document_id', docId)),
          ]);
        })()
      );
    } else {
      this.scheduleSave();
    }
    return { deleted: true, deletedDocIds };
  }

  public cleanupSmokeTestUsers(): { removedUsers: number; deletedDocIds: string[] } {
    const testPattern = /(@test\.local$|^strict-test-|^pulao-check-|^smoke-|^reg-\d+@example\.com$)/i;
    const targets = this.state.users.filter((u) => u.role !== 'admin' && testPattern.test(u.email));
    const deletedDocIds: string[] = [];
    for (const u of targets) {
      const res = this.deleteUserAccount(u.id);
      deletedDocIds.push(...res.deletedDocIds);
    }
    return { removedUsers: targets.length, deletedDocIds };
  }

  // --- Admin-Trained Recipes (Direct Chatbot Grounding) ---
  public getTrainedRecipes(): TrainedRecipe[] {
    return [...(this.state.trainedRecipes ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getTrainedRecipeById(id: string): TrainedRecipe | undefined {
    return (this.state.trainedRecipes ?? []).find((r) => r.id === id);
  }

  public upsertTrainedRecipe(entry: TrainedRecipe): TrainedRecipe {
    if (!this.state.trainedRecipes) this.state.trainedRecipes = [];
    const idx = this.state.trainedRecipes.findIndex((r) => r.id === entry.id);
    if (idx === -1) {
      this.state.trainedRecipes.unshift(entry);
    } else {
      this.state.trainedRecipes[idx] = entry;
    }
    if (isSupabaseConfigured()) {
      this.trackOp(
        upsertSupabaseRow('cg_trained_recipes', {
          id: entry.id,
          data: entry,
          updated_at: entry.updatedAt || new Date().toISOString(),
        })
      );
    } else {
      this.flushSync();
    }
    return entry;
  }

  public deleteTrainedRecipe(id: string): boolean {
    const before = (this.state.trainedRecipes ?? []).length;
    this.state.trainedRecipes = (this.state.trainedRecipes ?? []).filter((r) => r.id !== id);
    if (this.state.trainedRecipes.length !== before) {
      if (isSupabaseConfigured()) {
        this.trackOp(deleteSupabaseRow('cg_trained_recipes', id));
      } else {
        this.flushSync();
      }
      return true;
    }
    return false;
  }

  public syncTrainedRecipesDocument(meta?: {
    embeddingModel?: string;
    vectorDimension?: number;
  }): { doc: KnowledgeDocument | null; chunks: DocumentChunkMetadata[] } {
    const list = this.getTrainedRecipes();
    if (list.length === 0) {
      this.state.documents = this.state.documents.filter((d) => d.id !== ADMIN_TRAINED_RECIPES_DOC_ID);
      this.state.documentChunksMetadata = this.state.documentChunksMetadata.filter(
        (c) => c.documentId !== ADMIN_TRAINED_RECIPES_DOC_ID
      );
      let configChanged = false;
      if (this.state.systemConfig?.activeTrainingDocumentId === ADMIN_TRAINED_RECIPES_DOC_ID) {
        this.state.systemConfig.activeTrainingDocumentId = null;
        this.state.systemConfig.updatedAt = new Date().toISOString();
        configChanged = true;
      }
      if (isSupabaseConfigured()) {
        this.trackOp(deleteSupabaseRow('cg_documents', ADMIN_TRAINED_RECIPES_DOC_ID));
        this.trackOp(deleteSupabaseWhere('cg_document_chunks', 'document_id', ADMIN_TRAINED_RECIPES_DOC_ID));
        if (configChanged && this.state.systemConfig) {
          this.trackOp(
            upsertSupabaseRow('cg_system_config', {
              id: 'default',
              data: this.state.systemConfig,
              updated_at: this.state.systemConfig.updatedAt,
            })
          );
        }
      } else {
        this.flushSync();
      }
      return { doc: null, chunks: [] };
    }

    const now = new Date().toISOString();
    const chunks: DocumentChunkMetadata[] = list.map((r, index) => {
      const totalTime = r.prepTime + r.cookTime;
      const formattedText = [
        `## ${r.title}`,
        `Cuisine: ${r.cuisine} | Category: ${r.category} | Servings: ${r.servings} | Prep Time: ${r.prepTime} min | Cook Time: ${r.cookTime} min | Total Time: ${totalTime} min | Difficulty: ${r.difficulty}`,
        r.dietaryTags.length > 0 ? `Dietary Tags: ${r.dietaryTags.join(', ')}` : '',
        '',
        '### Ingredients',
        ...r.ingredients.map((item) => `- ${item}`),
        '',
        '### Preparation and Cooking Method',
        ...r.instructions.map((step, stepIdx) => `${stepIdx + 1}. ${step}`),
        r.notes ? `\n### Notes\n${r.notes}` : '',
      ]
        .filter((line) => line !== undefined && line !== null)
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      return {
        chunkId: `${ADMIN_TRAINED_RECIPES_DOC_ID}-r${index + 1}-${r.id}`,
        documentId: ADMIN_TRAINED_RECIPES_DOC_ID,
        documentName: 'Admin Trained Recipes',
        userId: null,
        scope: 'public',
        pageNumber: index + 1,
        section: r.title,
        cuisine: r.cuisine || 'Global',
        recipeCategory: r.category || 'Trained Recipe',
        dietaryTags: r.dietaryTags,
        text: formattedText,
        tokenEstimate: Math.ceil(formattedText.split(/\s+/).length * 1.3),
        createdAt: now,
      };
    });

    const fullText = chunks.map((c) => c.text).join('\n\n');
    const existingDoc = this.getDocumentById(ADMIN_TRAINED_RECIPES_DOC_ID);
    const doc: KnowledgeDocument = {
      id: ADMIN_TRAINED_RECIPES_DOC_ID,
      userId: null,
      scope: 'public',
      title: 'Admin Trained Recipes',
      fileName: 'admin-trained-recipes.md',
      mimeType: 'text/markdown',
      fileSizeBytes: Buffer.byteLength(fullText, 'utf8'),
      cuisine: 'Multi-Cuisine',
      recipeCategory: 'Admin Trained Recipes',
      dietaryTags: Array.from(new Set(list.flatMap((r) => r.dietaryTags))).slice(0, 12),
      status: 'indexed',
      ocrApplied: false,
      pageCount: chunks.length,
      chunkCount: chunks.length,
      trainedRecipeCount: list.length,
      trainedRecipeTitles: list.map((r) => r.title),
      embeddingModel: meta?.embeddingModel || existingDoc?.embeddingModel || config.geminiEmbeddingModel,
      vectorDimension: meta?.vectorDimension || existingDoc?.vectorDimension || 256,
      rawTextPreview: fullText.slice(0, 420),
      createdAt: existingDoc?.createdAt || now,
      updatedAt: now,
    };

    this.saveDocument(doc);
    this.replaceDocumentChunks(ADMIN_TRAINED_RECIPES_DOC_ID, chunks);
    this.flushSync();
    return { doc, chunks };
  }

  public getAdminTrainingSummary(): {
    adminTrainedRecipes: number;
    adminTrainedDocs: number;
    activeTrainingDocNames: string[];
    trainedRecipeTitles: string[];
  } {
    const pinnedId = this.state.systemConfig?.activeTrainingDocumentId ?? null;
    const adminDocs = this.state.documents.filter(
      (d) => d.scope === 'public' && !SEED_DOCUMENT_IDS.has(d.id)
    );
    const activeDocs = pinnedId
      ? adminDocs.filter((d) => d.id === pinnedId || d.id === ADMIN_TRAINED_RECIPES_DOC_ID)
      : adminDocs;

    const adminTrainedRecipes = activeDocs.reduce(
      (sum, doc) => sum + (doc.trainedRecipeCount ?? 0),
      0
    );

    const titleSet = new Set<string>();
    for (const doc of activeDocs) {
      for (const title of doc.trainedRecipeTitles ?? []) {
        if (title.trim()) titleSet.add(title.trim());
      }
    }

    return {
      adminTrainedRecipes,
      adminTrainedDocs: activeDocs.length,
      activeTrainingDocNames: activeDocs.map((d) => d.title),
      trainedRecipeTitles: Array.from(titleSet),
    };
  }

  // --- Admin Summary Stats ---
  public getAdminStats() {
    const users = this.state.users;
    const agentRuns = this.state.agentExecutionLogs;
    const tickets = this.state.supportTickets ?? [];
    const training = this.getAdminTrainingSummary();
    return {
      totalUsers: users.length,
      adminUsers: users.filter((u) => u.role === 'admin').length,
      disabledUsers: users.filter((u) => u.disabled).length,
      totalRecipes: this.state.recipes.length,
      adminTrainedRecipes: training.adminTrainedRecipes,
      adminTrainedDocs: training.adminTrainedDocs,
      totalConversations: this.state.conversations.length,
      totalMessages: this.state.messages.length,
      totalMealPlans: this.state.mealPlans.length,
      totalGroceryLists: this.state.groceryLists.length,
      totalDocuments: this.state.documents.length,
      publicDocuments: this.state.documents.filter((d) => d.scope === 'public').length,
      userDocuments: this.state.documents.filter((d) => d.scope === 'user').length,
      totalChunks: this.state.documentChunksMetadata.length,
      totalAgentRuns: agentRuns.length,
      agentErrors: agentRuns.filter((l) => l.status === 'error').length,
      openTickets: tickets.filter((t) => t.status !== 'Resolved').length,
      totalTickets: tickets.length,
      verifiedCheckpoints: this.state.checkpointSubmissions.filter((c) => c.status === 'Verified').length,
      storageMode: this.isSupabaseActive()
        ? 'Supabase PostgreSQL (Live)'
        : isSupabaseConfigured()
          ? 'Supabase PostgreSQL (Initializing / Check Schema)'
          : 'Awaiting Supabase Secrets (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY)',
      vectorMode: this.isSupabaseActive()
        ? config.pineconeApiKey && config.pineconeIndexHost
          ? 'Pinecone + Supabase PostgreSQL'
          : 'Supabase PostgreSQL Hybrid Index'
        : config.pineconeApiKey && config.pineconeIndexHost
          ? 'Pinecone + Hybrid Index'
          : 'Awaiting Supabase Configuration',
    };
  }
}

export const db = new DataStore();
