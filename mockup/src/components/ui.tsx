import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AlertCircle, Ellipsis } from "lucide-react";
import type { Limit } from "../lib/model";

/** Surfaces system-level warnings (like offline daemon) inside open top-layer dialogs. */
export const SheetNoticeContext = createContext<string | null>(null);

export function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="line">
      <span>{label}</span>
      <span className="fig">{children}</span>
    </div>
  );
}

export function Avatar({ name, color }: { name: string; color: CSSProperties }) {
  return (
    <span className="avatar" style={color} aria-hidden="true">
      {(Array.from(name.trim())[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** One mark per dollar where that stays readable, otherwise twenty equal parts. */
export function Units({ limit }: { limit: Limit }) {
  if (limit.kind === "open") return null;
  const perDollar = limit.kind === "usd" && Number.isInteger(limit.cap) && limit.cap >= 5 && limit.cap <= 20;
  const count = perDollar ? limit.cap : 20;
  const left = (limit.left / limit.cap) * count;
  return (
    <span className="units" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={{ "--w": `${Math.max(0, Math.min(1, left - i)) * 100}%` } as CSSProperties} />
      ))}
    </span>
  );
}

interface OptionsProps<T extends string | number> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}

export function Options<T extends string | number>({ label, value, options, onChange, className = "options" }: OptionsProps<T>) {
  return (
    <div className={className} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A few less common actions behind one button. Picking any of them closes it. */
export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={ref} className="menu">
      <button ref={button} type="button" className="btn icon" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Ellipsis size={16} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="menu-items"
          // Focus goes back to the button first, so a sheet opened from here returns to it.
          onClickCapture={() => button.current?.focus()}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function Sheet({
  title,
  small,
  split,
  locked,
  onClose,
  children,
}: {
  title: string;
  small?: boolean;
  split?: boolean;
  /** Prevents dismissing via Escape or clicking outside while a submission is in flight. */
  locked?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const notice = useContext(SheetNoticeContext);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected && !opener.closest("dialog") && !document.querySelector("dialog[open]")) {
        opener.focus();
      }
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`sheet on-glass ${small ? "small" : ""}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !locked) onClose();
      }}
    >
      {notice && (
        <div className="sheet-notice" role="status">
          <AlertCircle size={15} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      <div className={`sheet-body ${split ? "split" : ""}`}>{children}</div>
    </dialog>
  );
}
