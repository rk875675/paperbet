import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";

const NAME_RE = /^[a-zA-Z0-9 \-]+$/;

const Schema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(50)
      .regex(NAME_RE, "Alphanumeric, spaces, and hyphens only"),
  })
  .strict();

type Input = z.infer<typeof Schema>;

Deno.serve(
  createHandler<Input>({
    method: "POST",
    rateCategory: "write",
    schema: Schema,
    handler: async ({ body, user, admin }) => {
      const { data, error } = await admin
        .from("portfolios")
        .insert({ user_id: user.id, name: body.name })
        .select("id, name, archived")
        .single();

      if (error) throw new Error(`Portfolio insert: ${error.message}`);

      return { portfolio: data };
    },
  }),
);
