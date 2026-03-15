import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { HomeStackParams } from "../navigation/RootNavigator";
import { api, ApiError } from "../lib/api";
import { cacheGet, cacheSet } from "../lib/cache";
import { useApp } from "../context/AppContext";
import { colors, spacing, fontSize } from "../lib/theme";
import DemoBanner from "../components/DemoBanner";
import { generateDemoEvents } from "../lib/demoEvents";

const EVENTS_CLIENT_TTL = 24 * 60 * 60 * 1000; // 24 hr — reuse until manual refresh
import AdBanner from "../components/AdBanner";

const SPORTS = [
  { key: "basketball_nba", label: "NBA" },
  { key: "icehockey_nhl", label: "NHL" },
  { key: "basketball_ncaab", label: "NCAAB" },
  { key: "mma_mixed_martial_arts", label: "UFC" },
] as const;

type EventItem = {
  eventId: string;
  sportKey: string;
  commenceTime: string;
  homeTeam: string;
  awayTeam: string;
  completed: boolean;
};

export default function HomeScreen() {
  const nav =
    useNavigation<NativeStackNavigationProp<HomeStackParams, "EventList">>();
  const { demoMode, setDemoMode } = useApp();
  const [sport, setSport] = useState(SPORTS[0].key);
  const [allEvents, setAllEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [quotaError, setQuotaError] = useState(false);
  const [dateOffset, setDateOffset] = useState(0);

  const selectedDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + dateOffset);
    return d;
  }, [dateOffset]);

  const load = useCallback(async (bypassCache = false) => {
    const cacheKey = `events:${sport}`;
    if (!bypassCache) {
      const cached = cacheGet<{ events: EventItem[] }>(cacheKey);
      if (cached) {
        setAllEvents(cached.events);
        setLoading(false);
        // Background check: detect demo mode without blocking UI
        api<{ events: EventItem[]; stale?: boolean }>("events", {
          params: { sportKey: sport },
        })
          .then((res) => {
            setAllEvents(res.events);
            cacheSet(cacheKey, res, EVENTS_CLIENT_TTL);
            if (res.stale) {
              setDemoMode(true);
            } else {
              setDemoMode(false);
            }
          })
          .catch((err) => {
            if (err instanceof ApiError && err.code === "QUOTA_EXCEEDED") {
              setDemoMode(true);
            }
          });
        return;
      }
    }
    setLoading(true);
    setQuotaError(false);
    try {
      const res = await api<{ events: EventItem[]; stale?: boolean }>("events", {
        params: { sportKey: sport },
      });
      setAllEvents(res.events);
      cacheSet(cacheKey, res, EVENTS_CLIENT_TTL);
      if (res.stale) {
        setDemoMode(true);
      } else {
        setDemoMode(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "QUOTA_EXCEEDED") {
        setDemoMode(true);
      }
      setQuotaError(true);
      console.warn("Events load:", err);
    } finally {
      setLoading(false);
    }
  }, [sport, setDemoMode]);

  useEffect(() => {
    load();
  }, [load]);

  const eventsWithDemo = useMemo(() => {
    if (!demoMode) return allEvents;
    const fake = generateDemoEvents(sport, allEvents);
    return [...allEvents, ...fake];
  }, [allEvents, demoMode, sport]);

  // Filter events by LOCAL date
  const filteredEvents = useMemo(() => {
    const targetLocal = localDateStr(selectedDate);
    return eventsWithDemo.filter((e) => {
      const eventLocal = localDateStr(new Date(e.commenceTime));
      return eventLocal === targetLocal;
    });
  }, [eventsWithDemo, selectedDate]);

  const dateLabel =
    dateOffset === 0
      ? "Today"
      : dateOffset === 1
        ? "Tomorrow"
        : dateOffset === -1
          ? "Yesterday"
          : selectedDate.toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
            });

  return (
    <View style={s.container}>
      {/* Sport chips */}
      <View style={s.chips}>
        {SPORTS.map((sp) => (
          <TouchableOpacity
            key={sp.key}
            style={[s.chip, sport === sp.key && s.chipActive]}
            onPress={() => setSport(sp.key)}
          >
            <Text
              style={[s.chipText, sport === sp.key && s.chipTextActive]}
            >
              {sp.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Date picker */}
      <View style={s.datePicker}>
        <TouchableOpacity onPress={() => setDateOffset((d) => d - 1)}>
          <Text style={s.dateArrow}>‹</Text>
        </TouchableOpacity>
        <Text style={s.dateText}>{dateLabel}</Text>
        <TouchableOpacity onPress={() => setDateOffset((d) => d + 1)}>
          <Text style={s.dateArrow}>›</Text>
        </TouchableOpacity>
      </View>

      {demoMode && <DemoBanner />}

      {loading ? (
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={s.loader}
        />
      ) : quotaError && allEvents.length === 0 ? (
        <View style={s.pauseWrap}>
          <Text style={s.pauseIcon}>||</Text>
          <Text style={s.pauseHeading}>Events are paused</Text>
          <Text style={s.pauseBody}>
            Live odds data is temporarily unavailable.{"\n"}
            It should return to normal soon.{"\n"}
            You can still view your bets and wallet{"\n"}
            in the other tabs.
          </Text>
          <TouchableOpacity style={s.pauseBtn} onPress={() => load(true)}>
            <Text style={s.pauseBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : filteredEvents.length === 0 ? (
        <Text style={s.empty}>No upcoming events for this date.</Text>
      ) : (
        <FlatList
          data={filteredEvents}
          keyExtractor={(e) => e.eventId}
          contentContainerStyle={{ paddingBottom: spacing.xl }}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={s.card}
              onPress={() =>
                nav.navigate("Event", {
                  eventId: item.eventId,
                  sportKey: item.sportKey,
                  homeTeam: item.homeTeam,
                  awayTeam: item.awayTeam,
                  commenceTime: item.commenceTime,
                })
              }
            >
              <Text style={s.time}>{formatDateTime(item.commenceTime)}</Text>
              <View style={s.teams}>
                <Text style={s.team}>{item.awayTeam}</Text>
                <Text style={s.vs}>@</Text>
                <Text style={s.team}>{item.homeTeam}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
      <AdBanner />
    </View>
  );
}

/** Returns YYYY-MM-DD in the device's LOCAL timezone. */
function localDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  chips: {
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { color: colors.textMuted, fontSize: fontSize.sm, fontWeight: "600" },
  chipTextActive: { color: "#fff" },
  datePicker: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm,
    gap: spacing.lg,
  },
  dateArrow: { color: colors.primary, fontSize: 28, fontWeight: "700" },
  dateText: { color: colors.text, fontSize: fontSize.md, fontWeight: "600" },
  loader: { marginTop: 60 },
  empty: {
    color: colors.textMuted,
    textAlign: "center",
    marginTop: 60,
    fontSize: fontSize.md,
  },
  card: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  time: { color: colors.textMuted, fontSize: fontSize.xs, marginBottom: 6 },
  teams: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  team: { color: colors.text, fontSize: fontSize.md, fontWeight: "600", flex: 1 },
  vs: { color: colors.textMuted, fontSize: fontSize.sm },
  pauseWrap: {
    alignItems: "center",
    marginTop: 60,
    paddingHorizontal: spacing.lg,
  },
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
