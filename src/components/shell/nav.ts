import {
  LayoutDashboard, Radar, Users, Building2, Hotel, GraduationCap, Dumbbell, FlaskConical, Boxes, PartyPopper,
  Sparkles, CalendarClock, CalendarDays, FileText, Trophy, XCircle, UserCog, Activity, BarChart3, ArrowDownUp,
  Database, KeyRound, SlidersHorizontal, Gauge, ShieldCheck, Settings2, type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/permissions";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  permission?: Permission;
  countKey?: "followUpsDue" | "interested";
}
export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV: NavSection[] = [
  { title: "Overview", items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }] },
  {
    title: "Lead Generation",
    items: [
      { label: "Discover Leads", href: "/discover", icon: Radar, permission: "discovery.run" },
      { label: "All Leads", href: "/leads", icon: Users },
      { label: "Hospitals", href: "/industries/hospitals", icon: Building2 },
      { label: "Hotels", href: "/industries/hotels", icon: Hotel },
      { label: "Schools", href: "/industries/schools", icon: GraduationCap },
      { label: "Gyms", href: "/industries/gyms", icon: Dumbbell },
      { label: "Diagnostic Labs", href: "/industries/diagnostic-labs", icon: FlaskConical },
      { label: "Inventory Businesses", href: "/industries/inventory-businesses", icon: Boxes },
      { label: "Event Planners", href: "/industries/event-planners", icon: PartyPopper },
    ],
  },
  {
    title: "Sales CRM",
    items: [
      { label: "Interested Clients", href: "/crm/interested", icon: Sparkles, countKey: "interested" },
      { label: "Follow-ups", href: "/follow-ups", icon: CalendarClock, countKey: "followUpsDue" },
      { label: "Meetings", href: "/meetings", icon: CalendarDays },
      { label: "Proposals", href: "/proposals", icon: FileText },
      { label: "Converted Clients", href: "/crm/converted", icon: Trophy },
      { label: "Lost Leads", href: "/crm/lost", icon: XCircle },
    ],
  },
  {
    title: "Management",
    items: [
      { label: "Employees", href: "/employees", icon: UserCog, permission: "employees.manage" },
      { label: "Activities", href: "/activities", icon: Activity },
      { label: "Reports", href: "/reports", icon: BarChart3, permission: "reports.read" },
      { label: "Import / Export", href: "/import-export", icon: ArrowDownUp, permission: "leads.export" },
    ],
  },
  {
    title: "Settings",
    items: [
      { label: "Data Sources", href: "/settings/data-sources", icon: Database, permission: "settings.read" },
      { label: "API Configuration", href: "/settings/api", icon: KeyRound, permission: "settings.read" },
      { label: "Search Configuration", href: "/settings/search", icon: SlidersHorizontal, permission: "settings.read" },
      { label: "Lead Scoring", href: "/settings/scoring", icon: Gauge, permission: "settings.read" },
      { label: "User Management", href: "/settings/users", icon: ShieldCheck, permission: "users.manage" },
      { label: "Company Settings", href: "/settings/company", icon: Settings2, permission: "settings.read" },
    ],
  },
];
