import Link from "next/link";
import { Credit, HowTo } from "@/components/ui";

export default function Home() {
  return (
    <div className="fade flex min-h-[70dvh] flex-col items-center justify-center gap-10 text-center">
      <div className="space-y-4">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">AMPLIFIED <span className="text-accent-ink">MAFIA</span></h1>
        <p className="text-lg text-muted">Trust no one. Question everything.</p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-3">
        <Link className="btn btn-primary" href="/create">CREATE GAME</Link>
        <Link className="btn" href="/join">JOIN GAME</Link>
        <HowTo />
      </div>
      <p className="muted max-w-sm">4 to 20 players, each on their own phone. One person narrates while the app keeps the secrets.</p>
      <Credit />
    </div>
  );
}
