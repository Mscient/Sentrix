// UPI Guard version 3 contract. The expected digests come from the original
// renderer at 1d22051473322785dda5052268ee6895df14401a. Supply identical synthetic
// state to each renderer so server time, invite IDs and authentication stay out.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { project, freshRoom, transition } from "../api/guided/room.mjs";
import { Simulation, scenarios } from "../shared/simulation.js";
import * as panels from "../web/guided/panels.js";
import * as investigate from "../web/guided/first/investigate.js";
import * as analysis from "../web/guided/first/analysis.js";
import * as replay from "../web/guided/first/replay.js";
import * as lab from "../web/guided/views.js";
assert.match(panels.login(), /Sign in to Sentrix/);
assert.match(panels.login(), /Beyond Detection\. Into Prevention\./);
assert.match(panels.login(), /Use the provided Presenter Key from PPT to sign in directly/);
assert.match(panels.login("", true), /placeholder="Enter the provided Presenter Key"/);
assert.match(panels.brand, />Sentrix</);
const views = { ...panels, ...investigate, ...analysis, ...replay, ...lab };
const results = new Map();
let count = 0;
function test(key, ...args) {
  if (!results.has(key)) results.set(key, createHash("sha256"));
  results
    .get(key)
    // Preserve the version 3 dashboard comparison, allowing the new brand text.
    .update(views[key](...args).replaceAll("Sentrix", "UPI Guard"))
    .update("\0");
  count++;
}
function visit(data) {
  const v = project(data, "host");
  test("present", v, false);
  test("upi", v.customer);
  for (const t of ["X", "Y", "Z"]) test("cfisPage", v.cfis, t);
  for (const [code, b] of Object.entries(v.banks)) {
    const s = {
      bank: "Bank " + code,
      items: b.queue,
      reviews: b.reviews,
      signal: b.decision?.signal,
      host: true,
      query: "",
      bucket: "Open",
      risk: "All risks",
      age: "Evidence age",
    };
    test("bankPage", b, s);
    test("queue", s);
    test("account", s);
    for (const item of b.queue) {
      s.selected = s.caseId = item.id;
      test("queue", s);
      test("reviewSheet", s);
      if (item.live) test("proof", s, item, b);
      else test("trail", s);
    }
  }
}
for (const kind of ["timely", "late", "offline", "merchant"]) {
  let data = freshRoom(kind);
  visit(data);
  for (const action of ["pay", ...(kind === "timely" ? ["refund"] : [])]) {
    data = transition(data, "host", action, {}, "User 00000000", 0);
    visit(data);
  }
}
for (const model of ["Account M", "Payment T"])
  test("models", { model, audit: [] });
for (const stat of ["Payments", "Accounts", "System"])
  test("scorecard", { stat });
for (const mode of [0, 1, 2, 3])
  for (const step of [0, 1, 2, 3, 4, 5])
    for (const scenario of ["refund", "canteen", "ordinary"])
      for (const branch of ["On time", "Delayed", "Compare"])
        test("replay", { mode, step, scenario, branch });

const run = new Simulation();
const screen = {
  run,
  page: "network",
  scenario: "refund",
  filter: "All",
  bank: "all",
  query: "",
  pageNo: 0,
  frozen: null,
};
for (const page of ["network", "transactions", "compare"]) {
  screen.page = page;
  test("header", screen);
}
for (const scenario of Object.keys(scenarios)) {
  screen.scenario = scenario;
  test("network", screen);
}
test("feed", screen);
test("compare");
test("settings", screen);

const actual = Object.fromEntries(
  Array.from(results, ([key, h]) => [key, h.digest("hex")]),
);
const expected = {
  present: "cf0348584c99c715758a8474371b82f8b14ff5f004b99d5b2a61d11eb34fe259",
  upi: "35a390a9470e408ba3777e43b49621fd6b1099619616bd8fa1a58f9a01f6ebf1",
  cfisPage: "685dc4961e18f706608633ae12cea0c556790b4cc47aedf715f9cd472244540f",
  bankPage: "b780af2844704b0dbd66bae2f4e44b0fda8fda5fd92a638ef393cdec99237c24",
  queue: "cc16973af5a9655c0fc089506a7e34c4fb019d486bb17c82775ec74631dc63ed",
  account: "2a4eb7b45d7b35e489fd5219e38639a681af8f66053e497d490e7b26f9432af0",
  reviewSheet:
    "fec262729d3abc9f64a36367517d20c75a07c53ab805e6a2c1515a9b4d08ddd3",
  trail: "d870d0210d2d7a2a20e71057b2f12409698674183501aa00a3dccc1d105f2fc2",
  proof: "801887e8da1e9c9dbff8295b04c508a24a463968afc8933a9f7e65f01dcdc752",
  models: "64596997de5a140e8222978c18adbf2243e7878b0cb3d99fa581a456c9f06cf3",
  scorecard: "4c8b40047406e03ed2ad40ff8897eec2383df885803eb8da868b4e762128b2d8",
  replay: "b8e709077455a48c54eed65994970d4b7915880a078a833bdda01f052ac07835",
  header: "b22f8a73eea31a09eb306caa4caff7204f5395713dadc32f007c41ad14df677c",
  network: "863f25c63753baed1e0905e37502483637bc144fe84138d79e14e446b8495ead",
  feed: "f43e08b3ad367f900cf7699a562ce9aec788d7e20621e69f64b051f6b6b6c62b",
  compare: "413b29aabda071995629d8fdc0b4057c3dd6890d2759438f98d9406ef8691cc7",
  settings: "5c7d7f5d646546abc0ea2288f30fb2f1753eb4c90bbfe52f12ea3b44a499601b",
};
assert.deepEqual(actual, expected);
console.log(
  "Verified",
  count,
  "rendered dashboard states against UPI Guard version 3.",
);
