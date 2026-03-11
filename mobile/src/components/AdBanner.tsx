import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { colors, fontSize, spacing } from "../lib/theme";

/**
 * Placeholder banner ad — swap for react-native-google-mobile-ads
 * BannerAd component when AdMob is configured.
 */
export default function AdBanner() {
  return (
    <View style={s.container}>
      <Text style={s.text}>Ad Space</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    height: 50,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  text: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
});
