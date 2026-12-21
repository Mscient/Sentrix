"""Score any page of a bank's held-out requests with the loaded bundle."""

from functools import lru_cache
import time
import numpy as np
from .learning import HOME, infer
from .runtime import check
from .risk import DAY, decide


@lru_cache(maxsize=3)
def snapshots(bank):
    with np.load(HOME / f"bank-{bank}.npz", allow_pickle=False) as a:
        return a["payment"], a["account"], a["facts"]


def explore(models, version, bank, mode, page):
    check(bank in ("A", "B", "C"))
    check(type(mode) == int and 0 <= mode <= 3, "Invalid configuration.", 400)
    check(type(page) == int and page >= 0, "Invalid page.", 400)
    payment, account, facts = snapshots(bank)
    width = 20
    start = page * width
    check(start < len(facts), "No more requests.", 400)
    window = slice(start, start + width)
    start_time = time.perf_counter()
    t = infer(models[bank]["T"], payment[window], True)
    m = infer(models[bank]["M"], account[window], True)
    rows = []
    for pay, acct, info in zip(t, m, facts[window]):
        ref, when, amount, reviewed, graph, unusual = map(int, info)
        action = decide(pay["score"], acct["score"], unusual, mode, reviewed, graph)
        rows.append(
            dict(
                ref=ref,
                day=when // DAY + 1,
                clock=when % DAY,
                amount=amount // 100,
                payment=pay,
                account=acct,
                band=action["first"],
                reasons=action["reasons"],
                action="Ask purpose" if action["prompt"] else action["action"],
            )
        )
    return dict(
        page=page,
        total=len(facts),
        bank=bank,
        model=version,
        mode=mode,
        rows=rows,
        ms=round((time.perf_counter() - start_time) * 1000, 2),
    )
