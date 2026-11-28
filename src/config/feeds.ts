/*
 * Robinhood Chain (4663) price feeds Aotera reads. All are Chainlink standard proxies (8 decimals), listed in Chainlink's
 * reference data directory for robinhood-mainnet (https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json,
 * read 28 Nov 2026); /api/feeds reads description() of each on chain and shows it next to the price. A feed is a price of
 * the underlying asset, not a token: "NVDA / USD" is the share price feed, not a Robinhood stock token.
 * Equity feeds follow US market hours (24/5): their price does not move at weekends, and the page says how old it is.
 */

export type Underlying = {
  id: string;
  label: string;
  feed: `0x${string}`;
  kind: "crypto" | "equity";
};

export const UNDERLYINGS: Underlying[] = [
  { id: "eth", label: "ETH / USD", feed: "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9", kind: "crypto" },
  { id: "btc", label: "BTC / USD", feed: "0xa2c5184bf03d373dc9de4876eb4bce595b460251", kind: "crypto" },
  { id: "nvda", label: "NVDA / USD", feed: "0x379ec4f7c378f34a1b47e4f3cbebcbac3e8e9f15", kind: "equity" },
  { id: "aapl", label: "AAPL / USD", feed: "0x6b22a786baa607d76728168703a39ea9c99f2cd0", kind: "equity" },
  { id: "tsla", label: "TSLA / USD", feed: "0x4a1166a659a55625345e9515b32adecea5547c38", kind: "equity" },
  { id: "spy", label: "SPY / USD", feed: "0x319724394d3a0e3669269846abe664cd621f9f6a", kind: "equity" },
  { id: "qqq", label: "QQQ / USD", feed: "0x80901d846d5d7b030f26b480776ee3b29374c2ae", kind: "equity" },
  { id: "msft", label: "MSFT / USD", feed: "0x45c3c877c15e6ba2ebb19ea114ea508d14c1af2e", kind: "equity" },
  { id: "amzn", label: "AMZN / USD", feed: "0xd5a1508ced74c084ebf3cbe853e2c968fb2a651c", kind: "equity" },
  { id: "meta", label: "META / USD", feed: "0x7c38c00c30bee9378381e7b6135d7283356d71b1", kind: "equity" },
];

export const ETH_USD_FEED = UNDERLYINGS[0].feed;
export const feedById = (id: string) => UNDERLYINGS.find((u) => u.id === id) ?? null;
export const feedByAddress = (a: string) => UNDERLYINGS.find((u) => u.feed === a.toLowerCase()) ?? null;

/** Multicall3 at its usual address (code confirmed on Robinhood Chain). */
export const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
