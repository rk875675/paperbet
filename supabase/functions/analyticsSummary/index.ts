import { z } from "../_shared/deps.ts";
import { createHandler } from "../_shared/handler.ts";

const Schema = z.object({}).strict();

Deno.serve(
  createHandler({
    method: "GET",
    rateCategory: "read",
    schema: Schema,
    handler: async ({ user, admin }) => {
      // Fetch all bets for this user
      const { data: bets } = await admin
        .from("bets")
        .select("status, odds, stake, profit, payout")
        .eq("user_id", user.id);

      const { data: wallet } = await admin
        .from("wallets")
        .select("balance")
        .eq("user_id", user.id)
        .single();

      const all = bets ?? [];
      const totalBets = all.length;
      const openBets = all.filter((b) => b.status === "open").length;
      const wonBets = all.filter((b) => b.status === "won").length;
      const lostBets = all.filter((b) => b.status === "lost").length;
      const pushBets = all.filter((b) => b.status === "push").length;

      const settled = all.filter((b) =>
        ["won", "lost", "push"].includes(b.status),
      );

      const totalStaked = settled.reduce((s, b) => s + (b.stake ?? 0), 0);
      const totalProfit = settled.reduce(
        (s, b) => s + ((b.payout ?? 0) - (b.stake ?? 0)),
        0,
      );
      const roi = totalStaked > 0 ? (totalProfit / totalStaked) * 100 : 0;
      const winRate =
        settled.length > 0 ? (wonBets / settled.length) * 100 : 0;

      const avgOdds =
        settled.length > 0
          ? Math.round(
              settled.reduce((s, b) => s + (b.odds ?? 0), 0) / settled.length,
            )
          : 0;

      const currentBalance = wallet?.balance ?? 0;

      // Replay all transactions in order for accurate peak/drawdown
      const { data: txns } = await admin
        .from("transactions")
        .select("amount")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });

      let running = 1000;
      let peak = running;
      let maxDrawdown = 0;
      for (const t of txns ?? []) {
        running += t.amount;
        if (running > peak) peak = running;
        const dd = peak > 0 ? ((peak - running) / peak) * 100 : 0;
        if (dd > maxDrawdown) maxDrawdown = dd;
      }

      return {
        totalBets,
        openBets,
        wonBets,
        lostBets,
        pushBets,
        totalStaked,
        totalProfit,
        roi: Math.round(roi * 10) / 10,
        winRate: Math.round(winRate * 10) / 10,
        avgOdds,
        currentBalance,
        peakBalance: peak,
        maxDrawdown: Math.round(maxDrawdown * 10) / 10,
      };
    },
  }),
);
