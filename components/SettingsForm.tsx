"use client";
import { MAX_PLAYERS, MIN_PLAYERS, ROLE_INFO, SPECIAL_ROLES, checkRoles, recommend } from "@/lib/rules.ts";
import type { Settings } from "@/lib/types.ts";

function Check({ label, hint, checked, disabled, onChange }: { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1">
      <input type="checkbox" className="mt-1 size-5 accent-[var(--accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <span className="muted block">{hint}</span>}</span>
    </label>
  );
}

type Props = { value: Settings; onChange: (s: Settings) => void; players?: number };

function Stepper({ label, value, min, max, onSet }: { label: string; value: number; min: number; max: number; onSet: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <button type="button" className="btn !w-11" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onSet(value - 1)}>−</button>
        <span className="w-6 text-center font-semibold" aria-live="polite">{value}</span>
        <button type="button" className="btn !w-11" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onSet(value + 1)}>+</button>
      </span>
    </div>
  );
}

/** `players` is how many have joined; before anyone has, the advice uses the player limit. */
export function RoleCounts({ value: s, onChange, players }: Props) {
  const set = (patch: Partial<Settings>) => onChange({ ...s, ...patch });
  const n = players && players >= MIN_PLAYERS ? players : s.maxPlayers;
  const rec = recommend(n);
  const forLimit = recommend(s.maxPlayers);
  const counts = s.autoRoles ? rec : s.counts;
  const { errors, warnings } = checkRoles(counts, n);
  return (
    <fieldset className="space-y-2">
      <legend className="h2 mb-2">Roles</legend>
      <Stepper label="Player limit" value={s.maxPlayers} min={Math.max(MIN_PLAYERS, players ?? 0)} max={MAX_PLAYERS} onSet={(maxPlayers) => set({ maxPlayers })} />
      <p className="muted">Recommended for {s.maxPlayers} players: {SPECIAL_ROLES.filter((r) => forLimit[r]).map((r) => `${forLimit[r]} ${ROLE_INFO[r].name}`).join(", ")}.</p>
      {!s.autoRoles && SPECIAL_ROLES.some((r) => s.counts[r] !== forLimit[r]) && (
        <button type="button" className="btn w-full" onClick={() => set({ counts: forLimit })}>Use these numbers</button>
      )}
      <Check label="Use the recommended roles" hint="Adjusts by itself to the number of players." checked={s.autoRoles}
        onChange={(autoRoles) => set({ autoRoles, counts: rec })} />
      {SPECIAL_ROLES.map((r) => (
        // changing a number turns "recommended" off, starting from what is on screen
        <Stepper key={r} label={ROLE_INFO[r].name} value={counts[r]} min={r === "mafia" ? 1 : 0} max={MAX_PLAYERS}
          onSet={(v) => set({ autoRoles: false, counts: { ...counts, [r]: v } })} />
      ))}
      <Check label="Guardian Angel" hint="The first eligible player out gets to protect others." checked={s.guardianAngel} onChange={(guardianAngel) => set({ guardianAngel })} />
      <p className="muted">Shown for {n} players. Everyone else is a Crewmate.</p>
      {errors.map((e) => <p key={e} className="text-accent-ink" role="alert">{e}</p>)}
      {warnings.map((w) => <p key={w} className="muted">Note: {w}</p>)}
    </fieldset>
  );
}

export function SettingsForm({ value: s, onChange, players, hideRoles }: Props & { hideRoles?: boolean }) {
  const set = (patch: Partial<Settings>) => onChange({ ...s, ...patch });
  const number = (label: string, value: number, min: number, max: number, onSet: (v: number) => void, disabled = false) => (
    <label className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <input type="number" inputMode="numeric" className="input !w-20" min={min} max={max} value={value} disabled={disabled}
        onChange={(e) => onSet(Math.min(max, Math.max(min, Math.floor(Number(e.target.value)) || min)))} />
    </label>
  );

  return (
    <div className="space-y-5">
      {!hideRoles && <RoleCounts value={s} onChange={onChange} players={players} />}
      <fieldset className="space-y-2">
        <legend className="h2 mb-2">Mafia</legend>
        <Check label="Friendly fire" hint="Mafia can eliminate each other." checked={s.friendlyFire} onChange={(friendlyFire) => set({ friendlyFire, mafiaSeeEachOther: false })} />
        <Check label="Mafia can see each other" hint={s.friendlyFire ? undefined : "Always on without friendly fire."}
          checked={!s.friendlyFire || s.mafiaSeeEachOther} disabled={!s.friendlyFire} onChange={(mafiaSeeEachOther) => set({ mafiaSeeEachOther })} />
        <Check label="Silencer ability" hint="One Mafia member can silence a player once." checked={s.silencer} onChange={(silencer) => set({ silencer })} />
        {s.silencer && number("Chance with only 1 Mafia (%)", s.silencerChance, 0, 100, (silencerChance) => set({ silencerChance }))}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="h2 mb-2">Extras</legend>
        {number("Detective clue every … nights", s.clueEvery, 1, 5, (clueEvery) => set({ clueEvery }))}
        <label className="flex items-center justify-between gap-3">
          <span>Difficulty<span className="muted block">How helpful clues are.</span></span>
          <select className="input !w-32" value={s.difficulty} onChange={(e) => set({ difficulty: e.target.value as Settings["difficulty"] })}>
            <option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option>
          </select>
        </label>
        <Check label="Night guide" hint="Walks you through the night one role at a time. Off: all night roles choose at once." checked={s.guided !== false} onChange={(guided) => set({ guided })} />
        <Check label="Spectators watch live" hint="Eliminated players see Mafia and Doctor choices as they happen." checked={s.spectators === "live"}
          onChange={(v) => set({ spectators: v ? "live" : "end" })} />
        <Check label="Spectators see roles" checked={s.spectatorRoles} onChange={(spectatorRoles) => set({ spectatorRoles })} />
        <Check label="Invitation link or QR only" hint="The room code alone will not let anyone in." checked={s.linkOnly} onChange={(linkOnly) => set({ linkOnly })} />
      </fieldset>
    </div>
  );
}
