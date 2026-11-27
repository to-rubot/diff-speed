# diff-speed

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/to-rubot/diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/to-rubot/diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0. For every case's input
`{ old, new }` its `run(input)` returns exactly the patch string
makefun-diff 1.0.0 returns — the same header line, the same hunks with
3 lines of context, the same `%` markers for lines that end their text
with no newline — and `main.ts` answers every case of
`/input/cases.json` with it into `/output/answers.json`.

How it is faster, without changing a single answer:

- The reference's search is kept, not replaced: the same common
  prefix/suffix trim, the same greedy Myers furthest-x rule, the same
  deletion-wins tie-break, the same unpruned edge diagonals, the same
  snake following, the same first path to reach both ends. What changes
  is only the mechanics the reference spends its time on.
- Lines are interned to integer ids per case (nothing is cached between
  cases), so every equality test in the search is a number compare
  instead of a whole-string compare.
- The search stores, per edit count, only the furthest old position
  reached on each diagonal, in a packed `Int32Array` row — no path
  objects, no allocation in the inner loop. The forward choice at each
  step is a pure function of the previous row's neighbouring values, so
  the winning script is read back off the rows by re-applying that same
  rule backwards, snakes included, exactly the reference's path.
- The patch layout pass (change runs, hunks, context, `%` markers)
  follows the reference's own, step for step.

Verified against makefun-diff 1.0.0 itself: identical output on the
kit's practice set, on generated sets from other seeds (every case
shape the generator draws — CRLF pairs, texts with no final newline,
repeated-line runs grown and shrunk, moved blocks, swaps), and on
20,000 small adversarial texts with heavy line repetition. On the
practice set it runs about 3x faster than the house baseline measured
on the same machine.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` at the repository root is the program the harness runs
(`node /bot/main.ts`, Node 22); `solve.js` beside it is the ES module
whose `run` answers each case. Nothing is installed, no network is
used, the program never reads the clock, and two executions on the
same cases write byte-identical answers.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
