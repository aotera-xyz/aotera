"use client";

import { useState } from "react";

/* Numbered accordion with an orange dot on the open item (the reference's FAQ). Answers are in the HTML, so they read without JS. */
export function Faq({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState(0);
  return (
    <div data-testid="faq">
      {items.map((it, i) => (
        <div key={it.q} className="faq-item" data-open={open === i}>
          <button type="button" className="faq-q" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
            <span className="n num">{String(i + 1).padStart(2, "0")}</span>
            <span>{it.q}</span>
            <span className="d" aria-hidden="true" />
          </button>
          <div className="faq-a">
            <div>
              <p>{it.a}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
