import { enqueueWork } from "./durable-jobs.js";
import { Router } from "express";
import { z } from "zod";
import { env } from "../../../packages/config/env.js";
import { id, type Evidence } from "../../../packages/shared/contracts.js";
import { Chunks, Documents, Versions } from "./db.js";
import { requireRole } from "./auth.js";
import { localEmbeddings, vectorCosine } from "./local-embeddings.js";
import { audit, broadcast, findOr404, HttpError, parse, redactText } from "./runtime.js";

const investigationFailure = z.object({
  detail: z.object({
    code: z.enum(["provider_timeout", "provider_http", "configuration", "invalid_output"]),
  }),
});
const investigationFailureMessages = {
  provider_timeout: "AI provider did not respond before the deadline.",
  provider_http: "AI provider returned an upstream error.",
  configuration: "AI provider configuration is incomplete.",
  invalid_output: "AI provider output did not pass investigation validation.",
};

export class InvestigationProviderError extends HttpError {
  constructor(public readonly failure: keyof typeof investigationFailureMessages) {
    super(502, investigationFailureMessages[failure]);
  }
}

export async function aiRequest(
  path: "/investigate" | "/plan" | "/assistant" | "/embed" | "/extract",
  data: unknown,
  timeout = 35000,
  signal?: AbortSignal,
) {
  const timeoutSignal = AbortSignal.timeout(timeout);
  const response = await fetch(new URL(path, env.AI_URL), {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json", "x-internal-secret": env.AI_SHARED_SECRET },
    body: JSON.stringify(data),
    signal: signal ? AbortSignal.any([timeoutSignal, signal]) : timeoutSignal,
  });
  if (!response.ok) {
    if (path === "/investigate" && response.status === 502) {
      const result = investigationFailure.safeParse(await response.json().catch(() => null));
      if (result.success) throw new InvestigationProviderError(result.data.detail.code);
    }
    throw new HttpError(
      response.status === 422 ? 422 : 502,
      response.status === 422
        ? "The AI service could not process this input."
        : "AI service temporarily unavailable.",
    );
  }
  return response.json() as Promise<unknown>;
}
export function chunkText(value: string, size = 900, overlap = 120) {
  if (overlap < 0 || size <= overlap || size < 1) throw new Error("Invalid chunk settings.");
  const text = value
    .normalize("NFKC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  const chunks: string[] = [];
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + size, text.length);
    if (end < text.length) {
      const boundary = text.lastIndexOf(" ", end);
      if (boundary > offset + size * 0.65) end = boundary;
    }
    chunks.push(text.slice(offset, end).trim());
    if (end >= text.length) break;
    offset = end - overlap;
  }
  return chunks.filter(Boolean);
}
export async function indexDocument(orgId: string, documentId: string, version: number) {
  const doc = await Documents.findOne({ _id: documentId, orgId, version }).lean();
  if (!doc) {
    await Chunks.deleteMany({ orgId, documentId, version });
    return;
  }
  const texts = chunkText(doc.text);
  const vectors = process.env.ATLAS_VECTOR_INDEX ? await getEmbeddings(texts) : [];
  const localVectors: number[][] = [];
  if (env.LOCAL_EMBEDDING_MODEL && !process.env.ATLAS_VECTOR_INDEX) {
    for (let start = 0; start < texts.length; start += 16) {
      const batch = texts.slice(start, start + 16).map((text) => doc.title + "\n" + text);
      const embedded = await localEmbeddings(batch, 10_000);
      if (!embedded.length) break;
      localVectors.push(...embedded);
    }
  }
  if (texts.length)
    await Chunks.bulkWrite(
      texts.map((text, ordinal) => ({
        updateOne: {
          filter: { orgId, documentId, version, ordinal },
          update: {
            $set: {
              title: doc.title,
              text,
              tags: doc.tags,
              ...(vectors[ordinal] ? { embedding: vectors[ordinal] } : {}),
              ...(localVectors[ordinal]
                ? {
                    localEmbedding: localVectors[ordinal],
                    localEmbeddingModel: env.LOCAL_EMBEDDING_MODEL,
                  }
                : {}),
            },
          },
          upsert: true,
        },
      })),
    );
  const result = await Documents.updateOne(
    { orgId, _id: documentId, version },
    { $set: { state: "ready" } },
  );
  await Chunks.deleteMany({
    orgId,
    documentId,
    version: result.matchedCount ? { $lt: version } : version,
  });
  await broadcast(orgId, "knowledge");
}
async function getEmbeddings(texts: string[]) {
  const all: number[][] = [];
  for (let start = 0; start < texts.length; start += 16) {
    const batch = texts.slice(start, start + 16);
    const result = z
      .object({ vectors: z.array(z.array(z.number()).min(1).max(4096)).length(batch.length) })
      .parse(await aiRequest("/embed", { texts: batch }));
    const dimensions = all[0]?.length ?? result.vectors[0].length;
    if (result.vectors.some((vector) => vector.length !== dimensions))
      throw new HttpError(502, "Embedding dimensions were inconsistent.");
    all.push(...result.vectors);
  }
  return all;
}
const stop = new Set([
  "have",
  "their",
  "about",
  "this",
  "that",
  "from",
  "with",
  "what",
  "which",
  "the",
  "why",
  "for",
  "are",
]);
export function retrievalTerms(text: string, maxTerms = 14) {
  return [
    ...new Set(
      (text.toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu) ?? []).filter((term) => !stop.has(term)),
    ),
  ]
    .slice(0, maxTerms)
    .join(" ");
}
type RetrievalChunk = {
  _id: string;
  documentId: string;
  version: number;
  title: string;
  text: string;
};
type RetrievalScope = { service: string; environment: string };

export function matchesKnowledgeScope(tags: string[], scope: RetrievalScope) {
  const normalized = tags.map((tag) => tag.trim().toLowerCase());
  return (["service", "environment"] as const).every((dimension) => {
    const prefix = dimension + ":";
    const scoped = normalized.filter((tag) => tag.startsWith(prefix));
    return !scoped.length || scoped.includes(prefix + scope[dimension].trim().toLowerCase());
  });
}

export function fuseSearchResults<T extends { _id: string }>(lexical: T[], vector: T[]) {
  const ranked = new Map<string, { item: T; score: number }>();
  for (const results of [lexical, vector]) {
    const seen = new Set<string>();
    results.forEach((item, index) => {
      if (seen.has(item._id)) return;
      seen.add(item._id);
      const previous = ranked.get(item._id);
      ranked.set(item._id, { item, score: (previous?.score ?? 0) + 1 / (20 + index + 1) });
    });
  }
  return [...ranked.values()].sort((a, b) => b.score - a.score).map(({ item }) => item);
}

export async function retrieve(
  orgId: string,
  query: string,
  limit = 8,
  tag?: string,
  scope?: RetrievalScope,
  strategy?: "lexical" | "semantic" | "hybrid",
) {
  const terms = retrievalTerms(query);
  const filter = { orgId, ...(tag ? { tags: tag } : {}) };
  const index = process.env.ATLAS_VECTOR_INDEX;
  const preferSemantic =
    strategy === undefined && !index && env.LOCAL_RETRIEVAL_MODE === "semantic";
  const lexical =
    terms && strategy !== "semantic"
      ? Chunks.find(
          { ...filter, $text: { $search: terms } },
          { score: { $meta: "textScore" }, title: 1, text: 1, version: 1, documentId: 1 },
        )
          .sort({ score: { $meta: "textScore" } })
          .limit(40)
          .maxTimeMS(4000)
          .lean()
          .exec()
      : Promise.resolve([]);
  async function vectorSearch(): Promise<RetrievalChunk[]> {
    if (strategy === "lexical") return [];
    try {
      if (!index) {
        if (!env.LOCAL_EMBEDDING_MODEL) return [];
        const candidates = await Chunks.find({
          ...filter,
          localEmbeddingModel: env.LOCAL_EMBEDDING_MODEL,
        })
          .select("_id title text version documentId +localEmbedding")
          .sort({ createdAt: -1, _id: 1 })
          .limit(256)
          .maxTimeMS(1500)
          .lean();
        if (!candidates.length) return [];
        const [queryVector] = await localEmbeddings([query.slice(0, 1000)], 2500);
        if (!queryVector) return [];
        return candidates
          .map(({ _id, title, text, version, documentId, localEmbedding }) => ({
            chunk: { _id, title, text, version, documentId },
            score: vectorCosine(queryVector, localEmbedding ?? []),
          }))
          .filter(({ score }) => Number.isFinite(score))
          .sort((a, b) => b.score - a.score)
          .map(({ chunk }) => chunk);
      }
      const [queryVector] = await getEmbeddings([query.slice(0, 1000)]);
      return await Chunks.aggregate<RetrievalChunk>([
        {
          $vectorSearch: {
            index,
            path: "embedding",
            queryVector,
            filter,
            numCandidates: 120,
            limit: 40,
          },
        },
        { $project: { title: 1, text: 1, version: 1, documentId: 1 } },
      ]).option({ maxTimeMS: 3000 });
    } catch {
      return [];
    }
  }
  const [lexicalCandidates, vectorCandidates] = await Promise.all([lexical, vectorSearch()]);
  const candidateIds = [
    ...new Set([...lexicalCandidates, ...vectorCandidates].map((chunk) => chunk.documentId)),
  ];
  if (!candidateIds.length)
    return { items: [], mode: strategy === "semantic" ? "semantic unavailable" : "lexical" };
  const current = await Documents.find({
    orgId,
    _id: { $in: candidateIds },
    state: "ready",
  })
    .select(scope ? "version tags" : "version")
    .lean();
  const versions = new Map(
    current
      .filter((doc) => !scope || matchesKnowledgeScope(doc.tags ?? [], scope))
      .map((doc) => [doc._id, doc.version]),
  );
  const queryTerms = terms ? terms.split(" ") : [];
  const queryPhrases = queryTerms.slice(1).map((term, index) => queryTerms[index] + " " + term);
  const termWeights = queryTerms.map((term) => (/[_\d]/.test(term) ? 2 : 1));
  const ranked = lexicalCandidates
    .filter((chunk) => versions.get(chunk.documentId) === chunk.version)
    .map((chunk, rank) => {
      const title = new Set(retrievalTerms(chunk.title).split(" "));
      const body = new Set(retrievalTerms(chunk.text, 256).split(" "));
      const excerpt = " " + chunk.text.toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, " ") + " ";
      const overlap = queryTerms.reduce(
        (score, term, index) =>
          score + termWeights[index] * ((title.has(term) ? 0.75 : 0) + (body.has(term) ? 1 : 0)),
        0,
      );
      const phraseCount = queryPhrases.filter((phrase) =>
        excerpt.includes(" " + phrase + " "),
      ).length;
      return { chunk, score: overlap + phraseCount + 0.5 / (rank + 1) };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ chunk }) => chunk);
  const vectors = vectorCandidates.filter(
    (chunk) => versions.get(chunk.documentId) === chunk.version,
  );
  const semanticModel = index ? process.env.EMBEDDING_MODEL : env.LOCAL_EMBEDDING_MODEL;
  const mode = vectors.length
    ? (strategy === "semantic" || preferSemantic ? "" : "hybrid ") +
      (semanticModel ? "semantic" : "hashed vector")
    : strategy === "semantic"
      ? "semantic unavailable"
      : "lexical";
  const results = vectors.length
    ? preferSemantic
      ? vectors
      : fuseSearchResults(ranked, vectors.slice(0, 40))
    : ranked;
  const seen = new Set<string>();
  const items = results
    .flatMap((chunk) => {
      if (seen.has(chunk.documentId)) return [];
      seen.add(chunk.documentId);
      return [chunk];
    })
    .slice(0, Math.min(limit, 8));
  return { items, mode };
}
export const toKnowledgeEvidence = (item: {
  _id: string;
  documentId: string;
  version: number;
  title: string;
  text: string;
}): Evidence => ({
  id: "runbook:" + item._id,
  type: "runbook",
  title: item.title,
  content: item.text,
  href: "/knowledge?record=" + item.documentId + "&version=" + item.version,
});

const input = z
  .object({
    title: z.string().trim().min(3).max(150),
    kind: z.enum(["markdown", "text", "pdf", "resolution"]),
    text: z.string().max(50000).optional(),
    base64: z.string().max(2800000).optional(),
    tags: z.array(z.string().trim().min(2).max(35)).max(12).default([]),
  })
  .strict();
async function documentData(body: unknown) {
  const { base64, ...data } = parse(input, body);
  let text = data.text?.trim();
  if (data.kind === "pdf") {
    if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
      throw new HttpError(400, "Upload a valid PDF.");
    const { text: extracted } = z
      .object({ text: z.string().max(50000) })
      .parse(await aiRequest("/extract", { base64 }, 20000));
    text = extracted.trim();
  }
  if (!text || text.length < 8)
    throw new HttpError(400, "Add at least eight characters of searchable text.");
  return {
    ...data,
    title: redactText(data.title),
    tags: data.tags.map(redactText),
    text: redactText(text),
  };
}
export const knowledgeRouter = Router();
knowledgeRouter.get("/knowledge", async (req, res) => {
  const { q, tag, record, version } = parse(
    z
      .object({
        q: z.string().trim().max(300).optional(),
        tag: z.string().trim().max(35).optional(),
        record: id.optional(),
        version: z.coerce.number().int().positive().optional(),
      })
      .strict(),
    req.query,
  );
  const { orgId } = req.tenant;
  if (q) return res.json(await retrieve(orgId, q, 15, tag));
  if (record) {
    const current = await findOr404(Documents.findOne({ _id: record, orgId }).lean());
    const versions = await Versions.find({ orgId, documentId: record })
      .select("version createdAt title")
      .sort({ version: -1 })
      .limit(50)
      .lean();
    const selected =
      version && version !== current.version
        ? await findOr404(Versions.findOne({ orgId, documentId: record, version }).lean())
        : current;
    return res.json({
      document: {
        ...current,
        title: selected.title,
        text: selected.text,
        tags: selected.tags,
        version: selected.version,
      },
      versions,
    });
  }
  res.json(
    await Documents.find({ orgId, ...(tag ? { tags: tag } : {}) })
      .select("-text")
      .sort({ updatedAt: -1 })
      .limit(200)
      .lean(),
  );
});
knowledgeRouter.post("/knowledge", requireRole("engineer"), async (req, res) => {
  const { orgId } = req.tenant;
  if ((await Documents.countDocuments({ orgId })) >= 200)
    throw new HttpError(409, "Document limit reached.");
  const data = await documentData(req.body);
  const document = await Documents.create({ orgId, ...data, version: 1, state: "pending" });
  try {
    await Versions.create({
      orgId,
      documentId: document._id,
      title: data.title,
      text: data.text,
      tags: data.tags,
      version: 1,
    });
  } catch (error) {
    await Documents.deleteOne({ orgId, _id: document._id });
    throw error;
  }
  await enqueueDocument(orgId, document._id, 1);
  await audit(orgId, "Document added", document.title, req.identity.userId, document._id);
  res.status(202).json(document);
});
async function enqueueDocument(orgId: string, documentId: string, version: number) {
  try {
    await enqueueWork(
      "index",
      { orgId, documentId, version },
      { jobId: "index-" + documentId + "-" + version },
    );
  } catch (error) {
    await Documents.updateOne({ orgId, _id: documentId, version }, { $set: { state: "failed" } });
    throw error;
  }
}
knowledgeRouter.put("/knowledge/:documentId", requireRole("engineer"), async (req, res) => {
  const documentId = parse(id, req.params.documentId);
  const { orgId } = req.tenant;
  const current = await findOr404(Documents.findOne({ _id: documentId, orgId }).lean());
  const data = await documentData(req.body);
  const version = current.version + 1;
  const next = await Documents.findOneAndUpdate(
    { orgId, _id: documentId, version: current.version },
    { $set: { ...data, version, state: "pending" } },
    { new: true },
  ).lean();
  if (!next) throw new HttpError(409, "Document changed. Reload and retry.");
  const { title, text, tags } = data;
  await Versions.create({ orgId, documentId, title, text, tags, version });
  if (!(await Documents.exists({ orgId, _id: documentId }))) {
    await Versions.deleteOne({ orgId, documentId, version });
    throw new HttpError(404, "Document was removed.");
  }
  await enqueueDocument(orgId, documentId, version);
  await audit(orgId, "Document version added", title, req.identity.userId, documentId);
  res.status(202).json(next);
});
knowledgeRouter.delete("/knowledge/:documentId", requireRole("engineer"), async (req, res) => {
  const documentId = parse(id, req.params.documentId);
  const { orgId } = req.tenant;
  const result = await Documents.findOneAndDelete({ _id: documentId, orgId }).lean();
  await Promise.all([
    Versions.deleteMany({ orgId, documentId }),
    Chunks.deleteMany({ orgId, documentId }),
  ]);
  if (result) await audit(orgId, "Document removed", result.title, req.identity.userId, documentId);
  await broadcast(orgId, "knowledge");
  res.sendStatus(204);
});
