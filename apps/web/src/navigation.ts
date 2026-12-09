import {
  Activity,
  Bell,
  BookOpen,
  Boxes,
  ChartNoAxesCombined,
  ChartGantt,
  FlaskConical,
  GitBranch,
  Layers3,
  LayoutDashboard,
  ListFilter,
  MessageSquareText,
  Network,
  Settings,
  ShieldCheck,
  Gauge,
  Siren,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { can, type Role } from "../../../packages/shared/contracts.js";

export const navigation = [
  {
    label: "Monitor",
    items: [
      { label: "Overview", route: "/overview", icon: LayoutDashboard },
      { label: "Applications", route: "/applications", icon: Boxes },
      { label: "Services", route: "/services", icon: Network },
      { label: "Observability", route: "/observability", icon: Activity },
      { label: "Reliability", route: "/reliability", icon: Gauge },
      { label: "Logs Explorer", route: "/logs", icon: ListFilter },
      { label: "Traces", route: "/traces", icon: ChartGantt },
    ],
  },
  {
    label: "Respond",
    items: [
      { label: "Incidents", route: "/incidents", icon: Siren },
      { label: "AI Investigations", route: "/investigations", icon: Sparkles },
      { label: "AI Assistant", route: "/assistant", icon: MessageSquareText },
      { label: "Knowledge Base", route: "/knowledge", icon: BookOpen },
    ],
  },
  {
    label: "Manage",
    items: [
      { label: "Deployments", route: "/deployments", icon: GitBranch },
      { label: "Analytics", route: "/analytics", icon: ChartNoAxesCombined },
      { label: "Notifications", route: "/notifications", icon: Bell },
      { label: "Team", route: "/team", icon: UsersRound },
      { label: "Audit Logs", route: "/audit", icon: ShieldCheck },
      { label: "Settings", route: "/settings", icon: Settings },
      { label: "Demo Lab", route: "/demo", icon: FlaskConical },
    ],
  },
];
export function navigationFor(role: Role) {
  return navigation.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.route !== "/audit" || can(role, "admin")),
  }));
}
export const workspaceIcon = Layers3;
