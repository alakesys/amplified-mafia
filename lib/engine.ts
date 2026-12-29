// The only place game state changes. Every function validates, then mutates, or throws GameError.
import { randomBytes, randomInt } from "node:crypto";
import { makeClue, makePrediction, pick } from "./clues.ts";
import { AVATARS, MAX_PLAYERS, MIN_PLAYERS, ROLE_INFO, SPECIAL_ROLES, checkRoles, countsFor, defaultSettings } from "./rules.ts";
import type { Action, Elimination, Game, Player, Role, Settings, Step } from "./types.ts";

export class GameError extends Error {}
const need: (ok: unknown, message: string) => asserts ok = (ok, message) => { if (!ok) throw new GameError(message); };

const id = () => randomBytes(8).toString("hex");
const secret = () => randomBytes(24).toString("base64url");
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_RE = /^[A-HJKMNP-Z2-9]{6}$/;
const roomCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

export const byId = (g: Game, pid: string | null | undefined) => g.players.find((p) => p.id === pid);
export const SKIP = "skip";
export const VOTE_SECONDS = 45;
export const nameOf = (g: Game, pid: string | null | undefined) => (pid === SKIP ? SKIP : byId(g, pid)?.name ?? "nobody");
export const living = (g: Game) => g.players.filter((p) => p.alive);
const alive = (g: Game, pid: unknown): Player => {
  const p = g.players.find((x) => x.id === pid);
  need(p?.alive, "That player is not in the game any more.");
  return p;
};
const log = (g: Game, text: string, toast?: string) => { g.log.push({ t: Date.now(), text, toast }); };

export const angelActive = (g: Game) => !!g.guardianId && !byId(g, g.guardianId)?.removed && living(g).length > 4;

export const SELF_SAVES = 2;
/** A Doctor may protect themselves only SELF_SAVES times per game; counted from past nights, so a restarted round gives it back. */
export const canDoctorSave = (g: Game, targetId: string) =>
  byId(g, targetId)?.role !== "doctor" || g.nightHistory.filter((n) => n.doctor === targetId).length < SELF_SAVES;

/** In small games the two protectors take turns: Doctor on nights 1, 3, 5…, Guardian Angel on nights 2, 4, 6… */
export const SMALL_GAME = 8;
const small = (g: Game) => g.players.length <= SMALL_GAME;
export const doctorTurn = (g: Game) => g.doctorSaves > 0 && !(small(g) && g.round % 2 === 0);
export const angelTurn = (g: Game) => angelActive(g) && !(small(g) && g.round % 2 === 1);

export function mafiaTargets(g: Game, actor: Player) {
  return living(g).filter((p) => p.id !== actor.id && (g.settings.friendlyFire || p.role !== "mafia"));
}

export function stepEligible(g: Game, step: Step): boolean {
  const has = (role: Role) => living(g).some((p) => p.role === role);
  if (step === "mafia") return has("mafia");
  if (step === "doctor") return has("doctor") && doctorTurn(g);
  if (step === "angel") return angelTurn(g);
  if (step === "detective") return has("detective") && g.round % g.settings.clueEvery === 0;
  return true;
}
const STEPS: Step[] = ["intro", "mafia", "doctor", "angel", "detective", "review"];

/** With the guide off the night is one "open" step where every eligible role acts at once. */
export const canAct = (g: Game, step: Step) => !!g.night && (g.night.step === step || (g.night.step === "open" && stepEligible(g, step)));

function issueClue(g: Game) {
  if (g.clues.some((c) => c.round === g.round)) return;
  const extra = g.bonusClues > 0 ? 1 : 0;
  for (let i = 0; i <= extra; i++) g.clues.push({ round: g.round, text: makeClue(g) });
  g.bonusClues -= extra;
  log(g, "Detective clue issued", "Detective clue issued");
}

// ---------- joining ----------

function cleanName(raw: unknown): string {
  need(typeof raw === "string", "Enter a display name.");
  // strip control and text-direction characters; emojis and symbols stay
  const name = raw.normalize("NFC").replace(/[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu, "").replace(/\s+/g, " ").trim();
  need(name, "Enter a display name.");
  need([...name].length <= 24, "Names can be up to 24 characters.");
  return name;
}

function addPlayer(g: Game, rawName: unknown, avatar: unknown, token: string): Player {
  const name = cleanName(rawName);
  need(!g.players.some((p) => p.name.toLowerCase() === name.toLowerCase()), "Someone in this room already has that name.");
  need(g.players.length < g.settings.maxPlayers, "This room is full.");
  const player: Player = { id: id(), name, avatar: AVATARS.includes(avatar as string) ? (avatar as string) : AVATARS[0], token, role: null, alive: true };
  g.players.push(player);
  log(g, `${name} joined`, `${name} joined`);
  return player;
}

function cleanSettings(raw: Partial<Settings> | undefined): Settings {
  const d = defaultSettings();
  const s = { ...d, ...raw };
  const int = (v: unknown, min: number, max: number, fallback: number) => (Number.isInteger(v) ? Math.min(max, Math.max(min, v as number)) : fallback);
  return {
    hostPlays: !!s.hostPlays, autoRoles: !!s.autoRoles, friendlyFire: !!s.friendlyFire, mafiaSeeEachOther: !!s.mafiaSeeEachOther,
    guardianAngel: !!s.guardianAngel, silencer: !!s.silencer, spectatorRoles: !!s.spectatorRoles, linkOnly: !!s.linkOnly, guided: !!s.guided,
    maxPlayers: int(s.maxPlayers, MIN_PLAYERS, MAX_PLAYERS, MAX_PLAYERS),
    clueEvery: int(s.clueEvery, 1, 5, 2),
    silencerChance: int(s.silencerChance, 0, 100, 50),
    difficulty: s.difficulty === "easy" || s.difficulty === "hard" ? s.difficulty : "normal",
    spectators: s.spectators === "live" ? "live" : "end",
    counts: Object.fromEntries(SPECIAL_ROLES.map((r) => [r, int(s.counts?.[r], 0, MAX_PLAYERS, d.counts[r])])) as Settings["counts"],
  };
}

export function createGame(rawSettings: Partial<Settings> | undefined, hostName?: unknown, avatar?: unknown): { game: Game; token: string } {
  const settings = cleanSettings(rawSettings);
  const token = secret();
  const game: Game = {
    code: roomCode(), inviteToken: secret(), version: 1, settings, hostToken: token, hostPlayerId: null, players: [],
    phase: "lobby", paused: false, round: 0, night: null, votes: {}, silencerId: null, silencerUsed: false, silencedId: null,
    doctorSaves: 0, guardianId: null, jesterWinnerId: null, winner: null, bonusClues: 0, clues: [], predictions: [],
    eliminations: [], voteHistory: [], nightHistory: [], log: [], snapshot: null,
  };
  log(game, "Game created");
  if (settings.hostPlays) game.hostPlayerId = addPlayer(game, hostName, avatar, token).id;
  return { game, token };
}

export function joinGame(g: Game, name: unknown, avatar: unknown, invite: unknown): string {
  need(g.phase === "lobby", "This game has already started.");
  need(!g.settings.linkOnly || invite === g.inviteToken, "This room only accepts the invitation link or QR code.");
  const token = secret();
  addPlayer(g, name, avatar, token);
  clearDeal(g);
  return token;
}

// ---------- roles ----------

function clearDeal(g: Game) {
  for (const p of g.players) p.role = null;
  g.silencerId = null;
}

const dealt = (g: Game) => g.players.length > 0 && g.players.every((p) => p.role);

function assignSilencer(g: Game) {
  const mafia = living(g).filter((p) => p.role === "mafia");
  if (mafia.some((p) => p.id === g.silencerId)) return;
  const gets = g.settings.silencer && mafia.length && (mafia.length > 1 || randomInt(100) < g.settings.silencerChance);
  g.silencerId = gets ? pick(mafia).id : null;
}

function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function deal(g: Game) {
  const counts = countsFor(g.settings, g.players.length);
  const { errors } = checkRoles(counts, g.players.length);
  need(!errors.length, errors.join(" "));
  const roles: Role[] = SPECIAL_ROLES.flatMap((r) => Array<Role>(counts[r]).fill(r));
  while (roles.length < g.players.length) roles.push("crew");
  shuffle(roles);
  g.players.forEach((p, i) => (p.role = roles[i]));
  g.silencerId = null;
  assignSilencer(g);
}

/** Moves one role type to different, randomly chosen players. Quantities stay the same. */
function reroll(g: Game, role: Role) {
  const holders = g.players.filter((p) => p.role === role);
  need(holders.length, "Nobody has that role.");
  const others = shuffle(g.players.filter((p) => p.role !== role));
  need(others.length, "There is nobody to swap with.");
  holders.forEach((h, i) => {
    const o = others[i];
    if (o) [h.role, o.role] = [o.role, h.role];
  });
  assignSilencer(g);
}

function reassign(g: Game, playerId: string, role: Role) {
  need(Object.hasOwn(ROLE_INFO, role), "Unknown role.");
  const player = byId(g, playerId);
  need(player?.role && player.role !== role, "Pick a different role.");
  const holders = g.players.filter((p) => p.role === role && p.alive === player.alive);
  if (holders.length) {
    const other = pick(holders);
    other.role = player.role;
    player.role = role;
  } else {
    need(g.phase === "lobby", "After the start, you can only swap with a role that another player has.");
    player.role = role;
    const counts = Object.fromEntries(SPECIAL_ROLES.map((r) => [r, g.players.filter((p) => p.role === r).length])) as Settings["counts"];
    const { errors } = checkRoles(counts, g.players.length);
    need(!errors.length, errors.join(" "));
    g.settings.autoRoles = false;
    g.settings.counts = counts;
  }
  assignSilencer(g);
}

// ---------- winning and eliminating ----------

/** Ends the game if a team has won, and reopens it if a correction removed the win. */
function settle(g: Game) {
  if (g.phase === "lobby" || g.winner === "none") return;
  const mafia = living(g).filter((p) => p.role === "mafia").length;
  const rest = living(g).length - mafia;
  // a Jester who is voted out wins at once, whatever the numbers say
  const winner = g.jesterWinnerId ? "jester" : mafia === 0 ? "crew" : mafia >= rest ? "mafia" : null;
  if (winner && !g.winner) {
    log(g, winner === "jester" ? "Jester wins" : winner === "crew" ? "Village wins" : "Mafia wins", "The game is over");
    g.winner = winner;
    g.phase = "ended";
    g.night = null;
    g.votes = {};
  } else if (!winner && g.winner) {
    g.winner = null;
    g.phase = "day";
    log(g, "Game reopened by a correction");
  }
}

function eliminate(g: Game, p: Player, cause: Elimination["cause"]) {
  p.alive = false;
  g.eliminations.push({ playerId: p.id, round: g.round, cause });
  log(g, `${p.name} eliminated (${cause})`);
  delete g.votes[p.id];
  for (const [voter, target] of Object.entries(g.votes)) if (target === p.id) delete g.votes[voter];
  if (cause === "vote" && p.role === "jester") {
    g.jesterWinnerId = p.id;
    log(g, `Jester victory: ${p.name}`);
  }
  if (g.settings.guardianAngel && !g.guardianId && !p.removed && (g.settings.friendlyFire || p.role !== "mafia")) {
    g.guardianId = p.id;
    log(g, `${p.name} became the Guardian Angel`);
  }
}

function revive(g: Game, p: Player) {
  p.alive = true;
  p.removed = false;
  g.eliminations = g.eliminations.filter((e) => e.playerId !== p.id);
  if (g.guardianId === p.id) g.guardianId = null;
  if (g.jesterWinnerId === p.id) g.jesterWinnerId = null;
  log(g, `${p.name} restored`);
}

// ---------- night ----------

function beginNight(g: Game) {
  need(g.phase === "day", "A night can only begin during the day.");
  const { log: _log, snapshot: _snapshot, ...state } = g;
  g.snapshot = JSON.stringify(state);
  g.round++;
  g.phase = "night";
  g.silencedId = null;
  g.night = { step: g.settings.guided === false ? "open" : "intro", mafiaPicks: {}, target: null, silencePick: null, doctorDone: false, doctorPick: null, angelDone: false, angelPick: null };
  const teller = living(g).find((p) => p.role === "fortune");
  const vision = teller && makePrediction(g, teller.id);
  if (vision) g.predictions.push({ round: g.round, text: vision });
  log(g, `Night ${g.round} began`);
  if (g.night.step === "open" && stepEligible(g, "detective")) issueClue(g);
}

/** Picks the final target at random from the valid submissions; never invents one. */
function decideTarget(g: Game) {
  const n = g.night!;
  const valid = Object.entries(n.mafiaPicks).filter(([m, t]) => byId(g, m)?.alive && byId(g, t)?.alive).map(([, t]) => t);
  n.target = valid.length ? pick(valid) : null;
  if (n.target) log(g, `Mafia target decided: ${nameOf(g, n.target)}`, "Mafia target is decided");
  else log(g, "No Mafia selection was submitted", "No Mafia selection was submitted");
}

function next(g: Game) {
  need(g.phase === "night" && g.night, "It is not night.");
  const n = g.night;
  need(n.step !== "review", "Confirm the results to finish the night.");
  if ((n.step === "mafia" || n.step === "open") && !n.target) decideTarget(g);
  if (n.step === "open") { n.step = "review"; return; }
  n.step = STEPS.slice(STEPS.indexOf(n.step) + 1).find((s) => stepEligible(g, s))!;
  if (n.step === "detective") issueClue(g);
}

function confirmNight(g: Game) {
  need(g.phase === "night" && g.night?.step === "review", "Finish the night sequence first.");
  const n = g.night;
  const target = byId(g, n.target)?.alive ? n.target : null;
  const protectedBy: ("doctor" | "angel")[] = [];
  if (n.doctorPick && g.doctorSaves > 0) {
    g.doctorSaves--;
    log(g, `Doctor save used on ${nameOf(g, n.doctorPick)} (${g.doctorSaves} left)`);
    if (n.doctorPick === target) protectedBy.push("doctor");
  }
  if (n.angelPick && angelActive(g) && n.angelPick === target) protectedBy.push("angel");
  if (n.silencePick && byId(g, n.silencePick)?.alive) {
    g.silencedId = n.silencePick;
    g.silencerUsed = true;
    log(g, `${nameOf(g, n.silencePick)} is silenced`);
  }
  g.nightHistory.push({ round: g.round, picks: n.mafiaPicks, target, doctor: n.doctorPick, angel: n.angelPick, protectedBy, silenced: n.silencePick });
  g.phase = "day";
  g.night = null;
  if (target && protectedBy.length) {
    g.bonusClues++;
    log(g, `Attack on ${nameOf(g, target)} stopped by ${protectedBy.join(" and ")}`, "The attack was intercepted");
  } else if (target) eliminate(g, byId(g, target)!, "mafia");
  settle(g);
}

// ---------- voting ----------

function closeVoting(g: Game) {
  const tally = new Map<string, number>();
  for (const t of Object.values(g.votes)) tally.set(t, (tally.get(t) ?? 0) + 1);
  const most = Math.max(0, ...tally.values());
  const top = [...tally].filter(([, c]) => c === most).map(([t]) => t);
  const out = top.length === 1 && top[0] !== SKIP ? byId(g, top[0])! : null;
  g.voteHistory.push({ round: g.round, votes: g.votes, outId: out?.id ?? null, tied: top.length > 1 });
  g.votes = {};
  g.phase = "day";
  log(g, out ? `Vote closed: ${out.name} voted out` : "Vote closed: nobody eliminated", "Voting closed");
  if (out) eliminate(g, out, "vote");
  settle(g);
}

const closeIfComplete = (g: Game) => { if (g.phase === "voting" && living(g).every((p) => g.votes[p.id])) closeVoting(g); };

/** Closes a vote whose time is up; missing votes do not count. There is no server clock, so the next request does it. */
export function expireVote(g: Game, now = Date.now()): boolean {
  if (g.phase !== "voting" || g.paused || !g.voteEndsAt || now < g.voteEndsAt) return false;
  closeVoting(g);
  return true;
}

function checkBallot(g: Game, voter: Player, targetId: unknown): string {
  if (targetId === SKIP) return SKIP;
  const target = alive(g, targetId);
  need(target.id !== voter.id, "You cannot vote for yourself.");
  return target.id;
}

function correctVote(g: Game, voterId: string, targetId: string | null) {
  const counted = g.phase !== "voting";
  if (counted) {
    const record = g.voteHistory.at(-1);
    need(record?.round === g.round && g.phase !== "night", "There is no vote from this round to correct.");
    if (record.outId) {
      need(g.eliminations.at(-1)?.playerId === record.outId, "Undo the later elimination first.");
      revive(g, byId(g, record.outId)!);
    }
    g.voteHistory.pop();
    g.votes = { ...record.votes };
    g.winner = null;
    g.phase = "voting";
  }
  const voter = alive(g, voterId);
  if (targetId) g.votes[voter.id] = checkBallot(g, voter, targetId);
  else delete g.votes[voter.id];
  log(g, `Host corrected ${voter.name}'s vote`);
  if (counted) closeVoting(g);
  else closeIfComplete(g);
}

// ---------- dispatcher ----------

const PLAYER_ACTIONS = new Set(["mafiaPick", "doctorPick", "angelPick", "vote"]);

export function act(g: Game, token: string, a: Action): void {
  const isHost = token === g.hostToken;
  const me = isHost ? byId(g, g.hostPlayerId) : g.players.find((p) => p.token === token);
  need(isHost || me, "Your session is not part of this room.");
  expireVote(g);

  if (PLAYER_ACTIONS.has(a.type)) {
    need(me, "The host is not playing.");
    need(!g.paused, "The game is paused.");
  } else need(isHost, "Only the host can do that.");

  const n = g.night;
  switch (a.type) {
    case "settings": {
      need(g.phase === "lobby", "Settings are locked once the game starts.");
      const next_ = cleanSettings(a.settings);
      need(next_.hostPlays === g.settings.hostPlays, "Host participation is chosen when the room is created.");
      need(next_.maxPlayers >= g.players.length, "More players than that have already joined.");
      g.settings = next_;
      clearDeal(g);
      log(g, "Settings changed");
      break;
    }
    case "deal":
      need(g.phase === "lobby", "Roles are locked once the game starts.");
      deal(g);
      log(g, "Roles dealt at random");
      break;
    case "reroll":
      need(g.phase === "lobby" && dealt(g), "Deal the roles first.");
      reroll(g, a.role);
      log(g, `Rerolled ${a.role}`);
      break;
    case "reassign": {
      need(dealt(g) && g.phase !== "ended", "Deal the roles first.");
      reassign(g, a.playerId, a.role);
      log(g, `${g.phase === "lobby" ? "" : "EMERGENCY: "}${nameOf(g, a.playerId)} reassigned to ${a.role}`);
      settle(g);
      break;
    }
    case "start":
      need(g.phase === "lobby", "The game has already started.");
      need(g.players.length >= MIN_PLAYERS, `At least ${MIN_PLAYERS} players are needed.`);
      if (!dealt(g)) deal(g);
      g.doctorSaves = g.players.length;
      g.phase = "day";
      log(g, "Game started");
      break;
    case "beginNight":
      need(!g.paused, "Resume the game first.");
      beginNight(g);
      break;
    case "next":
      need(!g.paused, "Resume the game first.");
      next(g);
      break;
    case "mafiaPick": {
      need(g.phase === "night" && n && canAct(g, "mafia"), "It is not the Mafia's turn.");
      need(me!.alive && me!.role === "mafia", "You cannot do that.");
      need(!Object.hasOwn(n.mafiaPicks, me!.id), "You already submitted.");
      need(mafiaTargets(g, me!).some((p) => p.id === a.targetId), "You cannot target that player.");
      if (a.silenceId) {
        need(me!.id === g.silencerId && !g.silencerUsed, "You cannot silence anyone.");
        need(alive(g, a.silenceId).id !== me!.id, "You cannot silence yourself.");
        n.silencePick = a.silenceId;
        log(g, `${me!.name} chose to silence ${nameOf(g, a.silenceId)}`, "The silence ability was used");
      }
      n.mafiaPicks[me!.id] = a.targetId;
      log(g, `${me!.name} selected ${nameOf(g, a.targetId)}`, "A Mafia member submitted");
      if (living(g).filter((p) => p.role === "mafia").every((p) => n.mafiaPicks[p.id])) decideTarget(g);
      break;
    }
    case "doctorPick": {
      need(g.phase === "night" && n && canAct(g, "doctor"), "It is not the Doctor's turn.");
      need(me!.alive && me!.role === "doctor" && g.doctorSaves > 0, "You cannot do that.");
      need(!n.doctorDone, "You already submitted.");
      n.doctorPick = a.targetId ? alive(g, a.targetId).id : null;
      need(!n.doctorPick || n.doctorPick !== me!.id || canDoctorSave(g, me!.id), `You already protected yourself ${SELF_SAVES} times.`);
      n.doctorDone = true;
      log(g, `Doctor chose ${n.doctorPick ? nameOf(g, n.doctorPick) : "not to save"}`, "The Doctor submitted");
      break;
    }
    case "angelPick": {
      need(g.phase === "night" && n && canAct(g, "angel"), "It is not the Guardian Angel's turn.");
      need(me!.id === g.guardianId && angelTurn(g), "You cannot do that.");
      need(!n.angelDone, "You already submitted.");
      n.angelPick = a.targetId ? alive(g, a.targetId).id : null;
      n.angelDone = true;
      log(g, `Guardian Angel chose ${n.angelPick ? nameOf(g, n.angelPick) : "nobody"}`, "The Guardian Angel submitted");
      break;
    }
    case "correctNight": {
      need(g.phase === "night" && n, "It is not night.");
      const pid = a.playerId ? alive(g, a.playerId).id : null;
      if (a.field === "target") n.target = pid;
      else if (a.field === "doctor") { need(!pid || doctorTurn(g), "The Doctor cannot act tonight."); need(!pid || canDoctorSave(g, pid), `The Doctor already protected themselves ${SELF_SAVES} times.`); n.doctorPick = pid; n.doctorDone = true; }
      else if (a.field === "angel") { need(!pid || angelTurn(g), "The Guardian Angel cannot act tonight."); n.angelPick = pid; n.angelDone = true; }
      else if (a.field === "silence") { need(!pid || (g.silencerId && !g.silencerUsed), "The silence ability is not available."); n.silencePick = pid; }
      else need(false, "Unknown correction.");
      log(g, `Host corrected the night ${a.field} to ${nameOf(g, pid)}`);
      break;
    }
    case "confirmNight":
      need(!g.paused, "Resume the game first.");
      confirmNight(g);
      break;
    case "startVoting":
      need(!g.paused, "Resume the game first.");
      need(g.phase === "day" && g.round > 0, "Voting happens during the day, after the first night.");
      need(g.voteHistory.at(-1)?.round !== g.round, "This round already had a vote.");
      g.phase = "voting";
      g.votes = {};
      g.voteEndsAt = Date.now() + VOTE_SECONDS * 1000;
      log(g, "Voting started", "Voting started");
      break;
    case "vote":
      need(g.phase === "voting", "Voting is not open.");
      need(me!.alive, "Eliminated players cannot vote.");
      need(!g.votes[me!.id], "You already voted.");
      g.votes[me!.id] = checkBallot(g, me!, a.targetId);
      log(g, `${me!.name} voted for ${nameOf(g, a.targetId)}`, `${me!.name} voted`);
      closeIfComplete(g);
      break;
    case "closeVoting":
      need(g.phase === "voting", "Voting is not open.");
      closeVoting(g);
      break;
    case "correctVote":
      correctVote(g, a.voterId, a.targetId);
      break;
    case "guide":
      g.settings.guided = !!a.on;
      if (n && n.step !== "review") {
        n.step = a.on ? "intro" : "open";
        if (!a.on && stepEligible(g, "detective")) issueClue(g);
      }
      log(g, `Night guide turned ${a.on ? "on" : "off"}`);
      break;
    case "pause":
      need(g.phase !== "lobby" && g.phase !== "ended", "There is no game to pause.");
      if (g.phase === "voting" && !!a.paused !== g.paused && g.voteEndsAt) {
        if (a.paused) g.voteLeft = g.voteEndsAt - Date.now();
        else g.voteEndsAt = Date.now() + g.voteLeft!;
      }
      g.paused = !!a.paused;
      log(g, g.paused ? "Game paused" : "Game resumed");
      break;
    case "eliminate": {
      need(g.phase !== "lobby" && g.phase !== "ended", "The game is not running.");
      const p = alive(g, a.playerId);
      log(g, `Host manually eliminated ${p.name}`);
      eliminate(g, p, "host");
      settle(g);
      closeIfComplete(g);
      break;
    }
    case "restore": {
      const p = byId(g, a.playerId);
      need(g.phase !== "lobby" && p && !p.alive, "That player cannot be restored.");
      revive(g, p);
      settle(g);
      break;
    }
    case "undoElimination": {
      const last = g.eliminations.at(-1);
      need(last, "There is no elimination to undo.");
      revive(g, byId(g, last.playerId)!);
      settle(g);
      break;
    }
    case "restartRound": {
      need(g.snapshot && g.phase !== "lobby", "There is no round to restart.");
      const before = JSON.parse(g.snapshot) as Game;
      Object.assign(g, before, { log: g.log, snapshot: g.snapshot, version: g.version, settings: g.settings });
      log(g, `Round ${g.round + 1} restarted`, "Round restarted");
      break;
    }
    case "remove": {
      const p = byId(g, a.playerId);
      need(p && p.id !== g.hostPlayerId, "That player cannot be removed.");
      if (g.phase === "lobby") {
        g.players = g.players.filter((x) => x !== p);
        clearDeal(g);
        log(g, `Host removed ${p.name}`);
      } else {
        need(g.phase !== "ended" && p.alive, "That player cannot be removed.");
        p.removed = true;
        log(g, `Host removed ${p.name}`);
        eliminate(g, p, "host");
        settle(g);
        closeIfComplete(g);
      }
      break;
    }
    case "endGame":
      need(g.phase !== "lobby" && g.phase !== "ended", "The game is not running.");
      g.winner = "none";
      g.phase = "ended";
      g.night = null;
      log(g, "Host ended the game", "The game is over");
      break;
    case "spectators":
      g.settings.spectators = a.mode === "live" ? "live" : "end";
      g.settings.spectatorRoles = !!a.roles;
      log(g, "Spectator permissions changed");
      break;
    default:
      need(false, "Unknown action.");
  }
}
