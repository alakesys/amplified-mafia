"use client";
import { useEffect, useState } from "react";
import type { Send } from "@/lib/client";
import { ROLE_INFO } from "@/lib/rules.ts";
import type { View } from "@/lib/view.ts";
import { Card, Countdown, HowTo, Moment, Person, Reveal } from "./ui";

type Choice = { id: string; name: string; avatar: string };

function Targets({ list, value, onChange, label }: { list: Choice[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2 sm:grid-cols-2">
      {list.map((p) => (
        <button type="button" role="radio" aria-checked={value === p.id} key={p.id} onClick={() => onChange(p.id)}
          className={`btn !justify-start ${value === p.id ? "!border-accent bg-accent/20" : ""}`}>
          <span aria-hidden>{p.avatar}</span><span className="min-w-0 break-words text-left">{p.name}</span>
        </button>
      ))}
    </div>
  );
}

type Action = NonNullable<NonNullable<View["me"]>["action"]>;

/**
 * `blend` is the night where everyone's eyes are open (night guide off): every living phone shows the same card,
 * so a glance does not give a role away. A player with no power gets a list that sends nothing (`action` null).
 */
function NightAction({ action, others, blend, send }: { action: Action | null; others: Choice[]; blend: boolean; send: Send }) {
  const [target, setTarget] = useState("");
  const [silence, setSilence] = useState("");
  const [sent, setSent] = useState(false);
  const title = blend || !action ? "Your night choice" : { mafiaPick: "Choose who to eliminate", doctorPick: "Choose who to save", angelPick: "Choose who to protect" }[action.type];
  if (action ? action.done : sent) return <Card title="Submitted"><p className="muted">Your choice is locked in.{!blend && " Close your eyes."}</p></Card>;
  const submit = () => {
    if (!action) return setSent(true);
    send(action.type === "mafiaPick" ? { type: action.type, targetId: target, silenceId: silence || null } : { type: action.type, targetId: target });
  };
  const extras = (
    <>
      {action?.silenceTargets && (
        <label className="block space-y-1">
          <span className="muted">Silencer (once per game): this player cannot talk tomorrow.</span>
          <select className="input" value={silence} onChange={(e) => setSilence(e.target.value)}>
            <option value="">Do not use it tonight</option>
            {action.silenceTargets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {action && action.type !== "mafiaPick" && <button className="btn w-full" onClick={() => send({ type: action.type, targetId: null })}>Skip tonight</button>}
    </>
  );
  return (
    <Card title={title}>
      {blend && <p className="muted">Your pick does what your role does. With no night power, it does nothing.</p>}
      <Targets list={action ? action.targets : others} value={target} onChange={setTarget} label={title} />
      {blend ? <Reveal label="More options">{extras}{(!action || (action.type === "mafiaPick" && !action.silenceTargets)) && <p className="muted">Nothing extra tonight.</p>}</Reveal> : extras}
      <button className="btn btn-primary w-full" disabled={!target} onClick={submit}>Submit</button>
    </Card>
  );
}

function Ballot({ ballot, send }: { ballot: NonNullable<NonNullable<View["me"]>["ballot"]>; send: Send }) {
  const [target, setTarget] = useState("");
  if (ballot.voted) return <Card title="Vote received"><p className="muted">{ballot.voted === "skip" ? "You skipped this vote." : `You voted for ${ballot.voted}.`} Waiting for the others.</p></Card>;
  return (
    <Card title="Vote: who goes?">
      <Targets list={ballot.targets} value={target} onChange={setTarget} label="Vote" />
      <button className="btn btn-primary w-full" disabled={!target} onClick={() => send({ type: "vote", targetId: target })}>Cast my vote</button>
      <button className="btn w-full" onClick={() => send({ type: "vote", targetId: "skip" })}>Skip vote</button>
    </Card>
  );
}

function RoleCard({ me }: { me: NonNullable<View["me"]> }) {
  const info = me.role ? ROLE_INFO[me.role] : null;
  if (!info) return null;
  const notes = (title: string, list: { round: number; text: string }[]) => (
    <div className="space-y-2">
      <h3 className="font-medium">{title}</h3>
      {list.length ? [...list].reverse().map((c, i) => <p key={i} className="rounded-lg border border-line p-3">{c.text}<span className="muted block">Night {c.round}</span></p>)
        : <p className="muted">Nothing yet.</p>}
    </div>
  );
  return (
    <Card>
      <Reveal label="Show my secret screen">
        <p className="rise text-center text-5xl font-bold tracking-tight text-accent-ink">{info.name}</p>
        <p>{info.goal}</p>
        {me.mates && me.mates.length > 0 && <p>Your fellow Mafia: <strong>{me.mates.map((m) => m.name + (m.alive ? "" : " (out)")).join(", ")}</strong></p>}
        {me.silencer && <p className="muted">You have the Silencer ability ({me.silencer}).</p>}
        {me.savesLeft !== null && <p>Saves left: <strong>{me.savesLeft}</strong></p>}
        {me.clues && notes("Your clues", me.clues)}
        {me.predictions && notes("Your visions", me.predictions)}
        {me.jesterWon && <p><strong>You were voted out. You win as the Jester.</strong></p>}
      </Reveal>
    </Card>
  );
}

export function PlayerScreen({ view, send }: { view: View; send: Send }) {
  const { me, spectator: spec, phase, news, round } = view;
  // every phone buzzes for a vote; none buzzes at night, where a buzz would name a role
  useEffect(() => { if (phase === "voting") navigator.vibrate?.(200); }, [phase]);
  if (!me) return null;
  const heading = phase === "lobby" ? "Waiting for the host" : phase === "night" ? `Night ${round}` : phase === "voting" ? "Voting" : round === 0 ? "Get ready" : `Day ${round}`;

  const blend = view.step === "open";
  const moment = phase === "night" || phase === "lobby" ? null
    : news.vote ? { id: `${view.code}:vote:${round}`, title: news.vote.out ?? (news.vote.tied ? "A tie" : "No one"), line: news.vote.out ? "was voted out." : news.vote.tied ? "Nobody is eliminated." : "was voted out." }
    : news.night ? { id: `${view.code}:night:${round}`, title: news.night.out ?? "Everyone survived", line: news.night.out ? "did not survive the night." : "Nobody was eliminated in the night." }
    : null;

  return (
    <>
      {moment && <Moment key={moment.id} {...moment} buzz={!!(news.vote ?? news.night)?.out} />}
      <div className="flex items-center gap-3">
        <span aria-hidden className="text-3xl">{me.avatar}</span>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{heading}</h1>
          <p className="muted break-words">{me.name} · room {view.code}{!me.alive && " · spectator"}</p>
        </div>
      </div>

      {phase === "night" && !blend && !me.action && me.alive && <Card><p>Keep your eyes closed and listen to the host. If you have a power, your choices show here when your role is called.</p></Card>}
      {phase === "day" && round === 0 && <Card><p>Read your secret screen. Do not show it to anyone.</p></Card>}
      {(news.night || news.vote || news.silenced) && (
        <Card title="News">
          {news.night && <p>{news.night.out ? <><strong>{news.night.out}</strong> was eliminated in the night.</> : "Nobody was eliminated in the night."}</p>}
          {news.silenced && <p><strong>{news.silenced}</strong> is silenced today.</p>}
          {news.vote && <p>{news.vote.out ? <><strong>{news.vote.out}</strong> was voted out.</> : news.vote.tied ? "The vote was tied. Nobody is eliminated." : "Nobody was voted out."}</p>}
        </Card>
      )}
      {me.silenced && me.alive && <Card title="You are silenced"><p>Do not talk in today's discussion. You can still vote.</p></Card>}
      {!me.alive && !me.angel && <Card title="You are out"><p className="muted">Watch quietly. Do not give anything away.</p></Card>}
      {me.angel && <Card title="Guardian Angel"><p>{me.angel.active ? "Each night you may protect one living player. You cannot vote or return." : "Your protection has ended. Four or fewer players remain."}</p></Card>}

      {phase === "night" && (me.action || (blend && me.alive)) && (
        <NightAction key={`${round}-${me.action?.type}`} action={me.action} blend={blend} send={send} others={view.players.filter((p) => p.alive && p.id !== me.id)} />
      )}
      {view.voteLeft !== null && <Countdown left={view.voteLeft} paused={view.paused} />}
      {me.ballot && <Ballot key={round} ballot={me.ballot} send={send} />}
      {view.voteProgress && <p className="muted" role="status">{view.voteProgress.done} of {view.voteProgress.total} have voted.</p>}
      {phase === "lobby" ? <HowTo /> : <RoleCard me={me} />}

      {spec && (spec.feed || spec.roles) && (
        <Card title="Spectator view">
          <p className="muted">Keep this screen away from living players.</p>
          {spec.feed && <Reveal label="Show night activity">{spec.feed.length ? spec.feed.map((l, i) => <p key={i}>{l}</p>) : <p className="muted">Nothing yet.</p>}</Reveal>}
          {spec.roles && <Reveal label="Show all roles"><ul>{spec.roles.map((p) => <Person key={p.id} p={p} note={p.role && ROLE_INFO[p.role].name} />)}</ul></Reveal>}
        </Card>
      )}

      <Card title={`Players (${view.players.filter((p) => p.alive).length} of ${view.players.length} in)`}>
        <ul>{view.players.map((p) => <Person key={p.id} p={p} note={p.status === "connected" ? undefined : p.status} />)}</ul>
        {view.eliminated.length > 0 && <p className="muted">Out, in order: {view.eliminated.map((e) => e.name).join(", ")}</p>}
      </Card>
    </>
  );
}
