import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../lib/theme";

import HomeScreen from "../screens/HomeScreen";
import EventScreen from "../screens/EventScreen";
import PortfolioScreen from "../screens/PortfolioScreen";
import WalletScreen from "../screens/WalletScreen";
import AnalyticsScreen from "../screens/AnalyticsScreen";
import ProfileScreen from "../screens/ProfileScreen";

export type HomeStackParams = {
  EventList: undefined;
  Event: { eventId: string; sportKey: string; homeTeam: string; awayTeam: string; commenceTime?: string };
};

const HomeStack = createNativeStackNavigator<HomeStackParams>();
function HomeStackScreen() {
  return (
    <HomeStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: "600" },
      }}
    >
      <HomeStack.Screen
        name="EventList"
        component={HomeScreen}
        options={{ title: "PaperBet" }}
      />
      <HomeStack.Screen
        name="Event"
        component={EventScreen}
        options={({ route }) => ({
          title: `${route.params.homeTeam} vs ${route.params.awayTeam}`,
        })}
      />
    </HomeStack.Navigator>
  );
}

const Tab = createBottomTabNavigator();

export default function RootNavigator() {
  return (
    <NavigationContainer
      theme={{
        dark: true,
        colors: {
          primary: colors.primary,
          background: colors.bg,
          card: colors.tabBar,
          text: colors.text,
          border: colors.border,
          notification: colors.accent,
        },
        fonts: {
          regular: { fontFamily: "System", fontWeight: "400" },
          medium: { fontFamily: "System", fontWeight: "500" },
          bold: { fontFamily: "System", fontWeight: "700" },
          heavy: { fontFamily: "System", fontWeight: "900" },
        },
      }}
    >
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarIcon: ({ color, size }) => {
            const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
              Home: "home",
              Portfolio: "briefcase",
              Wallet: "wallet",
              Analytics: "stats-chart",
              Profile: "person",
            };
            return (
              <Ionicons name={icons[route.name] ?? "ellipse"} size={size} color={color} />
            );
          },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: {
            backgroundColor: colors.tabBar,
            borderTopColor: colors.border,
          },
        })}
      >
        <Tab.Screen name="Home" component={HomeStackScreen} />
        <Tab.Screen name="Portfolio" component={PortfolioScreen} />
        <Tab.Screen name="Wallet" component={WalletScreen} />
        <Tab.Screen name="Analytics" component={AnalyticsScreen} />
        <Tab.Screen name="Profile" component={ProfileScreen} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
