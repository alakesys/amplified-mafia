// Shared by the browser and the server: no secrets, no Node imports.
import type { Counts, Role, Settings } from "./types.ts";

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 20;
export const AVATARS = ["🦊", "🐺", "🦉", "🐍", "🦇", "🐈‍⬛", "🦅", "🐙", "🎩", "🗝️", "🕯️", "🌙", "🃏", "💎", "🥀", "👁️"];
export const SPECIAL_ROLES = ["mafia", "doctor", "detective", "jester", "fortune", "survivor"] as const;

export const ROLE_INFO: Record<Role, { name: string; goal: string }> = {
  mafia: { name: "Mafia", goal: "Eliminate the others. You win when the Mafia are at least half of the living players." },
  doctor: { name: "Doctor", goal: "Protect one player each night. You may protect yourself, but only 2 times a game. With 8 or fewer players, you act only on nights 1, 3, 5 and so on." },
  detective: { name: "Detective", goal: "Read the clues and help the village unmask the Mafia. Rule: never tell anyone you are the Detective, and never call out the names in your clue as Mafia." },
  jester: { name: "Jester", goal: "Get voted out in the daytime and you win: the game ends. Dying at night does not count." },
  fortune: { name: "Fortune Teller", goal: "Each night you learn one player who is not Mafia. Rule: never tell anyone you are the Fortune Teller, and never call out what your visions showed." },
  survivor: { name: "Survivor", goal: "Stay alive until the game ends. That is your own victory." },
  crew: { name: "Crewmate", goal: "Find and vote out every Mafia member." },
};

export function recommend(players: number): Counts {
  return {
    mafia: players >= 16 ? 4 : players >= 11 ? 3 : players >= 7 ? 2 : 1,
    doctor: 1,
    detective: 1,
    jester: players >= 6 ? 1 : 0,
    fortune: players >= 8 ? 1 : 0,
    survivor: players >= 10 ? 1 : 0,
  };
}

export function defaultSettings(): Settings {
  return {
    hostPlays: false, maxPlayers: MAX_PLAYERS, autoRoles: true, counts: recommend(8),
    friendlyFire: false, mafiaSeeEachOther: false, clueEvery: 2, difficulty: "normal",
    guardianAngel: true, silencer: true, silencerChance: 50, spectators: "end", spectatorRoles: false, linkOnly: false, guided: true,
  };
}

/** Teammates are hidden from targets when friendly fire is off, so they must be shown then. */
export const mafiaSee = (s: Settings) => !s.friendlyFire || s.mafiaSeeEachOther;

export const countsFor = (s: Settings, players: number) => (s.autoRoles ? recommend(players) : s.counts);

export function checkRoles(counts: Counts, players: number): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const special = SPECIAL_ROLES.reduce((sum, r) => sum + counts[r], 0);
  if (players < MIN_PLAYERS) errors.push(`At least ${MIN_PLAYERS} players are needed.`);
  if (SPECIAL_ROLES.some((r) => !Number.isInteger(counts[r]) || counts[r] < 0)) errors.push("Role counts must be whole numbers, 0 or more.");
  if (counts.mafia < 1) errors.push("There must be at least 1 Mafia.");
  if (special > players) errors.push(`${special} special roles are set but there are only ${players} players.`);
  if (players >= MIN_PLAYERS && counts.mafia * 2 >= players) errors.push("The Mafia would win at once. Use fewer Mafia.");
  if (!errors.length) {
    const best = recommend(players).mafia;
    if (counts.mafia > best) warnings.push(`Hard for the village: ${best} Mafia is recommended.`);
    if (counts.mafia < best) warnings.push(`Easy for the village: ${best} Mafia is recommended.`);
    if (!counts.doctor && !counts.detective) warnings.push("No Doctor or Detective: the village has no help.");
    if (SPECIAL_ROLES.some((r) => r !== "mafia" && counts[r] > 1)) warnings.push("More than one of a special role is unusual.");
  }
  return { errors, warnings };
}
