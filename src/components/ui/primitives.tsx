"use client";
import { forwardRef, useEffect, useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "ghost" | "danger"; size?: "sm" | "md" };

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = "default", size = "md", className, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      {...rest}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        size === "sm" ? "h-7 px-2 text-xs" : "h-8 px-3 text-[13px]",
        variant === "primary" && "bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-2)]",
        variant === "default" && "border border-[var(--border)] bg-[var(--panel-2)] hover:bg-[var(--panel-3)]",
        variant === "ghost" && "hover:bg-[var(--panel-3)]",
        variant === "danger" && "bg-[var(--danger)] text-[var(--danger-contrast)] hover:opacity-90",
        className,
      )}
    />
  );
});

export function IconButton({ label, active, className, children, shortcut, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean; shortcut?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      {...rest}
      className={cx(
        "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35",
        active ? "bg-[var(--accent)] text-[var(--accent-contrast)]" : "text-[var(--text)] hover:bg-[var(--panel-3)]",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Section({ title, children, actions, defaultOpen = true }: { title: string; children: ReactNode; actions?: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-[var(--border)]">
      <div className="flex items-center justify-between px-3 py-2">
        <button type="button" className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-[var(--muted)] uppercase" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className={cx("inline-block transition-transform", open ? "rotate-90" : "")}>›</span>
          {title}
        </button>
        {actions}
      </div>
      {open && <div className="space-y-2 px-3 pb-3">{children}</div>}
    </section>
  );
}

export function Row({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={htmlFor} className="w-20 shrink-0 text-xs text-[var(--muted)]">
        {label}
      </label>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
    </div>
  );
}

const inputCls = "h-7 w-full min-w-0 rounded border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]";

/**
 * Champ numérique précis : valide à la saisie (Entrée / perte de focus),
 * flèches ↑↓ (Maj = ×10), glisser sur l'étiquette non nécessaire.
 */
export function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  decimals = 2,
  suffix,
  label,
  disabled,
  id,
  testId,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  suffix?: string;
  label: string;
  disabled?: boolean;
  id?: string;
  testId?: string;
}) {
  const fmt = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 10 ** decimals) / 10 ** decimals) : "");
  const [text, setText] = useState(fmt(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, focused]);
  const commit = (raw: string) => {
    const v = parseFloat(raw.replace(",", "."));
    if (!Number.isFinite(v)) {
      setText(fmt(value));
      return;
    }
    let c = v;
    if (min !== undefined) c = Math.max(min, c);
    if (max !== undefined) c = Math.min(max, c);
    if (Math.abs(c - value) > 1e-9) onChange(c);
    setText(fmt(c));
  };
  return (
    <div className="relative flex min-w-0 flex-1 items-center">
      <input
        id={id}
        data-testid={testId}
        aria-label={label}
        title={label}
        disabled={disabled}
        inputMode="decimal"
        className={cx(inputCls, suffix && "pr-7", "tabular-nums")}
        value={text}
        onFocus={() => setFocused(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => {
          setFocused(false);
          commit(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const cur = parseFloat(text.replace(",", ".")) || 0;
            const next = cur + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
            setText(fmt(next));
            commit(String(next));
          }
          if (e.key === "Escape") {
            setText(fmt(value));
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {suffix && <span className="pointer-events-none absolute right-2 text-[10px] text-[var(--muted)]">{suffix}</span>}
    </div>
  );
}

export function TextField({ value, onCommit, label, placeholder, testId }: { value: string; onCommit: (v: string) => void; label: string; placeholder?: string; testId?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      aria-label={label}
      data-testid={testId}
      placeholder={placeholder}
      className={inputCls}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onCommit(text)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setText(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export function SelectField<T extends string>({ value, options, onChange, label, testId }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; testId?: string }) {
  return (
    <select aria-label={label} data-testid={testId} className={inputCls} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Slider({ value, min, max, step = 0.01, onChange, onCommit, label, testId }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onCommit?: () => void; label: string; testId?: string }) {
  return (
    <input
      type="range"
      aria-label={label}
      data-testid={testId}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      onPointerUp={onCommit}
      onKeyUp={onCommit}
      className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--accent)]"
    />
  );
}

export function Toggle({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-2 text-xs">
      <input id={id} data-testid={testId} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--accent)]" />
      {label}
    </label>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-[var(--border)] bg-[var(--panel-2)] px-1.5 py-0.5 font-mono text-[10px]">{children}</kbd>;
}
