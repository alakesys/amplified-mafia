"use client";
import { Moon, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

export function useTheme() {
  const [theme, setTheme] = useState("dark");
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme || "dark");
    read();
    window.addEventListener("am:theme", read);
    return () => window.removeEventListener("am:theme", read);
  }, []);
  const set = (next: string) => {
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("am:theme", next); } catch {}
    window.dispatchEvent(new Event("am:theme"));
  };
  return [theme, set] as const;
}

export function Header() {
  const [theme, setTheme] = useTheme();
  return (
    <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
      <Link href="/" className="text-sm font-semibold tracking-wide">AMPLIFIED <span className="text-accent-ink">MAFIA</span></Link>
      <div className="flex gap-2">
        <button className="btn btn-sm" aria-label="Switch light or dark" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <Link className="btn btn-sm" href="/settings" aria-label="Settings"><Settings size={16} /></Link>
      </div>
    </header>
  );
}
