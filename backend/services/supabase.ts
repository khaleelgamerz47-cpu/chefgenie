import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config, isSupabaseConfigured } from '../config.ts';
import type { DatabaseSchema } from '../types.ts';

export type SupabaseTableName =
  | 'cg_users'
  | 'cg_user_preferences'
  | 'cg_recipes'
  | 'cg_trained_recipes'
  | 'cg_conversations'
  | 'cg_messages'
  | 'cg_saved_recipes'
  | 'cg_meal_plans'
  | 'cg_grocery_lists'
  | 'cg_pantry_ingredients'
  | 'cg_documents'
  | 'cg_document_chunks'
  | 'cg_vectors'
  | 'cg_recipe_ratings'
  | 'cg_agent_logs'
  | 'cg_checkpoints'
  | 'cg_mentor_reviews'
  | 'cg_support_tickets'
  | 'cg_security_logs'
  | 'cg_system_config'
  | 'cg_admin_bootstrap';

export interface StoredVectorRow {
  id: string;
  document_id: string;
  model: string;
  vector: number[];
}

const CHUNK_SIZE = 200;

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const sig = `${config.supabaseUrl}|${config.supabaseServiceRoleKey}`;
  if (cachedClient && cachedKey === sig) return cachedClient;

  cachedClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedKey = sig;
  return cachedClient;
}

async function fetchAllDataRows<T>(client: SupabaseClient, table: SupabaseTableName): Promise<T[]> {
  const pageSize = 1000;
  let from = 0;
  const out: T[] = [];
  while (true) {
    const selectCols = table === 'cg_users' ? 'role, data' : 'data';
    const { data, error } = await client
      .from(table)
      .select(selectCols)
      .range(from, from + pageSize - 1);
    if (error) {
      throw new Error(`Failed reading ${table}: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    for (const row of data) {
      const rec = row as unknown as { role?: string; data: T };
      if (table === 'cg_users' && rec.role && rec.data && typeof rec.data === 'object') {
        out.push({ ...rec.data, role: rec.role } as T);
      } else {
        out.push(rec.data);
      }
    }
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return out;
}

export async function fetchUserByEmailFromSupabase(
  email: string
): Promise<DatabaseSchema['users'][number] | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const normalized = email.trim().toLowerCase();
  const { data, error } = await client
    .from('cg_users')
    .select('role, data')
    .ilike('email', normalized)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed reading cg_users: ${error.message}`);
  }
  if (!data) return null;
  const rec = data as { role?: string; data: DatabaseSchema['users'][number] };
  return rec.role ? { ...rec.data, role: rec.role as DatabaseSchema['users'][number]['role'] } : rec.data;
}

export async function fetchUserByIdFromSupabase(
  id: string
): Promise<DatabaseSchema['users'][number] | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from('cg_users')
    .select('role, data')
    .eq('id', id)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed reading cg_users: ${error.message}`);
  }
  if (!data) return null;
  const rec = data as { role?: string; data: DatabaseSchema['users'][number] };
  return rec.role ? { ...rec.data, role: rec.role as DatabaseSchema['users'][number]['role'] } : rec.data;
}

async function upsertInBatches(
  client: SupabaseClient,
  table: SupabaseTableName,
  rows: Array<Record<string, unknown>>
): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const batch = rows.slice(i, i + CHUNK_SIZE);
    const { error } = await client.from(table).upsert(batch, { onConflict: 'id' });
    if (error) {
      throw new Error(`Failed writing ${table}: ${error.message}`);
    }
  }
}

export async function upsertSupabaseRow(
  table: SupabaseTableName,
  row: Record<string, unknown>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from(table).upsert(row, { onConflict: 'id' });
  if (error) {
    throw new Error(`Failed upserting ${table}: ${error.message}`);
  }
}

export async function upsertSupabaseBatch(
  table: SupabaseTableName,
  rows: Array<Record<string, unknown>>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || rows.length === 0) return;
  await upsertInBatches(client, table, rows);
}

export async function deleteSupabaseRow(table: SupabaseTableName, id: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from(table).delete().eq('id', id);
  if (error) {
    throw new Error(`Failed deleting from ${table}: ${error.message}`);
  }
}

export async function deleteSupabaseWhere(
  table: SupabaseTableName,
  column: string,
  value: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from(table).delete().eq(column, value);
  if (error) {
    throw new Error(`Failed deleting from ${table}: ${error.message}`);
  }
}

export async function loadDatabaseFromSupabase(): Promise<Partial<DatabaseSchema> | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const [
    users,
    userPreferences,
    recipes,
    trainedRecipes,
    conversations,
    messages,
    savedRecipes,
    mealPlans,
    groceryLists,
    pantryIngredients,
    documents,
    documentChunksMetadata,
    recipeRatings,
    agentExecutionLogs,
    checkpointSubmissions,
    mentorReviews,
    supportTickets,
    securityAuditLogs,
    systemConfigRows,
    adminBootstrapRows,
  ] = await Promise.all([
    fetchAllDataRows<DatabaseSchema['users'][number]>(client, 'cg_users'),
    fetchAllDataRows<DatabaseSchema['userPreferences'][number]>(client, 'cg_user_preferences'),
    fetchAllDataRows<DatabaseSchema['recipes'][number]>(client, 'cg_recipes'),
    fetchAllDataRows<NonNullable<DatabaseSchema['trainedRecipes']>[number]>(client, 'cg_trained_recipes'),
    fetchAllDataRows<DatabaseSchema['conversations'][number]>(client, 'cg_conversations'),
    fetchAllDataRows<DatabaseSchema['messages'][number]>(client, 'cg_messages'),
    fetchAllDataRows<DatabaseSchema['savedRecipes'][number]>(client, 'cg_saved_recipes'),
    fetchAllDataRows<DatabaseSchema['mealPlans'][number]>(client, 'cg_meal_plans'),
    fetchAllDataRows<DatabaseSchema['groceryLists'][number]>(client, 'cg_grocery_lists'),
    fetchAllDataRows<DatabaseSchema['pantryIngredients'][number]>(client, 'cg_pantry_ingredients'),
    fetchAllDataRows<DatabaseSchema['documents'][number]>(client, 'cg_documents'),
    fetchAllDataRows<DatabaseSchema['documentChunksMetadata'][number]>(client, 'cg_document_chunks'),
    fetchAllDataRows<DatabaseSchema['recipeRatings'][number]>(client, 'cg_recipe_ratings'),
    fetchAllDataRows<DatabaseSchema['agentExecutionLogs'][number]>(client, 'cg_agent_logs'),
    fetchAllDataRows<DatabaseSchema['checkpointSubmissions'][number]>(client, 'cg_checkpoints'),
    fetchAllDataRows<DatabaseSchema['mentorReviews'][number]>(client, 'cg_mentor_reviews'),
    fetchAllDataRows<NonNullable<DatabaseSchema['supportTickets']>[number]>(client, 'cg_support_tickets'),
    fetchAllDataRows<NonNullable<DatabaseSchema['securityAuditLogs']>[number]>(client, 'cg_security_logs'),
    fetchAllDataRows<NonNullable<DatabaseSchema['systemConfig']>>(client, 'cg_system_config'),
    fetchAllDataRows<DatabaseSchema['adminBootstrap']>(client, 'cg_admin_bootstrap'),
  ]);

  return {
    users,
    userPreferences,
    recipes,
    trainedRecipes,
    conversations,
    messages,
    savedRecipes,
    mealPlans,
    groceryLists,
    pantryIngredients,
    documents,
    documentChunksMetadata,
    recipeRatings,
    agentExecutionLogs,
    checkpointSubmissions,
    mentorReviews,
    supportTickets,
    securityAuditLogs,
    systemConfig: systemConfigRows[0],
    adminBootstrap: adminBootstrapRows[0],
  };
}

export async function syncFullDatabaseToSupabase(state: DatabaseSchema): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const now = new Date().toISOString();

  await Promise.all([
    upsertInBatches(
      client,
      'cg_users',
      state.users.map((u) => ({
        id: u.id,
        email: u.email.toLowerCase(),
        role: u.role,
        data: u,
        updated_at: now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_user_preferences',
      state.userPreferences.map((p) => ({
        id: p.userId,
        data: p,
        updated_at: p.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_recipes',
      state.recipes.map((r) => ({ id: r.id, data: r, updated_at: now }))
    ),
    upsertInBatches(
      client,
      'cg_trained_recipes',
      (state.trainedRecipes ?? []).map((r) => ({
        id: r.id,
        data: r,
        updated_at: r.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_conversations',
      state.conversations.map((c) => ({
        id: c.id,
        user_id: c.userId,
        data: c,
        updated_at: c.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_messages',
      state.messages.map((m) => ({
        id: m.id,
        conversation_id: m.conversationId,
        user_id: m.userId,
        data: m,
        created_at: m.createdAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_saved_recipes',
      state.savedRecipes.map((s) => ({
        id: s.id,
        user_id: s.userId,
        data: s,
        updated_at: s.createdAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_meal_plans',
      state.mealPlans.map((p) => ({
        id: p.id,
        user_id: p.userId,
        data: p,
        updated_at: p.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_grocery_lists',
      state.groceryLists.map((g) => ({
        id: g.id,
        user_id: g.userId,
        data: g,
        updated_at: g.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_pantry_ingredients',
      state.pantryIngredients.map((p) => ({
        id: p.id,
        user_id: p.userId,
        data: p,
        updated_at: p.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_documents',
      state.documents.map((d) => ({
        id: d.id,
        user_id: d.userId,
        scope: d.scope,
        data: d,
        updated_at: d.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_document_chunks',
      state.documentChunksMetadata.map((c) => ({
        id: c.chunkId,
        document_id: c.documentId,
        user_id: c.userId,
        scope: c.scope,
        data: c,
        updated_at: c.createdAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_recipe_ratings',
      state.recipeRatings.map((r) => ({
        id: r.id,
        user_id: r.userId,
        recipe_id: r.recipeId,
        data: r,
        updated_at: r.createdAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_agent_logs',
      state.agentExecutionLogs.slice(0, 500).map((l) => ({
        id: l.id,
        user_id: l.userId,
        data: l,
        created_at: l.createdAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_checkpoints',
      state.checkpointSubmissions.map((c) => ({
        id: c.id,
        data: c,
        updated_at: c.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_mentor_reviews',
      state.mentorReviews.map((r) => ({
        id: r.id,
        data: r,
        created_at: r.createdAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_support_tickets',
      (state.supportTickets ?? []).map((t) => ({
        id: t.id,
        user_id: t.userId ?? null,
        data: t,
        updated_at: t.updatedAt || now,
      }))
    ),
    upsertInBatches(
      client,
      'cg_security_logs',
      (state.securityAuditLogs ?? []).slice(0, 500).map((l) => ({
        id: l.id,
        data: l,
        created_at: l.createdAt || now,
      }))
    ),
    state.systemConfig
      ? upsertSupabaseRow('cg_system_config', {
          id: 'default',
          data: state.systemConfig,
          updated_at: state.systemConfig.updatedAt || now,
        })
      : Promise.resolve(),
    upsertSupabaseRow('cg_admin_bootstrap', {
      id: 'default',
      data: state.adminBootstrap,
      updated_at: now,
    }),
  ]);
}

export async function loadVectorsFromSupabase(): Promise<StoredVectorRow[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const pageSize = 500;
  let from = 0;
  const out: StoredVectorRow[] = [];
  while (true) {
    const { data, error } = await client
      .from('cg_vectors')
      .select('id, document_id, model, vector')
      .range(from, from + pageSize - 1);
    if (error) {
      throw new Error(`Failed reading cg_vectors: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    for (const row of data) {
      out.push(row as StoredVectorRow);
    }
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return out;
}

export async function upsertVectorsToSupabase(rows: StoredVectorRow[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client || rows.length === 0) return;
  const now = new Date().toISOString();
  await upsertInBatches(
    client,
    'cg_vectors',
    rows.map((r) => ({ ...r, updated_at: now }))
  );
}

export async function deleteVectorsFromSupabase(documentId: string): Promise<void> {
  await deleteSupabaseWhere('cg_vectors', 'document_id', documentId);
}
