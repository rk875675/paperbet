import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";

const Schema = z.object({}).strict();

Deno.serve(
  createHandler({
    method: "POST",
    rateCategory: "write",
    schema: Schema,
    handler: async ({ user, admin }) => {
      const { data, error } = await admin.rpc("refund_open_bets", {
        p_user_id: user.id,
      });

      if (error) throw new Error(error.message);

      return {
        refunded: data.refunded,
        balance: data.balance,
      };
    },
  }),
);
