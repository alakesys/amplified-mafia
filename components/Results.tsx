"use client";
import Link from "next/link";
import { useEffect } from "react";
import { ROLE_INFO } from "@/lib/rules.ts";
import type { View } from "@/lib/view.ts";
import { Card, Credit, DEATH_BUZZ, Person } from "./ui";

const CAUSE = { mafia: "by the Mafia", vote: "voted out", host: "by the host" };

export function Results({ view }: { view: View }) {
  const r = view.results!;
  const last = r.eliminations.at(-1);
  // the death that ends a game shows this screen, not the death screen, so it buzzes here
  useEffect(() => { if (r.winner !== "none") navigator.vibrate?.(DEATH_BUZZ); }, []);
  return (
    <>
      <div className="card rise py-10 text-center">
        <p className="muted">Game over</p>
        <h1 className="text-5xl font-bold tracking-tight text-balance text-accent-ink">{r.winner === "crew" ? "The village wins" : r.winner === "mafia" ? "The Mafia win" : r.winner === "jester" ? "The Jester wins" : "The host ended the game"}</h1>
        {last && r.winner !== "none" && r.winner !== "jester" && <p className="mt-2 text-lg">{last.name} was the last one out, {CAUSE[last.cause]}.</p>}
        {r.jester && <p>{r.jester} was the Jester.</p>}
        {r.winner !== "none" && r.survivors.length > 0 && <p>{r.survivors.join(", ")} also wins as the Survivor.</p>}
      </div>
      <Card title="Roles">
        <ul>{r.roles.map((p) => <Person key={p.id} p={p} note={[p.role ? ROLE_INFO[p.role].name : "No role", p.guardian && "Guardian Angel"].filter(Boolean).join(" · ")} />)}</ul>
      </Card>
      <Card title="Numbers">
        <p>{r.stats.players} players · {r.stats.rounds} night(s) · {r.stats.saves} Doctor save(s) used · {r.stats.intercepted} attack(s) stopped</p>
      </Card>
      <Card title="Eliminations">
        {r.eliminations.length ? r.eliminations.map((e, i) => <p key={i}>{e.name} <span className="muted">{CAUSE[e.cause]}, round {e.round}</span></p>) : <p className="muted">None.</p>}
      </Card>
      <Card title="Votes">
        {r.votes.length ? r.votes.map((v, i) => (
          <div key={i}>
            <p className="font-medium">Day {v.round}: {v.out ? `${v.out} voted out` : v.tied ? "tie" : "no votes"}</p>
            <p className="muted">{v.ballots.map((b) => `${b.from} → ${b.to}`).join(" · ")}</p>
          </div>
        )) : <p className="muted">No votes were held.</p>}
      </Card>
      <Card title="Nights">
        {r.nights.map((n, i) => (
          <p key={i}>
            <span className="font-medium">Night {n.round}: </span>
            Mafia chose {n.target ?? "nobody"}; Doctor saved {n.doctor ?? "nobody"}{n.angel && `; Angel protected ${n.angel}`}{n.silenced && `; ${n.silenced} silenced`}
            {n.protectedBy.length > 0 && `. Attack stopped by ${n.protectedBy.join(" and ")}`}.
          </p>
        ))}
      </Card>
      <Link className="btn btn-primary w-full" href="/create">New game</Link>
      <Credit />
    </>
  );
}
