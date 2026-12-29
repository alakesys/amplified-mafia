"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AvatarPicker, Card } from "@/components/ui";
import { api, sessionKey } from "@/lib/client";
import { AVATARS } from "@/lib/rules.ts";

export default function Join() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState("");
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const c = (q.get("code") ?? "").toUpperCase();
    setCode(c);
    setInvite(q.get("t") ?? "");
    if (c && localStorage.getItem(sessionKey(c))) router.replace(`/room/${c}`); // same link, same seat
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (localStorage.getItem(sessionKey(c))) return router.push(`/room/${c}`);
    setBusy(true);
    setError("");
    try {
      const { token } = await api<{ token: string }>({ op: "join", code: c, invite, name, avatar });
      localStorage.setItem(sessionKey(c), token);
      router.push(`/room/${c}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <h1 className="text-2xl font-semibold">Join a game</h1>
      <Card>
        <label className="block space-y-1">
          <span className="muted">Room code</span>
          <input className="input text-center font-mono text-2xl uppercase tracking-[0.3em]" required maxLength={6} autoCapitalize="characters" autoComplete="off"
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </label>
        <p className="muted">Have a QR code? Point your phone camera at it and open the link.</p>
        <label className="block space-y-1">
          <span className="muted">Display name</span>
          <input className="input" required maxLength={48} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <AvatarPicker value={avatar} onChange={setAvatar} />
      </Card>
      {error && <p className="text-accent-ink" role="alert">{error}</p>}
      <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Joining…" : "Join room"}</button>
    </form>
  );
}
