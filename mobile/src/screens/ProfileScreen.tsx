import React, { useState } from "react";
import {
  View,
  Text,
  Switch,
  StyleSheet,
  TouchableOpacity,
  Alert,
} from "react-native";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { colors, spacing, fontSize } from "../lib/theme";

export default function ProfileScreen() {
  const { wallet, setWallet, userId } = useApp();
  const [toggling, setToggling] = useState(false);

  const isYolo = wallet?.mode === "yolo";

  async function toggleMode() {
    if (!wallet) return;
    const newMode = isYolo ? "ranked" : "yolo";
    setToggling(true);
    try {
      const res = await api<{ wallet: typeof wallet }>("setMode", {
        method: "POST",
        body: { mode: newMode },
      });
      setWallet(res.wallet);
    } catch (err: any) {
      Alert.alert("Error", err.message ?? "Failed to change mode.");
    } finally {
      setToggling(false);
    }
  }

  return (
    <View style={s.container}>
      <Text style={s.header}>Profile</Text>

      {/* Mode toggle */}
      <View style={s.card}>
        <View style={s.row}>
          <View>
            <Text style={s.label}>Mode</Text>
            <Text style={s.sublabel}>
              {isYolo
                ? "Yolo — balance can go negative"
                : "Ranked — balance cannot go negative"}
            </Text>
          </View>
          <View style={s.toggleWrap}>
            <Text style={s.toggleLabel}>{isYolo ? "YOLO" : "RANKED"}</Text>
            <Switch
              value={isYolo}
              onValueChange={toggleMode}
              disabled={toggling}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor="#fff"
            />
          </View>
        </View>
      </View>

      {/* User info */}
      <View style={s.card}>
        <Text style={s.label}>User ID</Text>
        <Text style={s.value} numberOfLines={1}>
          {userId ?? "—"}
        </Text>
      </View>

      {/* Premium placeholder */}
      <TouchableOpacity
        style={s.premiumCard}
        onPress={() =>
          Alert.alert("Coming Soon", "Premium features coming in a future update.")
        }
      >
        <Text style={s.premiumTitle}>PaperBet Premium</Text>
        <Text style={s.premiumSub}>
          Remove ads, unlock themes, and more.
        </Text>
      </TouchableOpacity>

      <Text style={s.version}>PaperBet v1.0.0</Text>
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
  card: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: "600",
    marginBottom: 2,
  },
  sublabel: { color: colors.textMuted, fontSize: fontSize.xs, maxWidth: 200 },
  value: { color: colors.textMuted, fontSize: fontSize.xs, marginTop: 4 },
  toggleWrap: { alignItems: "center" },
  toggleLabel: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: "700",
    marginBottom: 4,
  },
  premiumCard: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: "center",
  },
  premiumTitle: {
    color: colors.accent,
    fontSize: fontSize.lg,
    fontWeight: "700",
    marginBottom: 4,
  },
  premiumSub: { color: colors.textMuted, fontSize: fontSize.sm },
  version: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    textAlign: "center",
    marginTop: spacing.xl,
  },
});
