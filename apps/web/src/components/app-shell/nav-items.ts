import {
  ArrowLeftRightIcon,
  ChartPieIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  type LucideIcon,
  PiggyBankIcon,
  RepeatIcon,
  SettingsIcon,
  TargetIcon,
  WaypointsIcon,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Shown in the bottom tab bar on phones. */
  mobileTab?: boolean;
};

export const mainNav: NavItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboardIcon, mobileTab: true },
  { title: "Accounts", href: "/accounts", icon: LandmarkIcon, mobileTab: true },
  { title: "Transactions", href: "/transactions", icon: ArrowLeftRightIcon, mobileTab: true },
  { title: "Budget", href: "/budget", icon: PiggyBankIcon, mobileTab: true },
  { title: "Reports", href: "/reports", icon: ChartPieIcon, mobileTab: true },
  // Not in the phone tab bar (it is full); on small screens it is in the sidebar menu.
  { title: "Cash Flow", href: "/cash-flow", icon: WaypointsIcon },
  { title: "Recurring", href: "/recurring", icon: RepeatIcon },
  { title: "Goals", href: "/goals", icon: TargetIcon },
  { title: "Forecasting", href: "/forecasting", icon: WaypointsIcon },
];

export const secondaryNav: NavItem[] = [
  { title: "Settings", href: "/settings", icon: SettingsIcon },
];

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
