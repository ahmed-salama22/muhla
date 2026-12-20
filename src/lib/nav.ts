// Left nav, labels and icons exactly as `NAV` in prototype/app.js; hrefs per 02-ARCHITECTURE folder layout.
export interface NavItem {
  key: string;
  label: string;
  icon: string;
  href: string;
}

export const NAV: readonly NavItem[] = [
  { key: "home", label: "Quick Search", icon: "fa-solid fa-magnifying-glass", href: "/" },
  { key: "repository", label: "Contracts", icon: "fa-regular fa-folder-open", href: "/contracts" },
  { key: "renewals", label: "Renewals", icon: "fa-regular fa-calendar", href: "/renewals" },
  {
    key: "obligations",
    label: "Obligations",
    icon: "fa-solid fa-list-check",
    href: "/obligations",
  },
  { key: "vendors", label: "Vendors", icon: "fa-regular fa-building", href: "/vendors" },
  { key: "reports", label: "AI reports", icon: "fa-solid fa-chart-column", href: "/reports" },
  { key: "agents", label: "Agents", icon: "fa-solid fa-robot", href: "/agents" },
  { key: "kb", label: "Knowledge base", icon: "fa-solid fa-book", href: "/knowledge" },
  { key: "saved", label: "Saved searches", icon: "fa-regular fa-bookmark", href: "/saved" },
];

export const INTEGRATIONS_NAV: NavItem = {
  key: "integrations",
  label: "Integrations",
  icon: "fa-solid fa-plug",
  href: "/integrations",
};

/** Which nav item is active for a path. Quick Search results (/search) belong to Quick Search. */
export function activeNavKey(pathname: string): string | null {
  if (pathname === "/" || pathname === "/search" || pathname.startsWith("/search/")) return "home";
  for (const item of [...NAV, INTEGRATIONS_NAV]) {
    if (item.href !== "/" && (pathname === item.href || pathname.startsWith(item.href + "/")))
      return item.key;
  }
  return null;
}
