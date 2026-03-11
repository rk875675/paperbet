import { supabase } from "./supabase";

const BASE = process.env.EXPO_PUBLIC_SUPABASE_URL + "/functions/v1";
const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(
  path: string,
  opts?: {
    method?: "GET" | "POST";
    body?: Record<string, unknown>;
    params?: Record<string, string>;
  },
): Promise<T> {
  const session = (await supabase.auth.getSession()).data.session;
  if (!session) throw new ApiError("UNAUTHORIZED", "Not signed in", 401);

  const method = opts?.method ?? "GET";
  let url = `${BASE}/${path}`;

  if (opts?.params) {
    const qs = new URLSearchParams(opts.params).toString();
    url += `?${qs}`;
  }

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: ANON_KEY,
      "Content-Type": "application/json",
    },
    ...(method === "POST" && opts?.body
      ? { body: JSON.stringify(opts.body) }
      : {}),
  });

  const json = await res.json();

  if (!json.ok) {
    throw new ApiError(
      json.error?.code ?? "UNKNOWN",
      json.error?.message ?? "Request failed",
      res.status,
      json.error?.details,
    );
  }

  return json.data as T;
}
