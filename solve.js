// A faster drop-in for makefun-diff 1.0.0: run(input) returns, for every input { old, new },
// exactly the patch string makefun-diff 1.0.0 returns, code unit for code unit.
//
// The reference's cost on this contest's cases (20,000-40,000 lines, a few thousand edits)
// is not the idea of its search but its mechanics: for every one of the O(D^2) diagonal
// steps (D the middle's edit count) it allocates path objects linked into per-path component
// lists, and its snake walks compare whole line strings. This module runs the reference's
// own search - the same greedy furthest-x rule, the same deletion-wins tie-break, the same
// no-pruning of edge diagonals, the same snake following, the same first-reaching-path win,
// scanned in the same order - with the mechanics replaced:
//
//   - lines are interned to integer ids per case (nothing cached between cases), so every
//     equality test is a number compare;
//   - the search keeps, per edit count d, only the furthest old position reached on each
//     diagonal, in a packed Int32Array row (no objects, no allocation in the inner loop);
//   - the edit script is then read back off those rows: the forward choice at each (d, k)
//     is a pure function of the previous row's two neighbouring values and the same
//     validity checks the reference makes, so walking the winning point backwards and
//     re-applying that rule reproduces the reference's path history exactly, snakes
//     included.
//
// The patch layout pass (change runs, hunks with 3 lines of context, "%" markers) follows
// the reference's own, step for step.

const KEEP = '=';
const DELETE = '-';
const INSERT = '+';
const CONTEXT = 3;
const FORMAT = 'makefun-diff/1';

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function splitLines(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const idx = text.indexOf('\n', start);
    if (idx === -1) break;
    lines.push(text.slice(start, idx + 1));
    start = idx + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

/** The interned id of each line: equal lines (same code units) share an id within one case. */
function intern(lines, idOf) {
  const ids = new Uint32Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let id = idOf.get(line);
    if (id === undefined) {
      id = idOf.size;
      idOf.set(line, id);
    }
    ids[i] = id;
  }
  return ids;
}

/** Append a run, merging with the previous one when it has the same kind. */
function pushRun(runs, kind, count) {
  if (count <= 0) return;
  const last = runs[runs.length - 1];
  if (last !== undefined && last.kind === kind) last.count += count;
  else runs.push({ kind, count });
}

// ------------------------------------------- the reference's Myers search, on V rows
//
// Positions are consumed counts: X old lines and Y new lines consumed, on diagonal
// k = X - Y. (The reference's oldPos is X - 1.) Row d holds, for t = 0..d, the furthest
// X reachable with d edits on diagonal k = -d + 2t, or -1 when that diagonal is
// unreachable at d. The forward step, in the reference's terms: the deletion candidate
// extends row d-1's k-1 entry (valid when it exists and its oldPos + 1 < oldLen, i.e.
// its X < oldLen) and reaches X = that entry + 1 before the snake; the insertion
// candidate extends row d-1's k+1 entry (valid when it exists and its oldPos - k <
// newLen) and keeps its X; the deletion wins when its pre-snake oldPos is at least the
// insertion's, which in X terms is f(k-1) >= f(k+1) - 1.

/** The middle's edit runs, exactly the reference's, appended to runs. */
function middleMyers(A, B, runs) {
  const oldLen = A.length;
  const newLen = B.length;
  if (oldLen === 0) {
    pushRun(runs, INSERT, newLen);
    return;
  }
  if (newLen === 0) {
    pushRun(runs, DELETE, oldLen);
    return;
  }
  const rows = [];
  let x0 = 0;
  while (x0 < oldLen && x0 < newLen && A[x0] === B[x0]) x0++;
  rows.push(new Int32Array([x0]));
  if (x0 >= oldLen && x0 >= newLen) {
    pushRun(runs, KEEP, x0);
    return;
  }
  let prev = rows[0];
  let winD = -1;
  let winX = 0;
  let winK = 0;
  for (let d = 1; winD === -1; d++) {
    const row = new Int32Array(d + 1);
    for (let t = 0; t <= d; t++) {
      const k = -d + 2 * t;
      const fRm = t > 0 ? prev[t - 1] : -1;
      const fAdd = t < d ? prev[t] : -1;
      const canRm = fRm !== -1 && fRm < oldLen;
      const canAdd = fAdd !== -1 && fAdd - 1 - k < newLen;
      if (!canRm && !canAdd) {
        row[t] = -1;
        continue;
      }
      const byDel = canRm ? fRm : -2;
      const byIns = canAdd ? fAdd - 1 : -2;
      let x = byDel >= byIns ? fRm + 1 : fAdd;
      let y = x - k;
      while (x < oldLen && y < newLen && A[x] === B[y]) {
        x++;
        y++;
      }
      row[t] = x;
      if (winD === -1 && x >= oldLen && y >= newLen) {
        winD = d;
        winX = x;
        winK = k;
      }
    }
    rows.push(row);
    prev = row;
  }
  // Walk the winning point backwards, re-applying the forward rule to each row pair.
  const rev = [];
  let cx = winX;
  let cy = winX - winK;
  for (let d = winD; d >= 1; d--) {
    const k = cx - cy;
    const t = (k + d) >> 1;
    const prow = rows[d - 1];
    const fRm = t > 0 ? prow[t - 1] : -1;
    const fAdd = t < d ? prow[t] : -1;
    const canRm = fRm !== -1 && fRm < oldLen;
    const canAdd = fAdd !== -1 && fAdd - 1 - k < newLen;
    const byDel = canRm ? fRm : -2;
    const byIns = canAdd ? fAdd - 1 : -2;
    if (byDel >= byIns) {
      const snake = cx - (fRm + 1);
      if (snake > 0) rev.push(KEEP, snake);
      rev.push(DELETE, 1);
      cx = fRm;
      cy = fRm - (k - 1);
    } else {
      const snake = cx - fAdd;
      if (snake > 0) rev.push(KEEP, snake);
      rev.push(INSERT, 1);
      cx = fAdd;
      cy = fAdd - (k + 1);
    }
  }
  if (cx > 0) rev.push(KEEP, cx);
  for (let i = rev.length - 2; i >= 0; i -= 2) pushRun(runs, rev[i], rev[i + 1]);
}

// --------------------------------------------------------------------- the patch itself

/** A line as the patch writes it: its op, the line, a newline, and "%" on its own line when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** The patch text for the runs over the two texts' lines (the reference's own layout pass). */
function buildPatch(runs, a, b, n, m) {
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h === undefined ? undefined : h[h.length - 1];
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE, a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT, b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, a[at]));
  }
  return out.join('');
}

/** makefun-diff 1.0.0's answer for one case's input, faster. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const aLines = splitLines(input.old);
  const bLines = splitLines(input.new);
  const n = aLines.length;
  const m = bLines.length;
  const idOf = new Map();
  const a = intern(aLines, idOf);
  const b = intern(bLines, idOf);
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  middleMyers(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix), runs);
  if (suffix > 0) pushRun(runs, KEEP, suffix);
  return buildPatch(runs, aLines, bLines, n, m);
}
