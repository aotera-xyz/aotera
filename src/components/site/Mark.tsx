/*
 * Aotera mark: public/brand/mark.webp, the owner's transparent mark (orange-to-amber bars), trimmed and built by
 * referensi/tools/apply-owner-assets.mjs. Drawn as a plain <img> (not a CSS mask) so the owner's gradient stays exact, and not
 * next/image, so small sizes never render blank. Bump ?v= when the file changes.
 */
const MARK_SRC = "/brand/mark.webp?v=178afdeb";

export function MarkGlyph({ size = 28 }: { size?: number }) {
  return <img src={MARK_SRC} alt="" width={size} height={size} style={{ width: size, height: size }} data-testid="brand-mark" aria-hidden="true" />;
}

/** Lower-case wordmark next to the mark, like the reference's logo lock-up. */
export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="hd-logo">
      <MarkGlyph size={Math.round(size * 1.3)} />
      <span className="wordmark" style={{ fontSize: size }}>
        aotera
      </span>
    </span>
  );
}
