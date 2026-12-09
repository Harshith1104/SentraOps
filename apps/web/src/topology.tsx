import { lazy, Suspense, useState } from "react";
import { ArrowRight, Network } from "lucide-react";
import type { Service } from "../../../packages/shared/contracts.js";
import { Badge, Panel, Skeleton, titleCase } from "./ui.js";

const ImpactPanel = lazy(() =>
  import("./impact-panel.js").then(({ ImpactPanel }) => ({ default: ImpactPanel })),
);

export function ServiceTopology({
  services,
  open,
  impactId,
  incidentId,
  setImpact,
}: {
  services: Service[];
  open: (id: string) => void;
  impactId?: string;
  incidentId?: string;
  setImpact?: (id?: string) => void;
}) {
  const [focus, setFocus] = useState("");
  const visible = new Map(services.map((service) => [service._id, service]));
  const selected =
    (impactId ? visible.get(impactId) : undefined) ?? visible.get(focus) ?? services[0];
  if (!selected) return null;
  function focusService(id: string) {
    setFocus(id);
    if (impactId) setImpact?.(id);
  }
  const dependencies = (selected.dependencyIds ?? []).flatMap((id) => {
    const item = visible.get(id);
    return item ? [item] : [];
  });
  const consumers = services.filter((service) => service.dependencyIds?.includes(selected._id));
  function nodes(items: Service[]) {
    return items.map((item) => (
      <button key={item._id} className="topology-node" onClick={() => focusService(item._id)}>
        <strong>{item.name}</strong>
        <Badge value={item.health} />
      </button>
    ));
  }
  return (
    <Panel
      title="Service topology"
      subtitle="Dependencies configured by your workspace"
      className="topology"
      action={
        setImpact && (
          <button
            className="button small"
            aria-pressed={!!impactId}
            onClick={() => setImpact(impactId ? undefined : selected._id)}
          >
            {impactId ? "Hide impact" : "Analyze impact"}
          </button>
        )
      }
    >
      <div className="topology-layout">
        <nav className="topology-directory" aria-label="Topology services">
          {services.map((item) => (
            <button
              key={item._id}
              aria-pressed={selected._id === item._id}
              onClick={() => focusService(item._id)}
            >
              <Network size={14} /> <span>{item.name}</span>
              <small>{titleCase(item.environment)}</small>
            </button>
          ))}
        </nav>
        <div
          className="topology-graph"
          role="group"
          aria-label={"Configured relationships for " + selected.name}
        >
          <div className="topology-column">
            <h3>Used by</h3>
            {consumers.length ? nodes(consumers) : <span className="muted">None in scope</span>}
          </div>
          <ArrowRight
            size={17}
            className={consumers.length ? "edge" : "edge edge-empty"}
            aria-hidden="true"
          />
          <div className="topology-column topology-focus">
            <h3>Selected service</h3>
            <button className="topology-node" onClick={() => open(selected._id)}>
              <strong>{selected.name}</strong>
              <Badge value={selected.health} />
              <small>Inspect service</small>
            </button>
          </div>
          <ArrowRight
            size={17}
            className={dependencies.length ? "edge" : "edge edge-empty"}
            aria-hidden="true"
          />
          <div className="topology-column">
            <h3>Depends on</h3>
            {dependencies.length ? (
              nodes(dependencies)
            ) : (
              <span className="muted">None in scope</span>
            )}
          </div>
        </div>
      </div>
      {impactId && (
        <Suspense fallback={<Skeleton />}>
          <ImpactPanel serviceId={impactId} incidentId={incidentId} />
        </Suspense>
      )}
    </Panel>
  );
}
