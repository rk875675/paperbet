import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
} from "react-native";
import { useApp } from "../context/AppContext";
import { colors, spacing, fontSize } from "../lib/theme";

export default function ProfileScreen() {
  const { userId } = useApp();

  return (
    <View style={s.container}>
      <Text style={s.header}>Profile</Text>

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
  label: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: "600",
    marginBottom: 2,
  },
  value: { color: colors.textMuted, fontSize: fontSize.xs, marginTop: 4 },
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
