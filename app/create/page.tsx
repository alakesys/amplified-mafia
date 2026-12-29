"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SettingsForm } from "@/components/SettingsForm";
import { Card } from "@/components/ui";
import { api, sessionKey } from "@/lib/client";
import { defaultSettings } from "@/lib/rules.ts";

export default function Create() {
  const router = useRouter();
  const [settings, setSettings] = useState(defaultSettings);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { code, token } = await api<{ code: string; token: string }>({ op: "create", settings });
      localStorage.setItem(sessionKey(code), token);
      router.push(`/room/${code}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <h1 className="text-2xl font-semibold">Create a game</h1>
      <Card><SettingsForm value={settings} onChange={setSettings} /></Card>
      {error && <p className="text-accent-ink" role="alert">{error}</p>}
      <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Creating…" : "Create room"}</button>
    </form>
  );
}
