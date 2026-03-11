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
    walletEndpoint: "dailyClaim",
    schema: Schema,
    handler: async ({ body, user, admin }) => {
      const { data, error } = await admin.rpc("daily_claim", {
        p_user_id: user.id,
        p_idempotency_key: body.idempotencyKey,
      });

      if (error) {
        const msg = error.message;
        if (msg.includes("WALLET_NOT_FOUND"))
          throw AppError.notFound("Wallet not found. Call /bootstrap first.");
        if (msg.includes("ALREADY_CLAIMED"))
          throw AppError.conflict("Daily bonus already claimed today.");
        throw AppError.internal(msg);
      }

      return {
        wallet: { balance: data.balance },
        transaction: {
          id: data.txnId,
          kind: "daily_claim",
          amount: data.amount,
        },
        ...(data.idempotent ? { idempotent: true } : {}),
      };
    },
  }),
);
