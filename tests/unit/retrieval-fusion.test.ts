import { expect, test } from "vitest";
import { fuseSearchResults, matchesKnowledgeScope } from "../../apps/api/src/knowledge.js";

test("ranks agreement across retrieval methods and counts each source once per method", () => {
  const a = { _id: "lexical" };
  const b = { _id: "shared" };
  const c = { _id: "vector" };
  expect(fuseSearchResults([a, a, b], [c, b])).toEqual([b, a, c]);
  expect(fuseSearchResults([a, b], [])).toEqual([a, b]);
});

test("incident retrieval keeps generic guides and filters explicitly mismatched sources", () => {
  const scope = { service: "worker", environment: "production" };
  expect(matchesKnowledgeScope(["signal"], scope)).toBe(true);
  expect(matchesKnowledgeScope(["service:Worker", "environment:Production"], scope)).toBe(true);
  expect(matchesKnowledgeScope(["service:billing", "environment:production"], scope)).toBe(false);
  expect(matchesKnowledgeScope(["environment:staging"], scope)).toBe(false);
});
