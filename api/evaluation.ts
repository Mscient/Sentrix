import type { Fit, Report, State } from "../shared/domain";

// Only the presenter receives cross-bank evaluation data. The benchmark uses
// frozen holdouts. A freshly trained candidate has validation data only.
export function evaluation(state: State, report: Report, activeFit: Fit) {
  const pinned = state.control!.model;
  const benchmark = report.tests[pinned] ? pinned : report.selected;
  const test = report.tests[benchmark];
  const accounts = Object.values(test.accounts);
  const banks = Object.values(state.banks!);
  const decisions = banks.flatMap((bank) =>
    bank!.decisions.filter((d) => d.rev === 1),
  );
  const timings = decisions.map((d) => d.ms).sort((a, b) => a - b);
  const network = state.network!;
  return {
    benchmark,
    seed: report.generator.seed,
    payments: test.variants[3],
    accounts: {
      found: accounts.reduce((sum, row) => sum + row.found, 0),
      distinct: accounts.reduce((sum, row) => sum + row.distinct, 0),
      slots: accounts.reduce((sum, row) => sum + row.slots, 0),
      merchantFalse: accounts.reduce((sum, row) => sum + row.merchantFalse, 0),
    },
    run: {
      decisions: timings.length,
      maxMs: timings.at(-1) ?? null,
      posts: network.edges.length,
      signals: banks.filter((b) => b?.indicator).length,
      withdrawn: !!network.pattern?.withdrawn,
    },
    releases: Object.entries({
      ...report.models,
      [state.active!]: activeFit,
    }).map(([name, fit]) => {
      const summary = (task: "T" | "M") => {
        const samples = Object.values(fit).map((f) => f[task]);
        return {
          total: samples.reduce((sum, row) => sum + row.fit, 0),
          positives: samples.reduce((sum, row) => sum + row.positives, 0),
          ap:
            samples.reduce((sum, row) => sum + row.validationAP, 0) /
            samples.length,
          additional: samples.reduce((sum, row) => sum + row.extraReviews, 0),
        };
      };
      return { name, T: summary("T"), M: summary("M") };
    }),
  };
}
