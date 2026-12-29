"use client";
import { Copy } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import type { Send } from "@/lib/client";
import { MIN_PLAYERS, ROLE_INFO, checkRoles } from "@/lib/rules.ts";
import type { Role, Step } from "@/lib/types.ts";
import type { View } from "@/lib/view.ts";
import { RoleCounts, SettingsForm } from "./SettingsForm";
import { Card, Countdown, Person, Reveal, RoleList } from "./ui";

type HostData = NonNullable<View["host"]>;
type Props = { view: View; host: HostData; send: Send };
const ROLES = Object.keys(ROLE_INFO) as Role[];

function Share({ view }: { view: View }) {
  const [link, setLink] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [canCopy, setCanCopy] = useState(false);
  useEffect(() => setCanCopy(!!(navigator.share || navigator.clipboard)), []);
  useEffect(() => {
    (async () => {
      let origin = location.origin;
      // "localhost" only works on this computer, so give phones the Wi-Fi address
      if (["localhost", "127.0.0.1"].includes(location.hostname)) {
        const { lan } = await fetch("/api/game").then((r) => r.json()).catch(() => ({}));
        if (lan) origin = `${location.protocol}//${lan}:${location.port}`;
      }
      const url = `${origin}/join?code=${view.code}&t=${view.inviteToken}`;
      setLink(url);
      setQr(await QRCode.toDataURL(url, { margin: 2, width: 480 }));
    })();
  }, [view.code, view.inviteToken]);
  const copy = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Amplified Mafia", url: link });
      else { await navigator.clipboard.writeText(link); setCopied(true); }
    } catch { /* cancelled, or blocked on plain http: the link stays visible to copy by hand */ }
  };
  return (
    <Card title="Invite players">
      <p className="text-center font-mono text-4xl font-semibold tracking-[0.3em]">{view.code}</p>
      {qr && <img src={qr} alt={`QR code to join room ${view.code}`} className="mx-auto w-56 rounded-lg" />}
      <p className="muted select-all break-all text-center">{link}</p>
      {canCopy ? <button type="button" className="btn w-full" onClick={copy}><Copy size={16} /> {copied ? "Copied" : "Share or copy link"}</button>
        : <p className="muted text-center">Click or tap the link to select it, then copy it.</p>}
    </Card>
  );
}

function Roster({ view, host, send }: Props) {
  const dealt = host.roster.length > 0 && host.roster.every((p) => p.role);
  const lobby = view.phase === "lobby";
  return (
    <ul>
      {host.roster.map((p) => (
        <Person key={p.id} p={p} note={[p.silencer && "Silencer", p.guardian && "Angel"].filter(Boolean).join(" · ")}>
          {dealt ? (
            <select className="input !w-40" aria-label={`Role of ${p.name}`} value={p.role!}
              onChange={(e) => send({ type: "reassign", playerId: p.id, role: e.target.value as Role },
                `${lobby ? "" : "EMERGENCY CHANGE. "}Make ${p.name} the ${ROLE_INFO[e.target.value as Role].name}? Another player may swap roles.`)}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_INFO[r].name}</option>)}
            </select>
          ) : <span className="muted">No role yet</span>}
        </Person>
      ))}
    </ul>
  );
}

function Lobby({ view, host, send }: Props) {
  const [draft, setDraft] = useState(host.settings);
  const saved = JSON.stringify(host.settings);
  useEffect(() => setDraft(JSON.parse(saved)), [saved]);
  const n = host.roster.length;
  const check = checkRoles(host.counts, n);
  const dealt = n > 0 && host.roster.every((p) => p.role);

  return (
    <>
      <Share view={view} />
      <Card title={`Players (${n} of ${view.maxPlayers})`}>
        <p className="muted">{view.players.filter((p) => p.status === "connected").length} connected</p>
        <ul>
          {view.players.map((p) => (
            <Person key={p.id} p={p} note={p.status}>
              {p.id !== view.me?.id && <button className="btn btn-sm" onClick={() => send({ type: "remove", playerId: p.id }, `Remove ${p.name} from the room?`)}>Remove</button>}
            </Person>
          ))}
        </ul>
        {!n && <p className="muted">Nobody has joined yet.</p>}
      </Card>
      <Card>
        <RoleCounts value={host.settings} players={n} onChange={(settings) => send({ type: "settings", settings }, dealt ? "Changing roles clears the dealt roles. Continue?" : undefined)} />
        <button className="btn w-full" disabled={check.errors.length > 0} onClick={() => send({ type: "deal" }, dealt ? "Reroll every role?" : undefined)}>
          {dealt ? "Reroll all roles" : "Deal roles randomly"}
        </button>
        {dealt && (
          <Reveal label="See who has which role">
            <Roster view={view} host={host} send={send} />
            <div className="flex flex-wrap gap-2">
              {ROLES.filter((r) => host.roster.some((p) => p.role === r)).map((r) => (
                <button key={r} className="btn btn-sm" onClick={() => send({ type: "reroll", role: r }, `Give the ${ROLE_INFO[r].name} role to different players?`)}>Reroll {ROLE_INFO[r].name}</button>
              ))}
            </div>
          </Reveal>
        )}
      </Card>
      <Card title="Game settings">
        <Reveal label="Change settings">
          <SettingsForm value={draft} onChange={setDraft} players={n} hideRoles />
          <button className="btn w-full" disabled={JSON.stringify(draft) === saved} onClick={() => send({ type: "settings", settings: draft }, dealt ? "Saving clears the dealt roles. Save?" : undefined)}>Save settings</button>
        </Reveal>
      </Card>
      <button className="btn btn-primary w-full" disabled={n < MIN_PLAYERS || check.errors.length > 0} onClick={() => send({ type: "start" }, `Start the game with ${n} players?`)}>
        {n < MIN_PLAYERS ? `Waiting for ${MIN_PLAYERS - n} more` : "Start Game"}
      </button>
    </>
  );
}

const SCRIPT: Record<Exclude<Step, "review" | "open">, { open: string; close?: string; who: string }> = {
  intro: { open: "Everyone, close your eyes.", who: "" },
  mafia: { open: "Mafia, open your eyes.", close: "Mafia, close your eyes.", who: "Mafia" },
  doctor: { open: "Doctor, open your eyes.", close: "Doctor, close your eyes.", who: "Doctor" },
  angel: { open: "Guardian Angel, open your eyes.", close: "Guardian Angel, close your eyes.", who: "Guardian Angel" },
  detective: { open: "Detective, open your eyes and read your clue.", close: "Detective, close your eyes.", who: "Detective" },
};

/** The button that moves the game on. It pulses when it is the host's turn to tap, so a new host does not miss it. */
function NextButton({ ready = true, hint, onClick, children }: { ready?: boolean; hint: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <button className={`btn btn-primary w-full ${ready ? "nudge" : ""}`} onClick={onClick}>{children}</button>
      <p className="muted text-center">{hint}</p>
    </div>
  );
}

function NightGuide({ view, host, send }: Props) {
  const n = host.night!;
  const alive = host.roster.filter((p) => p.alive);
  const name = (id: string | null) => host.roster.find((p) => p.id === id)?.name ?? "nobody";
  const correct = (field: "target" | "doctor" | "angel" | "silence", label: string, value: string | null) => (
    <label className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <select className="input !w-44" value={value ?? ""} onChange={(e) => send({ type: "correctNight", field, playerId: e.target.value || null }, `Correct the ${field} choice to ${name(e.target.value)}?`)}>
        <option value="">Nobody</option>
        {alive.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  );

  if (n.step === "review") {
    const stopped = n.target && (n.target === n.doctorPick || (host.angelTurn && n.target === n.angelPick));
    return (
      <Card title={`Night ${view.round}: check the results`}>
        <Reveal label="Show the night actions">
          {correct("target", "Mafia target", n.target)}
          {host.doctorTurn && correct("doctor", `Doctor protected (${host.doctorSaves} saves)`, n.doctorPick)}
          {host.angelTurn && correct("angel", "Angel protected", n.angelPick)}
          {(n.silencePick || host.roster.some((p) => p.silencer)) && !host.silencerUsed && correct("silence", "Silenced", n.silencePick)}
          <p>Detective: {n.clue.length ? n.clue.join(" / ") : "no clue tonight."}</p>
          <p>Saves left after tonight: <strong>{host.doctorSaves - (n.doctorPick ? 1 : 0)}</strong></p>
          <p className="font-semibold">Outcome: {!n.target ? "No attack." : stopped ? "Attack intercepted." : `${name(n.target)} will be eliminated.`}</p>
        </Reveal>
        <NextButton hint="Host: tap to announce the night. The game waits for you." onClick={() => send({ type: "confirmNight" }, "Confirm the night results?")}>CONFIRM RESULTS</NextButton>
      </Card>
    );
  }

  if (n.step === "open") {
    const waiting = [
      n.mafiaExpected > 0 && { who: "Mafia", done: n.picks.length >= n.mafiaExpected, text: `${n.picks.length} of ${n.mafiaExpected} submitted` },
      host.doctorTurn && alive.some((p) => p.role === "doctor") && { who: "Doctor", done: n.doctorDone, text: n.doctorDone ? "submitted" : "pending" },
      host.angelTurn && { who: "Guardian Angel", done: n.angelDone, text: n.angelDone ? "submitted" : "pending" },
    ].filter((x) => !!x);
    return (
      <Card title={`Night ${view.round}`}>
        <p className="muted">Everyone with a night power can choose now.</p>
        {waiting.map((w) => <p key={w.who} role="status" className={w.done ? "text-accent-ink" : "muted"}>{w.who}: {w.text}</p>)}
        <NextButton ready={waiting.every((w) => w.done)} hint={waiting.every((w) => w.done) ? "Host: everyone has chosen. Tap to go on." : "It pulses when everyone has chosen."}
          onClick={() => send({ type: "next" }, waiting.every((w) => w.done) ? undefined : "Not everyone has chosen. Check the results anyway?")}>Check results</NextButton>
        <Reveal label="Show choices">
          {n.picks.map((p, i) => <p key={i}>{p.from} chose {p.to}</p>)}
          {n.doctorDone && <p>Doctor chose {name(n.doctorPick)}</p>}
          {n.angelDone && <p>Angel chose {name(n.angelPick)}</p>}
          {n.clue.map((c) => <p key={c}>Clue: {c}</p>)}
        </Reveal>
      </Card>
    );
  }

  const s = SCRIPT[n.step];
  const done = { intro: true, mafia: !!n.target, doctor: n.doctorDone, angel: n.angelDone, detective: true }[n.step];
  return (
    <Card title={`Night ${view.round}`}>
      <p className="muted">Say out loud:</p>
      <p className="text-2xl font-semibold">“{s.open}”</p>
      {n.step !== "intro" && n.step !== "detective" && (
        <p role="status" className={done ? "text-accent-ink" : "muted"}>
          {s.who}: {done ? "submitted" : n.step === "mafia" ? `pending (${n.picks.length} of ${n.mafiaExpected})` : "pending"}
        </p>
      )}
      {n.step === "detective" && <p className="text-accent-ink" role="status">Clue issued.</p>}
      {s.close && <p className="muted">Then say: “{s.close}”</p>}
      <NextButton ready={done} hint={done ? "Host: say the lines, then tap. The game waits for you." : `It pulses when the ${s.who} has chosen.`}
        onClick={() => send({ type: "next" }, done ? undefined : `${s.who} has not finished. Move on anyway?`)}>
        {n.step === "intro" ? "Continue" : "Done, next"}
      </NextButton>
      {n.step !== "intro" && (
        <Reveal label="Show choices">
          {n.step === "mafia" && (n.picks.length ? n.picks.map((p, i) => <p key={i}>{p.from} chose {p.to}</p>) : <p className="muted">No selections yet.</p>)}
          {n.target && <p>Final Mafia target: <strong>{name(n.target)}</strong></p>}
          {n.doctorDone && <p>Doctor chose {name(n.doctorPick)}</p>}
          {n.angelDone && <p>Angel chose {name(n.angelPick)}</p>}
          {n.clue.map((c) => <p key={c}>Clue: {c}</p>)}
        </Reveal>
      )}
    </Card>
  );
}

function Running({ view, host, send }: Props) {
  const voted = view.round > 0 && host.votes.at(-1)?.round === view.round;
  const lastVote = host.votes.at(-1);
  const name = (id: string) => host.roster.find((p) => p.id === id)?.name ?? "?";
  const guided = host.settings.guided !== false;

  // tell the host when something is submitted, without naming anyone secret
  const [toast, setToast] = useState("");
  const seen = useRef(host.log.length);
  useEffect(() => {
    const fresh = host.log.slice(seen.current).filter((l) => l.toast).at(-1);
    seen.current = host.log.length;
    if (fresh) { setToast(fresh.toast!); navigator.vibrate?.(80); }
  }, [host.log.length]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(""), 4000); return () => clearTimeout(t); } }, [toast]);

  return (
    <>
      {toast && <p role="status" className="fade fixed inset-x-4 bottom-4 z-10 mx-auto max-w-sm rounded-lg border border-accent bg-panel p-3 text-center">{toast}</p>}

      {view.phase === "night" && <NightGuide view={view} host={host} send={send} />}

      {view.phase === "day" && (
        <Card title={view.round === 0 ? "Roles are out" : `Day ${view.round}`}>
          {view.round === 0 && <p>Give everyone a moment to read their role.</p>}
          {view.news.night && !voted && <>{guided && <p className="muted">Say out loud:</p>}<p className="text-xl">{guided && "“Everyone, open your eyes. "}{view.news.night.out ? `${view.news.night.out} was eliminated.` : "Nobody was eliminated."}{view.news.silenced && ` ${view.news.silenced} may not talk today.`}{guided && "”"}</p></>}
          {view.news.vote && <p className="text-xl">{view.news.vote.out ? `${view.news.vote.out} was voted out.` : view.news.vote.tied ? "“The vote was tied. Nobody is eliminated.”" : "Nobody was voted out."}</p>}
          {view.round > 0 && !voted && <NextButton hint="Host: tap when the talking is done." onClick={() => send({ type: "startVoting" })}>START VOTING</NextButton>}
          {view.round === 0 || voted
            ? <NextButton hint="Host: tap when everyone is ready. The game waits for you." onClick={() => send({ type: "beginNight" })}>Begin Night {view.round + 1}</NextButton>
            : <button className="btn w-full" onClick={() => send({ type: "beginNight" }, "Begin the night without a vote?")}>Begin Night {view.round + 1}</button>}
        </Card>
      )}

      {view.phase === "voting" && (
        <Card title="Voting is open">
          {view.voteLeft !== null && <Countdown left={view.voteLeft} paused={view.paused} />}
          <p className="text-2xl font-semibold" role="status">{view.voteProgress!.done} of {view.voteProgress!.total} voted</p>
          <button className="btn w-full" onClick={() => send({ type: "closeVoting" }, "Close voting now? Missing votes will not count.")}>Close voting now</button>
        </Card>
      )}

      {(view.phase === "voting" || (view.phase === "day" && voted)) && (
        <Card title="Vote details">
          <Reveal label={view.phase === "voting" ? "See or correct votes" : "See the count or correct a vote"}>
            {host.roster.filter((p) => p.alive || (view.phase === "day" && p.name === view.news.vote?.out)).map((voter) => {
              const current = view.phase === "voting" ? host.ballots.find((b) => b.from === voter.id)?.to : lastVote?.ballots.find((b) => b.fromId === voter.id)?.to;
              const currentId = view.phase === "voting" || current === "skip" ? current : host.roster.find((p) => p.name === current)?.id;
              return (
                <label key={voter.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 break-words">{voter.name}</span>
                  <select className="input !w-44" value={currentId ?? ""} onChange={(e) => send({ type: "correctVote", voterId: voter.id, targetId: e.target.value || null },
                    `Change ${voter.name}'s vote to ${e.target.value === "skip" ? "skip" : e.target.value ? name(e.target.value) : "no vote"}? The result is counted again.`)}>
                    <option value="">No vote</option>
                    <option value="skip">Skip</option>
                    {host.roster.filter((p) => p.id !== voter.id && (p.alive || p.name === view.news.vote?.out)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              );
            })}
          </Reveal>
        </Card>
      )}

      <Card title="Controls">
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" onClick={() => send({ type: "pause", paused: !view.paused })}>{view.paused ? "Resume game" : "Pause game"}</button>
          <button className="btn" disabled={!host.canRestart} onClick={() => send({ type: "restartRound" }, "Restart this round? Everything since the last night began is undone.")}>Restart round</button>
          <button className="btn" disabled={!host.eliminations.length} onClick={() => send({ type: "undoElimination" }, `Undo the elimination of ${host.eliminations.at(-1)?.name}?`)}>Undo elimination</button>
          <button className="btn" onClick={() => send({ type: "endGame" }, "End the game now for everyone?")}>End game</button>
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <span>Night guide<span className="muted block">Off: all night roles choose at once.</span></span>
          <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={guided} onChange={(e) => send({ type: "guide", on: e.target.checked })} />
        </label>
        <label className="flex items-center justify-between gap-3">
          <span>Spectators</span>
          <select className="input !w-52" value={`${host.settings.spectators}:${host.settings.spectatorRoles}`}
            onChange={(e) => { const [mode, roles] = e.target.value.split(":"); send({ type: "spectators", mode: mode as "end" | "live", roles: roles === "true" }, "Change what eliminated players can see?"); }}>
            <option value="end:false">Reveal at the end</option>
            <option value="live:false">Live night activity</option>
            <option value="end:true">See all roles</option>
            <option value="live:true">Live activity and roles</option>
          </select>
        </label>
      </Card>

      <Card title="Players">
        <ul>
          {host.roster.map((p) => (
            <Person key={p.id} p={p} note={p.status}>
              {p.alive ? (
                <>
                  <button className="btn btn-sm" onClick={() => send({ type: "eliminate", playerId: p.id }, `Manually eliminate ${p.name}?`)}>Eliminate</button>
                  {p.status === "disconnected" && p.id !== view.me?.id && <button className="btn btn-sm" onClick={() => send({ type: "remove", playerId: p.id }, `Remove ${p.name} from the game?`)}>Remove</button>}
                </>
              ) : <button className="btn btn-sm" onClick={() => send({ type: "restore", playerId: p.id }, `Restore ${p.name} to the game?`)}>Restore</button>}
            </Person>
          ))}
        </ul>
      </Card>

      <Card title="Secrets">
        <Reveal label="Show roles and history">
          <p>Doctor saves left: <strong>{host.doctorSaves}</strong> · Guardian Angel: <strong>{host.roster.find((p) => p.guardian)?.name ?? "none yet"}</strong> · Silencer: <strong>{host.roster.find((p) => p.silencer)?.name ?? "nobody"}</strong>{host.silencerUsed && " (used)"}</p>
          <Roster view={view} host={host} send={send} />
          {host.clues.map((c, i) => <p key={i}>Clue, night {c.round}: {c.text}</p>)}
          {host.predictions.map((c, i) => <p key={i}>Vision, night {c.round}: {c.text}</p>)}
          {host.nights.map((n, i) => <p key={i}>Night {n.round}: Mafia {n.target ?? "nobody"}, Doctor {n.doctor ?? "nobody"}{n.angel && `, Angel ${n.angel}`}{n.protectedBy.length > 0 && ", stopped"}</p>)}
          {host.votes.map((v, i) => <p key={i}>Day {v.round}: {v.out ?? (v.tied ? "tie" : "no votes")} ({v.ballots.map((b) => `${b.from} → ${b.to}`).join(", ")})</p>)}
          {host.eliminations.map((e, i) => <p key={i}>Out: {e.name} ({e.cause}, round {e.round})</p>)}
        </Reveal>
        <Reveal label="Show activity log">
          <ul className="muted max-h-72 overflow-y-auto">
            {[...host.log].reverse().map((l, i) => <li key={i}>{new Date(l.t).toLocaleTimeString()} · {l.text}</li>)}
          </ul>
        </Reveal>
      </Card>
    </>
  );
}

export function Host({ view, send }: { view: View; send: Send }) {
  const host = view.host!;
  return (
    <>
      {view.phase === "lobby" ? <Lobby view={view} host={host} send={send} /> : <Running view={view} host={host} send={send} />}
      <Card title="Role guide">
        <Reveal label="What each role does"><RoleList /></Reveal>
      </Card>
    </>
  );
}
