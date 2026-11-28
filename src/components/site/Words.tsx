/* A paragraph whose words light up from 20 % to full white as it scrolls through the viewport (MOTION.txt F). Server-rendered
 * as plain words; Motion.tsx drives the .on class. Without JavaScript or with reduced motion the text is simply white. */
export function Words({ text, className = "" }: { text: string; className?: string }) {
  const words = text.split(/\s+/);
  return (
    <p className={className} data-words="">
      {words.map((w, i) => (
        <span key={i} className="w">
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}
