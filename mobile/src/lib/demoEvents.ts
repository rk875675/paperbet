type EventItem = {
  eventId: string;
  sportKey: string;
  commenceTime: string;
  homeTeam: string;
  awayTeam: string;
  completed: boolean;
};

const NBA_TEAMS = [
  "Atlanta Hawks", "Boston Celtics", "Brooklyn Nets", "Charlotte Hornets",
  "Chicago Bulls", "Cleveland Cavaliers", "Dallas Mavericks", "Denver Nuggets",
  "Detroit Pistons", "Golden State Warriors", "Houston Rockets", "Indiana Pacers",
  "LA Clippers", "Los Angeles Lakers", "Memphis Grizzlies", "Miami Heat",
  "Milwaukee Bucks", "Minnesota Timberwolves", "New Orleans Pelicans", "New York Knicks",
  "Oklahoma City Thunder", "Orlando Magic", "Philadelphia 76ers", "Phoenix Suns",
  "Portland Trail Blazers", "Sacramento Kings", "San Antonio Spurs", "Toronto Raptors",
  "Utah Jazz", "Washington Wizards",
];

const NHL_TEAMS = [
  "Boston Bruins", "Buffalo Sabres", "Carolina Hurricanes", "Chicago Blackhawks",
  "Colorado Avalanche", "Dallas Stars", "Detroit Red Wings", "Edmonton Oilers",
  "Florida Panthers", "Los Angeles Kings", "Minnesota Wild", "Montreal Canadiens",
  "Nashville Predators", "New Jersey Devils", "New York Rangers", "Pittsburgh Penguins",
  "Seattle Kraken", "Tampa Bay Lightning", "Toronto Maple Leafs", "Vancouver Canucks",
  "Vegas Golden Knights", "Washington Capitals", "Winnipeg Jets", "Calgary Flames",
];

const NCAAB_TEAMS = [
  "Duke", "North Carolina", "Kansas", "Kentucky", "Gonzaga", "UCLA",
  "UConn", "Villanova", "Michigan State", "Arizona", "Purdue", "Houston",
  "Baylor", "Tennessee", "Auburn", "Alabama", "Creighton", "Marquette",
  "Iowa State", "Indiana",
];

const UFC_FIGHTERS = [
  "Jon Jones", "Islam Makhachev", "Alex Pereira", "Leon Edwards",
  "Sean O'Malley", "Dricus Du Plessis", "Ilia Topuria", "Max Holloway",
  "Tom Aspinall", "Charles Oliveira", "Dustin Poirier", "Alexander Volkanovski",
  "Jamahal Hill", "Justin Gaethje", "Ciryl Gane", "Jiri Prochazka",
];

const SPORT_CONFIG: Record<string, { teams: string[]; perDay: number; daysFilter?: (d: Date) => boolean }> = {
  basketball_nba:        { teams: NBA_TEAMS,     perDay: 5 },
  icehockey_nhl:         { teams: NHL_TEAMS,     perDay: 4 },
  basketball_ncaab:      { teams: NCAAB_TEAMS,   perDay: 4 },
  mma_mixed_martial_arts: { teams: UFC_FIGHTERS, perDay: 5, daysFilter: (d) => d.getDay() === 6 },
};

const GAME_HOURS_UTC = [19, 20, 21, 22, 23];

function hash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h) + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

function seededShuffle(arr: string[], seed: number): string[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = (seed * (i + 1) + 7919) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function generateDemoEvents(
  sportKey: string,
  existingEvents: EventItem[],
): EventItem[] {
  const config = SPORT_CONFIG[sportKey];
  if (!config) return [];

  const realDates = new Set(
    existingEvents.map((e) => {
      const d = new Date(e.commenceTime);
      return dateKey(d);
    }),
  );

  const today = new Date();
  const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);

  const fakeEvents: EventItem[] = [];
  const cursor = new Date(today);
  cursor.setDate(cursor.getDate() + 1);
  cursor.setHours(0, 0, 0, 0);

  while (cursor <= endOfMonth) {
    const dk = dateKey(cursor);
    if (realDates.has(dk) || (config.daysFilter && !config.daysFilter(cursor))) {
      cursor.setDate(cursor.getDate() + 1);
      continue;
    }

    const daySeed = hash(`${sportKey}:${dk}`);
    const shuffled = seededShuffle(config.teams, daySeed);

    for (let i = 0; i < config.perDay && i * 2 + 1 < shuffled.length; i++) {
      const hour = GAME_HOURS_UTC[i % GAME_HOURS_UTC.length];
      const gameTime = new Date(
        Date.UTC(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), hour, 0, 0),
      );

      fakeEvents.push({
        eventId: `demo_${sportKey}_${dk}_${i}`,
        sportKey,
        commenceTime: gameTime.toISOString(),
        homeTeam: shuffled[i * 2],
        awayTeam: shuffled[i * 2 + 1],
        completed: false,
      });
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return fakeEvents;
}
