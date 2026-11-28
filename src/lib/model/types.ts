/* Shared types of Aotera's scenario model (model version 1). Pure data, no I/O. */

export const MODEL_VERSION = 1;

export type StrategyKind = "protective-put" | "covered-call" | "collar";
export type PathKind = "crash" | "slide" | "chop" | "dip" | "drift" | "rally" | "custom" | "history";

/** One price path of a set. Constructed paths are formulas (see paths.ts); "history" replays real Chainlink rounds. */
export type ScenarioSpec = {
  id: string;
  kind: PathKind;
  label: string;
  /** End move in percent for constructed paths ("custom" and the presets). */
  movePct?: number;
  /** history only: one Chainlink round id per day (decimal strings), oldest first, length = days + 1. */
  rounds?: string[];
  /** history only: the answers of those rounds (8 decimals, decimal strings). */
  answers?: string[];
};

export type RuleParams = {
  /** R3: put strike this far below the entry price, percent. */
  putOtmPct: number;
  /** R3: call strike this far above the entry price, percent. */
  callOtmPct: number;
  /** R4: share of the holding the option legs cover, percent (1..100). */
  coverPct: number;
  /** R1: open the legs only when the volatility input is at or below this, percent (0 = no cap). */
  volCapPct: number;
  /** R2: open the legs only when the net premium is at most this share of capital, percent (0 = no limit). */
  budgetPct: number;
  /** R5: sell the put early once its modelled value reaches this multiple of the premium paid (0 = never). */
  takeProfitX: number;
};

/** Everything a set is computed from. Its canonical JSON text is committed on chain (keccak256 = inputsHash). */
export type SetInputs = {
  app: "aotera";
  model: number;
  underlying: {
    label: string;
    /** Chainlink proxy on Robinhood Chain, or "" for a manual price. */
    feed: string;
    /** Round whose answer is the entry price ("0" for a manual price). */
    anchorRound: string;
    /** Entry price, 8 decimals, decimal string. */
    spotE8: string;
    /** Unix seconds of that round (0 for manual). */
    spotAt: number;
  };
  strategy: StrategyKind;
  capitalUsd: number;
  days: number;
  ratePct: number;
  vol: { source: "realized" | "manual"; pct: number; window?: number };
  rules: RuleParams;
  scenarios: ScenarioSpec[];
};

/** The on-chain struct AoteraPayoff.Scenario, field for field. */
export type LeafScenario = {
  index: number;
  strategy: number;
  flags: number;
  coverBps: number;
  units: bigint;
  s0: bigint;
  sT: bigint;
  putStrike: bigint;
  putPremium: bigint;
  putExitValue: bigint;
  callStrike: bigint;
  callPremium: bigint;
  feed: `0x${string}`;
  anchorRound: bigint;
  fromRound: bigint;
  toRound: bigint;
  holdPnl: bigint;
  strategyPnl: bigint;
};

export type Stage = "Gate" | "Strike" | "Size" | "Exit" | "Expiry" | "Observe";

export type Decision = {
  day: number;
  rule: string;
  stage: Stage;
  verdict: "pass" | "block" | "set" | "fire" | "hold" | "settle" | "note";
  text: string;
  inputs: [string, string][];
  /** USD moved by this decision (negative = paid), when it moves anything. */
  cashUsd?: number;
};

export type DayPoint = {
  day: number;
  price: number;
  hold: number;
  strategy: number;
  /** Modelled value per unit of the put leg (0 without a put), and its time value. */
  putValue: number;
  putTimeValue: number;
};

export type ScenarioResult = {
  spec: ScenarioSpec;
  pricesE8: bigint[];
  series: DayPoint[];
  decisions: Decision[];
  leaf: LeafScenario;
  metrics: {
    endMovePct: number;
    holdPnl: number;
    strategyPnl: number;
    diff: number;
    premiumPaid: number;
    premiumReceived: number;
    putPayout: number;
    callOwed: number;
    timeValuePaid: number;
    maxDdHold: number;
    maxDdStrategy: number;
    exitDay: number | null;
    decidedBy: string;
  };
};

export type SetResult = {
  inputs: SetInputs;
  inputsText: string;
  inputsHash: `0x${string}`;
  units: bigint;
  hedgedUnits: bigint;
  hedged: boolean;
  putStrike: bigint;
  callStrike: bigint;
  putPremium: bigint;
  callPremium: bigint;
  setDecisions: Decision[];
  scenarios: ScenarioResult[];
  leaves: `0x${string}`[];
  root: `0x${string}`;
};
