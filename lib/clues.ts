// Clues are plain and true. A clue never names fewer than 3 players around a living Mafia member.
import { randomInt } from "node:crypto";
import type { Game, Player } from "./types.ts";

export const pick = <T>(list: T[]): T => list[randomInt(list.length)];

/** A group with a Mafia member in it: 3 names (5 on hard). Easy promises exactly one. */
function suspectClue(g: Game): string | null {
  const suspects = g.players.filter((p) => p.alive && p.role !== "detective");
  const { difficulty } = g.settings;
  const size = difficulty === "hard" ? 5 : 3;
  const mafia = suspects.filter((p) => p.role === "mafia");
  if (suspects.length <= size || !mafia.length) return null; // naming everybody would say nothing
  const group: Player[] = [pick(mafia)];
  const rest = suspects.filter((p) => p !== group[0] && (difficulty !== "easy" || p.role !== "mafia"));
  while (group.length < size && rest.length) group.push(...rest.splice(randomInt(rest.length), 1));
  if (group.length < size) return null;
  const names = group.map((p) => p.name).sort();
  return `${difficulty === "easy" ? "Exactly" : "At least"} one of these is Mafia: ${names.slice(0, -1).join(", ")} or ${names.at(-1)}.`;
}

export function makeClue(g: Game): string {
  // one group of names per night, so a bonus clue cannot be used to single someone out at once
  if (!g.clues.some((c) => c.round === g.round)) {
    const clue = suspectClue(g);
    if (clue) return clue;
  }

  const facts: string[] = [];
  const role = (id: string) => g.players.find((p) => p.id === id)?.role;
  const name = (id: string) => g.players.find((p) => p.id === id)?.name ?? "someone";

  const vote = g.voteHistory.at(-1);
  if (vote?.outId) {
    const ballots = Object.entries(vote.votes);
    const pushers = ballots.filter(([, t]) => t === vote.outId);
    const others = ballots.filter(([, t]) => t !== vote.outId);
    if (pushers.length >= 3 && pushers.some(([v]) => role(v) === "mafia"))
      facts.push(`At least one Mafia voted to remove ${name(vote.outId)}.`);
    if (others.length >= 3 && others.some(([v]) => role(v) === "mafia"))
      facts.push(`At least one Mafia did not vote for ${name(vote.outId)} at the last vote.`);
  }

  const night = g.nightHistory.at(-1);
  if (night) {
    if (night.protectedBy.length) facts.push(`On night ${night.round}, the Mafia attacked someone and they were saved.`);
    if (new Set(Object.values(night.picks)).size > 1) facts.push(`On night ${night.round}, the Mafia did not all choose the same person.`);
  }

  const used = new Set(g.clues.map((c) => c.text));
  const fresh = facts.filter((t) => !used.has(t));
  if (fresh.length) return pick(fresh);
  const left = g.players.filter((p) => p.alive && p.role === "mafia").length;
  return `There ${left === 1 ? "is 1 Mafia" : `are ${left} Mafia`} still in the game.`;
}

/** One living player who is not Mafia, never the same one twice. Null once all are cleared. */
export function makePrediction(g: Game, selfId: string): string | null {
  const seen = new Set(g.predictions.map((p) => p.text));
  const visions = g.players
    .filter((p) => p.alive && p.id !== selfId && p.role !== "mafia")
    .map((p) => `${p.name} is not Mafia.`)
    .filter((t) => !seen.has(t));
  return visions.length ? pick(visions) : null;
}
