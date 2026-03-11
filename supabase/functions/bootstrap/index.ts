import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";

const Schema = z.object({}).strict();

Deno.serve(
  createHandler({
    method: "POST",
    rateCategory: "write",
    schema: Schema,
    handler: async ({ user, admin }) => {
      const userId = user.id;

      // Profile — insert if missing, ignore if exists
      const { error: profileErr } = await admin
        .from("profiles")
        .upsert(
          { user_id: userId },
          { onConflict: "user_id", ignoreDuplicates: true },
        );
      if (profileErr) throw new Error(`Profile upsert: ${profileErr.message}`);

      // Wallet — insert with starting balance, ignore if exists
      const { error: walletErr } = await admin
        .from("wallets")
        .upsert(
          { user_id: userId, mode: "ranked", balance: 1000 },
          { onConflict: "user_id", ignoreDuplicates: true },
        );
      if (walletErr) throw new Error(`Wallet upsert: ${walletErr.message}`);

      // Default portfolio — only create if user has none
      const { data: existing } = await admin
        .from("portfolios")
        .select("id")
        .eq("user_id", userId)
        .limit(1);

      if (!existing || existing.length === 0) {
        const { error: pErr } = await admin
          .from("portfolios")
          .insert({ user_id: userId, name: "All Bets" });
        if (pErr) throw new Error(`Portfolio insert: ${pErr.message}`);
      }

      // Return current state
      const [walletRes, portfolioRes] = await Promise.all([
        admin
          .from("wallets")
          .select("balance, mode, last_daily_claim, ad_credits_today")
          .eq("user_id", userId)
          .single(),
        admin
          .from("portfolios")
          .select("id, name, archived")
          .eq("user_id", userId)
          .eq("archived", false)
          .order("created_at"),
      ]);

      return {
        wallet: walletRes.data,
        portfolios: portfolioRes.data,
      };
    },
  }),
);
