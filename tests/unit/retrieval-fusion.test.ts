import { expect, test } from "vitest";
import { fuseSearchResults } from "../../apps/api/src/knowledge.js";

test("ranks agreement across retrieval methods and counts each source once per method", () => {
  const a = { _id: "lexical" };
  const b = { _id: "shared" };
  const c = { _id: "vector" };
  expect(fuseSearchResults([a, a, b], [c, b])).toEqual([b, a, c]);
  expect(fuseSearchResults([a, b], [])).toEqual([a, b]);
});
