"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "@/config/nav";
import { Wordmark } from "@/components/site/Mark";
import { CloseIcon, MenuIcon } from "@/components/site/Icons";
import { NavWallet } from "@/components/wallet/WalletButton";
import { CaBox } from "@/components/site/CaCopy";

/*
 * The reference's header: a tick ruler with an orange progress bar across the top, logo left, links centre, a pill on the right.
 * After 80 px of scroll it morphs into a floating pill in the middle of the page: only the current link keeps its label, the
 * others shrink to dots (MOTION.txt B). On the home page the links are its sections (scroll spy in Motion.tsx).
 */
const HOME_LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#matrix", label: "Matrix" },
  { href: "/#roadmap", label: "Roadmap" },
  { href: "/#faq", label: "FAQ" },
  { href: "/studio", label: "Studio" },
  { href: "/sets", label: "Ledger" },
];

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const on = () => setCompact(window.scrollY > 80);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const [seenPath, setSeenPath] = useState(path);
  if (seenPath !== path) {
    setSeenPath(path);
    setOpen(false);
  }
  const home = path === "/";
  const links = home ? HOME_LINKS : NAV;
  return (
    <header className={`hd ${compact ? "compact" : ""}`}>
      <span className="hd-ruler" aria-hidden="true" />
      <span className="hd-progress" aria-hidden="true" />
      <div className="hd-bar">
        <Link href="/" aria-label="Aotera home">
          <Wordmark size={compact ? 18 : 22} />
        </Link>
        <nav aria-label="Main" className="hd-links" data-spy={home ? "true" : undefined}>
          {links.map((n) => (
            <Link key={n.href} href={n.href} data-section={n.href.startsWith("/#") ? n.href.slice(2) : undefined} aria-current={!home && (path === n.href || path.startsWith(`${n.href}/`)) ? "page" : undefined}>
              <span className="dot" aria-hidden="true" />
              <span className="lbl">{n.label}</span>
            </Link>
          ))}
        </nav>
        <div className="hd-right">
          <CaBox compact testid="ca-pill" className="hd-ca hidden max-w-[230px] min-[1240px]:flex" />
          <NavWallet label="Connect wallet" />
          <button type="button" className="menu-btn" aria-label={open ? "Close the menu" : "Open the menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="menu-open">
            {open ? <CloseIcon size={16} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </div>
      <nav className={`mobile-nav ${open ? "open" : ""}`} aria-label="Main (small screens)" data-testid="menu">
        {[{ href: "/", label: "Home" }, ...NAV, { href: "/#faq", label: "FAQ" }].map((n) => (
          <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined} onClick={() => setOpen(false)}>
            {n.label}
          </Link>
        ))}
        <CaBox testid="menu-ca" className="mt-5" />
      </nav>
    </header>
  );
}
