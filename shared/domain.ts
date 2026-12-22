import { z } from "zod";
export const banks = ["A", "B", "C"] as const;
export type Bank = (typeof banks)[number];
export const roles = ["customer", "bankA", "bankB", "bankC", "cfis"] as const;
export type Role = "host" | (typeof roles)[number];
export const scenario = z
  .object({
    kind: z.enum(["timely", "late", "merchant", "offline"]),
    mode: z.number().int().min(0).max(3),
    amount: z.number().int().min(1).max(100000),
    device: z.number().int().min(-1).max(1),
    location: z.number().int().min(-1).max(1),
    burst: z.number().int().min(0).max(6),
  })
  .strict();
export type Scenario = z.infer<typeof scenario>;
export const defaults: Scenario = {
  kind: "timely",
  mode: 3,
  amount: 5000,
  device: 0,
  location: 0,
  burst: 0,
};
export const scenarios = {
  timely: "On-time warning",
  late: "Delayed warning",
  merchant: "Busy canteen",
  offline: "CFIS off",
};
export const modes = [
  "Local only",
  "Reviewed flags",
  "Network graph",
  "Customer intent",
];
export const action = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("prepare"),
    inputs: scenario,
    step: z.boolean().default(false),
  }),
  z.object({
    op: z.enum([
      "next",
      "finish",
      "pay",
      "refund",
      "send",
      "cancel",
      "report",
      "follow",
      "train",
      "ack",
    ]),
  }),
  z
    .object({
      op: z.literal("refer"),
      reason: z
        .enum([
          "Suspicious payment to X",
          "Customer dispute",
          "Late shared warning",
        ])
        .optional(),
    })
    .strict(),
  z.object({
    op: z.literal("withdraw"),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    op: z.literal("review"),
    bank: z.enum(banks),
    task: z.enum(["T", "M"]),
    finding: z.enum(["confirm", "clear", "open"]),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    op: z.literal("release"),
    name: z.string().regex(/^(v[12]|candidate-[0-9]+)$/),
    reason: z.string().trim().min(3).max(500),
  }),
]);
export type Action = z.input<typeof action>;
export type Prediction = {
  score: number;
  margin: number;
  bias: number;
  calibrated: number;
  anomaly: number;
  baseline: number;
  contributions: { name: string; value: number; effect: number }[];
};
export type Scores = { T: Prediction[]; M: Prediction[] };
export type Band = "Low" | "Medium" | "High";
export type Outcome = "Posted" | "Verify" | "Stopped" | "Cancelled" | "Ask";
export type Edge = {
  ref: string;
  t: number;
  from: string;
  to: string;
  a: Bank;
  b: Bank;
  amount: number;
};
export type Rule = {
  initial: Band;
  first: Band;
  final: Band;
  outcome: Outcome;
  reasons: string[];
};
export type Decision = Rule & {
  ref: string;
  model: string;
  from: string;
  to: string;
  at: number;
  amount: number;
  T: Prediction;
  M: Prediction;
  features: number[];
  rev: number;
  signal: string;
  evidence?: { id: string; rev: number; age: number; expires: number };
  reply?: string;
  median: number | null;
  ms: number;
  policy: string;
  featureVersion: string;
};
export type Review = {
  task: "T" | "M";
  finding: "confirm" | "clear" | "open";
  reason: string;
  actor: string;
  time: number;
  version: number;
};
export type BankView = {
  canReview?: boolean;
  sharing?: boolean;
  ledger: Edge[];
  decisions: Decision[];
  reviews: Review[];
  profile?: { M: Prediction; features: number[] };
  reported?: boolean;
  late?: boolean;
  referral?: string;
  referralReason?: string;
  indicatorExpires?: number;
  indicator?: string;
};
export type Finding = {
  target: string;
  bank: Bank;
  task: "T" | "M";
  category: Review["finding"];
  version: number;
  expires: number;
};
export type Pattern = {
  id: string;
  version: number;
  issued: number;
  expires: number;
  recipient: string;
  paths: {
    sender: string;
    bank: Bank;
    income: number;
    amount: number;
    count: number;
  }[];
  withdrawn?: string;
  withdrawnAt?: number;
};
export type Network = {
  clock?: number;
  edges: Edge[];
  pattern?: Pattern;
  registry: Finding[];
  online: boolean;
};
export type Customer = {
  amount: number;
  ref: string;
  merchant: boolean;
  phase: "history" | "ready" | "ask" | "done";
  outcome?: Outcome;
  reported?: boolean;
  mismatch?: boolean;
};
export type Control = {
  inputs: Scenario;
  model: string;
  clock: number;
  log: string[];
  times?: number[];
  cursor: number;
  total: number;
  owner: Bank;
};
export type State = {
  version: number;
  run: number;
  role: Role;
  customer?: Customer;
  banks?: Partial<Record<Bank, BankView>>;
  network?: Network;
  control?: Control;
  active?: string;
  previous?: string;
};
export type Fit = Record<
  Bank,
  Record<
    "T" | "M",
    {
      fit: number;
      positives: number;
      validationAP: number;
      calibration: number;
      extraReviews: number;
      payeeFields: boolean | null;
    }
  >
>;
export type Release = { name: string; score: number; fit: Fit };
export type Result = {
  n: number;
  frauds: number;
  alerts: number;
  detected: number;
  precision: number;
  recall: number;
  ap: number;
  weightedRecall: number;
  falsePer10k: number;
  prompts: number;
  genuinePrompts: number;
  stoppedFrauds: number;
  missed: number;
  budget: number;
  topDetected: number;
};
type Evaluation = {
  variants: Result[];
  accounts: Record<
    Bank,
    { slots: number; distinct: number; found: number; merchantFalse: number }
  >;
  tasks: Record<
    Bank,
    Record<
      "T" | "M",
      { test: number; positive: number; xgbAP: number; logisticAP: number }
    >
  >;
};
type Generator = {
  attempts: number;
  days: number;
  seed: number;
  accounts: number;
  merchants: number;
};
export type Report = {
  models: Record<string, Fit>;
  selected: string;
  features: string;
  policy: string;
  labels: string;
  generator: Generator;
  tests: Record<string, Evaluation>;
  lowerPrevalence: { generator: Generator; tests: Evaluation };
};
export type Explorer = {
  total: number;
  rows: (Rule & {
    ref: number;
    day: number;
    amount: number;
    T: Prediction;
    M: Prediction;
  })[];
};
export type Admin = {
  releases: Release[];
  audit: { id: number; role: string; verb: string; at: string; run: number }[];
  seats: { role: Role; claimed: boolean; expires: string }[];
  job?: { status: string; message: string };
};
export type Sample = {
  bank: Bank;
  ref: number;
  t: number;
  amount: number;
  T: number;
  M: number;
  actions: Outcome[];
};
export type Batch = { model: string; rows: Sample[]; ms: number };
