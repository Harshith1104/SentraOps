import { z } from "zod";
import { env } from "../../../packages/config/env.js";

const embeddings = z.object({
  embeddings: z.array(z.array(z.number()).min(1).max(1024)).min(1).max(16),
});
let running = 0;

export async function localEmbeddings(texts: string[], timeoutMs: number) {
  if (!env.LOCAL_EMBEDDING_MODEL || running >= 2) return [];
  running++;
  try {
    const response = await fetch("http://127.0.0.1:11434/api/embed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ model: env.LOCAL_EMBEDDING_MODEL, input: texts }),
    });
    if (!response.ok) return [];
    const parsed = embeddings.parse(await response.json()).embeddings;
    if (parsed.length !== texts.length || parsed.some((row) => row.length !== parsed[0].length))
      return [];
    return parsed;
  } catch {
    return [];
  } finally {
    running--;
  }
}

export function vectorCosine(left: number[], right: number[]) {
  if (left.length !== right.length) return Number.NEGATIVE_INFINITY;
  let dot = 0;
  let leftSquared = 0;
  let rightSquared = 0;
  for (let i = 0; i < left.length; i++) {
    dot += left[i] * right[i];
    leftSquared += left[i] ** 2;
    rightSquared += right[i] ** 2;
  }
  return leftSquared && rightSquared
    ? dot / Math.sqrt(leftSquared * rightSquared)
    : Number.NEGATIVE_INFINITY;
}
