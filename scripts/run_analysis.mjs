// Runs the pre-stated analysis (ANALYSIS.md) and writes docs/data/results.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { compare, cutSet, routeCounter } from '../docs/js/model.js';

const data = JSON.parse(readFileSync(new URL('../docs/data/worm.json', import.meta.url), 'utf8'));
export const SEED = 20261222;
export const DRAWS = 10000;
const SYSTEMS = [['gaba'], ['glu'], ['ach'], ['da'], ['5ht'], ['tyr'], ['oct']];
const CHECKS = {
  upTo2: { maxLen: 2, draws: DRAWS },
  upTo4: { maxLen: 4, draws: 1000 },
  anyLoss: { maxLen: 3, draws: DRAWS, set: { anyLoss: true } },
  muscle4: { maxLen: 4, draws: 1000, target: 'muscle' },
  borrowers: { maxLen: 3, draws: DRAWS, set: { borrowers: true } },
};

const round = v => Math.round(v * 1000) / 1000;
const counters = new Map();
const counter = (maxLen, target = 'motor') => {
  const key = `${maxLen}${target}`;
  if (!counters.has(key)) counters.set(key, routeCounter(data, { maxLen, target }));
  return counters.get(key);
};

function run(removed, { maxLen, draws, target, set = {} }, matched) {
  const cut = cutSet(data, removed, set);
  if (!cut.length) return { k: 0 };
  const r = compare(data, cut, { count: counter(maxLen, target), draws, seed: SEED, matched });
  const out = { k: cut.length, draws, routes: r.before };
  for (const key of ['observed', 'mean', 'low', 'median', 'high']) out[key] = round(r[key]);
  out.p = Number(r.p.toPrecision(3));
  out.shareAtMost = Number(r.shareAtMost.toPrecision(3));
  return { ...out, lost: r.lost };
}

function histogram(lost, max, bins = 40) {
  const h = new Array(bins).fill(0);
  for (const v of lost) h[Math.min(bins - 1, Math.floor(v / max * bins))] += 1;
  return h;
}

const result = { seed: SEED, draws: DRAWS, systems: {} };
for (const removed of SYSTEMS) {
  const id = removed[0];
  const uniform = run(removed, { maxLen: 3, draws: DRAWS }, false);
  const matched = run(removed, { maxLen: 3, draws: DRAWS }, true);
  if (uniform.k) {
    const max = Math.ceil(Math.max(uniform.observed, ...uniform.lost, ...matched.lost) + 1);
    for (const r of [uniform, matched]) { r.hist = histogram(r.lost, max); r.histMax = max; delete r.lost; }
  }
  const checks = {};
  for (const [name, opts] of Object.entries(CHECKS)) {
    const a = run(removed, opts, false);
    const b = run(removed, opts, true);
    delete a.lost; delete b.lost;
    checks[name] = { uniform: a, matched: b };
  }
  result.systems[id] = { uniform, matched, checks };
  console.log(id, 'k', uniform.k, 'observed', uniform.observed, 'uniform', uniform.mean, uniform.p, 'matched', matched.mean, matched.p);
  for (const [name, c] of Object.entries(checks)) console.log('   ', name, c.uniform.k, c.uniform.observed, c.uniform.p, c.matched.mean, c.matched.p);
}
result.tested = Object.values(result.systems).filter(s => s.uniform.k).length;
writeFileSync(new URL('../docs/data/results.json', import.meta.url), JSON.stringify(result) + '\n');
