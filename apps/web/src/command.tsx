import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, ArrowDown, ArrowRight, ArrowUp, Radio, Search } from "lucide-react";
import type {
  OrgSummary,
  WorkspaceSearchResult,
  WorkspaceSignal,
} from "../../../packages/shared/contracts.js";
import { navigationFor } from "./navigation.js";
import { apiError, queryString, useRead } from "./state.js";
import { calendar, Dialog, relative, titleCase, useWorkspace } from "./ui.js";

export function CommandStrip() {
  const { path, environment, org, live } = useWorkspace();
  const signal = useRead<WorkspaceSignal>(path("/signal") + queryString({ environment }), {
    pollingInterval: live ? 60000 : 15000,
  });
  const data = signal.data;
  const impaired = (data?.health.down ?? 0) + (data?.health.degraded ?? 0);
  const observed = impaired + (data?.health.healthy ?? 0);
  const serviceStatus = impaired
    ? impaired + " impaired"
    : observed
      ? data?.health.unknown
        ? observed + " healthy"
        : "Observed services healthy"
      : "No service signal";
  const freshness = data?.lastObservedAt
    ? Date.parse(data.checkedAt) - Date.parse(data.lastObservedAt)
    : null;
  return (
    <section className="command-strip" aria-label="Operational status">
      <span className="command-scope">
        <Radio size={14} />
        <strong title={org.name}>{org.name}</strong>
        <span>{environment ? titleCase(environment) : "All environments"}</span>
      </span>
      <Link className="command-indicator" to="/services">
        <i className={"status-dot " + (impaired ? "warning" : observed ? "good" : "")} />
        <span>{data ? serviceStatus : "Service health unavailable"}</span>
      </Link>
      <Link className="command-indicator" to="/incidents">
        <strong>{data?.active ?? "—"}</strong> active
        <span className={data?.critical ? "critical-text" : ""}>
          {data?.critical ?? "—"} critical
        </span>
      </Link>
      <Link
        className="command-indicator command-telemetry"
        to="/observability"
        title={data?.lastObservedAt ? calendar(data.lastObservedAt) : undefined}
      >
        <Activity size={14} />
        {!data
          ? signal.error
            ? "Telemetry unavailable"
            : "Checking telemetry"
          : freshness === null
            ? "No telemetry"
            : freshness > 15 * 60000
              ? "Telemetry quiet · " + relative(data?.lastObservedAt ?? undefined)
              : "Telemetry " + relative(data?.lastObservedAt ?? undefined)}
      </Link>
      <span className="command-sync" title={data ? calendar(data.checkedAt) : undefined}>
        {signal.error
          ? "Sync unavailable"
          : data
            ? "Synced " + relative(data.checkedAt)
            : "Syncing…"}
      </span>
    </section>
  );
}

const resources = {
  application: "/applications?record=",
  service: "/services?record=",
  incident: "/incidents/",
  runbook: "/knowledge?record=",
};
const resourceRoutes = Object.entries(resources);
const resourceId = /^[a-f\d-]{36}$/i;

function resourceRoute(route: string) {
  const [pathname, search] = route.split("?");
  const record = new URLSearchParams(search).get("record");
  const canonical = record ? pathname + "?record=" + record : pathname;
  const [kind, prefix] = resourceRoutes.find(([, prefix]) => canonical.startsWith(prefix)) ?? [];
  if (!kind || !prefix) return;
  const id = canonical.slice(prefix.length);
  if (resourceId.test(id)) return { kind, route: prefix + id };
}

function recentRoutes(orgId: string, userId: string): string[] {
  return (sessionStorage.getItem("sentraops-recent:" + userId + ":" + orgId) ?? "")
    .split("\n")
    .filter((entry) => resourceRoute(entry))
    .slice(0, 5);
}

export function recordRecentRoute(orgId: string, userId: string, url: string) {
  const item = resourceRoute(url);
  if (!item) return;
  const list = recentRoutes(orgId, userId).filter((entry) => entry !== item.route);
  sessionStorage.setItem(
    "sentraops-recent:" + userId + ":" + orgId,
    [item.route, ...list.slice(0, 4)].join("\n"),
  );
}

export function CommandPalette({
  org,
  userId,
  close,
}: {
  org: OrgSummary;
  userId: string;
  close: () => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [active, setActive] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const needle = query.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(needle), 180);
    return () => window.clearTimeout(timer);
  }, [needle]);
  const search = useRead<WorkspaceSearchResult[]>(
    "/orgs/" + org._id + "/search" + queryString({ q: debounced }),
    { skip: debounced.length < 2 || needle !== debounced },
  );
  const pages = navigationFor(org.role)
    .flatMap((group) => group.items)
    .filter((entry) => entry.label.toLowerCase().includes(needle.toLowerCase()))
    .map((entry) => ({ label: entry.label, route: entry.route, detail: "Page" }));
  const matches = (search.data ?? []).map((entry) => ({
    label: entry.label,
    route: resources[entry.kind] + entry.id,
    detail: titleCase(entry.kind) + (entry.detail ? " · " + titleCase(entry.detail) : ""),
  }));
  const recent = needle
    ? []
    : recentRoutes(org._id, userId).flatMap((route) => {
        const item = resourceRoute(route);
        return item
          ? [{ route, label: titleCase(item.kind) + " " + route.slice(-8), detail: "Recent" }]
          : [];
      });
  const results = [...matches, ...recent, ...pages];
  function move(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && results.length) {
      event.preventDefault();
      close();
      navigate(results[Math.min(active, results.length - 1)].route);
    }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && results.length) {
      event.preventDefault();
      const next =
        (active + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
      setActive(next);
      nav.current?.children[next]?.scrollIntoView({ block: "nearest" });
    }
  }
  return (
    <Dialog title="Search workspace" close={close} className="command-dialog">
      <div className="command-search">
        <Search size={18} />
        <input
          aria-label="Search pages, applications, and incidents"
          aria-describedby="command-instructions"
          autoFocus
          placeholder="Search pages, services, incidents, runbooks…"
          value={query}
          maxLength={80}
          onKeyDown={move}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
        />
      </div>
      <nav className="command-results" aria-label="Search results" ref={nav}>
        {results.map((entry, index) => (
          <Link key={entry.route} onClick={close} to={entry.route} data-active={index === active}>
            {entry.label}
            <small>{entry.detail}</small>
            <ArrowRight size={14} />
          </Link>
        ))}
      </nav>
      {needle.length >= 2 && (needle !== debounced || search.isFetching) ? (
        <div className="popover-empty" role="status">
          Searching workspace…
        </div>
      ) : search.error ? (
        <div className="popover-empty">
          <p role="alert">{apiError(search.error)}</p>
          <button className="button secondary small" onClick={() => void search.refetch()}>
            Retry search
          </button>
        </div>
      ) : (
        !results.length && (
          <div className="popover-empty" role="status">
            {needle.length < 2
              ? "Enter at least two characters to search resources."
              : "No matching records."}
          </div>
        )
      )}
      <p id="command-instructions" className="command-instructions">
        <kbd>
          <ArrowUp size={11} />
          <ArrowDown size={11} />
        </kbd>{" "}
        Move
        <kbd>Enter</kbd> Open
        <kbd>Esc</kbd> Close
      </p>
    </Dialog>
  );
}
