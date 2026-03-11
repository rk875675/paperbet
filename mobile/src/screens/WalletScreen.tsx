import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { colors, spacing, fontSize } from "../lib/theme";
import { uuid } from "../lib/uuid";

type TxnItem = {
  id: string;
  kind: string;
  amount: number;
  created_at: string;
};

const KIND_LABELS: Record<string, string> = {
  daily_claim: "Daily Bonus",
  ad_credit: "Ad Reward",
  bet_stake: "Bet Placed",
  bet_settle: "Bet Settled",
  bet_refund: "Refund",
  adjustment: "Adjustment",
};

export default function WalletScreen() {
  const { wallet, refreshWallet, setWallet } = useApp();
  const [txns, setTxns] = useState<TxnItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [watchingAd, setWatchingAd] = useState(false);

  const loadTxns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ transactions: TxnItem[] }>("transactions", {
        params: { limit: "50", offset: "0" },
      });
      setTxns(res.transactions);
    } catch (err) {
      console.error("Txns load:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTxns();
  }, [loadTxns]);

  async function claimDaily() {
    setClaiming(true);
    try {
      const res = await api<{ wallet: { balance: number }; transaction: any }>(
        "dailyClaim",
        {
          method: "POST",
          body: { idempotencyKey: uuid() },
        },
      );
      setWallet({ ...wallet!, balance: res.wallet.balance });
      Alert.alert("Claimed!", "+100 PaperBucks");
      loadTxns();
    } catch (err: any) {
      Alert.alert("Claim Failed", err.message ?? "Try again later.");
    } finally {
      setClaiming(false);
    }
  }

  async function watchAd() {
    setWatchingAd(true);
    try {
      // Placeholder: simulate a 3-second rewarded ad.
      // Replace with react-native-google-mobile-ads RewardedAd when AdMob is configured.
      await new Promise((r) => setTimeout(r, 3000));

      const res = await api<{ wallet: { balance: number }; creditsToday: number }>(
        "rewardedCredit",
        {
          method: "POST",
          body: { idempotencyKey: uuid() },
        },
      );
      setWallet({ ...wallet!, balance: res.wallet.balance });
      Alert.alert("Reward!", `+50 PaperBucks (${res.creditsToday}/5 today)`);
      loadTxns();
    } catch (err: any) {
      Alert.alert("Ad Failed", err.message ?? "Try again later.");
    } finally {
      setWatchingAd(false);
    }
  }

  return (
    <View style={s.container}>
      <Text style={s.header}>Wallet</Text>

      {/* Balance card */}
      <View style={s.balanceCard}>
        <Text style={s.balanceLabel}>PaperBucks</Text>
        <Text style={s.balanceValue}>
          {wallet?.balance?.toLocaleString() ?? "—"}
        </Text>
        <Text style={s.modeLabel}>
          Mode: {wallet?.mode?.toUpperCase() ?? "—"}
        </Text>
      </View>

      {/* Actions */}
      <View style={s.actions}>
        <TouchableOpacity
          style={s.actionBtn}
          onPress={claimDaily}
          disabled={claiming}
        >
          <Text style={s.actionIcon}>🎁</Text>
          <Text style={s.actionText}>
            {claiming ? "Claiming..." : "Daily +100"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.actionBtn, s.actionBtnSecondary]}
          onPress={watchAd}
          disabled={watchingAd}
        >
          <Text style={s.actionIcon}>📺</Text>
          <Text style={s.actionText}>
            {watchingAd ? "Watching..." : "Watch Ad +50"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Transactions */}
      <Text style={s.sectionTitle}>Recent Transactions</Text>
      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
      ) : (
        <FlatList
          data={txns}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ paddingBottom: spacing.xl }}
          renderItem={({ item }) => (
            <View style={s.txnRow}>
              <View>
                <Text style={s.txnKind}>
                  {KIND_LABELS[item.kind] ?? item.kind}
                </Text>
                <Text style={s.txnDate}>
                  {new Date(item.created_at).toLocaleDateString()}
                </Text>
              </View>
              <Text
                style={[
                  s.txnAmount,
                  { color: item.amount >= 0 ? colors.win : colors.loss },
                ]}
              >
                {item.amount >= 0 ? "+" : ""}
                {item.amount}
              </Text>
            </View>
          )}
        />
      )}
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
  balanceCard: {
    marginHorizontal: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.card,
    borderRadius: 16,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.primary,
  },
  balanceLabel: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  balanceValue: {
    color: colors.primary,
    fontSize: 48,
    fontWeight: "800",
    marginVertical: 4,
  },
  modeLabel: { color: colors.textSecondary, fontSize: fontSize.sm },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    margin: spacing.md,
  },
  actionBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  actionBtnSecondary: { backgroundColor: colors.secondary },
  actionIcon: { fontSize: 20, marginBottom: 2 },
  actionText: { color: "#fff", fontSize: fontSize.sm, fontWeight: "700" },
  sectionTitle: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  txnRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  txnKind: { color: colors.text, fontSize: fontSize.sm, fontWeight: "600" },
  txnDate: { color: colors.textMuted, fontSize: fontSize.xs, marginTop: 2 },
  txnAmount: { fontSize: fontSize.md, fontWeight: "700" },
});
