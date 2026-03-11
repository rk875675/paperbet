import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";

const Schema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

type Input = z.infer<typeof Schema>;

Deno.serve(
  createHandler<Input>({
    method: "GET",
    rateCategory: "read",
    schema: Schema,
    handler: async ({ body, user, admin }) => {
      const { data, error } = await admin
        .from("transactions")
        .select("id, kind, amount, bet_id, idempotency_key, meta, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .range(body.offset, body.offset + body.limit - 1);

      if (error) throw new Error(error.message);

      return { transactions: data ?? [] };
    },
  }),
);
