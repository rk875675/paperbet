import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";
import { AppError } from "../_shared/errors.ts";

const Schema = z
  .object({
    mode: z.enum(["ranked", "yolo"]),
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
        .from("wallets")
        .update({ mode: body.mode })
        .eq("user_id", user.id)
        .select("balance, mode, last_daily_claim, ad_credits_today")
        .single();

      if (error || !data) {
        throw AppError.notFound("Wallet not found. Call /bootstrap first.");
      }

      return { wallet: data };
    },
  }),
);
