import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";
import { AppError } from "../_shared/errors.ts";

const NAME_RE = /^[a-zA-Z0-9 \-]+$/;

const Schema = z
  .object({
    portfolioId: z.string().uuid(),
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
        .update({ name: body.name })
        .eq("id", body.portfolioId)
        .eq("user_id", user.id)
        .select("id, name, archived")
        .single();

      if (error || !data) {
        throw AppError.notFound("Portfolio not found.");
      }

      return { portfolio: data };
    },
  }),
);
