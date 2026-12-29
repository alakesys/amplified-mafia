import { createHash } from "node:crypto";
import { networkInterfaces } from "node:os";
import { act, CODE_RE, createGame, expireVote, GameError, joinGame } from "@/lib/engine.ts";
import { store } from "@/lib/store.ts";
import type { Game } from "@/lib/types.ts";
import { viewFor } from "@/lib/view.ts";

const ROOMS_PER_HOUR = 10;
// home Wi-Fi and this computer are never limited; on Vercel the address is set by Vercel and is always public
const PRIVATE = /^$|^(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|^::1$/;

const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

/** Load, change, save. Retries when another phone saved first, so no vote is lost or counted twice. */
async function change<T>(code: string, fn: (g: Game) => T): Promise<T> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const g = await store().load(code);
    if (!g) throw new GameError("That room does not exist.");
    const out = fn(g);
    if (await store().save(g)) return out;
    await new Promise((r) => setTimeout(r, Math.random() * 20 * (attempt + 1)));
  }
  throw new GameError("The room is busy. Try again.");
}

async function view(code: string, token: string) {
  let g = await store().load(code);
  if (!g) return fail("That room does not exist.", 404);
  if (expireVote(structuredClone(g))) g = await change(code, (x) => { expireVote(x); return x; });
  const player = token === g.hostToken ? g.players.find((p) => p.id === g.hostPlayerId) : g.players.find((p) => p.token === token);
  let seen = await store().seen(code);
  if (player) {
    const before = seen[player.id];
    await store().touch(code, player.id);
    seen = { ...seen, [player.id]: Date.now() };
    if (before && Date.now() - before > 40_000) await change(code, (x) => { x.log.push({ t: Date.now(), text: `${player.name} reconnected` }); });
  }
  const v = viewFor(g, token, seen);
  return v ? Response.json(v) : fail("Your session is not part of this room.", 403);
}

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (raw.length > 8000) return fail("Request too large.", 413);
    let body: Record<string, any>;
    try { body = JSON.parse(raw); } catch { return fail("Bad request."); }
    const { op } = body ?? {};

    if (op === "create") {
      const address = (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
      const creator = createHash("sha256").update(address).digest("hex"); // the address itself is not kept
      if (!PRIVATE.test(address) && (await store().recentRooms(creator)) >= ROOMS_PER_HOUR)
        return fail("Too many new rooms from this connection. Try again in an hour.", 429);
      for (let attempt = 0; attempt < 5; attempt++) {
        const { game, token } = createGame(body.settings, body.name, body.avatar);
        if (await store().insert(game, creator)) return Response.json({ code: game.code, token });
      }
      return fail("Could not create a room. Try again.");
    }

    const code = String(body.code ?? "").toUpperCase();
    if (!CODE_RE.test(code)) return fail("Room codes are 6 letters and numbers.", 404);
    if (op === "join") return Response.json({ code, token: await change(code, (g) => joinGame(g, body.name, body.avatar, body.invite)) });

    const token = String(body.token ?? "");
    if (op === "view") return await view(code, token);
    if (op === "act") {
      if (typeof body.action?.type !== "string") return fail("Bad request.");
      await change(code, (g) => act(g, token, body.action));
      return await view(code, token);
    }
    return fail("Bad request.");
  } catch (e) {
    if (e instanceof GameError) return fail(e.message);
    console.error(e);
    return fail("Something went wrong on the server.", 500);
  }
}

/** The address other phones on the same Wi-Fi can use, for QR codes while hosting from "localhost". */
export async function GET() {
  if (process.env.VERCEL) return Response.json({ lan: null });
  const all = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === "IPv4" && !a.internal);
  const best = all.find((a) => a!.address.startsWith("192.168.")) ?? all[0];
  return Response.json({ lan: best?.address ?? null });
}
