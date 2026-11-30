import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "../utils/cn";
import type { Book } from "../types";
import { useViewport } from "../lib/useViewport";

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
  const vp = useViewport();
  // على الهاتف الأفقي القصير يصبح الدرج الجانبي لوحة سفلية عريضة: مساحة أوسع وأسهل للتمرير
  const effective: "bottom" | "side" = variant === "side" && vp.landscape && vp.short ? "bottom" : variant;
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0" style={{ zIndex: z }} role="dialog" aria-modal="true">
      <div className="absolute inset-0 animate-fade bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={cn(
          "absolute flex flex-col border-ink-700/70 bg-ink-850 shadow-2xl shadow-black/60",
          effective === "bottom"
            ? // وضع عمودي: من الأسفل. وضع أفقي قصير: لوحة عريضة أعلى الشاشة تقريبًا
              "inset-x-0 bottom-0 mx-auto max-h-[88dvh] max-w-xl animate-sheet rounded-t-[28px] border-t landscape:max-h-[96dvh] landscape:max-w-4xl"
            : "inset-y-0 left-0 w-[min(92vw,420px)] animate-side rounded-r-[28px] border-r sm:w-[min(92vw,420px)]",
        )}
      >
        {effective === "bottom" && (
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-ink-600 compact-hide" />
        )}
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-2 pt-3 landscape:py-1.5">
          <h3 className="truncate text-lg font-bold text-ink-100 landscape:text-base">{title}</h3>
          <button
            onClick={onClose}
            aria-label="إغلاق"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink-800 text-ink-300 active:scale-95"
          >
            <X size={18} />
          </button>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5"
          style={{
            paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px))",
            paddingLeft: "max(1.25rem, env(safe-area-inset-left, 0px))",
            paddingRight: "max(1.25rem, env(safe-area-inset-right, 0px))",
          }}
        >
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

export function Toast({
  message,
  action,
  onAction,
}: {
  message: string | null;
  action?: string;
  onAction?: () => void;
}) {
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex justify-center px-4 pb-safe landscape:bottom-14">
      <div className="animate-rise flex max-w-full items-center gap-3 rounded-full border border-ink-600 bg-ink-800 py-2 pe-2 ps-4 text-sm text-ink-100 shadow-xl">
        <span className="min-w-0 truncate">{message}</span>
        {action && (
          <button
            onClick={onAction}
            className="pointer-events-auto shrink-0 rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-ink-950 active:scale-95"
          >
            {action}
          </button>
        )}
      </div>
    </div>
  );
}

/** شريط تنبيه سفلي صغير غير عائق (للتحديثات وحالة الاتصال) */
export function Banner({
  message,
  action,
  onAction,
  onDismiss,
  tone = "amber",
}: {
  message: string;
  action?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  tone?: "amber" | "rose" | "emerald";
}) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[95] flex justify-center px-3 pb-[max(5.25rem,calc(env(safe-area-inset-bottom,0px)+4.25rem))] landscape:pb-[max(4.25rem,calc(env(safe-area-inset-bottom,0px)+3.25rem))]">
      <div
        className={cn(
          "animate-rise pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl border px-3 py-2 text-sm shadow-2xl shadow-black/40 backdrop-blur",
          tone === "amber" && "border-amber-400/40 bg-ink-850/95 text-amber-100",
          tone === "rose" && "border-rose-500/40 bg-ink-850/95 text-rose-100",
          tone === "emerald" && "border-emerald-400/40 bg-ink-850/95 text-emerald-100",
        )}
      >
        <span className="min-w-0 flex-1 leading-snug">{message}</span>
        {action && (
          <button
            onClick={onAction}
            className="shrink-0 rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold text-ink-950 active:scale-95"
          >
            {action}
          </button>
        )}
        {onDismiss && (
          <button onClick={onDismiss} aria-label="إخفاء" className="shrink-0 rounded-full p-1.5 text-ink-300 active:scale-95">
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
