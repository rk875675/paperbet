import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { colors, spacing, fontSize } from "../lib/theme";

export default function DemoBanner({ message }: { message?: string }) {
  return (
    <View style={s.banner}>
      <Text style={s.text}>
        {message ??
          "Demo mode — events and odds are simulated. Real data coming back soon!"}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  banner: {
    backgroundColor: "#332b00",
    borderWidth: 1,
    borderColor: colors.push,
    borderRadius: 8,
    marginHorizontal: spacing.md,
    marginVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: {
    color: colors.push,
    fontSize: fontSize.xs,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 18,
  },
});
