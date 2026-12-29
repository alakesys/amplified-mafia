export type Role = "mafia" | "doctor" | "detective" | "jester" | "fortune" | "survivor" | "crew";
export type Step = "intro" | "mafia" | "doctor" | "angel" | "detective" | "review" | "open";
export type Phase = "lobby" | "night" | "day" | "voting" | "ended";

export type Counts = Record<Exclude<Role, "crew">, number>;

export interface Settings {
  hostPlays: boolean;
  maxPlayers: number;
  autoRoles: boolean; // follow the recommended counts as players join
  counts: Counts;
  friendlyFire: boolean;
  mafiaSeeEachOther: boolean; // only a choice when friendly fire is on
  clueEvery: number;
  difficulty: "easy" | "normal" | "hard";
  guardianAngel: boolean;
  silencer: boolean;
  silencerChance: number; // percent, when there is one Mafia
  spectators: "end" | "live";
  spectatorRoles: boolean;
  linkOnly: boolean;
  guided: boolean; // off: no narration steps, every night role chooses at once
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  token: string;
  role: Role | null;
  alive: boolean;
  removed?: boolean;
}

export interface Night {
  step: Step;
  mafiaPicks: Record<string, string>;
  target: string | null;
  silencePick: string | null;
  doctorDone: boolean;
  doctorPick: string | null;
  angelDone: boolean;
  angelPick: string | null;
}

export interface Elimination { playerId: string; round: number; cause: "mafia" | "vote" | "host" }
export interface VoteRecord { round: number; votes: Record<string, string>; outId: string | null; tied: boolean }
export interface NightRecord {
  round: number; picks: Record<string, string>; target: string | null; doctor: string | null; angel: string | null;
  protectedBy: ("doctor" | "angel")[]; silenced: string | null;
}
export interface Note { round: number; text: string }
export interface LogEntry { t: number; text: string; toast?: string }

export interface Game {
  code: string;
  inviteToken: string;
  version: number;
  settings: Settings;
  hostToken: string;
  hostPlayerId: string | null;
  players: Player[];
  phase: Phase;
  paused: boolean;
  round: number;
  night: Night | null;
  votes: Record<string, string>;
  silencerId: string | null;
  silencerUsed: boolean;
  silencedId: string | null;
  doctorSaves: number;
  guardianId: string | null;
  jesterWinnerId: string | null;
  winner: "crew" | "mafia" | "jester" | "none" | null;
  bonusClues: number;
  clues: Note[];
  predictions: Note[];
  eliminations: Elimination[];
  voteHistory: VoteRecord[];
  voteEndsAt?: number; // while voting is open
  voteLeft?: number; // ms left, while paused
  nightHistory: NightRecord[];
  log: LogEntry[];
  snapshot: string | null; // state at the start of the round, for "restart round"
}

export type Action =
  | { type: "settings"; settings: Settings }
  | { type: "deal" }
  | { type: "reroll"; role: Role }
  | { type: "reassign"; playerId: string; role: Role }
  | { type: "start" }
  | { type: "beginNight" }
  | { type: "next" }
  | { type: "mafiaPick"; targetId: string; silenceId?: string | null }
  | { type: "doctorPick"; targetId: string | null }
  | { type: "angelPick"; targetId: string | null }
  | { type: "correctNight"; field: "target" | "doctor" | "angel" | "silence"; playerId: string | null }
  | { type: "confirmNight" }
  | { type: "startVoting" }
  | { type: "vote"; targetId: string }
  | { type: "closeVoting" }
  | { type: "correctVote"; voterId: string; targetId: string | null }
  | { type: "guide"; on: boolean }
  | { type: "pause"; paused: boolean }
  | { type: "eliminate"; playerId: string }
  | { type: "restore"; playerId: string }
  | { type: "undoElimination" }
  | { type: "restartRound" }
  | { type: "remove"; playerId: string }
  | { type: "endGame" }
  | { type: "spectators"; mode: "end" | "live"; roles: boolean };
