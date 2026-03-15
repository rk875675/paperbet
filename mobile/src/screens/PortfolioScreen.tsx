import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { colors, spacing, fontSize } from "../lib/theme";
import AdBanner from "../components/AdBanner";
import DemoBanner from "../components/DemoBanner";

type BetItem = {
  id: string;
  event_id: string;
  market_key: string;
  selection: string;
  point: number | null;
  odds: number;
  stake: number;
  status: string;
  profit: number | null;
  payout: number | null;
  placed_at: string;
  event: {
    sportKey: string;
    homeTeam: string;
    awayTeam: string;
    commenceTime: string;
  } | null;
};

const FILTERS = ["open", "settled"] as const;

export default function PortfolioScreen() {
  const { demoMode } = useApp();
  const [filter, setFilter] = useState<"open" | "settled">("open");
  const [bets, setBets] = useState<BetItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ bets: BetItem[] }>("myBets", {
        params: { status: filter, limit: "50", offset: "0" },
      });
      setBets(res.bets);
    } catch (err) {
      console.error("Bets load:", err);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => { load(); }, [load]),
  );

  return (
    <View style={s.container}>
      {demoMode && (
        <View style={{ paddingTop: 60 }}>
          <DemoBanner message="Demo mode — open bets were refunded. New bets are simulated instantly." />
        </View>
      )}

      <Text style={[s.header, demoMode && { paddingTop: spacing.sm }]}>My Bets</Text>

      <View style={s.filterRow}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f}
            style={[s.filterBtn, filter === f && s.filterActive]}
            onPress={() => setFilter(f)}
          >
            <Text style={[s.filterText, filter === f && s.filterTextActive]}>
              {f === "open" ? "Open" : "Settled"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : bets.length === 0 ? (
        <Text style={s.empty}>No {filter} bets yet.</Text>
      ) : (
        <FlatList
          data={bets}
          keyExtractor={(b) => b.id}
          contentContainerStyle={{ paddingBottom: spacing.xl }}
          renderItem={({ item }) => <BetCard bet={item} />}
        />
      )}
      <AdBanner />
    </View>
  );
}

function BetCard({ bet }: { bet: BetItem }) {
  const isRefunded =
    bet.status === "cancelled" && bet.payout != null && bet.payout === bet.stake;
  const statusLabel = isRefunded ? "REFUNDED" : bet.status.toUpperCase();
  const statusColor = isRefunded
    ? colors.push
    : bet.status === "won"
      ? colors.win
      : bet.status === "lost"
        ? colors.loss
        : bet.status === "push"
          ? colors.push
          : colors.secondary;

  return (
    <View style={s.card}>
      <View style={s.cardHeader}>
        <Text style={s.matchup}>
          {bet.event?.awayTeam ?? "?"} @ {bet.event?.homeTeam ?? "?"}
        </Text>
        <View style={[s.badge, { backgroundColor: statusColor }]}>
          <Text style={s.badgeText}>{statusLabel}</Text>
        </View>
      </View>
      <Text style={s.pick}>
        {bet.selection}
        {bet.point != null ? ` (${bet.point > 0 ? "+" : ""}${bet.point})` : ""}
        {"  "}
        <Text style={bet.odds > 0 ? s.positive : s.negative}>
          {bet.odds > 0 ? `+${bet.odds}` : bet.odds}
        </Text>
      </Text>
      <View style={s.cardFooter}>
        <Text style={s.stakeText}>Stake: {bet.stake}</Text>
        {bet.profit != null && (
          <Text style={[s.profitText, { color: (bet.profit ?? 0) >= 0 ? colors.win : colors.loss }]}>
            {(bet.profit ?? 0) >= 0 ? "+" : ""}
            {bet.profit}
          </Text>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: "700",
    padding: spacing.md,
    paddingTop: 60,
  },
  filterRow: {
    flexDirection: "row",
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  filterBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: colors.card,
  },
  filterActive: { backgroundColor: colors.primary },
  filterText: { color: colors.textMuted, fontWeight: "600", fontSize: fontSize.sm },
  filterTextActive: { color: "#fff" },
  empty: {
    color: colors.textMuted,
    textAlign: "center",
    marginTop: 40,
    fontSize: fontSize.md,
  },
  card: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  matchup: { color: colors.textSecondary, fontSize: fontSize.sm },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { color: "#fff", fontSize: fontSize.xs, fontWeight: "700" },
  pick: { color: colors.text, fontSize: fontSize.md, fontWeight: "600", marginBottom: 8 },
  positive: { color: colors.win },
  negative: { color: colors.loss },
  cardFooter: { flexDirection: "row", justifyContent: "space-between" },
  stakeText: { color: colors.textMuted, fontSize: fontSize.sm },
  profitText: { fontSize: fontSize.sm, fontWeight: "700" },
});
