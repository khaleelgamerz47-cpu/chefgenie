-- ChefGenie Supabase PostgreSQL Schema
-- Run this once in your Supabase SQL Editor (Project > SQL Editor > New Query).
-- Row Level Security (RLS) is enabled on every table with NO public/anon policies,
-- so only the backend server using SUPABASE_SERVICE_ROLE_KEY can read or write data.

CREATE TABLE IF NOT EXISTS public.cg_users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_user_preferences (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_recipes (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_trained_recipes (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_conversations_user_id ON public.cg_conversations (user_id);

CREATE TABLE IF NOT EXISTS public.cg_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_messages_conv_id ON public.cg_messages (conversation_id);
CREATE INDEX IF NOT EXISTS idx_cg_messages_user_id ON public.cg_messages (user_id);

CREATE TABLE IF NOT EXISTS public.cg_saved_recipes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_saved_recipes_user_id ON public.cg_saved_recipes (user_id);

CREATE TABLE IF NOT EXISTS public.cg_meal_plans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_meal_plans_user_id ON public.cg_meal_plans (user_id);

CREATE TABLE IF NOT EXISTS public.cg_grocery_lists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_grocery_lists_user_id ON public.cg_grocery_lists (user_id);

CREATE TABLE IF NOT EXISTS public.cg_pantry_ingredients (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_pantry_user_id ON public.cg_pantry_ingredients (user_id);

CREATE TABLE IF NOT EXISTS public.cg_documents (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  scope TEXT NOT NULL DEFAULT 'public',
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_documents_scope ON public.cg_documents (scope);

CREATE TABLE IF NOT EXISTS public.cg_document_chunks (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  user_id TEXT,
  scope TEXT NOT NULL DEFAULT 'public',
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_chunks_doc_id ON public.cg_document_chunks (document_id);

CREATE TABLE IF NOT EXISTS public.cg_vectors (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  model TEXT NOT NULL,
  vector JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cg_vectors_doc_id ON public.cg_vectors (document_id);

CREATE TABLE IF NOT EXISTS public.cg_recipe_ratings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_agent_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_checkpoints (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_mentor_reviews (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_security_logs (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_system_config (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cg_admin_bootstrap (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security on all tables (backend uses service_role key exclusively)
ALTER TABLE public.cg_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_trained_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_saved_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_meal_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_grocery_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_pantry_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_vectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_recipe_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_agent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_mentor_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_security_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_system_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cg_admin_bootstrap ENABLE ROW LEVEL SECURITY;

-- Grant explicit access ONLY to the server-side service_role and block public/anon roles
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;

REVOKE ALL ON TABLE
  public.cg_users,
  public.cg_user_preferences,
  public.cg_recipes,
  public.cg_trained_recipes,
  public.cg_conversations,
  public.cg_messages,
  public.cg_saved_recipes,
  public.cg_meal_plans,
  public.cg_grocery_lists,
  public.cg_pantry_ingredients,
  public.cg_documents,
  public.cg_document_chunks,
  public.cg_vectors,
  public.cg_recipe_ratings,
  public.cg_agent_logs,
  public.cg_checkpoints,
  public.cg_mentor_reviews,
  public.cg_support_tickets,
  public.cg_security_logs,
  public.cg_system_config,
  public.cg_admin_bootstrap
FROM anon, authenticated;
