/* Number formatting for the studio. */
export const money = (n: number, d = 2) => `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const signed = (n: number, d = 2) => `${n > 0 ? "+" : n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const pct = (n: number, d = 1) => `${n > 0 ? "+" : ""}${n.toFixed(d)} %`;
export const tone = (n: number) => (n > 0.004 ? "pos" : n < -0.004 ? "neg" : "");
export const e8 = (v: bigint, d = 2) => (Number(v) / 1e8).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const ageText = (unix: number) => {
  if (!unix) return "—";
  const s = Math.max(0, Math.round(Date.now() / 1000 - unix));
  if (s < 90) return `${s} s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};
