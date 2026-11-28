/* Inner page header in the reference's section style: a small-caps label, a light headline, a lead paragraph. */
export function PageHead({ label, title, lead, children }: { label: string; title: string; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="page-top relative overflow-clip">
      <div className="hero-glow" style={{ top: "-70%", width: 900, height: 900, opacity: 0.55, WebkitMaskImage: "linear-gradient(#000 55%, transparent 80%)", maskImage: "linear-gradient(#000 55%, transparent 80%)" }} aria-hidden="true" />
      <div className="wrap-wide relative" data-rise="">
        <p className="label m-0">{label}</p>
        <h1 className="t-h2 mt-5 max-w-[980px]">{title}</h1>
        {lead ? <div className="mt-6 max-w-[760px] text-[16px] leading-relaxed text-[var(--muted)]">{lead}</div> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </section>
  );
}
