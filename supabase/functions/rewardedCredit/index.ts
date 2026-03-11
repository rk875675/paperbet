import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";
import { AppError } from "../_shared/errors.ts";

const Schema = z
  .object({
    idempotencyKey: z.string().uuid(),
  })
  .strict();

type Input = z.infer<typeof Schema>;

Deno.serve(
  createHandler<Input>({
    method: "POST",
    rateCategory: "write",
    walletEndpoint: "rewardedCredit",
    schema: Schema,
    handler: async ({ body, user, admin }) => {
      const { data, error } = await admin.rpc("rewarded_credit", {
        p_user_id: user.id,
        p_idempotency_key: body.idempotencyKey,
      });

      if (error) {
        const msg = error.message;
        if (msg.includes("WALLET_NOT_FOUND"))
          throw AppError.notFound("Wallet not found. Call /bootstrap first.");
        if (msg.includes("DAILY_AD_LIMIT"))
          throw AppError.conflict(
            "Maximum 5 ad credits per day already claimed.",
          );
        if (msg.includes("AD_COOLDOWN"))
          throw AppError.conflict(
            "Please wait 60 seconds between ad credits.",
          );
        throw AppError.internal(msg);
      }

      return {
        wallet: { balance: data.balance },
        transaction: {
          id: data.txnId,
          kind: "ad_credit",
          amount: data.amount,
        },
        creditsToday: data.creditsToday,
        ...(data.idempotent ? { idempotent: true } : {}),
      };
    },
  }),
);
