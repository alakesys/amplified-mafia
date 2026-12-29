"use client";
import { createClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Action } from "./types.ts";
import type { View } from "./view.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const realtime = url && anon ? createClient(url, anon, { auth: { persistSession: false } }) : null;

export const sessionKey = (code: string) => `am:room:${code}`;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function api<T>(body: object): Promise<T> {
  const res = await fetch("/api/game", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? "Something went wrong.", res.status);
  return json as T;
}

/** The live view of one room. The broadcast only says "something changed"; the data always comes from the server. */
export function useGame(code: string) {
  const [view, setView] = useState<View | null>(null);
  const [offline, setOffline] = useState(false);
  const [gone, setGone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const token = useRef("");

  const apply = useCallback((next: View) => setView((old) => (old && next.version < old.version ? old : next)), []);
  const refresh = useCallback(async () => {
    try {
      apply(await api<View>({ op: "view", code, token: token.current }));
      setOffline(false);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
        localStorage.removeItem(sessionKey(code));
        setGone(e.message);
      } else setOffline(true);
    }
  }, [code, apply]);

  useEffect(() => {
    token.current = localStorage.getItem(sessionKey(code)) ?? "";
    if (!token.current) { setGone("You have not joined this room on this device."); return; }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(loop, realtime ? 5000 : 1500);
    };
    loop();
    const wake = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    const channel = realtime?.channel(`room:${code}`).on("broadcast", { event: "changed" }, () => refresh()).subscribe();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      if (channel) realtime!.removeChannel(channel);
    };
  }, [code, refresh]);

  // ask again the moment the voting time runs out, which is also what closes the vote
  useEffect(() => {
    if (!view?.voteLeft || view.paused) return;
    const t = setTimeout(refresh, view.voteLeft + 300);
    return () => clearTimeout(t);
  }, [view, refresh]);

  const send = useCallback(async (action: Action, ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(true);
    setError(null);
    try {
      apply(await api<View>({ op: "act", code, token: token.current, action }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No connection. Nothing was sent. Try again.");
      refresh();
    } finally {
      setBusy(false);
    }
  }, [code, apply, refresh]);

  return { view, offline, gone, error, busy, send };
}

export type Send = ReturnType<typeof useGame>["send"];
