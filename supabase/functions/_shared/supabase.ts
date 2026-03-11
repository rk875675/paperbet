import { createClient, type SupabaseClient } from "./deps.ts";

let _admin: SupabaseClient | null = null;

/** Singleton admin client (bypasses RLS via service-role key). */
export function adminClient(): SupabaseClient {
  if (_admin) return _admin;

  const url = Deno.env.get("SUPABASE_URL")!;
  const key =
    Deno.env.get("SERVICE_ROLE_KEY") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  _admin = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return _admin;
}

/** Per-request client scoped to the calling user's JWT. */
export function userClient(authHeader: string): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

  return createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Extract and verify the user from the Authorization header. */
export async function getUserFromRequest(
  req: Request,
): Promise<{ id: string } | null> {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;

  const client = userClient(header);
  const {
    data: { user },
    error,
  } = await client.auth.getUser();

  if (error || !user) return null;
  return { id: user.id };
}
