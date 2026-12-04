import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Bot,
  Copy,
  Download,
  FileText,
  MessageSquare,
  Plus,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import {
  can,
  type Evidence,
  type Incident,
  type KnowledgeDocument,
} from "../../../packages/shared/contracts.js";
import { apiError, assistantStream, queryString, save, useRead, useWrite } from "./state.js";
import {
  Badge,
  calendar,
  Dialog,
  Empty,
  Field,
  form,
  Heading,
  Panel,
  Problem,
  Select,
  Skeleton,
  stringValue,
  Submit,
  titleCase,
  useToast,
  useWorkspace,
} from "./ui.js";
import { SourceList } from "./incident-pages.js";

interface KnowledgeResult {
  mode: string;
  items: { _id: string; title: string; text: string; documentId: string; version: number }[];
}
interface DocumentResult {
  document: KnowledgeDocument;
  versions: { version: number; createdAt: string; title: string }[];
}
export function Knowledge() {
  const { org, path } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const record = params.get("record");
  const version = params.get("version");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [tag, setTag] = useState(params.get("tag") ?? "");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<KnowledgeDocument>();
  const [removing, setRemoving] = useState<KnowledgeDocument>();
  const [write, result] = useWrite();
  const toast = useToast();
  const list = useRead<KnowledgeDocument[]>(path("/knowledge"), { pollingInterval: 10000 });
  const search = useRead<KnowledgeResult>(
    path("/knowledge") + queryString({ q: params.get("q") ?? "", tag: params.get("tag") ?? "" }),
    { skip: !params.get("q") || !!record },
  );
  const detail = useRead<DocumentResult>(
    path("/knowledge") + queryString({ record: record ?? "", version: version ?? "" }),
    { skip: !record, pollingInterval: 6000 },
  );
  const allowed = can(org.role, "engineer");
  const doc = detail.data?.document;
  function openDoc(documentId: string, selectedVersion?: number) {
    setParams({
      record: documentId,
      ...(selectedVersion ? { version: String(selectedVersion) } : {}),
    });
  }
  async function remove() {
    if (!removing) return;
    try {
      await write({ url: path("/knowledge/" + removing._id), method: "DELETE" }).unwrap();
      toast("Document removed");
      setRemoving(undefined);
      setParams({});
    } catch {
      /* Rendered in the confirmation dialog. */
    }
  }
  return (
    <>
      <Heading
        title="Knowledge Base"
        text="Index runbooks, technical notes, and historical resolutions for cited investigations."
        action={
          allowed && (
            <button className="button primary" onClick={() => setOpen(true)}>
              <Plus size={17} /> Add document
            </button>
          )
        }
      />
      {record ? (
        <>
          <div className="toolbar">
            <button className="button secondary small" onClick={() => setParams({})}>
              All documents
            </button>
          </div>
          {detail.error ? (
            <Problem message={apiError(detail.error)} />
          ) : !doc ? (
            <Panel>
              <Skeleton />
            </Panel>
          ) : (
            <Panel
              title={doc.title}
              subtitle={titleCase(doc.kind) + " · " + calendar(doc.updatedAt)}
              action={<Badge value={doc.state} />}
            >
              <div className="padded stack">
                <div className="toolbar in-panel">
                  <Select
                    label="Document version"
                    value={String(doc.version)}
                    onChange={(value) => openDoc(doc._id, Number(value))}
                    options={detail.data!.versions.map((item) => ({
                      value: String(item.version),
                      label: "Version " + item.version,
                    }))}
                  />
                  {allowed && (
                    <div className="actions">
                      <button className="button secondary small" onClick={() => setEditing(doc)}>
                        Add version
                      </button>
                      <button
                        className="icon-button"
                        aria-label="Delete document"
                        onClick={() => {
                          result.reset();
                          setRemoving(doc);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>
                <div className="tag-list">
                  {doc.tags.map((value) => (
                    <span key={value}>{value}</span>
                  ))}
                </div>
                <pre className="document-text">{doc.text}</pre>
              </div>
            </Panel>
          )}
        </>
      ) : (
        <>
          <div className="toolbar wrap">
            <form
              className="search-field"
              onSubmit={form(() =>
                setParams(
                  query.trim()
                    ? { q: query.trim(), ...(tag.trim() ? { tag: tag.trim() } : {}) }
                    : {},
                ),
              )}
            >
              <Search size={16} />
              <input
                value={query}
                aria-label="Search knowledge base"
                placeholder="Search runbooks and notes"
                onChange={(event) => setQuery(event.target.value)}
                maxLength={300}
                required
              />
              <input
                className="tag-input"
                value={tag}
                aria-label="Filter by tag"
                placeholder="Tag (optional)"
                onChange={(event) => setTag(event.target.value)}
                maxLength={35}
              />
              <button className="button secondary small">Search</button>
            </form>
            {params.get("q") && (
              <button
                className="text-link"
                onClick={() => {
                  setParams({});
                  setQuery("");
                  setTag("");
                }}
              >
                Clear search
              </button>
            )}
          </div>
          {params.get("q") ? (
            <Panel
              title="Search results"
              subtitle={search.data ? "Retrieval mode · " + titleCase(search.data.mode) : undefined}
            >
              {search.isFetching ? (
                <Skeleton />
              ) : search.error ? (
                <Problem message={apiError(search.error)} />
              ) : search.data?.items.length ? (
                <div className="compact-list">
                  {search.data.items.map((item) => (
                    <button
                      className="compact-row"
                      key={item._id}
                      onClick={() => openDoc(item.documentId, item.version)}
                    >
                      <span className="entity-icon">
                        <FileText size={17} />
                      </span>
                      <span className="row-copy">
                        <strong>{item.title}</strong>
                        <small>{item.text}</small>
                      </span>
                      <span className="muted">v{item.version}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <Empty
                  title="No matching chunks"
                  text="Try a service name or a term from a runbook."
                />
              )}
            </Panel>
          ) : list.isLoading ? (
            <Panel>
              <Skeleton />
            </Panel>
          ) : list.error ? (
            <Problem message={apiError(list.error)} />
          ) : list.data?.length ? (
            <div className="card-grid">
              {list.data.map((item) => (
                <button
                  key={item._id}
                  className="panel entity-card document-card"
                  onClick={() => openDoc(item._id)}
                >
                  <div className="entity-top">
                    <span className="entity-icon">
                      <BookOpen size={20} />
                    </span>
                    <Badge value={item.state} />
                  </div>
                  <h2>{item.title}</h2>
                  <p>
                    {titleCase(item.kind)} · Version {item.version}
                  </p>
                  <div className="tag-list">
                    {item.tags.map((value) => (
                      <span key={value}>{value}</span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <Panel>
              <Empty
                title="No documents indexed"
                text="Add a Markdown runbook, a plain-text guide, or a text-based PDF."
              />
            </Panel>
          )}
        </>
      )}
      {(open || editing) && (
        <DocumentForm
          doc={editing}
          close={() => {
            setOpen(false);
            setEditing(undefined);
          }}
          saved={(id) => {
            setOpen(false);
            setEditing(undefined);
            openDoc(id);
          }}
        />
      )}
      {removing && (
        <Dialog title="Delete document" close={() => setRemoving(undefined)}>
          <p>Delete {removing.title}, its version history, and indexed chunks?</p>
          {result.error && <Problem message={apiError(result.error)} />}
          <div className="actions">
            <button className="button secondary" onClick={() => setRemoving(undefined)}>
              Cancel
            </button>
            <button
              className="button danger"
              disabled={result.isLoading}
              onClick={() => void remove()}
            >
              Delete document
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
async function encodeFile(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let value = "";
  for (let index = 0; index < bytes.length; index += 0x8000)
    value += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(value);
}
function DocumentForm({
  doc,
  close,
  saved,
}: {
  doc?: KnowledgeDocument;
  close: () => void;
  saved: (id: string) => void;
}) {
  const { path } = useWorkspace();
  const [kind, setKind] = useState(doc?.kind === "pdf" ? "text" : (doc?.kind ?? "markdown"));
  const [write, result] = useWrite();
  const [error, setError] = useState("");
  const toast = useToast();
  async function submit(data: FormData) {
    setError("");
    const file = data.get("file");
    const title = stringValue(data, "title");
    const tags = [
      ...new Set(
        stringValue(data, "tags")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      ),
    ].slice(0, 12);
    try {
      if (file instanceof File && file.size > (kind === "pdf" ? 2_000_000 : 50_000))
        throw new Error("File exceeds the size limit.");
      if (kind === "pdf" && (!(file instanceof File) || !file.size))
        throw new Error("Choose a PDF file.");
      const text =
        kind === "pdf"
          ? undefined
          : file instanceof File && file.size
            ? await file.text()
            : stringValue(data, "text");
      const value = (await write({
        url: path("/knowledge" + (doc ? "/" + doc._id : "")),
        method: doc ? "PUT" : "POST",
        body: {
          title,
          kind,
          tags,
          text,
          base64: kind === "pdf" ? await encodeFile(file as File) : undefined,
        },
      }).unwrap()) as KnowledgeDocument;
      toast("Document queued for indexing");
      saved(value._id);
    } catch (error) {
      setError(apiError(error));
    }
  }
  return (
    <Dialog title={doc ? "Add document version" : "Add document"} close={close}>
      <form className="form" onSubmit={form((data) => void submit(data))}>
        <Field label="Title">
          <input
            name="title"
            required
            minLength={3}
            maxLength={150}
            defaultValue={doc?.title}
            autoFocus
          />
        </Field>
        <Field label="Document type">
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="markdown">Markdown runbook</option>
            <option value="text">Plain text</option>
            <option value="pdf">PDF</option>
            <option value="resolution">Historical resolution</option>
          </select>
        </Field>
        <Field label="Tags" hint="Separate tags with commas.">
          <input name="tags" defaultValue={doc?.tags.join(", ")} maxLength={420} />
        </Field>
        {kind !== "pdf" && (
          <Field label="Document text">
            <textarea name="text" rows={7} maxLength={50000} defaultValue={doc?.text} />
          </Field>
        )}
        <Field
          label={kind === "pdf" ? "PDF file" : "Text or Markdown file (optional)"}
          hint={
            kind === "pdf"
              ? "Up to 2 MB and 40 pages. Text-based PDFs only."
              : "Up to 50 KB. An uploaded file replaces the text field."
          }
        >
          <input
            name="file"
            type="file"
            accept={kind === "pdf" ? ".pdf,application/pdf" : ".md,.txt,text/plain,text/markdown"}
            required={kind === "pdf"}
            key={kind}
          />
        </Field>
        {error && <Problem message={error} />}
        <Submit busy={result.isLoading}>Save and index</Submit>
      </form>
    </Dialog>
  );
}

interface ChatMessage {
  _id: string;
  role: "assistant" | "user";
  text: string;
  evidence?: Evidence[];
  mode?: string;
}
const suggestions = [
  "Which service has the highest error rate?",
  "Summarize incidents from the past 24 hours.",
  "What changed before this incident?",
  "Which runbook should I follow?",
];
function messageText(text: string) {
  return text.split(/(`[^\n`]+`|\*\*[^\n*]+\*\*)/g).map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`"))
      return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**") && part.endsWith("**"))
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    return part;
  });
}
function AssistantMessage({ text }: { text: string }) {
  return (
    <div className="assistant-prose">
      {text.split(/(```[^\n]*\n[\s\S]*?(?:\n```|$))/g).flatMap((section, index) => {
        if (section.startsWith("```")) {
          const body = section.slice(section.indexOf("\n") + 1).replace(/\n```$/, "");
          return [
            <pre key={index}>
              <code>{body}</code>
            </pre>,
          ];
        }
        return section
          .trim()
          .split(/\n{2,}/)
          .filter(Boolean)
          .map((block, blockIndex) => {
            const lines = block.split("\n");
            if (lines.every((line) => /^[-*] /.test(line))) {
              return (
                <ul key={index + "-" + blockIndex}>
                  {lines.map((line, i) => (
                    <li key={i}>{messageText(line.slice(2))}</li>
                  ))}
                </ul>
              );
            }
            return <p key={index + "-" + blockIndex}>{messageText(block)}</p>;
          });
      })}
    </div>
  );
}
export function Assistant() {
  const { org, path } = useWorkspace();
  const toast = useToast();
  const [threadId, setThreadId] = useState(() => {
    const key = "sentraops-thread-" + org._id;
    const id = localStorage.getItem(key) ?? crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  });
  const [incidentId, setIncidentId] = useState("");
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [active, setActive] = useState<AbortController>();
  useEffect(() => () => active?.abort(), [active]);
  const [progress, setProgress] = useState("");
  const [partial, setPartial] = useState("");
  const list = useRead<{ items: Incident[] }>(path("/incidents"));
  const data = useRead<ChatMessage[]>(path("/assistant") + queryString({ threadId }));
  const history = useRead<{ _id: string; title: string; updatedAt: string }[]>(
    path("/assistant/threads"),
  );
  const threads = history.data ?? [];
  const messages = data.data ?? [];
  async function send(value: string) {
    const question = value.trim();
    if (question.length < 3 || active) return;
    setError("");
    setDraft("");
    setSent(question);
    setPartial("");
    setProgress("Gathering workspace evidence…");
    const pending = new AbortController();
    setActive(pending);
    try {
      await assistantStream(
        path("/assistant"),
        { threadId, question, incidentId: incidentId || undefined },
        {
          signal: pending.signal,
          onProgress: setProgress,
          onText: (text) => setPartial((previous) => previous + text),
        },
      );
      await Promise.all([data.refetch(), history.refetch()]);
    } catch (error) {
      if (!(typeof error === "object" && error && "name" in error && error.name === "AbortError"))
        setError(apiError(error));
      setDraft(question);
    } finally {
      setActive(undefined);
      setSent("");
      setPartial("");
    }
  }
  function openThread(id: string) {
    localStorage.setItem("sentraops-thread-" + org._id, id);
    setThreadId(id);
    setDraft("");
    setError("");
  }
  function exportThread() {
    save(
      new Blob(
        [
          messages
            .map(
              (item) =>
                "## " +
                titleCase(item.role) +
                "\n\n" +
                item.text +
                (item.evidence?.length
                  ? "\n\nSources:\n" +
                    item.evidence
                      .map((entry) => "- " + entry.title + " [" + entry.id + "]")
                      .join("\n")
                  : ""),
            )
            .join("\n\n"),
        ],
        { type: "text/markdown" },
      ),
      "sentraops-conversation.md",
    );
  }
  return (
    <>
      <Heading
        title="AI Assistant"
        text="Ask operational questions about telemetry, incidents, and workspace runbooks."
        action={
          <>
            <button
              className="button secondary"
              disabled={!!active}
              onClick={() => openThread(crypto.randomUUID())}
            >
              <Plus size={16} /> New conversation
            </button>
            <button
              className="icon-button bordered"
              title="Export conversation"
              aria-label="Export conversation"
              disabled={!messages.length}
              onClick={exportThread}
            >
              <Download size={17} />
            </button>
          </>
        }
      />
      <div className="toolbar">
        {threads.length > 0 && (
          <Select
            label="Conversation history"
            value={threadId}
            onChange={openThread}
            disabled={!!active}
            options={[
              ...(!threads.some((thread) => thread._id === threadId)
                ? [{ value: threadId, label: "New conversation" }]
                : []),
              ...threads.map((thread) => ({ value: thread._id, label: thread.title })),
            ]}
          />
        )}
        <Select
          label="Assistant incident context"
          value={incidentId}
          onChange={setIncidentId}
          options={[
            { value: "", label: "Workspace context" },
            ...(list.data?.items ?? []).map((item) => ({
              value: item._id,
              label: item.serviceName + " · " + item.title,
            })),
          ]}
        />
      </div>
      <Panel className="assistant-panel">
        {(data.error || error) && (
          <Problem
            message={error || apiError(data.error)}
            retry={
              error && draft.trim().length >= 3
                ? () => void send(draft)
                : data.error
                  ? () => void data.refetch()
                  : undefined
            }
          />
        )}
        <div className="chat-content" aria-live="polite">
          {data.isLoading ? (
            <Skeleton />
          ) : !messages.length && !sent ? (
            <div className="chat-empty">
              <span className="entity-icon">
                <Sparkles size={22} />
              </span>
              <h2>Ask about your workspace</h2>
              <div className="suggestions">
                {suggestions.map((value) => (
                  <button className="button secondary" key={value} onClick={() => void send(value)}>
                    {value}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((item) => (
                <article className="chat-message" key={item._id}>
                  <span className={"chat-symbol " + item.role}>
                    {item.role === "user" ? <MessageSquare size={17} /> : <Bot size={17} />}
                  </span>
                  <div className="chat-body">
                    <div className="chat-heading">
                      <strong>{item.role === "user" ? "You" : "SentraOps"}</strong>
                      {item.mode && (
                        <small>
                          {item.mode === "deterministic"
                            ? "Deterministic evidence analysis"
                            : titleCase(item.mode)}
                        </small>
                      )}
                      <button
                        className="icon-button"
                        title="Copy message"
                        aria-label="Copy message"
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(item.text)
                            .then(() => toast("Message copied"))
                            .catch(() => toast("Clipboard access is unavailable"))
                        }
                      >
                        <Copy size={15} />
                      </button>
                    </div>
                    {item.role === "assistant" ? (
                      <AssistantMessage text={item.text} />
                    ) : (
                      <p>{item.text}</p>
                    )}
                    {item.evidence?.length ? <SourceList sources={item.evidence} compact /> : null}
                  </div>
                </article>
              ))}
              {sent && (
                <article className="chat-message">
                  <span className="chat-symbol user">
                    <MessageSquare size={17} />
                  </span>
                  <div className="chat-body">
                    <strong>You</strong>
                    <p>{sent}</p>
                    <span className="muted">{progress}</span>
                  </div>
                </article>
              )}
              {partial && (
                <article className="chat-message">
                  <span className="chat-symbol">
                    <Bot size={17} />
                  </span>
                  <div className="chat-body">
                    <strong>SentraOps</strong>
                    <AssistantMessage text={partial} />
                  </div>
                </article>
              )}
            </>
          )}
        </div>
        <form className="chat-compose" onSubmit={form(() => void send(draft))}>
          <textarea
            aria-label="Ask the operations assistant"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={1200}
            placeholder="Ask about an incident, service, or runbook…"
            rows={2}
            disabled={!!active}
          />
          {active ? (
            <button className="button secondary" type="button" onClick={() => active.abort()}>
              <Square size={15} /> Cancel
            </button>
          ) : (
            <button className="button primary" disabled={draft.trim().length < 3}>
              <Send size={16} /> Send
            </button>
          )}
        </form>
      </Panel>
    </>
  );
}
