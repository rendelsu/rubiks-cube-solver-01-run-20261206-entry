import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const NORMALS = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };

// Corner positions in the order URF UFL ULB UBR DFR DLF DBL DRB.
// Each entry: coordinates, the three faces meeting there (U/D face first), and
// the facelet number of each of those faces on that corner.
const CORNERS = [
  [[1, 1, 1], 'URF', [9, 1, 3]],
  [[-1, 1, 1], 'UFL', [7, 1, 3]],
  [[-1, 1, -1], 'ULB', [1, 1, 3]],
  [[1, 1, -1], 'UBR', [3, 1, 3]],
  [[1, -1, 1], 'DFR', [3, 9, 7]],
  [[-1, -1, 1], 'DLF', [1, 9, 7]],
  [[-1, -1, -1], 'DBL', [7, 9, 7]],
  [[1, -1, -1], 'DRB', [9, 9, 7]],
];
// Edge positions in the order UR UF UL UB DR DF DL DB FR FL BL BR.
const EDGES = [
  [[1, 1, 0], 'UR', [6, 2]],
  [[0, 1, 1], 'UF', [8, 2]],
  [[-1, 1, 0], 'UL', [4, 2]],
  [[0, 1, -1], 'UB', [2, 2]],
  [[1, -1, 0], 'DR', [6, 8]],
  [[0, -1, 1], 'DF', [2, 8]],
  [[-1, -1, 0], 'DL', [4, 8]],
  [[0, -1, -1], 'DB', [8, 8]],
  [[1, 0, 1], 'FR', [6, 4]],
  [[-1, 0, 1], 'FL', [4, 6]],
  [[-1, 0, -1], 'BL', [6, 4]],
  [[1, 0, -1], 'BR', [4, 6]],
];

function faceletIndex(face, num) {
  return FACES.indexOf(face) * 9 + num - 1;
}

// Clockwise quarter turn of a face, seen from outside that face, applied to a vector.
function rotate(face, v) {
  const x = v[0], y = v[1], z = v[2];
  if (face === 'U') return [-z, y, x];
  if (face === 'D') return [z, y, -x];
  if (face === 'R') return [x, z, -y];
  if (face === 'L') return [x, -z, y];
  if (face === 'F') return [y, -x, z];
  return [-y, x, z];
}
function inLayer(face, c) {
  if (face === 'U') return c[1] === 1;
  if (face === 'D') return c[1] === -1;
  if (face === 'R') return c[0] === 1;
  if (face === 'L') return c[0] === -1;
  if (face === 'F') return c[2] === 1;
  return c[2] === -1;
}
function sameVec(a, b) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

// Build the cubie transformation of one clockwise quarter turn from the geometry:
// for each destination position, which source position feeds it, and the twist added.
function quarterTurn(face) {
  const build = (table, size) => {
    const src = new Array(size);
    const delta = new Array(size);
    for (let s = 0; s < size; s++) {
      const coords = table[s][0];
      const destCoords = inLayer(face, coords) ? rotate(face, coords) : coords;
      let d = 0;
      while (!sameVec(table[d][0], destCoords)) d++;
      src[d] = s;
      const primary = NORMALS[table[s][1][0]];
      const moved = inLayer(face, coords) ? rotate(face, primary) : primary;
      let o = 0;
      while (!sameVec(NORMALS[table[d][1][o]], moved)) o++;
      delta[d] = o;
    }
    return [src, delta];
  };
  const c = build(CORNERS, 8);
  const e = build(EDGES, 12);
  return { csrc: c[0], cdelta: c[1], esrc: e[0], edelta: e[1] };
}

function applyMove(state, mv) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let d = 0; d < 8; d++) {
    const s = mv.csrc[d];
    cp[d] = state.cp[s];
    co[d] = (state.co[s] + mv.cdelta[d]) % 3;
  }
  for (let d = 0; d < 12; d++) {
    const s = mv.esrc[d];
    ep[d] = state.ep[s];
    eo[d] = (state.eo[s] + mv.edelta[d]) % 2;
  }
  return { cp, co, ep, eo };
}
function solvedState() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

// The 18 moves: index = face * 3 + power, power 0/1/2 = quarter / half / counter-quarter.
const MOVES = [];
for (let f = 0; f < 6; f++) {
  const q = quarterTurn(FACES[f]);
  MOVES.push(q);
  MOVES.push(applyMoveToMove(q, q));
  MOVES.push(applyMoveToMove(MOVES[f * 3 + 1], q));
}
function applyMoveToMove(first, second) {
  // Compose: state -> first -> second, expressed again as src/delta tables.
  const st = applyMove(solvedState(), first);
  const st2 = applyMove(st, second);
  const csrc = new Array(8), cdelta = new Array(8), esrc = new Array(12), edelta = new Array(12);
  for (let d = 0; d < 8; d++) {
    csrc[d] = st2.cp[d];
    cdelta[d] = st2.co[d];
  }
  for (let d = 0; d < 12; d++) {
    esrc[d] = st2.ep[d];
    edelta[d] = st2.eo[d];
  }
  // st2.cp[d] is the piece now at d, which for a composed move equals the source
  // position in the original state, and st2.co[d] is the total twist added there.
  return { csrc, cdelta, esrc, edelta };
}

function parseCube(text) {
  const s = text.trim();
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  const st = solvedState();
  for (let i = 0; i < 8; i++) {
    const faces = CORNERS[i][1], nums = CORNERS[i][2];
    let ori = 0;
    while (ori < 3) {
      const ch = s[faceletIndex(faces[ori], nums[ori])];
      if (ch === 'U' || ch === 'D') break;
      ori++;
    }
    if (ori === 3) return null;
    const seq = [0, 1, 2].map((k) => s[faceletIndex(faces[(ori + k) % 3], nums[(ori + k) % 3])]).join('');
    let j = -1;
    for (let p = 0; p < 8; p++) if (CORNERS[p][1] === seq) j = p;
    if (j < 0) return null;
    st.cp[i] = j;
    st.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const faces = EDGES[i][1], nums = EDGES[i][2];
    const a = s[faceletIndex(faces[0], nums[0])];
    const b = s[faceletIndex(faces[1], nums[1])];
    let j = -1, o = 0;
    for (let p = 0; p < 12; p++) {
      if (EDGES[p][1] === a + b) { j = p; o = 0; }
      if (EDGES[p][1] === b + a) { j = p; o = 1; }
    }
    if (j < 0) return null;
    st.ep[i] = j;
    st.eo[i] = o;
  }
  return st;
}

// ---- Coordinates ----
const POW3 = [1, 3, 9, 27, 81, 243, 729];
function coCoord(co) {
  let c = 0;
  for (let i = 0; i < 7; i++) c += co[i] * POW3[i];
  return c;
}
function coDecode(c) {
  const co = new Array(8);
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    co[i] = c % 3;
    sum += co[i];
    c = (c / 3) | 0;
  }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
function eoCoord(eo) {
  let c = 0;
  for (let i = 0; i < 11; i++) c += eo[i] << i;
  return c;
}
function eoDecode(c) {
  const eo = new Array(12);
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    eo[i] = (c >> i) & 1;
    sum += eo[i];
  }
  eo[11] = sum % 2;
  return eo;
}
// Slice combination: which edge positions hold the four slice pieces (8..11).
const SLICE_MASKS = [];
const SLICE_INDEX = new Int16Array(4096).fill(-1);
for (let mask = 0; mask < 4096; mask++) {
  let bits = 0;
  for (let i = 0; i < 12; i++) if (mask & (1 << i)) bits++;
  if (bits === 4) {
    SLICE_INDEX[mask] = SLICE_MASKS.length;
    SLICE_MASKS.push(mask);
  }
}
const SLICE_GOAL = SLICE_INDEX[0b111100000000];
function sliceCoord(ep) {
  let mask = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) mask |= 1 << i;
  return SLICE_INDEX[mask];
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function permCoord(perm) {
  const n = perm.length;
  let c = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (perm[j] < perm[i]) smaller++;
    c += smaller * FACT[n - 1 - i];
  }
  return c;
}
function permDecode(c, n) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const perm = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = (c / f) | 0;
    c -= k * f;
    perm[i] = avail[k];
    avail.splice(k, 1);
  }
  return perm;
}

// ---- Move tables ----
function buildMoveTable(size, decode, encode, apply) {
  const table = new Uint16Array(size * 18);
  for (let c = 0; c < size; c++) {
    const base = decode(c);
    for (let m = 0; m < 18; m++) table[c * 18 + m] = encode(apply(base, MOVES[m]));
  }
  return table;
}
const coMove = buildMoveTable(2187, coDecode, coCoord, (co, mv) => {
  const out = new Array(8);
  for (let d = 0; d < 8; d++) out[d] = (co[mv.csrc[d]] + mv.cdelta[d]) % 3;
  return out;
});
const eoMove = buildMoveTable(2048, eoDecode, eoCoord, (eo, mv) => {
  const out = new Array(12);
  for (let d = 0; d < 12; d++) out[d] = (eo[mv.esrc[d]] + mv.edelta[d]) % 2;
  return out;
});
const sliceMove = new Uint16Array(495 * 18);
for (let c = 0; c < 495; c++) {
  const mask = SLICE_MASKS[c];
  for (let m = 0; m < 18; m++) {
    const mv = MOVES[m];
    const destOf = new Array(12);
    for (let d = 0; d < 12; d++) destOf[mv.esrc[d]] = d;
    let nmask = 0;
    for (let p = 0; p < 12; p++) if (mask & (1 << p)) nmask |= 1 << destOf[p];
    sliceMove[c * 18 + m] = SLICE_INDEX[nmask];
  }
}

const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
function buildP2Table(size, decode, encode, apply) {
  const table = new Uint16Array(size * 10);
  for (let c = 0; c < size; c++) {
    const base = decode(c);
    for (let k = 0; k < 10; k++) table[c * 10 + k] = encode(apply(base, MOVES[P2_MOVES[k]]));
  }
  return table;
}
const cpMove2 = buildP2Table(40320, (c) => permDecode(c, 8), permCoord, (cp, mv) => {
  const out = new Array(8);
  for (let d = 0; d < 8; d++) out[d] = cp[mv.csrc[d]];
  return out;
});
const udepMove2 = buildP2Table(40320, (c) => permDecode(c, 8), permCoord, (ep, mv) => {
  const out = new Array(8);
  for (let d = 0; d < 8; d++) out[d] = ep[mv.esrc[d]];
  return out;
});
const slicePermMove2 = buildP2Table(24, (c) => permDecode(c, 4), permCoord, (sp, mv) => {
  const out = new Array(4);
  for (let d = 0; d < 4; d++) out[d] = sp[mv.esrc[8 + d] - 8];
  return out;
});

// ---- Pruning tables (breadth-first distances over coordinate pairs) ----
function buildPrune(sizeA, sizeB, moveA, moveB, nMoves, goalA, goalB) {
  const dist = new Uint8Array(sizeA * sizeB).fill(255);
  const queue = new Int32Array(sizeA * sizeB);
  let head = 0, tail = 0;
  const start = goalA * sizeB + goalB;
  dist[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    const a = (cur / sizeB) | 0;
    const b = cur - a * sizeB;
    const nd = dist[cur] + 1;
    for (let m = 0; m < nMoves; m++) {
      const na = moveA[a * nMoves + m];
      const nb = moveB[b * nMoves + m];
      const idx = na * sizeB + nb;
      if (dist[idx] === 255) {
        dist[idx] = nd;
        queue[tail++] = idx;
      }
    }
  }
  return dist;
}
const pruneCS = buildPrune(2187, 495, coMove, sliceMove, 18, 0, SLICE_GOAL);
const pruneES = buildPrune(2048, 495, eoMove, sliceMove, 18, 0, SLICE_GOAL);
const pruneEC = buildPrune(2048, 2187, eoMove, coMove, 18, 0, 0);
const pruneCP = buildPrune(40320, 24, cpMove2, slicePermMove2, 10, 0, 0);
const pruneEP = buildPrune(40320, 24, udepMove2, slicePermMove2, 10, 0, 0);

// ---- Search ----
const NODE_BUDGET = 2000000;
let nodes = 0;
let best = 100;
let bestMoves = null;
const path1 = [];
const path2 = [];

function phase2Search(cp, ep, sp, depth, bound, depth1) {
  nodes++;
  if (nodes > NODE_BUDGET) return true;
  const h = Math.max(pruneCP[cp * 24 + sp], pruneEP[ep * 24 + sp]);
  if (depth + h > bound) return false;
  if (cp === 0 && ep === 0 && sp === 0) {
    const total = depth1 + depth;
    if (total < best) {
      best = total;
      bestMoves = path1.slice(0, depth1).concat(path2.slice(0, depth));
    }
    return true;
  }
  if (depth === bound) return false;
  const cand = [];
  for (let k = 0; k < 10; k++) {
    const mv = P2_MOVES[k];
    const face = (mv / 3) | 0;
    if (depth > 0) {
      const pf = (path2[depth - 1] / 3) | 0;
      if (face === pf) continue;
      if (face % 3 === pf % 3 && face < pf) continue;
    }
    const ncp = cpMove2[cp * 10 + k];
    const nep = udepMove2[ep * 10 + k];
    const nsp = slicePermMove2[sp * 10 + k];
    const nh = Math.max(pruneCP[ncp * 24 + nsp], pruneEP[nep * 24 + nsp]);
    if (depth + 1 + nh > bound) continue;
    cand.push([nh, k, ncp, nep, nsp]);
  }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const c of cand) {
    path2[depth] = P2_MOVES[c[1]];
    if (phase2Search(c[2], c[3], c[4], depth + 1, bound, depth1)) return true;
  }
  return false;
}

function tryPhase2(state, depth1) {
  let st = state;
  for (let i = 0; i < depth1; i++) st = applyMove(st, MOVES[path1[i]]);
  const cp = permCoord(st.cp);
  const ep = permCoord(st.ep.slice(0, 8));
  const sp = permCoord(st.ep.slice(8, 12).map((v) => v - 8));
  const h = Math.max(pruneCP[cp * 24 + sp], pruneEP[ep * 24 + sp]);
  const maxDepth2 = best - 1 - depth1;
  for (let bound = h; bound <= maxDepth2; bound++) {
    if (phase2Search(cp, ep, sp, 0, bound, depth1)) return;
    if (nodes > NODE_BUDGET) return;
  }
}

function phase1Search(state, co, eo, sl, depth, bound) {
  nodes++;
  if (nodes > NODE_BUDGET) return;
  const h = Math.max(pruneCS[co * 495 + sl], pruneES[eo * 495 + sl], pruneEC[eo * 2187 + co]);
  if (depth + h > bound) return;
  if (depth + h >= best) return;
  if (co === 0 && eo === 0 && sl === SLICE_GOAL) {
    tryPhase2(state, depth);
    if (nodes > NODE_BUDGET) return;
  }
  if (depth === bound) return;
  const cand = [];
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (depth > 0) {
      const pf = (path1[depth - 1] / 3) | 0;
      if (face === pf) continue;
      if (face % 3 === pf % 3 && face < pf) continue;
    }
    const nco = coMove[co * 18 + m];
    const neo = eoMove[eo * 18 + m];
    const nsl = sliceMove[sl * 18 + m];
    const nh = Math.max(pruneCS[nco * 495 + nsl], pruneES[neo * 495 + nsl], pruneEC[neo * 2187 + nco]);
    if (depth + 1 + nh > bound) continue;
    if (depth + 1 + nh >= best) continue;
    cand.push([nh, m, nco, neo, nsl]);
  }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const c of cand) {
    path1[depth] = c[1];
    phase1Search(state, c[2], c[3], c[4], depth + 1, bound);
    if (nodes > NODE_BUDGET) return;
  }
}

function solve(state) {
  nodes = 0;
  best = 100;
  bestMoves = null;
  const co = coCoord(state.co);
  const eo = eoCoord(state.eo);
  const sl = sliceCoord(state.ep);
  const h0 = Math.max(pruneCS[co * 495 + sl], pruneES[eo * 495 + sl], pruneEC[eo * 2187 + co]);
  for (let bound = h0; bound <= 13; bound++) {
    if (bound >= best) break;
    phase1Search(state, co, eo, sl, 0, bound);
    if (nodes > NODE_BUDGET) break;
  }
  if (bestMoves === null) return [];
  // Merge neighbouring turns of the same face.
  const merged = [];
  for (const m of bestMoves) {
    const face = (m / 3) | 0;
    const power = (m % 3) + 1;
    if (merged.length > 0 && ((merged[merged.length - 1] / 3) | 0) === face) {
      const prevPower = (merged[merged.length - 1] % 3) + 1;
      const total = (prevPower + power) % 4;
      merged.pop();
      if (total !== 0) merged.push(face * 3 + total - 1);
    } else {
      merged.push(m);
    }
  }
  return merged;
}

function moveName(m) {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
process.umask(0o022);
for (const id of readdirSync(inputDir).sort()) {
  const text = readFileSync(join(inputDir, id, 'cube.txt'), 'utf8');
  const state = parseCube(text);
  const moves = state === null ? [] : solve(state);
  const outDir = join(outputDir, id);
  mkdirSync(outDir, { recursive: true, mode: 0o755 });
  const outFile = join(outDir, 'solution.txt');
  writeFileSync(outFile, moves.map(moveName).join(' ') + '\n');
  chmodSync(outFile, 0o644);
}
