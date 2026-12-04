import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, calendar, Empty, relative } from "./ui.js";

export interface OperationalEvent {
  id: string;
  at: string;
  title: string;
  detail?: string;
  state?: string;
  href?: string;
  icon: LucideIcon;
}

export function OperationalTimeline({ entries }: { entries: OperationalEvent[] }) {
  if (!entries.length)
    return <Empty title="No events in this window" text="Recorded activity will appear here." />;
  return (
    <ol className="operational-timeline">
      {entries.map(({ id, at, title, detail, state, href, icon: Icon }) => {
        const content = (
          <>
            <span className="event-glyph">
              <Icon size={15} />
            </span>
            <span className="row-copy">
              <strong>{title}</strong>
              {detail && <small>{detail}</small>}
            </span>
            {state && <Badge value={state} />}
            <time dateTime={at} title={calendar(at)}>
              {relative(at)}
            </time>
          </>
        );
        return <li key={id}>{href ? <Link to={href}>{content}</Link> : <div>{content}</div>}</li>;
      })}
    </ol>
  );
}
