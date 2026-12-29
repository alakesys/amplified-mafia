"use client";
import { useState } from "react";
import { useTheme } from "@/components/Header";

export default function SettingsPage() {
  const [theme, setTheme] = useTheme();
  const [done, setDone] = useState(false);
  const forget = () => {
    if (!confirm("Forget every saved game on this device? You will not be able to return to them.")) return;
    Object.keys(localStorage).filter((k) => k.startsWith("am:room:")).forEach((k) => localStorage.removeItem(k));
    setDone(true);
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <section className="card">
        <h2 className="h2">Theme</h2>
        <div className="flex gap-2">
          {["dark", "light"].map((t) => (
            <button key={t} className={`btn capitalize ${theme === t ? "btn-primary" : ""}`} aria-pressed={theme === t} onClick={() => setTheme(t)}>{t}</button>
          ))}
        </div>
      </section>
      <section className="card">
        <h2 className="h2">Saved games</h2>
        <p className="muted">This device remembers your seat so you can close the browser and come back.</p>
        <button className="btn" onClick={forget}>Forget saved games</button>
        {done && <p className="muted" role="status">Done.</p>}
      </section>
    </div>
  );
}
