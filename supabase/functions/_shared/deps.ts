// Centralized external dependencies — single source of truth for versions.
// Using esm.sh URLs (Supabase-recommended for Edge Functions).

export { z } from "https://esm.sh/zod@3.23.8";
export type { ZodType, ZodIssue } from "https://esm.sh/zod@3.23.8";

export { createClient } from "https://esm.sh/@supabase/supabase-js@2";
export type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
