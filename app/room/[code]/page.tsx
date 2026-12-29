"use client";
import Link from "next/link";
import { use, useState } from "react";
import { Host } from "@/components/Host";
import { PlayerScreen } from "@/components/Player";
import { Results } from "@/components/Results";
import { useGame } from "@/lib/client";

export default function Room({ params }: { params: Promise<{ code: string }> }) {
  const code = use(params).code.toUpperCase();
  const { view, offline, gone, error, busy, send } = useGame(code);
  const [tab, setTab] = useState<"me" | "host">("host");

  if (gone) return (
    <div className="card">
      <p>{gone}</p>
      <Link className="btn btn-primary" href={`/join?code=${code}`}>Join room {code}</Link>
    </div>
  );
  if (!view) return <p className="muted" role="status">{offline ? "No connection. Retrying…" : "Loading the room…"}</p>;

  const both = view.isHost && view.me;
  const myTurn = !!(view.me?.action && !view.me.action.done) || !!(view.me?.ballot && !view.me.ballot.voted);
  return (
    <div className="space-y-4">
      {offline && <p className="card !py-2 text-accent-ink" role="status">Reconnecting… your seat is saved.</p>}
      {view.paused && <p className="card !py-2" role="status">The game is paused.</p>}
      {error && <p className="card !py-2 text-accent-ink" role="alert">{error}</p>}
      {both && !view.results && (
        <div className="grid grid-cols-2 gap-2">
          {(["host", "me"] as const).map((t) => (
            <button key={t} className={`btn ${tab === t ? "btn-primary" : ""}`} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t === "host" ? "Host controls" : myTurn ? "My screen (your turn)" : "My screen"}
            </button>
          ))}
        </div>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {view.results ? <Results view={view} />
          : view.isHost && (!view.me || tab === "host") ? <Host view={view} send={send} />
          : <PlayerScreen view={view} send={send} />}
        {/* the host can still undo or restore after a win */}
        {view.results && view.host && view.host.eliminations.length > 0 && view.results.winner !== "none" && (
          <button className="btn" onClick={() => send({ type: "undoElimination" }, "Undo the last elimination and reopen the game?")}>Undo last elimination</button>
        )}
      </fieldset>
    </div>
  );
}
