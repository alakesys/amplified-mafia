// Builds what ONE person may see. Built field by field: never spread the Game or a Player into a view.
import { angelActive, angelTurn, doctorTurn, byId, canAct, living, mafiaTargets, nameOf, canDoctorSave } from "./engine.ts";
import { countsFor, mafiaSee } from "./rules.ts";
import type { Game, Player } from "./types.ts";

export type Status = "connected" | "reconnecting" | "disconnected";
export const statusOf = (seen: number | undefined, now: number): Status =>
  seen && now - seen < 12_000 ? "connected" : seen && now - seen < 40_000 ? "reconnecting" : "disconnected";

const brief = (p: Player) => ({ id: p.id, name: p.name, avatar: p.avatar });

function nightLines(g: Game, round: number, target: string | null, doctor: string | null, angel: string | null, stopped: string[]) {
  return [
    `Night ${round}: Mafia targeted ${nameOf(g, target)}`,
    `Night ${round}: Doctor protected ${nameOf(g, doctor)}`,
    ...(angel ? [`Night ${round}: Guardian Angel protected ${nameOf(g, angel)}`] : []),
    ...(stopped.length ? [`Night ${round}: the attack was stopped`] : []),
  ];
}

function history(g: Game) {
  return {
    eliminations: g.eliminations.map((e) => ({ name: nameOf(g, e.playerId), round: e.round, cause: e.cause })),
    votes: g.voteHistory.map((v) => ({
      round: v.round, tied: v.tied, out: v.outId ? nameOf(g, v.outId) : null,
      ballots: Object.entries(v.votes).map(([from, to]) => ({ fromId: from, from: nameOf(g, from), to: nameOf(g, to) })),
    })),
    nights: g.nightHistory.map((n) => ({
      round: n.round, target: n.target && nameOf(g, n.target), doctor: n.doctor && nameOf(g, n.doctor),
      angel: n.angel && nameOf(g, n.angel), protectedBy: n.protectedBy, silenced: n.silenced && nameOf(g, n.silenced),
    })),
  };
}

function privateView(g: Game, me: Player) {
  const n = g.night;
  const mafia = me.role === "mafia";
  const turn = !n || g.paused ? null
    : mafia && me.alive && canAct(g, "mafia") ? "mafia"
    : me.role === "doctor" && me.alive && doctorTurn(g) && canAct(g, "doctor") ? "doctor"
    : me.id === g.guardianId && angelTurn(g) && canAct(g, "angel") ? "angel" : null;
  let action = null;
  if (turn === "mafia") {
    const canSilence = me.id === g.silencerId && !g.silencerUsed;
    action = {
      type: "mafiaPick" as const, done: !!n!.mafiaPicks[me.id], picked: n!.mafiaPicks[me.id] ?? null,
      targets: mafiaTargets(g, me).map(brief),
      silenceTargets: canSilence ? living(g).filter((p) => p.id !== me.id).map(brief) : null,
    };
  } else if (turn === "doctor") {
    action = { type: "doctorPick" as const, done: n!.doctorDone, picked: n!.doctorPick, targets: living(g).filter((p) => p !== me || canDoctorSave(g, p.id)).map(brief), silenceTargets: null };
  } else if (turn === "angel") {
    action = { type: "angelPick" as const, done: n!.angelDone, picked: n!.angelPick, targets: living(g).map(brief), silenceTargets: null };
  }
  return {
    ...brief(me),
    alive: me.alive,
    role: g.phase === "lobby" ? null : me.role,
    mates: g.phase !== "lobby" && mafia && mafiaSee(g.settings) ? g.players.filter((p) => p.role === "mafia" && p !== me).map((p) => ({ name: p.name, alive: p.alive })) : null,
    silencer: g.phase !== "lobby" && me.id === g.silencerId ? (g.silencerUsed ? ("used" as const) : ("ready" as const)) : null,
    silenced: me.id === g.silencedId,
    savesLeft: me.role === "doctor" && g.phase !== "lobby" ? g.doctorSaves : null,
    clues: me.role === "detective" ? g.clues : null,
    predictions: me.role === "fortune" ? g.predictions : null,
    angel: me.id === g.guardianId ? { active: angelActive(g) } : null,
    jesterWon: me.id === g.jesterWinnerId,
    action,
    ballot: g.phase === "voting" && me.alive ? { targets: living(g).filter((p) => p !== me).map(brief), voted: g.votes[me.id] ? nameOf(g, g.votes[me.id]) : null } : null,
  };
}

/** Eliminated players only. A working Guardian Angel gets nothing extra, or they could cheat with it. */
function spectatorView(g: Game, me: Player) {
  if (me.alive || (me.id === g.guardianId && angelActive(g))) return null;
  const s = g.settings;
  const feed = s.spectators === "live" ? [
    ...g.nightHistory.flatMap((r) => nightLines(g, r.round, r.target, r.doctor, r.angel, r.protectedBy)),
    ...(g.night ? [
      ...(g.night.target ? [`Night ${g.round}: Mafia targeted ${nameOf(g, g.night.target)}`] : []),
      ...(g.night.doctorDone ? [`Night ${g.round}: Doctor protected ${nameOf(g, g.night.doctorPick)}`] : []),
    ] : []),
  ] : null;
  return { feed, roles: s.spectatorRoles ? g.players.map((p) => ({ ...brief(p), role: p.role })) : null };
}

export function viewFor(g: Game, token: string, seen: Record<string, number>, now = Date.now()) {
  const isHost = token === g.hostToken;
  const me = isHost ? byId(g, g.hostPlayerId) : g.players.find((p) => p.token === token);
  if (!isHost && !me) return null;
  const ended = g.phase === "ended";
  const night = g.nightHistory.at(-1);
  const vote = g.voteHistory.at(-1);
  const lastNightDeath = g.eliminations.find((e) => e.round === g.round && e.cause === "mafia");

  return {
    code: g.code, version: g.version, phase: g.phase, paused: g.paused, round: g.round, isHost,
    inviteToken: g.inviteToken, // everyone in the room may invite friends
    maxPlayers: g.settings.maxPlayers,
    players: g.players.map((p) => ({ ...brief(p), alive: p.alive, status: statusOf(seen[p.id], now) })),
    step: g.night?.step ?? null,
    news: {
      night: night?.round === g.round && g.phase !== "night" ? { out: lastNightDeath ? nameOf(g, lastNightDeath.playerId) : null } : null,
      silenced: g.silencedId && g.phase !== "night" ? nameOf(g, g.silencedId) : null,
      vote: vote?.round === g.round && g.phase !== "night" ? { out: vote.outId ? nameOf(g, vote.outId) : null, tied: vote.tied } : null,
    },
    eliminated: g.eliminations.map((e) => ({ name: nameOf(g, e.playerId), round: e.round })),
    voteLeft: g.phase === "voting" && g.voteEndsAt ? Math.max(0, g.paused ? g.voteLeft! : g.voteEndsAt - now) : null,
    voteProgress: g.phase === "voting" ? { done: Object.keys(g.votes).length, total: living(g).length } : null,
    me: me ? privateView(g, me) : null,
    spectator: me && !ended ? spectatorView(g, me) : null,
    results: ended ? {
      winner: g.winner,
      jester: g.jesterWinnerId ? nameOf(g, g.jesterWinnerId) : null,
      survivors: g.players.filter((p) => p.role === "survivor" && p.alive).map((p) => p.name),
      roles: g.players.map((p) => ({ ...brief(p), role: p.role, alive: p.alive, guardian: p.id === g.guardianId })),
      stats: {
        rounds: g.round, players: g.players.length, saves: g.nightHistory.filter((n) => n.doctor).length,
        intercepted: g.nightHistory.filter((n) => n.protectedBy.length).length,
      },
      ...history(g),
    } : null,
    host: isHost ? {
      settings: g.settings,
      counts: countsFor(g.settings, g.players.length),
      roster: g.players.map((p) => ({
        ...brief(p), role: p.role, alive: p.alive, status: statusOf(seen[p.id], now),
        silencer: p.id === g.silencerId, guardian: p.id === g.guardianId,
      })),
      night: g.night && {
        ...g.night,
        picks: Object.entries(g.night.mafiaPicks).map(([m, t]) => ({ from: nameOf(g, m), to: nameOf(g, t) })),
        mafiaExpected: living(g).filter((p) => p.role === "mafia").length,
        clue: g.clues.filter((c) => c.round === g.round).map((c) => c.text),
      },
      ballots: Object.entries(g.votes).map(([from, to]) => ({ from, to })),
      doctorSaves: g.doctorSaves,
      doctorTurn: doctorTurn(g),
      angelTurn: angelTurn(g),
      angelActive: angelActive(g),
      silencerUsed: g.silencerUsed,
      canRestart: !!g.snapshot,
      clues: g.clues,
      predictions: g.predictions,
      log: g.log.slice(-150),
      ...history(g),
    } : null,
  };
}

export type View = NonNullable<ReturnType<typeof viewFor>>;
