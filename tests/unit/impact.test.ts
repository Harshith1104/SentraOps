import { expect, test } from "vitest";
import { analyzeDependencies } from "../../apps/api/src/impact.js";

function node(name: string, ...dependencyIds: string[]) {
  return { _id: name, name, environment: "development", health: "unknown", dependencyIds };
}

test("returns shortest declared paths in both directions across a branching graph", () => {
  const graph = analyzeDependencies(
    [
      node("gateway", "checkout", "catalog"),
      node("catalog", "inventory"),
      node("checkout", "inventory"),
      node("inventory"),
      node("isolated"),
    ],
    ["inventory"],
  );
  expect(graph.dependents.reached).toEqual(["catalog", "checkout", "gateway"]);
  expect(graph.dependents.path("gateway")).toEqual(["gateway", "catalog", "inventory"]);
  expect(graph.dependencies.reached).toEqual([]);
  expect(graph.cycle).toBe(false);
});

test("bounds cycles and supports multiple sources without following unknown references", () => {
  const graph = analyzeDependencies(
    [node("a", "b"), node("b", "a", "outside"), node("c", "b", "d"), node("d")],
    ["a", "d"],
  );
  expect(graph.cycle).toBe(true);
  expect(graph.omitted).toBe(true);
  expect(graph.dependents.reached).toEqual(["b", "c"]);
  expect(graph.dependencies.reached).toEqual(["b"]);
  expect(graph.dependencies.path("b")).toEqual(["b", "a"]);
});
