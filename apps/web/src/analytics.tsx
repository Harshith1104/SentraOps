import { useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Clock, Download, Siren, Sparkles, Timer } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Incident, MetricPoint } from "../../../packages/shared/contracts.js";
import { apiError, download, queryString, useRead } from "./state.js";
import {
  Badge,
  calendar,
  Empty,
  Heading,
  numeric,
  Panel,
  Problem,
  relative,
  Select,
  Skeleton,
  useWorkspace,
} from "./ui.js";

interface AnalyticsData {
  count: number;
  sampled: boolean;
  mttaMinutes: number | null;
  mttrMinutes: number | null;
  severities: Record<string, number>;
  trend: { at: string; count: number }[];
  impacted: [string, number][];
  history: Incident[];
  reliability: MetricPoint[];
  investigations: { _id: string; count: number; averageMs?: number }[];
}
function responseTime(minutes: number | null | undefined) {
  return typeof minutes === "number" && minutes < 1
    ? numeric(minutes * 60, " s", 1)
    : numeric(minutes, " min", 1);
}

export function Analytics() {
  const { path } = useWorkspace();
  const [hours, setHours] = useState("168");
  const [error, setError] = useState("");
  const query = useRead<AnalyticsData>(path("/analytics") + queryString({ hours }));
  const data = query.data;
  async function exportData(format: "csv" | "json") {
    try {
      setError("");
      await download(
        path("/analytics") + queryString({ hours, format }),
        "sentraops-analytics." + format,
      );
    } catch (err) {
      setError(apiError(err));
    }
  }
  return (
    <>
      <Heading
        title="Analytics"
        text="Understand incident frequency, reliability, and response times across the workspace."
        action={
          <>
            <button className="button secondary" onClick={() => void exportData("csv")}>
              <Download size={16} /> CSV
            </button>
            <button className="button secondary" onClick={() => void exportData("json")}>
              <Download size={16} /> JSON
            </button>
          </>
        }
      />
      <div className="toolbar">
        <Select
          label="Analytics time range"
          value={hours}
          onChange={setHours}
          options={[
            { value: "24", label: "Last 24 hours" },
            { value: "168", label: "Last 7 days" },
            { value: "720", label: "Last 30 days" },
            { value: "2160", label: "Last 90 days" },
          ]}
        />
      </div>
      {(query.error || error) && (
        <Problem
          message={error || apiError(query.error)}
          retry={query.error ? () => void query.refetch() : undefined}
        />
      )}
      <div className="stat-grid analytics-stats">
        {[
          {
            label: "Detected incidents",
            icon: Siren,
            value: numeric(data?.count),
            detail: data?.sampled ? "Latest 10,000 records" : "In the selected period",
          },
          {
            label: "Mean time to acknowledge",
            icon: Clock,
            value: responseTime(data?.mttaMinutes),
            detail: "From detection to first acknowledgement",
          },
          {
            label: "Mean time to resolve",
            icon: Timer,
            value: responseTime(data?.mttrMinutes),
            detail: "From detection to resolution",
          },
          {
            label: "Completed investigations",
            icon: Sparkles,
            value: data
              ? numeric(data.investigations.find((item) => item._id === "completed")?.count ?? 0)
              : "—",
            detail: "Reports validated in this period",
          },
        ].map(({ label, icon: Icon, value, detail }) => (
          <article key={label} className="stat-card">
            <div className="stat-label">
              <span className="stat-icon teal">
                <Icon size={16} />
              </span>
              {label}
            </div>
            <div className="stat-value">{value}</div>
            <p>{detail}</p>
          </article>
        ))}
      </div>
      <div className="dashboard-bottom">
        <Panel title="Incident frequency" subtitle="Daily counts based on detection time (UTC)">
          {query.isLoading ? (
            <Skeleton />
          ) : !data?.count ? (
            <Empty title="No incidents in this period" />
          ) : (
            <div className="chart-frame">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.trend} margin={{ top: 10, right: 12, left: -16, bottom: 2 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                  <XAxis
                    dataKey="at"
                    tickFormatter={(day: string) => day.slice(5)}
                    tick={{ fill: "var(--muted)", fontSize: 11 }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "var(--muted)", fontSize: 11 }}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{ background: "var(--panel)", borderColor: "var(--border)" }}
                  />
                  <Bar
                    dataKey="count"
                    name="Incidents"
                    fill="var(--accent)"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
        <Panel title="Severity distribution" subtitle="Count of incidents at each severity">
          {query.isLoading ? (
            <Skeleton />
          ) : (
            <div className="padded stack">
              {Object.entries(data?.severities ?? {}).map(([key, value]) => (
                <div className="severity-bar" key={key}>
                  <Badge value={key} />
                  <div>
                    <span
                      style={{ width: (data?.count ? (100 * value) / data.count : 0) + "%" }}
                      className={key}
                    />
                  </div>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel
          title="Request availability"
          subtitle="Observed non-5xx responses across the last seven days or selected shorter range"
        >
          {data?.reliability.some((item) => item.availability !== null) ? (
            <div className="chart-frame">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={data.reliability}
                  margin={{ top: 12, right: 12, left: -10, bottom: 2 }}
                >
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                  <XAxis
                    dataKey="at"
                    tickFormatter={(at: string) =>
                      new Date(at).toLocaleDateString([], { month: "short", day: "numeric" })
                    }
                    minTickGap={40}
                    tick={{ fill: "var(--muted)", fontSize: 11 }}
                  />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fill: "var(--muted)", fontSize: 11 }} />
                  <Tooltip
                    labelFormatter={(value) => calendar(String(value))}
                    formatter={(value) => [numeric(Number(value), "%", 2), "Availability"]}
                    contentStyle={{ background: "var(--panel)", borderColor: "var(--border)" }}
                  />
                  <Line
                    type="monotone"
                    dot={false}
                    dataKey="availability"
                    stroke="var(--accent)"
                    strokeWidth={2.2}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty title="No request observations" />
          )}
        </Panel>
        <Panel title="Most affected services">
          {data?.impacted.length ? (
            <div className="compact-list">
              {data.impacted.map(([name, count]) => (
                <div className="compact-row" key={name}>
                  <Activity size={17} />
                  <span className="row-copy">{name}</span>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No affected services" />
          )}
        </Panel>
        <Panel title="Resolution history">
          {data?.history.length ? (
            <div className="compact-list">
              {data.history.map((item) => (
                <Link className="compact-row" to={"/incidents/" + item._id} key={item._id}>
                  <span className="row-copy">
                    <strong>{item.title}</strong>
                    <small>{item.serviceName}</small>
                  </span>
                  <time>{relative(item.resolvedAt)}</time>
                </Link>
              ))}
            </div>
          ) : (
            <Empty title="No resolved incidents in this period" />
          )}
        </Panel>
        <Panel title="Investigation activity">
          {data?.investigations.length ? (
            <div className="compact-list">
              {data.investigations.map((item) => (
                <div className="compact-row" key={item._id}>
                  <Badge value={item._id} />
                  <span className="row-copy">{numeric(item.averageMs, " ms")} mean duration</span>
                  <strong>{item.count}</strong>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No investigation activity in this period" />
          )}
        </Panel>
      </div>
    </>
  );
}
