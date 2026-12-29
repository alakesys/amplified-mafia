// Two stores behind one shape. Supabase when configured; otherwise files in .data/ for local play.
// Server only: the service role key and the full game state never leave this side.
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Game } from "./types.ts";

export interface Store {
  load(code: string): Promise<Game | null>;
  insert(g: Game, creator: string): Promise<boolean>;
  /** How many rooms this creator opened in the last hour. */
  recentRooms(creator: string): Promise<number>;
  /** Saves only if nobody else saved since `g` was loaded, and bumps g.version. */
  save(g: Game): Promise<boolean>;
  seen(code: string): Promise<Record<string, number>>;
  touch(code: string, playerId: string): Promise<void>;
}

function fileStore(dir = ".data"): Store {
  const games = new Map<string, string>();
  const presence = new Map<string, Record<string, number>>();
  const made = new Map<string, number[]>();
  const read = (code: string) => {
    if (!games.has(code)) {
      try { games.set(code, readFileSync(`${dir}/${code}.json`, "utf8")); }
      catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    }
    const json = games.get(code);
    return json ? (JSON.parse(json) as Game) : null;
  };
  const write = (g: Game) => {
    const json = JSON.stringify(g);
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/${g.code}.tmp`, json);
    renameSync(`${dir}/${g.code}.tmp`, `${dir}/${g.code}.json`);
    games.set(g.code, json);
  };
  // No await between reading and writing, so each save is atomic in this one process.
  return {
    async load(code) { return read(code); },
    async insert(g, creator) { if (read(g.code)) return false; write(g); made.set(creator, [...(made.get(creator) ?? []), Date.now()]); return true; },
    async recentRooms(creator) { return (made.get(creator) ?? []).filter((t) => Date.now() - t < 3_600_000).length; },
    async save(g) { if (read(g.code)?.version !== g.version) return false; g.version++; write(g); return true; },
    async seen(code) { return presence.get(code) ?? {}; },
    async touch(code, playerId) { presence.set(code, { ...presence.get(code), [playerId]: Date.now() }); },
  };
}

function supabaseStore(url: string, key: string): Store {
  const db = createClient(url, key, { auth: { persistSession: false } });
  const check = <T extends { error: { message: string; code?: string } | null }>(r: T) => {
    if (r.error) throw new Error(`Database: ${r.error.message}`);
    return r;
  };
  return {
    async load(code) {
      const { data } = check(await db.from("games").select("state").eq("code", code).maybeSingle());
      return (data?.state as Game) ?? null;
    },
    async recentRooms(creator) {
      const since = new Date(Date.now() - 3_600_000).toISOString();
      const { count } = check(await db.from("games").select("code", { count: "exact", head: true }).eq("creator", creator).gt("created_at", since));
      return count ?? 0;
    },
    async insert(g, creator) {
      const r = await db.from("games").insert({ code: g.code, version: g.version, state: g, creator });
      if (r.error?.code === "23505") return false;
      check(r);
      return true;
    },
    async save(g) {
      const from = g.version++;
      const { data } = check(await db.from("games").update({ version: g.version, state: g, updated_at: new Date().toISOString() })
        .eq("code", g.code).eq("version", from).select("code"));
      if (!data?.length) return false;
      await db.channel(`room:${g.code}`).httpSend("changed", { version: g.version }).catch(() => {}); // screens also poll
      return true;
    },
    async seen(code) {
      const { data } = check(await db.from("presence").select("player_id, seen_at").eq("code", code));
      return Object.fromEntries((data ?? []).map((r) => [r.player_id, Date.parse(r.seen_at)]));
    },
    async touch(code, playerId) {
      check(await db.from("presence").upsert({ code, player_id: playerId, seen_at: new Date().toISOString() }));
    },
  };
}

function open(): Store {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return supabaseStore(url, key);
  if (process.env.VERCEL || url || key) throw new Error("Set both NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  return fileStore();
}

const cache = globalThis as { mafiaStore?: Store };
export const store = () => (cache.mafiaStore ??= open());
