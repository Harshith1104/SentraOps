import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Boxes,
  ChevronDown,
  Copy,
  Download,
  GitBranch,
  KeyRound,
  ListFilter,
  Network,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  can,
  environments,
  levels,
  type Application,
  type Deployment,
  type Incident,
  type LogEvent,
  type Service,
} from "../../../packages/shared/contracts.js";
import { apiError, download, queryString, useRead, useWrite } from "./state.js";
import {
  Badge,
  calendar,
  Dialog,
  Empty,
  Field,
  form,
  Heading,
  Inspector,
  Pagination,
  Panel,
  Problem,
  relative,
  Select,
  Skeleton,
  stringValue,
  Submit,
  titleCase,
  useToast,
  useWorkspace,
} from "./ui.js";

import { ServiceTopology } from "./topology.js";

interface Key {
  _id: string;
  value?: string;
  name: string;
  prefix: string;
  revokedAt?: string;
  createdAt?: string;
}
const environmentsSelect = environments.map((value) => ({ value, label: titleCase(value) }));
const serviceTypes = ["api", "worker", "database", "frontend", "dependency"];

export function Applications() {
  const { path, org } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const applications = useRead<Application[]>(path("/applications"));
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<Application>();
  const [github, setGithub] = useState<Application>();
  const [keyValue, setKeyValue] = useState<Key>();
  const [keysFor, setKeysFor] = useState<Application>();
  const [filter, setFilter] = useState("");
  const visible = applications.data?.filter((item) =>
    (item.name + " " + item.description).toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const record = params.get("record");
  const target = applications.data?.find((entry) => entry._id === record);
  const allowed = can(org.role, "engineer");
  return (
    <>
      <Heading
        title="Applications"
        text="Register workloads and manage scoped credentials for telemetry ingestion."
        action={
          allowed && (
            <button className="button primary" onClick={() => setAdding(true)}>
              <Plus size={17} /> Register application
            </button>
          )
        }
      />
      {applications.error && (
        <Problem message={apiError(applications.error)} retry={() => void applications.refetch()} />
      )}
      {!record && Boolean(applications.data?.length) && (
        <div className="toolbar">
          <label className="search-field">
            <Search size={16} />
            <input
              aria-label="Filter applications"
              placeholder="Filter applications"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
        </div>
      )}
      {applications.isLoading ? (
        <Panel>
          <Skeleton />
        </Panel>
      ) : record && !applications.error ? (
        target ? (
          <ApplicationSummary
            entry={target}
            onBack={() => setParams({})}
            onKeys={allowed ? () => setKeysFor(target) : undefined}
            onEdit={allowed ? () => setEdit(target) : undefined}
            onGitHub={can(org.role, "admin") && !target.demo ? () => setGithub(target) : undefined}
          />
        ) : (
          <Empty
            title="Application unavailable"
            action={<Link to="/applications">Back to applications</Link>}
          />
        )
      ) : visible?.length ? (
        <div className="registry-list">
          {visible.map((entry) => (
            <Panel className="entity-card" key={entry._id}>
              <div className="entity-top">
                <span className="entity-icon">
                  <Boxes size={21} />
                </span>
                {entry.demo && <Badge value="demo" text="Simulated" />}
              </div>
              <h2>
                <Link to={"/applications?record=" + entry._id}>{entry.name}</Link>
              </h2>
              <p>{entry.description || "Application telemetry and registered services."}</p>
              {entry.repository && (
                <p className="mono muted">
                  <GitBranch size={14} /> {entry.repository}
                </p>
              )}
              <div className="entity-actions">
                <Link className="button secondary small" to={"/services?appId=" + entry._id}>
                  <Network size={15} /> Services
                </Link>
                {allowed && (
                  <>
                    <button className="button secondary small" onClick={() => setKeysFor(entry)}>
                      <KeyRound size={15} /> Keys
                    </button>
                    <button
                      className="icon-button"
                      aria-label={"Edit " + entry.name}
                      title="Edit application"
                      onClick={() => setEdit(entry)}
                    >
                      <Pencil size={15} />
                    </button>
                  </>
                )}
                {can(org.role, "admin") && !entry.demo && (
                  <button
                    className="icon-button"
                    title="Configure GitHub"
                    aria-label={"Connect GitHub for " + entry.name}
                    onClick={() => setGithub(entry)}
                  >
                    <GitBranch size={16} />
                  </button>
                )}
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <Panel>
          <Empty
            title={filter ? "No matching applications" : "No applications registered"}
            text={
              filter
                ? "Try a different search."
                : "An application groups services and provides an ingestion credential."
            }
            action={
              allowed && (
                <button className="button primary" onClick={() => setAdding(true)}>
                  Register an application
                </button>
              )
            }
          />
        </Panel>
      )}
      {(adding || edit) && (
        <ApplicationForm
          app={edit}
          close={() => {
            setAdding(false);
            setEdit(undefined);
          }}
          saved={(key) => {
            setAdding(false);
            setEdit(undefined);
            if (key) setKeyValue(key);
          }}
        />
      )}
      {keysFor && !keyValue && (
        <KeyManager app={keysFor} close={() => setKeysFor(undefined)} issued={setKeyValue} />
      )}
      {keyValue && (
        <Dialog title="Copy ingestion key" close={() => setKeyValue(undefined)}>
          <p className="muted">
            This key is shown once. Use it as the Bearer credential when sending telemetry for
            services in this application.
          </p>
          <SecretValue value={keyValue.value ?? ""} />
          <a className="text-link" href="/api/docs/" target="_blank" rel="noreferrer">
            Open ingestion API documentation
          </a>
        </Dialog>
      )}
      {github && <GithubForm app={github} close={() => setGithub(undefined)} />}
    </>
  );
}

function ApplicationSummary({
  entry,
  onBack,
  onKeys,
  onEdit,
  onGitHub,
}: {
  entry: Application;
  onBack: () => void;
  onKeys?: () => void;
  onEdit?: () => void;
  onGitHub?: () => void;
}) {
  const { environment, path } = useWorkspace();
  const services = useRead<Service[]>(
    path("/services") + queryString({ appId: entry._id, environment }),
  );
  return (
    <>
      <button className="text-link back-to-list" onClick={onBack}>
        All applications
      </button>
      <Panel
        title={entry.name}
        subtitle={entry.description || undefined}
        action={entry.demo && <Badge value="demo" text="Simulated" />}
      >
        <div className="application-summary">
          {entry.repository && <p className="mono muted">{entry.repository}</p>}
          <div className="actions">
            <Link className="button secondary" to={"/observability?appId=" + entry._id}>
              View metrics
            </Link>
            {onKeys && (
              <button className="button secondary" onClick={onKeys}>
                Manage keys
              </button>
            )}
            {onEdit && (
              <button className="button secondary" onClick={onEdit}>
                Edit application
              </button>
            )}
            {onGitHub && (
              <button className="button secondary" onClick={onGitHub}>
                Configure GitHub
              </button>
            )}
          </div>
        </div>
      </Panel>
      <Panel title="Registered services">
        {services.isLoading ? (
          <Skeleton />
        ) : services.error ? (
          <Problem message={apiError(services.error)} retry={() => void services.refetch()} />
        ) : services.data?.length ? (
          <div className="compact-list">
            {services.data.map((service) => (
              <Link
                className="compact-row"
                key={service._id}
                to={"/services?record=" + service._id}
              >
                <span className="row-copy">
                  <strong>{service.name}</strong>
                  <small>{titleCase(service.environment)}</small>
                </span>
                <Badge value={service.health} />
              </Link>
            ))}
          </div>
        ) : (
          <Empty title="No services in scope" />
        )}
      </Panel>
    </>
  );
}
function ApplicationForm({
  app,
  close,
  saved,
}: {
  app?: Application;
  close: () => void;
  saved: (key?: Key) => void;
}) {
  const { path } = useWorkspace();
  const [write, result] = useWrite();
  const toast = useToast();
  async function submit(data: FormData) {
    try {
      const output = (await write({
        url: path("/applications" + (app ? "/" + app._id : "")),
        method: app ? "PATCH" : "POST",
        body: { name: stringValue(data, "name"), description: stringValue(data, "description") },
      }).unwrap()) as { key?: Key };
      toast(app ? "Application updated" : "Application registered");
      saved(output.key);
    } catch {
      /* The mutation error is rendered below. */
    }
  }
  return (
    <Dialog title={app ? "Edit application" : "Register application"} close={close}>
      <form className="form" onSubmit={form((data) => void submit(data))}>
        <Field label="Application name">
          <input
            autoFocus
            required
            minLength={2}
            maxLength={80}
            name="name"
            defaultValue={app?.name}
            placeholder="e.g. Commerce Platform"
          />
        </Field>
        <Field label="Description">
          <textarea name="description" maxLength={600} defaultValue={app?.description} rows={3} />
        </Field>
        {result.error && <Problem message={apiError(result.error)} />}
        <Submit busy={result.isLoading}>{app ? "Save application" : "Register application"}</Submit>
      </form>
    </Dialog>
  );
}
function SecretValue({ value }: { value: string }) {
  const toast = useToast();
  return (
    <div className="secret-value">
      <code>{value}</code>
      <button
        className="icon-button"
        title="Copy value"
        aria-label="Copy value"
        onClick={() =>
          void navigator.clipboard
            .writeText(value)
            .then(() => toast("Copied to clipboard"))
            .catch(() => toast("Clipboard access is unavailable"))
        }
      >
        <Copy size={16} />
      </button>
    </div>
  );
}
function KeyManager({
  app,
  close,
  issued,
}: {
  app: Application;
  close: () => void;
  issued: (key: Key) => void;
}) {
  const { path } = useWorkspace();
  const url = path("/applications/" + app._id + "/keys");
  const data = useRead<Key[]>(url);
  const [write, result] = useWrite();
  const [revoke, setRevoke] = useState<Key>();
  const toast = useToast();
  async function create(values: FormData) {
    try {
      issued(
        (await write({
          url,
          method: "POST",
          body: { name: stringValue(values, "name") },
        }).unwrap()) as Key,
      );
    } catch {
      /* Rendered in the dialog. */
    }
  }
  async function remove(key: Key) {
    try {
      await write({ url: url + "/" + key._id, method: "DELETE" }).unwrap();
      setRevoke(undefined);
      toast("Ingestion key revoked");
    } catch {
      /* Rendered in the dialog. */
    }
  }
  return (
    <Dialog title={"Ingestion keys · " + app.name} close={close}>
      {data.isLoading ? (
        <Skeleton />
      ) : data.error ? (
        <Problem message={apiError(data.error)} />
      ) : data.data?.length ? (
        <div className="compact-list">
          {data.data.map((key) => (
            <div className="compact-row" key={key._id}>
              <KeyRound size={16} />
              <span className="row-copy">
                <strong>{key.name}</strong>
                <small className="mono">{key.prefix}••••</small>
              </span>
              {key.revokedAt ? (
                <span className="muted">Revoked</span>
              ) : (
                <button
                  className="icon-button"
                  aria-label={"Revoke " + key.name}
                  onClick={() => setRevoke(key)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Empty title="No keys issued" />
      )}
      {revoke && (
        <div className="confirm-inline">
          <p>Revoke {revoke.name}? Clients using it will lose ingestion access.</p>
          <div className="actions">
            <button className="button secondary" onClick={() => setRevoke(undefined)}>
              Cancel
            </button>
            <button
              className="button danger"
              onClick={() => void remove(revoke)}
              disabled={result.isLoading}
            >
              Revoke key
            </button>
          </div>
        </div>
      )}
      <form className="form form-gap" onSubmit={form((values) => void create(values))}>
        <Field label="New key name">
          <input name="name" minLength={2} maxLength={80} required />
        </Field>
        {result.error && <Problem message={apiError(result.error)} />}
        <Submit busy={result.isLoading}>Issue key</Submit>
      </form>
    </Dialog>
  );
}
function GithubForm({ app, close }: { app: Application; close: () => void }) {
  const { path } = useWorkspace();
  const [write, result] = useWrite();
  const [created, setCreated] = useState<{ secret: string; path: string }>();
  async function submit(data: FormData) {
    try {
      setCreated(
        (await write({
          url: path("/applications/" + app._id + "/github"),
          method: "PUT",
          body: { repository: stringValue(data, "repository") },
        }).unwrap()) as { secret: string; path: string },
      );
    } catch {
      /* Rendered in the dialog. */
    }
  }
  return (
    <Dialog title="GitHub webhook" close={close}>
      {created ? (
        <>
          <p>
            Add a JSON webhook in GitHub for push and deployment status events. Copy this signing
            secret before closing.
          </p>
          <Field label="Webhook URL">
            <input readOnly value={window.location.origin + created.path} />
          </Field>
          <SecretValue value={created.secret} />
        </>
      ) : (
        <form className="form" onSubmit={form((data) => void submit(data))}>
          <Field label="Repository" hint="Use owner/repository. Saving rotates the signing secret.">
            <input
              name="repository"
              placeholder="owner/repository"
              defaultValue={app.repository}
              required
            />
          </Field>
          {result.error && <Problem message={apiError(result.error)} />}
          <Submit busy={result.isLoading}>Generate webhook secret</Submit>
        </form>
      )}
    </Dialog>
  );
}

export function ServicesPage() {
  const { path, org, environment } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const application = params.get("appId") ?? "";
  const record = params.get("record");
  const impact = params.get("impact") ?? undefined;
  const incident = params.get("incident") ?? undefined;
  const [filter, setFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [edit, setEdit] = useState<Service>();
  const apps = useRead<Application[]>(path("/applications"));
  const services = useRead<Service[]>(path("/services"));
  const selected = services.data?.find((entry) => entry._id === record);
  const serviceIncidents = useRead<{ items: Incident[] }>(
    path("/incidents") + queryString({ serviceId: selected?._id, hours: 168 }),
    { skip: !selected },
  );
  const appNames = new Map(apps.data?.map((item) => [item._id, item.name]));
  const visible = (services.data ?? []).filter(
    (item) =>
      (!application || item.appId === application) &&
      (!environment || item.environment === environment) &&
      item.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const allowed = can(org.role, "engineer");
  function open(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("record", id);
    else next.delete("record");
    setParams(next, { replace: !id });
  }
  function setImpact(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("impact", id);
    else next.delete("impact");
    if (impact !== id) next.delete("incident");
    setParams(next);
  }
  return (
    <>
      <Heading
        title="Services"
        text="Inspect registered components, versions, and their latest heartbeat."
        action={
          allowed && (
            <button
              className="button primary"
              onClick={() => setShowForm(true)}
              disabled={!apps.data?.length}
            >
              <Plus size={17} /> Register service
            </button>
          )
        }
      />
      <div className="toolbar">
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="Filter services"
            placeholder="Filter services"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </label>
        <Select
          label="Service application"
          value={application}
          onChange={(value) => setParams(value ? { appId: value } : {})}
          options={[
            { value: "", label: "All applications" },
            ...(apps.data ?? []).map((app) => ({ value: app._id, label: app.name })),
          ]}
        />
      </div>
      {services.error && (
        <Problem message={apiError(services.error)} retry={() => void services.refetch()} />
      )}
      <ServiceTopology
        services={visible}
        open={open}
        impactId={impact}
        incidentId={incident}
        setImpact={setImpact}
      />
      <Panel className="section-gap">
        {services.isLoading ? (
          <Skeleton />
        ) : visible.length ? (
          <div className="table-wrap" role="region" aria-label="Service registry" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Environment</th>
                  <th>Health</th>
                  <th>Version</th>
                  <th>Last heartbeat</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => (
                  <tr key={entry._id} className={selected?._id === entry._id ? "highlight" : ""}>
                    <td>
                      <button className="text-link" onClick={() => open(entry._id)}>
                        {entry.name}
                      </button>
                      <small>
                        {titleCase(entry.type)} · {appNames.get(entry.appId) ?? "Application"}
                      </small>
                    </td>
                    <td>{titleCase(entry.environment)}</td>
                    <td>
                      <Badge value={entry.health} />
                    </td>
                    <td>
                      <code>{entry.version || "—"}</code>
                    </td>
                    <td title={calendar(entry.lastHeartbeat)}>{relative(entry.lastHeartbeat)}</td>
                    <td>
                      <div className="actions">
                        <Link className="text-link" to={"/observability?serviceId=" + entry._id}>
                          Telemetry
                        </Link>
                        {allowed && (
                          <button
                            className="icon-button"
                            aria-label={"Edit " + entry.name}
                            onClick={() => setEdit(entry)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No services in this scope"
            text={
              !apps.data?.length
                ? "Register an application to add services."
                : "Register a service or change the filters."
            }
            action={
              !apps.data?.length && (
                <Link className="button secondary" to="/applications">
                  Open applications
                </Link>
              )
            }
          />
        )}
      </Panel>
      {record && (selected || !services.isFetching) && (
        <Inspector title={selected?.name ?? "Service unavailable"} close={() => open()}>
          {selected ? (
            <div className="form">
              <div className="actions">
                <Badge value={selected.health} />
                <span>{titleCase(selected.environment)}</span>
              </div>
              <p>
                {selected.description ||
                  "Registered " + titleCase(selected.type).toLowerCase() + " service"}
              </p>
              <div className="data-pair">
                <span>Last heartbeat</span>
                <strong>{calendar(selected.lastHeartbeat)}</strong>
              </div>
              <div className="data-pair">
                <span>Version</span>
                <strong>{selected.version || "—"}</strong>
              </div>
              <Field label="Service ID">
                <input readOnly value={selected._id} />
              </Field>
              <div className="actions">
                <Link className="button secondary" to={"/observability?serviceId=" + selected._id}>
                  View telemetry
                </Link>
                <Link className="button secondary" to={"/logs?serviceId=" + selected._id}>
                  View logs
                </Link>
                {allowed && (
                  <button
                    className="button secondary"
                    onClick={() => {
                      open();
                      setEdit(selected);
                    }}
                  >
                    Edit service
                  </button>
                )}
              </div>
              <h3>Recent incidents</h3>
              {serviceIncidents.error ? (
                <Problem
                  message={apiError(serviceIncidents.error)}
                  retry={() => void serviceIncidents.refetch()}
                />
              ) : serviceIncidents.isFetching && !serviceIncidents.data ? (
                <Skeleton />
              ) : serviceIncidents.data?.items.length ? (
                <div className="form">
                  {serviceIncidents.data.items.slice(0, 5).map((item) => (
                    <div className="data-pair" key={item._id}>
                      <Link className="text-link" to={"/incidents/" + item._id}>
                        {item.title}
                      </Link>
                      <Badge value={item.severity} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">No incidents recorded in the last seven days.</p>
              )}
            </div>
          ) : (
            <Empty title="Service unavailable" text="Choose a service from this workspace." />
          )}
        </Inspector>
      )}
      {(showForm || edit) && (
        <ServiceForm
          appId={application}
          edit={edit}
          apps={apps.data ?? []}
          services={services.data ?? []}
          close={() => {
            setEdit(undefined);
            setShowForm(false);
          }}
        />
      )}
    </>
  );
}
function ServiceForm({
  appId,
  edit,
  apps,
  services,
  close,
}: {
  appId: string;
  edit?: Service;
  apps: Application[];
  services: Service[];
  close: () => void;
}) {
  const { path } = useWorkspace();
  const [write, result] = useWrite();
  const toast = useToast();
  async function submit(data: FormData) {
    const body = {
      ...Object.fromEntries(data),
      ...(edit ? { dependencyIds: data.getAll("dependencyIds") } : {}),
    };
    try {
      const service = (await write({
        url: path("/services" + (edit ? "/" + edit._id : "")),
        method: edit ? "PATCH" : "POST",
        body,
      }).unwrap()) as Service;
      toast((edit ? "Service updated" : "Service registered") + " · " + service.name);
      close();
    } catch {
      /* Rendered below. */
    }
  }
  return (
    <Dialog title={edit ? "Edit service" : "Register service"} close={close}>
      <form className="form" onSubmit={form((data) => void submit(data))}>
        {!edit && (
          <Field label="Application">
            <select name="appId" defaultValue={appId || apps[0]?._id} required>
              {apps.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Service name">
          <input
            autoFocus
            name="name"
            defaultValue={edit?.name}
            required
            minLength={2}
            maxLength={80}
          />
        </Field>
        <div className="form-columns">
          <Field label="Environment">
            <select name="environment" defaultValue={edit?.environment ?? "production"}>
              {environmentsSelect.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Service type">
            <select name="type" defaultValue={edit?.type ?? "api"}>
              {serviceTypes.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Version">
          <input name="version" defaultValue={edit?.version} maxLength={100} />
        </Field>
        <Field label="Description">
          <textarea name="description" maxLength={600} defaultValue={edit?.description} rows={2} />
        </Field>
        {edit && (
          <>
            <Field
              label="Declared dependencies"
              hint="Select up to 20 registered services. Use Ctrl or Command to select multiple."
            >
              <select
                name="dependencyIds"
                multiple
                size={4}
                defaultValue={edit.dependencyIds ?? []}
              >
                {services
                  .filter((item) => item._id !== edit._id)
                  .map((item) => (
                    <option key={item._id} value={item._id}>
                      {item.name} · {titleCase(item.environment)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Service ID">
              <input readOnly value={edit._id} />
            </Field>
          </>
        )}
        {result.error && <Problem message={apiError(result.error)} />}
        <Submit busy={result.isLoading}>{edit ? "Save service" : "Register service"}</Submit>
      </form>
    </Dialog>
  );
}

export function Logs() {
  const { path, environment, org, live } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const searchText = params.get("q") ?? params.get("traceId") ?? "";
  const [draft, setDraft] = useState<{ from: string; value: string }>();
  const level = params.get("level") ?? "";
  const serviceId = params.get("serviceId") ?? "";
  const hours = params.get("hours") ?? "24";
  const page = Number(params.get("page")) || 1;
  const [exportError, setExportError] = useState("");
  const trace = params.get("traceId") ?? "";
  const record = params.get("record") ?? "";
  const inspect = params.get("inspect") ?? record;
  const services = useRead<Service[]>(path("/services"));
  const filtered = Boolean(record || trace);
  const filters = filtered
    ? { record, traceId: trace }
    : { q: searchText, serviceId, level, hours, environment };
  const apiQuery = queryString({ ...filters, page: record ? 1 : page });
  const logs = useRead<{ items: LogEvent[]; count: number; page: number }>(
    path("/logs") + apiQuery,
    { pollingInterval: live ? 0 : 12000 },
  );
  const selected = logs.data?.items.find((item) => item._id === inspect);
  const toast = useToast();
  function setFilter(key: string, value?: string, replace = false) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page" && key !== "inspect") next.delete("page");
    if (key !== "inspect") next.delete("inspect");
    setParams(next, { replace });
  }
  function search() {
    const text = (draft?.from === searchText ? draft.value : searchText).trim();
    const next = new URLSearchParams(params);
    for (const key of ["page", "record", "traceId", "inspect", "q"]) next.delete(key);
    if (text) next.set(/^[a-f0-9]{32}$/i.test(text) ? "traceId" : "q", text);
    setDraft(undefined);
    setParams(next);
  }
  function closeInspector() {
    const next = new URLSearchParams(params);
    next.delete("inspect");
    next.delete("record");
    setParams(next, { replace: true });
  }
  async function exportLogs() {
    try {
      setExportError("");
      await download(path("/logs/export") + apiQuery, "sentraops-logs.csv");
    } catch (error) {
      setExportError(apiError(error));
    }
  }
  return (
    <>
      <Heading
        title="Logs Explorer"
        text="Search structured logs and follow trace identifiers across related observations."
        action={
          can(org.role, "engineer") && (
            <button className="button secondary" onClick={() => void exportLogs()}>
              <Download size={16} /> Export CSV
            </button>
          )
        }
      />
      <div className="toolbar wrap">
        <form className="search-field" onSubmit={form(search)}>
          <Search size={16} />
          <input
            aria-label="Search logs or trace ID"
            placeholder="Search logs or trace ID"
            value={draft?.from === searchText ? draft.value : searchText}
            maxLength={100}
            onChange={(event) => setDraft({ from: searchText, value: event.target.value })}
          />
          <button type="submit" className="button secondary small">
            Search
          </button>
        </form>
        <div className="toolbar-left">
          <Select
            label="Log severity"
            value={level}
            disabled={Boolean(trace || record)}
            onChange={(value) => setFilter("level", value)}
            options={[
              { value: "", label: "All levels" },
              ...levels.map((value) => ({ value, label: value })),
            ]}
          />
          <Select
            label="Log service"
            value={serviceId}
            disabled={Boolean(trace || record)}
            onChange={(value) => setFilter("serviceId", value)}
            options={[
              { value: "", label: "All services" },
              ...(services.data ?? []).map((item) => ({ value: item._id, label: item.name })),
            ]}
          />
          <Select
            label="Log time range"
            value={hours}
            disabled={Boolean(trace || record)}
            onChange={(value) => setFilter("hours", value)}
            options={[
              { value: "1", label: "Last hour" },
              { value: "24", label: "Last 24 hours" },
              { value: "168", label: "Last 7 days" },
            ]}
          />
        </div>
      </div>
      {(trace || record) && (
        <div className="inline-banner">
          <ListFilter size={17} />
          <span>
            {trace ? "Correlated trace" : "Source record"} <code>{trace || record}</code>
          </span>
          <button
            className="text-link"
            onClick={() => {
              setDraft(undefined);
              const next = new URLSearchParams(params);
              for (const key of ["record", "traceId", "inspect", "page"]) next.delete(key);
              setParams(next);
            }}
          >
            Clear filter
          </button>
        </div>
      )}
      {(logs.error || exportError) && (
        <Problem
          message={exportError || apiError(logs.error)}
          retry={logs.error ? () => void logs.refetch() : undefined}
        />
      )}
      <Panel>
        {logs.isLoading || (logs.isFetching && !logs.data) ? (
          <Skeleton lines={7} />
        ) : logs.data?.items.length ? (
          <>
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Log records">
              <table className="logs-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Level</th>
                    <th>Service</th>
                    <th>Message</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.data.items.map((entry) => (
                    <tr
                      key={entry._id}
                      className={selected?._id === entry._id ? "highlight" : undefined}
                    >
                      <td className="mono">{calendar(entry.at)}</td>
                      <td>
                        <Badge
                          value={entry.level?.toLowerCase() ?? entry.kind}
                          text={entry.level ?? titleCase(entry.kind)}
                        />
                      </td>
                      <td>{entry.serviceName ?? entry.serviceId}</td>
                      <td className="log-text">
                        {entry.message ??
                          [
                            entry.statusCode,
                            entry.durationMs === undefined ? null : entry.durationMs + " ms",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                      </td>
                      <td>
                        <button
                          className="icon-button"
                          aria-label="Inspect log details"
                          aria-haspopup="dialog"
                          onClick={() => setFilter("inspect", entry._id)}
                        >
                          <ChevronDown size={17} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={logs.data.page}
              total={logs.data.count}
              onChange={(value) => setFilter("page", String(value))}
            />
          </>
        ) : (
          <Empty
            title="No matching observations"
            text="Try a wider window, another service, or a different search."
          />
        )}
      </Panel>
      {selected && (
        <Inspector title="Observation details" close={closeInspector}>
          <div className="form">
            <div className="actions">
              <Badge
                value={selected.level?.toLowerCase() ?? selected.kind}
                text={selected.level ?? titleCase(selected.kind)}
              />
              <time dateTime={selected.at}>{calendar(selected.at)}</time>
            </div>
            <p className="mono">{selected.message ?? titleCase(selected.kind)}</p>
            <div className="data-pair">
              <span>Service</span>
              <Link className="text-link" to={"/services?record=" + selected.serviceId}>
                {selected.serviceName ?? selected.serviceId}
              </Link>
            </div>
            {selected.traceId && (
              <>
                <Link className="text-link mono" to={"/logs?traceId=" + selected.traceId}>
                  View trace {selected.traceId}
                </Link>
                <Link className="text-link" to={"/traces?traceId=" + selected.traceId}>
                  Open request waterfall
                </Link>
              </>
            )}
            <pre className="inspector-data">
              {JSON.stringify(selected.attributes ?? {}, null, 2)}
            </pre>
            <button
              className="button secondary"
              onClick={() =>
                void navigator.clipboard
                  .writeText(JSON.stringify(selected, null, 2))
                  .then(() => toast("Observation copied"))
                  .catch(() => toast("Clipboard access is unavailable"))
              }
            >
              <Copy size={15} /> Copy observation
            </button>
          </div>
        </Inspector>
      )}
    </>
  );
}

export function DeploymentsPage() {
  const { org, environment, path } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const record = params.get("record") ?? "";
  const [showForm, setShowForm] = useState(false);
  const apps = useRead<Application[]>(path("/applications"));
  const [appId, setAppId] = useState("");
  const [deployEnvironment, setDeployEnvironment] = useState("");
  const [serviceId, setServiceId] = useState("");
  const chosenApp = appId || apps.data?.[0]?._id || "";
  const chosenEnv = deployEnvironment || environment || "production";
  const services = useRead<Service[]>(
    path("/services") + queryString({ appId: chosenApp, environment: chosenEnv }),
    { skip: !showForm || !chosenApp },
  );
  const data = useRead<Deployment[]>(
    path("/deployments") + queryString({ record, environment: record ? "" : environment }),
  );
  const [write, result] = useWrite();
  const selected = record ? data.data?.[0] : undefined;
  const related = useRead<{ items: Incident[] }>(
    path("/incidents") +
      queryString({
        serviceId: selected?.serviceId,
        appId: selected?.appId,
        environment: selected?.environment,
        hours: 168,
      }),
    { skip: !selected },
  );
  const appNames = new Map(apps.data?.map((item) => [item._id, item.name]));
  const toast = useToast();
  async function recordDeployment(formData: FormData) {
    const fields = Object.fromEntries(formData);
    const body = {
      ...fields,
      serviceId: fields.serviceId || undefined,
      commit: fields.commit || undefined,
    };
    try {
      await write({ url: path("/deployments"), method: "POST", body }).unwrap();
      setShowForm(false);
      toast("Deployment recorded");
    } catch {
      /* Rendered in form. */
    }
  }
  return (
    <>
      <Heading
        title="Deployments"
        text="Review application changes and correlate release timing with operational signals."
        action={
          can(org.role, "engineer") && (
            <button
              className="button primary"
              disabled={!apps.data?.length}
              onClick={() => setShowForm(true)}
            >
              <Plus size={17} /> Record deployment
            </button>
          )
        }
      />
      {record && (
        <div className="toolbar">
          <button className="button secondary small" onClick={() => setParams({})}>
            Show all deployments
          </button>
        </div>
      )}
      {data.error && <Problem message={apiError(data.error)} retry={() => void data.refetch()} />}
      {data.isLoading ? (
        <Panel>
          <Skeleton />
        </Panel>
      ) : data.data?.length ? (
        <div className="stack">
          {data.data.map((entry) => (
            <Panel key={entry._id} className="deployment-entry">
              <div className="deployment-row">
                <span className="entity-icon">
                  <GitBranch size={19} />
                </span>
                <div className="row-copy">
                  <h2>
                    <Link className="text-link" to={"/deployments?record=" + entry._id}>
                      {entry.version}
                    </Link>
                  </h2>
                  <p>{entry.message || "Deployment recorded"}</p>
                  <small>
                    {appNames.get(entry.appId) ?? "Application"} · {calendar(entry.at)}
                  </small>
                </div>
                <Badge value={entry.environment} />
                <code>{entry.commit || "—"}</code>
              </div>
              {entry.files.length > 0 && (
                <details className="file-details">
                  <summary>Changed files ({entry.files.length})</summary>
                  {entry.files.map((file) => (
                    <code key={file}>{file}</code>
                  ))}
                </details>
              )}
            </Panel>
          ))}
        </div>
      ) : (
        <Panel>
          <Empty
            title="No deployments recorded"
            text="Record a deployment or connect a GitHub repository from Applications."
          />
        </Panel>
      )}
      {showForm && (
        <Dialog title="Record deployment" close={() => setShowForm(false)}>
          <form className="form" onSubmit={form((values) => void recordDeployment(values))}>
            <Field label="Application">
              <select
                name="appId"
                required
                value={chosenApp}
                onChange={(event) => {
                  setAppId(event.target.value);
                  setServiceId("");
                }}
              >
                {apps.data?.map((item) => (
                  <option key={item._id} value={item._id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Service (optional)">
              <select
                name="serviceId"
                value={serviceId}
                onChange={(event) => setServiceId(event.target.value)}
              >
                <option value="">Application-wide</option>
                {services.data?.map((item) => (
                  <option key={item._id} value={item._id}>
                    {item.name} · {item.environment}
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-columns">
              <Field label="Environment">
                <select
                  name="environment"
                  value={chosenEnv}
                  onChange={(event) => {
                    setDeployEnvironment(event.target.value);
                    setServiceId("");
                  }}
                >
                  {environmentsSelect.map((item) => (
                    <option value={item.value} key={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Version">
                <input name="version" required maxLength={120} />
              </Field>
            </div>
            <Field label="Commit SHA (optional)">
              <input name="commit" pattern="[a-fA-F0-9]{7,64}" />
            </Field>
            <Field label="Change summary">
              <textarea name="message" rows={3} maxLength={600} />
            </Field>
            {result.error && <Problem message={apiError(result.error)} />}
            <Submit busy={result.isLoading}>Record deployment</Submit>
          </form>
        </Dialog>
      )}
      {selected && (
        <Inspector
          title={"Deployment " + selected.version}
          close={() => setParams({}, { replace: true })}
        >
          <div className="form">
            <div className="actions">
              <Badge value={selected.environment} />
              <span>{titleCase(selected.source)}</span>
            </div>
            <p>{selected.message || "Deployment recorded"}</p>
            <div className="data-pair">
              <span>Recorded</span>
              <strong>{calendar(selected.at)}</strong>
            </div>
            {selected.commit && (
              <Field label="Commit SHA">
                <input readOnly value={selected.commit} />
              </Field>
            )}
            {selected.files.length > 0 && (
              <details className="file-details">
                <summary>Changed files ({selected.files.length})</summary>
                {selected.files.map((file) => (
                  <code key={file}>{file}</code>
                ))}
              </details>
            )}
            <h3>Recent incidents in the same scope</h3>
            {related.isFetching && !related.data ? (
              <Skeleton />
            ) : related.error ? (
              <Problem message={apiError(related.error)} retry={() => void related.refetch()} />
            ) : related.data?.items.length ? (
              <div className="form">
                {related.data.items.slice(0, 5).map((item) => (
                  <Link className="text-link" key={item._id} to={"/incidents/" + item._id}>
                    {item.title} · {calendar(item.detectedAt)}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted">No incidents recorded in the last seven days.</p>
            )}
          </div>
        </Inspector>
      )}
    </>
  );
}
