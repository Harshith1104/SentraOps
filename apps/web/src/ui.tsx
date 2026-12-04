import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  X,
} from "lucide-react";
import type { OrgSummary } from "../../../packages/shared/contracts.js";

export const WorkspaceContext = createContext<{
  org: OrgSummary;
  path: (route: string) => string;
  environment: string;
  live: boolean;
  select: (id: string) => void;
} | null>(null);
export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("Workspace is required");
  return context;
}
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand">
      <img src="/sentraops.svg" alt="" width="34" height="34" />
      {!compact && (
        <strong>
          Sentra<span>Ops</span>
        </strong>
      )}
    </span>
  );
}
export function Heading({
  title,
  text,
  action,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {action && <div className="actions">{action}</div>}
    </header>
  );
}
export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      {(title || action) && (
        <header className="panel-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
export function Empty({
  title,
  text,
  action,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <CircleSlash size={22} />
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}
export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="problem" role="alert">
      <AlertCircle size={17} />
      <span>{message}</span>
      {retry && (
        <button className="plain" onClick={retry}>
          Retry
        </button>
      )}
    </div>
  );
}
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="skeletons" role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, index) => (
        <div key={index} />
      ))}
    </div>
  );
}
export const titleCase = (value: string) =>
  value.replace(/[-_]/g, " ").replace(/^./, (character) => character.toUpperCase());
export function Badge({ value, text }: { value: string; text?: string }) {
  return (
    <span className={"badge badge-" + value.toLowerCase()}>
      <span />
      {text ?? titleCase(value)}
    </span>
  );
}
export const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
export function numeric(value: number | null | undefined, suffix = "", places = 0) {
  return value === null || value === undefined
    ? "—"
    : value.toLocaleString("en", { maximumFractionDigits: places, minimumFractionDigits: places }) +
        suffix;
}
export function calendar(value: string | undefined) {
  return value
    ? new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(value))
    : "—";
}
export function relative(value: string | undefined) {
  if (!value) return "Never";
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + "m ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h ago";
  return Math.floor(minutes / 1440) + "d ago";
}
export function Select({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
}) {
  return (
    <span className="select">
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden />
    </span>
  );
}
export function Pagination({
  page,
  total,
  onChange,
  size = 35,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
  size?: number;
}) {
  return (
    <div className="pagination">
      <span>
        {total ? (page - 1) * size + 1 : 0}–{Math.min(page * size, total)} of {total}
      </span>
      <button
        className="icon-button"
        type="button"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft size={16} />
      </button>
      <button
        className="icon-button"
        type="button"
        aria-label="Next page"
        disabled={page * size >= total}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
export function Dialog({
  title,
  close,
  children,
  className = "",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  className?: string;
}) {
  const node = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = node.current;
    const returnFocus = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected)
        returnFocus.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={node}
      className={"dialog " + className}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="dialog-inner">
        <header>
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close dialog" onClick={close}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Inspector({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog title={title} close={close} className="resource-inspector">
      {children}
    </Dialog>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Submit({ busy, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <button className="button primary" type="submit" disabled={busy}>
      {busy ? "Working…" : children}
    </button>
  );
}
export function form(callback: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    callback(new FormData(event.currentTarget));
  };
}
export const stringValue = (data: FormData, key: string) => String(data.get(key) ?? "");
export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="text-link" to={to}>
      {children}
    </Link>
  );
}

const ToastContext = createContext<(message: string) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; id: number }>();
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), 4200);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <ToastContext.Provider value={(message) => setToast({ message, id: Date.now() })}>
      {children}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast.message}
          <button
            className="icon-button"
            onClick={() => setToast(undefined)}
            aria-label="Dismiss message"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
}
