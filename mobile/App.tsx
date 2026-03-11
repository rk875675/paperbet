import React from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View, Text, StyleSheet } from "react-native";
import { AppProvider, useApp } from "./src/context/AppContext";
import RootNavigator from "./src/navigation/RootNavigator";
import { colors } from "./src/lib/theme";

function Main() {
  const { ready } = useApp();

  if (!ready) {
    return (
      <View style={s.splash}>
        <Text style={s.logo}>PaperBet</Text>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return <RootNavigator />;
}

export default function App() {
  return (
    <AppProvider>
      <StatusBar style="light" />
      <Main />
    </AppProvider>
  );
}

const s = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    color: colors.primary,
    fontSize: 36,
    fontWeight: "800",
    marginBottom: 24,
    letterSpacing: 2,
  },
});
