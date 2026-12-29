"use client";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AVATARS, ROLE_INFO } from "@/lib/rules.ts";

/** Secrets are not even rendered until someone asks for them. */
export function Reveal({ label, children, open: start = false }: { label: string; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <div className="space-y-3">
      <button className="btn w-full" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <EyeOff size={16} /> : <Eye size={16} />} {open ? "Hide" : label}
      </button>
      {open && <div className="fade space-y-3">{children}</div>}
    </div>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return <section className="card fade">{title && <h2 className="h2">{title}</h2>}{children}</section>;
}

export function Person({ p, note, children }: { p: { name: string; avatar: string; alive?: boolean }; note?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 border-t border-line py-2 first:border-t-0">
      <span aria-hidden className="text-xl">{p.avatar}</span>
      <span className={`min-w-0 flex-1 break-words ${p.alive === false ? "text-muted line-through" : ""}`}>{p.name}</span>
      {note && <span className="muted">{note}</span>}
      {children}
    </li>
  );
}

export function AvatarPicker({ value, onChange }: { value: string; onChange: (a: string) => void }) {
  return (
    <fieldset>
      <legend className="muted mb-2">Your avatar</legend>
      <div className="grid grid-cols-8 gap-1">
        {AVATARS.map((a) => (
          <button type="button" key={a} aria-label={`Avatar ${a}`} aria-pressed={value === a} onClick={() => onChange(a)}
            className={`aspect-square cursor-pointer rounded-lg border text-xl ${value === a ? "border-accent bg-accent/20" : "border-line"}`}>{a}</button>
        ))}
      </div>
    </fieldset>
  );
}

export function Credit() {
  const ig = (name: string) => <a className="inline-block py-3 underline" href={`https://instagram.com/${name}`} target="_blank" rel="noopener noreferrer">@{name}</a>;
  return <p className="muted text-center">Created by Shae Pickering<br />{ig("with_shae")} · {ig("alakeai.tt")}</p>;
}

/** A big announcement, shown once. Native dialog: it traps focus and closes on Escape. */
export const DEATH_BUZZ = [400, 150, 400];

export function Moment({ id, title, line, buzz }: { id: string; title: string; line: string; buzz?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (sessionStorage.getItem(`am:seen:${id}`) || ref.current?.open) return;
    ref.current?.showModal();
    if (buzz) navigator.vibrate?.(DEATH_BUZZ); // not on iPhone: Safari has no vibration
  }, [id, buzz]);
  return (
    <dialog ref={ref} className="moment" aria-label={`${title} ${line}`} onClose={() => sessionStorage.setItem(`am:seen:${id}`, "1")}>
      <div className="rise flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="max-w-full break-words text-5xl font-bold tracking-tight text-accent-ink">{title}</p>
        <p className="text-xl">{line}</p>
        <form method="dialog" className="mt-8 w-full max-w-xs"><button className="btn btn-primary w-full">Continue</button></form>
      </div>
    </dialog>
  );
}

export function RoleList() {
  return (
    <dl className="space-y-2">
      {Object.values(ROLE_INFO).map((r) => <div key={r.name}><dt className="font-semibold">{r.name}</dt><dd className="muted">{r.goal}</dd></div>)}
      <div><dt className="font-semibold">Guardian Angel</dt><dd className="muted">The first player out may protect one living player each night. With 8 or fewer players, only on nights 2, 4, 6 and so on.</dd></div>
      <div><dt className="font-semibold">Silencer (a Mafia power)</dt><dd className="muted">Once per game, stops one player from talking the next day.</dd></div>
    </dl>
  );
}

export function HowTo() {
  return (
    <details className="w-full text-left">
      <summary className="btn w-full">How to play</summary>
      <div className="fade mt-3 space-y-3">
        <ol className="list-decimal space-y-1 pl-5">
          <li>One person creates a game. Everyone else scans the QR code.</li>
          <li>Read your secret role. Show no one.</li>
          <li>Night: players with a power choose in secret.</li>
          <li>Day: talk, accuse, then vote someone out.</li>
          <li>Repeat until one side wins.</li>
        </ol>
        <RoleList />
      </div>
    </details>
  );
}

/** Counts down from the time the server says is left, so a wrong phone clock does not matter. */
export function Countdown({ left, paused }: { left: number; paused: boolean }) {
  const [ms, setMs] = useState(left);
  useEffect(() => {
    setMs(left);
    if (paused) return;
    const end = Date.now() + left;
    const t = setInterval(() => setMs(Math.max(0, end - Date.now())), 250);
    return () => clearInterval(t);
  }, [left, paused]);
  return <p className="text-center text-4xl font-bold tabular-nums text-accent-ink" role="timer">{Math.ceil(ms / 1000)}s</p>;
}
