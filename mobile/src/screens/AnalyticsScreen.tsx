import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../lib/api";
import { colors, spacing, fontSize } from "../lib/theme";

type Summary = {
  totalBets: number;
  openBets: number;
  wonBets: number;
  lostBets: number;
  pushBets: number;
  totalStaked: number;
  totalProfit: number;
  roi: number;
  winRate: number;
  avgOdds: number;
  currentBalance: number;
  peakBalance: number;
  maxDrawdown: number;
};

export default function AnalyticsScreen() {
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<Summary>("analyticsSummary");
      setData(res);
    } catch (err) {
      console.error("Analytics load:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => { load(); }, [load]),
  );

  if (loading) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!data) {
    return (
      <View style={s.center}>
        <Text style={s.empty}>No data yet. Place some bets!</Text>
      </View>
    );
  }

  return (
    <ScrollView style={s.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.header}>Analytics</Text>

      <View style={s.grid}>
        <StatCard label="Total Bets" value={data.totalBets} />
        <StatCard label="Open" value={data.openBets} color={colors.secondary} />
        <StatCard label="Won" value={data.wonBets} color={colors.win} />
        <StatCard label="Lost" value={data.lostBets} color={colors.loss} />
      </View>

      <View style={s.grid}>
        <StatCard label="Win Rate" value={`${data.winRate}%`} />
        <StatCard
          label="ROI"
          value={`${data.roi}%`}
          color={data.roi >= 0 ? colors.win : colors.loss}
        />
        <StatCard
          label="Profit"
          value={data.totalProfit}
          color={data.totalProfit >= 0 ? colors.win : colors.loss}
        />
        <StatCard label="Avg Odds" value={data.avgOdds > 0 ? `+${data.avgOdds}` : data.avgOdds} />
      </View>

      <View style={s.bigCard}>
        <View style={s.bigRow}>
          <Text style={s.bigLabel}>Current Balance</Text>
          <Text style={s.bigValue}>
            {data.currentBalance.toLocaleString()}
          </Text>
        </View>
        <View style={s.bigRow}>
          <Text style={s.bigLabel}>Peak Balance</Text>
          <Text style={s.bigValue}>{data.peakBalance.toLocaleString()}</Text>
        </View>
        <View style={s.bigRow}>
          <Text style={s.bigLabel}>Max Drawdown</Text>
          <Text style={[s.bigValue, { color: colors.loss }]}>
            {data.maxDrawdown}%
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: string | number;
  color?: string;
}) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={[s.statValue, color ? { color } : {}]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: "center",
    alignItems: "center",
  },
  empty: { color: colors.textMuted, fontSize: fontSize.md },
  header: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: "700",
    padding: spacing.md,
    paddingTop: 60,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: spacing.sm,
  },
  stat: {
    width: "50%",
    padding: spacing.sm,
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },
  statValue: {
    color: colors.text,
    fontSize: fontSize.xxl,
    fontWeight: "800",
    backgroundColor: colors.card,
    padding: spacing.md,
    borderRadius: 12,
    overflow: "hidden",
    textAlign: "center",
  },
  bigCard: {
    margin: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  bigRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  bigLabel: { color: colors.textMuted, fontSize: fontSize.sm },
  bigValue: { color: colors.text, fontSize: fontSize.md, fontWeight: "700" },
});
