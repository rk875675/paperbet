import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
} from "react-native";
import { useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { HomeStackParams } from "../navigation/RootNavigator";
import { api, ApiError } from "../lib/api";
import { cacheGet, cacheSet, cacheAge } from "../lib/cache";
import { useApp } from "../context/AppContext";
import { colors, spacing, fontSize } from "../lib/theme";
import DemoBanner from "../components/DemoBanner";

const ODDS_CLIENT_TTL = 60 * 60 * 1000; // 60 min — prefer cached odds
const BET_STALE_MS = 30 * 60 * 1000;   // 30 min — refresh once before bet if older

type Outcome = { name: string; price: number; point?: number };
type Market = { marketKey: string; outcomes: Outcome[]; capturedAt: string };
type OddsResponse = {
  eventId: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  markets: Market[];
  displayMode: string;
  fallbackBooks: boolean;
  stale?: boolean;
};

const MARKET_LABELS: Record<string, string> = {
  h2h: "Moneyline",
  spreads: "Spread",
  totals: "Total",
};

const MARKET_HINTS: Record<string, string> = {
  h2h: "Pick the winner",
  spreads: "Win/lose by a margin",
  totals: "Combined score over/under",
};

function simpleHash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h) + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

function makeFakeOdds(
  eventId: string,
  homeTeam: string,
  awayTeam: string,
  displayMode: string,
): OddsResponse {
  const seed = simpleHash(eventId);
  const now = new Date().toISOString();
  const favoriteHome = seed % 2 === 0;
  const favMag = 130 + (seed % 151);
  const favOdds = -favMag;
  const favProb = favMag / (favMag + 100);
  const undProb = 1 - favProb;
  const undOdds =
    undProb >= 0.5
      ? Math.round(-(undProb / (1 - undProb)) * 100)
      : Math.round(((1 - undProb) / undProb) * 100);

  const h2h: Market = {
    marketKey: "h2h",
    outcomes: [
      { name: homeTeam, price: favoriteHome ? favOdds : undOdds },
      { name: awayTeam, price: favoriteHome ? undOdds : favOdds },
    ],
    capturedAt: now,
  };

  const spreadVal = ((seed % 7) + 1) + 0.5;
  const spreads: Market = {
    marketKey: "spreads",
    outcomes: [
      { name: homeTeam, price: -110, point: favoriteHome ? -spreadVal : spreadVal },
      { name: awayTeam, price: -110, point: favoriteHome ? spreadVal : -spreadVal },
    ],
    capturedAt: now,
  };

  const totalVal = 190 + (seed % 51) + 0.5;
  const totals: Market = {
    marketKey: "totals",
    outcomes: [
      { name: "Over", price: -110, point: totalVal },
      { name: "Under", price: -110, point: totalVal },
    ],
    capturedAt: now,
  };

  return {
    eventId,
    homeTeam,
    awayTeam,
    commenceTime: now,
    markets: [h2h, spreads, totals],
    displayMode,
    fallbackBooks: false,
    stale: true,
  };
}

export default function EventScreen() {
  const route = useRoute<RouteProp<HomeStackParams, "Event">>();
  const { eventId, homeTeam, awayTeam, sportKey, commenceTime } = route.params as {
    eventId: string;
    sportKey: string;
    homeTeam: string;
    awayTeam: string;
    commenceTime?: string;
  };
  const { wallet, portfolios, refreshWallet, demoMode, setDemoMode } = useApp();

  const [odds, setOdds] = useState<OddsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [quotaError, setQuotaError] = useState(false);
  const [displayMode, setDisplayMode] = useState<"consensus" | "best">(
    "consensus",
  );

  // Bet slip state
  const [selected, setSelected] = useState<{
    marketKey: string;
    outcome: Outcome;
  } | null>(null);
  const [stake, setStake] = useState("");
  const [placing, setPlacing] = useState(false);

  const loadOdds = useCallback(async (bypassCache = false) => {
    // In demo mode, skip API entirely — use fake odds
    if (demoMode) {
      setOdds(makeFakeOdds(eventId, homeTeam, awayTeam, displayMode));
      setLoading(false);
      return;
    }

    const cacheKey = `odds:${eventId}:${displayMode}`;
    if (!bypassCache) {
      const cached = cacheGet<OddsResponse>(cacheKey);
      if (cached) {
        setOdds(cached);
        setLoading(false);
        return;
      }
    }
    setLoading(true);
    setQuotaError(false);
    try {
      const res = await api<OddsResponse>("eventOdds", {
        params: { eventId, displayMode },
      });
      setOdds(res);
      cacheSet(cacheKey, res, ODDS_CLIENT_TTL);
      if (res.stale) {
        setDemoMode(true);
      } else {
        setDemoMode(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "QUOTA_EXCEEDED") {
        setDemoMode(true);
        setOdds(makeFakeOdds(eventId, homeTeam, awayTeam, displayMode));
      } else {
        setQuotaError(true);
      }
      console.warn("Odds load:", err);
    } finally {
      setLoading(false);
    }
  }, [eventId, displayMode, demoMode, setDemoMode]);

  useEffect(() => {
    loadOdds();
  }, [loadOdds]);

  const stakeNum = parseInt(stake, 10) || 0;
  const balance = wallet?.balance ?? 0;
  const overBalance = stakeNum > balance && stakeNum > 0;
  const potentialPayout = selected
    ? calcPayout(stakeNum, selected.outcome.price)
    : 0;

  async function placeBet() {
    if (!selected || stakeNum <= 0 || !portfolios[0]) return;
    setPlacing(true);
    try {
      const age = cacheAge(`odds:${eventId}:${displayMode}`);
      if (!demoMode && (age === null || age > BET_STALE_MS)) {
        await loadOdds(true);
      }

      const res = await api<{
        bet: { status: string; profit?: number; payout?: number; demoResult?: boolean };
        wallet: { balance: number };
      }>("placeBet", {
        method: "POST",
        body: {
          eventId,
          marketKey: selected.marketKey,
          selection: selected.outcome.name,
          ...(selected.outcome.point !== undefined
            ? { point: selected.outcome.point }
            : {}),
          stake: stakeNum,
          portfolioId: portfolios[0].id,
          displayMode,
          ...(demoMode
            ? {
                demoMode: true,
                demoOdds: selected.outcome.price,
                homeTeam,
                awayTeam,
                sportKey,
                commenceTime,
              }
            : {}),
        },
      });

      if (res.bet.demoResult) {
        const won = res.bet.status === "won";
        Alert.alert(
          won ? "Simulated Win!" : "Simulated Loss",
          won
            ? `You won ${res.bet.payout ?? 0} on ${selected.outcome.name} (demo)`
            : `You lost ${stakeNum} on ${selected.outcome.name} (demo)`,
        );
      } else {
        Alert.alert("Bet Placed!", `Staked ${stakeNum} on ${selected.outcome.name}`);
      }
      setSelected(null);
      setStake("");
      await refreshWallet();
    } catch (err: any) {
      Alert.alert("Error", err.message ?? "Failed to place bet");
    } finally {
      setPlacing(false);
    }
  }

  if (loading) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (quotaError && !odds) {
    return (
      <View style={s.center}>
        {demoMode && <DemoBanner />}
        <Text style={s.pauseIcon}>||</Text>
        <Text style={s.pauseHeading}>
          {demoMode ? "No cached odds" : "Odds are paused"}
        </Text>
        <Text style={s.pauseBody}>
          {demoMode
            ? "This event has no cached odds to display in demo mode.\nTry another event you've viewed before."
            : "Live odds data is temporarily unavailable.\nIt should return to normal soon."}
        </Text>
        <TouchableOpacity style={s.pauseBtn} onPress={() => loadOdds(true)}>
          <Text style={s.pauseBtnText}>Try Again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={s.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
    >
      {/* Display mode toggle */}
      <View style={s.toggleRow}>
        {(["consensus", "best"] as const).map((m) => (
          <TouchableOpacity
            key={m}
            style={[s.toggleBtn, displayMode === m && s.toggleActive]}
            onPress={() => setDisplayMode(m)}
          >
            <Text
              style={[s.toggleText, displayMode === m && s.toggleTextActive]}
            >
              {m === "consensus" ? "Consensus" : "Best Line"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {demoMode && <DemoBanner />}

      {odds?.fallbackBooks && (
        <Text style={s.fallback}>
          ⚠ No major US books available — showing all books
        </Text>
      )}

      {/* Markets */}
      {odds?.markets.map((market) => (
        <View key={market.marketKey} style={s.marketCard}>
          <View style={s.marketHeader}>
            <Text style={s.marketTitle}>
              {MARKET_LABELS[market.marketKey] ?? market.marketKey}
            </Text>
            {MARKET_HINTS[market.marketKey] && (
              <Text style={s.marketHint}>
                {MARKET_HINTS[market.marketKey]}
              </Text>
            )}
          </View>
          <View style={s.outcomesRow}>
            {market.outcomes.map((o) => {
              const isSelected =
                selected?.marketKey === market.marketKey &&
                selected?.outcome.name === o.name;
              return (
                <TouchableOpacity
                  key={o.name}
                  style={[s.oddsBtn, isSelected && s.oddsBtnSelected]}
                  onPress={() =>
                    setSelected(
                      isSelected
                        ? null
                        : { marketKey: market.marketKey, outcome: o },
                    )
                  }
                >
                  <Text style={s.oddsName} numberOfLines={1}>
                    {o.name}
                  </Text>
                  {o.point !== undefined && (
                    <Text style={s.oddsPoint}>
                      {o.point > 0 ? `+${o.point}` : o.point}
                    </Text>
                  )}
                  <Text
                    style={[s.oddsPrice, o.price > 0 ? s.positive : s.negative]}
                  >
                    {o.price > 0 ? `+${o.price}` : o.price}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}

      {/* Bet slip */}
      {selected && (
        <View style={s.slip}>
          <Text style={s.slipTitle}>Bet Slip</Text>
          <Text style={s.slipDetail}>
            {selected.outcome.name}{" "}
            {selected.outcome.price > 0
              ? `+${selected.outcome.price}`
              : selected.outcome.price}
          </Text>
          <View style={s.stakeRow}>
            <Text style={s.stakeLabel}>Stake</Text>
            <TextInput
              style={s.stakeInput}
              keyboardType="number-pad"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              value={stake}
              onChangeText={setStake}
              placeholder="0"
              placeholderTextColor={colors.textMuted}
            />
          </View>
          {overBalance && (
            <Text style={s.balanceError}>
              Stake exceeds your balance ({balance})
            </Text>
          )}
          <View style={s.payoutRow}>
            <Text style={s.payoutLabel}>Potential Payout</Text>
            <Text style={s.payoutValue}>{potentialPayout}</Text>
          </View>
          <Text style={s.balanceHint}>
            Balance: {balance}
          </Text>
          {demoMode && (
            <Text style={s.demoHint}>
              Demo mode — this bet will be simulated instantly.
            </Text>
          )}
          <TouchableOpacity
            style={[
              s.placeBtn,
              (stakeNum <= 0 || placing || overBalance) && s.placeBtnDisabled,
            ]}
            onPress={placeBet}
            disabled={stakeNum <= 0 || placing || overBalance}
          >
            <Text style={s.placeBtnText}>
              {placing ? "Placing..." : "Place Bet"}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

function calcPayout(stake: number, odds: number): number {
  if (stake <= 0) return 0;
  const profit =
    odds > 0
      ? Math.round((stake * odds) / 100)
      : Math.round((stake * 100) / Math.abs(odds));
  return stake + profit;
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: "center",
    alignItems: "center",
  },
  toggleRow: {
    flexDirection: "row",
    margin: spacing.md,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: colors.card,
  },
  toggleActive: { backgroundColor: colors.primary },
  toggleText: { color: colors.textMuted, fontSize: fontSize.sm, fontWeight: "600" },
  toggleTextActive: { color: "#fff" },
  fallback: {
    color: colors.push,
    textAlign: "center",
    fontSize: fontSize.xs,
    marginBottom: spacing.sm,
  },
  marketCard: {
    margin: spacing.md,
    marginTop: 0,
    padding: spacing.md,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  marketHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  marketTitle: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  marketHint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    opacity: 0.6,
  },
  outcomesRow: { flexDirection: "row", gap: spacing.sm },
  oddsBtn: {
    flex: 1,
    padding: spacing.sm,
    borderRadius: 8,
    backgroundColor: colors.inputBg,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  oddsBtnSelected: {
    borderColor: colors.primary,
    backgroundColor: "rgba(0,200,83,0.12)",
  },
  oddsName: { color: colors.textSecondary, fontSize: fontSize.xs, marginBottom: 2 },
  oddsPoint: { color: colors.text, fontSize: fontSize.sm, fontWeight: "600" },
  oddsPrice: { fontSize: fontSize.lg, fontWeight: "700", marginTop: 2 },
  positive: { color: colors.win },
  negative: { color: colors.loss },
  slip: {
    margin: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  slipTitle: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  slipDetail: { color: colors.text, fontSize: fontSize.md, marginBottom: spacing.md },
  stakeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  stakeLabel: { color: colors.textMuted, fontSize: fontSize.sm, width: 60 },
  stakeInput: {
    flex: 1,
    backgroundColor: colors.inputBg,
    color: colors.text,
    padding: spacing.sm,
    borderRadius: 8,
    fontSize: fontSize.lg,
    fontWeight: "700",
    borderWidth: 1,
    borderColor: colors.border,
  },
  payoutRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  payoutLabel: { color: colors.textMuted, fontSize: fontSize.sm },
  payoutValue: { color: colors.primary, fontSize: fontSize.md, fontWeight: "700" },
  balanceError: {
    color: colors.loss,
    fontSize: fontSize.xs,
    fontWeight: "600",
    marginBottom: spacing.sm,
  },
  balanceHint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginBottom: spacing.md,
  },
  demoHint: {
    color: colors.push,
    fontSize: fontSize.xs,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  placeBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  placeBtnDisabled: { opacity: 0.4 },
  placeBtnText: { color: "#fff", fontSize: fontSize.md, fontWeight: "700" },
  pauseIcon: {
    fontSize: 40,
    color: colors.textMuted,
    marginBottom: spacing.md,
    letterSpacing: 4,
    opacity: 0.5,
  },
  pauseHeading: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  pauseBody: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  pauseBtn: {
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
  },
  pauseBtnText: {
    color: colors.textSecondary,
    fontWeight: "600",
    fontSize: fontSize.sm,
  },
});
