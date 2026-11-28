export const NAV = [
  { href: "/studio", label: "Studio" },
  { href: "/sets", label: "Ledger" },
  { href: "/method", label: "Method" },
  { href: "/token", label: "Token" },
] as const;

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/studio", "/sets", "/method", "/token"] as const;
