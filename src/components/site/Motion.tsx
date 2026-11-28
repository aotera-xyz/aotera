"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Site-wide scroll motion (referensi/recon-ui/MOTION.txt). Loops (rings, glow, coin, orbit, streak) are CSS keyframes in
 * globals.css; this adds what needs scroll position or timing:
 *   .hd-progress        --p = page scroll progress (the orange bar over the ruler)
 *   [data-section] nav  home scroll spy: the current section keeps its label in the compact header
 *   [data-reveal]       fades up once in view; [data-rise] staggers its children; [data-rows] staggers rows (--i)
 *   .feat-row           hairline draws in
 *   [data-words]        words light up with scroll position
 *   [data-parallax]     translateY by scroll (speed in the attribute)
 *   [data-road]         pinned roadmap: the track moves sideways while its section scrolls (wide screens only)
 *   [data-fan]          3D card fan loop (orange section)
 * Everything is visible by default: hidden start states apply only under html.motion, which MOTION_BOOT sets before paint
 * (and removes again if this script never starts). With prefers-reduced-motion nothing moves.
 */

export function Motion() {
  const path = usePathname();

  useEffect(() => {
    (window as unknown as { __aoMotion?: boolean }).__aoMotion = true;
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bar = document.querySelector<HTMLElement>(".hd-progress");
    const words = [...document.querySelectorAll<HTMLElement>("[data-words]")];
    const parallax = [...document.querySelectorAll<HTMLElement>("[data-parallax]")];
    const road = document.querySelector<HTMLElement>("[data-road]");
    const track = road?.querySelector<HTMLElement>(".road-track") ?? null;

    const sizeRoad = () => {
      if (!road || !track) return;
      if (reduced || window.innerWidth <= 900) {
        road.style.height = "";
        track.style.transform = "";
        return;
      }
      const extra = Math.max(0, track.scrollWidth - window.innerWidth);
      road.style.height = `${window.innerHeight + extra}px`;
    };
    const onScroll = () => {
      const vh = window.innerHeight;
      const max = document.documentElement.scrollHeight - vh;
      if (bar) bar.style.setProperty("--p", String(max > 0 ? Math.min(1, window.scrollY / max) : 0));
      if (reduced) return;
      for (const p of words) {
        const r = p.getBoundingClientRect();
        const k = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.35)));
        const list = p.querySelectorAll<HTMLElement>(".w");
        const lit = Math.round(k * list.length);
        list.forEach((w, i) => w.classList.toggle("on", i < lit));
      }
      for (const el of parallax) {
        const r = el.getBoundingClientRect();
        const speed = Number(el.dataset.parallax || 0.15);
        const y = Math.max(-200, Math.min(200, (r.top + r.height / 2 - vh / 2) * -speed));
        el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      }
      if (road && track && window.innerWidth > 900) {
        const r = road.getBoundingClientRect();
        const extra = Math.max(0, track.scrollWidth - window.innerWidth);
        const k = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh)));
        track.style.transform = `translate3d(${(-extra * k).toFixed(1)}px, 0, 0)`;
      }
    };
    sizeRoad();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", sizeRoad);
    onScroll();

    // Home scroll spy for the header's section links.
    const links = [...document.querySelectorAll<HTMLAnchorElement>("[data-spy] a[data-section]")];
    const spy = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          links.forEach((l) => (l.dataset.section === e.target.id ? l.setAttribute("aria-current", "true") : l.removeAttribute("aria-current")));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    links.forEach((l) => {
      const t = document.getElementById(l.dataset.section ?? "");
      if (t) spy.observe(t);
    });

    // Card fan loop.
    let fanTimer = 0;
    const fan = document.querySelector<HTMLElement>("[data-fan]");
    const cards = fan ? [...fan.querySelectorAll<HTMLElement>(".fan-card")] : [];
    const place = (shift: number) => {
      const n = cards.length;
      cards.forEach((c, i) => {
        const slot = (((i + shift) % n) + n) % n; // 0 = centre
        const side = slot % 2 === 0 ? -1 : 1;
        const depth = Math.ceil(slot / 2);
        const x = slot === 0 ? 0 : side * (120 + depth * 150 + depth * depth * 22);
        const z = -depth * 140;
        const ry = slot === 0 ? 0 : side * -18;
        c.style.transform = `translate3d(${x}px, 0, ${z}px) rotateY(${ry}deg)`;
        c.style.opacity = String(Math.max(0, 1 - depth * 0.22));
        c.style.zIndex = String(100 - depth);
      });
    };
    if (cards.length) {
      cards.forEach((c) => (c.style.transition = reduced ? "none" : "transform 1.2s cubic-bezier(.22,1,.36,1), opacity 1.2s"));
      let shift = 0;
      place(shift);
      if (!reduced) {
        let paused = false;
        fan!.addEventListener("mouseenter", () => (paused = true));
        fan!.addEventListener("mouseleave", () => (paused = false));
        fanTimer = window.setInterval(() => {
          if (paused || document.visibilityState === "hidden") return;
          shift += 1;
          place(shift);
        }, 2600);
      }
    }

    if (reduced) {
      root.classList.remove("motion");
      return () => {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", sizeRoad);
        spy.disconnect();
      };
    }
    root.classList.add("motion");

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          io.unobserve(el);
          if (el.hasAttribute("data-rows")) [...el.children].forEach((c, i) => (c as HTMLElement).style.setProperty("transition-delay", `${Math.min(i, 14) * 55}ms`));
          el.classList.add("in");
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    const SEL = "[data-reveal],[data-rise],[data-rows],.feat-row";
    const watched = new WeakSet<Element>();
    const observe = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        io.observe(el);
      });
    };
    observe(document);
    const mo = new MutationObserver((list) => {
      for (const m of list)
        m.addedNodes.forEach((n) => {
          if (n instanceof HTMLElement) {
            if (n.matches(SEL) && !watched.has(n)) {
              watched.add(n);
              io.observe(n);
            }
            observe(n);
          }
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    // A hidden tab may never deliver intersection callbacks: show everything when the page is hidden.
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
        document.querySelectorAll<HTMLElement>("[data-words] .w").forEach((w) => w.classList.add("on"));
      }
    };
    document.addEventListener("visibilitychange", onHide);
    onHide();
    return () => {
      io.disconnect();
      mo.disconnect();
      spy.disconnect();
      window.clearInterval(fanTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", sizeRoad);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [path]);

  return null;
}
