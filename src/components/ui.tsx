import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "../utils/cn";
import type { Book } from "../types";

/* ---------------- Sheet / Drawer ---------------- */
export function Sheet({
  open,
  onClose,
  title,
  children,
  variant = "bottom",
  z = 50,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  variant?: "bottom" | "side";
  z?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0" style={{ zIndex: z }}>
      <div className="absolute inset-0 animate-fade bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={cn(
          "absolute flex flex-col border-ink-700/70 bg-ink-850 shadow-2xl shadow-black/60",
          variant === "bottom"
            ? "inset-x-0 bottom-0 mx-auto max-h-[88dvh] max-w-xl animate-sheet rounded-t-[28px] border-t"
            : "inset-y-0 left-0 w-[min(92vw,420px)] animate-side rounded-r-[28px] border-r",
        )}
      >
        {variant === "bottom" && (
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-ink-600" />
        )}
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h3 className="text-lg font-bold text-ink-100">{title}</h3>
          <button
            onClick={onClose}
            aria-label="إغلاق"
            className="grid h-9 w-9 place-items-center rounded-full bg-ink-800 text-ink-300 active:scale-95"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5" style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Cover ---------------- */
export function Cover({
  book,
  className,
}: {
  book: Pick<Book, "title" | "author" | "hue" | "cover">;
  className?: string;
}) {
  if (book.cover) {
    return (
      <div className={cn("relative aspect-[2/3] overflow-hidden rounded-xl bg-ink-800 shadow-lg shadow-black/40", className)}>
        <img src={book.cover} alt={book.title} className="h-full w-full object-cover" draggable={false} />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-1.5 bg-gradient-to-l from-black/35 to-transparent" />
      </div>
    );
  }
  const h = book.hue;
  return (
    <div
      className={cn(
        "relative aspect-[2/3] overflow-hidden rounded-xl shadow-lg shadow-black/40 [container-type:inline-size]",
        className,
      )}
      style={{
        background: `linear-gradient(155deg, hsl(${h} 55% 26%) 0%, hsl(${(h + 30) % 360} 50% 12%) 100%)`,
      }}
    >
      <svg className="absolute inset-0 h-full w-full opacity-[0.22]" viewBox="0 0 100 150" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <g fill="none" stroke={`hsl(${h} 90% 75%)`} strokeWidth="0.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle key={i} cx="100" cy="0" r={20 + i * 16} />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <circle key={`b${i}`} cx="0" cy="150" r={14 + i * 14} />
          ))}
        </g>
      </svg>
      <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/10 to-transparent" />
      <div className="relative flex h-full flex-col justify-between p-[9%] text-center">
        <div className="mx-auto h-px w-1/3" style={{ background: `hsl(${h} 90% 75% / .7)` }} />
        <div
          className="font-read font-semibold leading-snug text-white text-balance"
          style={{ fontSize: "clamp(9px, 10.5cqw, 24px)" }}
        >
          {book.title}
        </div>
        <div
          className="font-medium opacity-80"
          style={{ color: `hsl(${h} 90% 82%)`, fontSize: "clamp(8px, 6.5cqw, 13px)" }}
        >
          {book.author}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-1.5 bg-gradient-to-l from-black/35 to-transparent" />
    </div>
  );
}

/* ---------------- Progress ---------------- */
export function ProgressBar({
  value,
  className,
  tone = "amber",
}: {
  value: number;
  className?: string;
  tone?: "amber" | "emerald";
}) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-ink-700/80", className)}>
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500",
          tone === "amber"
            ? "bg-gradient-to-l from-amber-300 to-amber-500"
            : "bg-gradient-to-l from-emerald-300 to-emerald-500",
        )}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

/* ---------------- Chip ---------------- */
export function Chip({
  active,
  children,
  onClick,
  tone = "amber",
  className,
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
  tone?: "amber" | "emerald";
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition active:scale-95",
        active
          ? tone === "amber"
            ? "border-amber-400/60 bg-amber-400/15 text-amber-300"
            : "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
          : "border-ink-700 bg-ink-800/60 text-ink-300 hover:text-ink-100",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-ink-700 px-6 py-12 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-ink-800 text-amber-400">{icon}</div>
      <div className="text-base font-bold">{title}</div>
      {text && <p className="max-w-xs text-sm leading-relaxed text-ink-300">{text}</p>}
      {action}
    </div>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex justify-center px-4">
      <div className="animate-rise rounded-full border border-ink-600 bg-ink-800 px-4 py-2 text-sm text-ink-100 shadow-xl">
        {message}
      </div>
    </div>
  );
}
