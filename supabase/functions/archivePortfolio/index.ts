import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";
import { AppError } from "../_shared/errors.ts";

const Schema = z
  .object({
    portfolioId: z.string().uuid(),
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
        .update({ archived: true })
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
