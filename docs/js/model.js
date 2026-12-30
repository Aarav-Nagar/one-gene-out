// The whole model: what a gene removes, which connections that touches, and how many
// short sensory-to-motor routes are left. Used by the page, the analysis run and the tests.

export const PATHWAY_NAMES = {
  gaba: 'GABA', glu: 'glutamate', ach: 'acetylcholine', da: 'dopamine',
  '5ht': 'serotonin', tyr: 'tyramine', oct: 'octopamine',
};

export const joinNames = keys => keys.map(k => PATHWAY_NAMES[k]).join(' and ');

/** What happens to one neuron when the messengers in `removed` can no longer be used.
 *  'none'    it did not use them
 *  'lost'    it made them and has nothing else in the table
 *  'partial' it made one but keeps another messenger
 *  'borrows' it only takes them up from neighbours */
export function neuronEffect(neuron, removed, { allele = 'null' } = {}) {
  const hit = neuron.nt.filter(m => removed.includes(m.t));
  if (!hit.length) return 'none';
  if (!hit.some(m => m.role === 'makes')) return 'borrows';
  if (neuron.nt.some(m => !removed.includes(m.t))) return 'partial';
  if (allele === 'hypomorph' && hit.some(m => m.role === 'makes' && !m.dim)) return 'partial';
  return 'lost';
}

/** Counts for one knocked-out gene. */
export function knockout(data, removed, { allele = 'null', minSynapses = 1 } = {}) {
  const nN = data.neurons.length;
  const nM = data.muscles.length;
  const effects = data.neurons.map(n => neuronEffect(n, removed, { allele }));
  const neurons = { lost: 0, partial: 0, borrows: 0, total: nN };
  for (const e of effects) if (e !== 'none') neurons[e] += 1;

  const zero = () => ({ lost: 0, partial: 0, borrows: 0, total: 0 });
  const chem = zero();
  const toNeuron = zero();
  const toMuscle = zero();
  const toOther = zero();
  // Keep the classifications in the original edge order. In the partial-loss
  // scenario two outputs from the same cell can have different fates.
  const links = [];
  for (const [a, b, w = 2] of data.chem) {
    const kind = b < nN ? toNeuron : b < nN + nM ? toMuscle : toOther;
    chem.total += 1;
    kind.total += 1;
    let e = a < nN ? effects[a] : 'none';
    if (allele === 'hypomorph' && e === 'partial' && w <= minSynapses && neuronEffect(data.neurons[a], removed, { allele: 'null' }) === 'lost') {
      e = 'lost';
    }
    links.push(e);
    if (e !== 'none') { chem[e] += 1; kind[e] += 1; }
  }
  return { effects, links, neurons, chem, toNeuron, toMuscle, toOther, gapTotal: data.gap.length, allele };
}

/** Post-hoc check. Keep the original loss rule and count only SI 5 pairs
 * also scored on electron micrographs in SI 2. Missing is not evidence of absence. */
export function scoredCounts(data, result) {
  const all = { total: 0, lost: 0 }, muscle = { total: 0, lost: 0 };
  const start = data.neurons.length, end = start + data.muscles.length;
  for (const index of data.scored) {
    const [, to] = data.chem[index];
    const lost = Number(result.links[index] === 'lost');
    all.total++;
    all.lost += lost;
    if (to >= start && to < end) {
      muscle.total++;
      muscle.lost += lost;
    }
  }
  return { chem: all, toMuscle: muscle };
}

/** Only the overlay changes when focusing on direct muscle connections.
 * The full experiment remains available to the table and neuron inspector. */
export function wiringOverlay(data, result, target) {
  if (target !== 'toMuscle') return { links: result.links, effects: result.effects };
  const lo = data.neurons.length, hi = lo + data.muscles.length;
  const effects = Array(lo).fill('none');
  const links = data.chem.map(([a, b], i) => {
    if (b < lo || b >= hi) return 'none';
    if (a < lo) effects[a] = result.effects[a];
    return result.links[i];
  });
  return { links, effects };
}

/** Returns count(cut): the number of simple directed paths of 1..maxLen chemical
 *  connections from a non-pharyngeal sensory neuron to a target, where neurons with
 *  cut[i] = 1 have no outgoing connections. Self-connections are ignored. */
export function routeCounter(data, { maxLen = 3, target = 'motor' } = {}) {
  const nN = data.neurons.length;
  const toMuscle = target === 'muscle';
  const size = toMuscle ? nN + data.muscles.length : nN;
  const isSource = new Uint8Array(size);
  const isTarget = new Uint8Array(size);
  data.neurons.forEach((n, i) => {
    if (n.type === 'sensory') isSource[i] = 1;
    if (!toMuscle && n.type === 'motor') isTarget[i] = 1;
  });
  if (toMuscle) for (let i = nN; i < size; i++) isTarget[i] = 1;

  const edges = data.chem.filter(([a, b]) => a !== b && a < nN && b < size);
  const E = edges.length;
  const from = Int32Array.from(edges, e => e[0]);
  const to = Int32Array.from(edges, e => e[1]);
  const has = new Uint8Array(size * size);
  const out = Array.from({ length: size }, () => []);
  for (const [a, b] of edges) { has[a * size + b] = 1; out[a].push(b); }

  const inS = new Int32Array(size);  // live connections into x from a source
  const outT = new Int32Array(size); // live connections from x to a target

  return function count(cut) {
    inS.fill(0);
    outT.fill(0);
    let total = 0;
    for (let e = 0; e < E; e++) {
      const a = from[e], b = to[e];
      if (cut && cut[a]) continue;
      if (isSource[a]) inS[b] += 1;
      if (isTarget[b]) outT[a] += 1;
      if (isSource[a] && isTarget[b]) total += 1;            // s > t
    }
    if (maxLen >= 2) {
      for (let x = 0; x < size; x++) {
        // s > x > t, with x different from both ends
        total += inS[x] * outT[x];
      }
    }
    if (maxLen >= 3) {
      for (let e = 0; e < E; e++) {                          // s > x > y > t
        const x = from[e], y = to[e];
        if (cut && cut[x]) continue;
        const backSY = isSource[y] && has[y * size + x] && !(cut && cut[y]) ? 1 : 0; // s = y
        const backXT = isTarget[x] && has[y * size + x] && !(cut && cut[y]) ? 1 : 0; // t = x
        total += (inS[x] - backSY) * (outT[y] - backXT);
      }
    }
    if (maxLen >= 4) {
      for (let e = 0; e < E; e++) {                          // s > a > b > c > t
        const a = from[e], b = to[e];
        if (cut && (cut[a] || cut[b])) continue;
        for (const c of out[b]) {
          if (c === a || (cut && cut[c])) continue;
          let starts = inS[a];
          if (isSource[b] && has[b * size + a]) starts -= 1;
          if (isSource[c] && has[c * size + a] && !(cut && cut[c])) starts -= 1;
          let ends = outT[c];
          if (isTarget[a] && has[c * size + a]) ends -= 1;
          if (isTarget[b] && has[c * size + b]) ends -= 1;
          total += starts * ends;
          // s and t are different cells by construction: sources are never targets.
        }
      }
    }
    return total;
  };
}

/** Small seeded generator, so every random draw can be repeated. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Which neurons the analysis cuts for one messenger. */
export function cutSet(data, removed, { anyLoss = false, borrowers = false } = {}) {
  const wanted = new Set(['lost']);
  if (anyLoss) wanted.add('partial');
  if (borrowers) wanted.add('borrows');
  const list = [];
  data.neurons.forEach((n, i) => {
    let e = neuronEffect(n, removed);
    if (borrowers && e === 'borrows' && n.nt.some(m => !removed.includes(m.t)) && !anyLoss) e = 'none';
    if (wanted.has(e)) list.push(i);
  });
  return list;
}

/** Groups for the matched null: class, then out-degree third inside the class. */
export function strata(data) {
  const nN = data.neurons.length;
  const degree = new Array(nN).fill(0);
  for (const [a, b] of data.chem) if (a !== b && a < nN && b < nN) degree[a] += 1;
  const byClass = new Map();
  data.neurons.forEach((n, i) => {
    if (!byClass.has(n.type)) byClass.set(n.type, []);
    byClass.get(n.type).push(i);
  });
  const groups = [];
  const groupOf = new Array(nN);
  for (const members of byClass.values()) {
    members.sort((i, j) => degree[i] - degree[j] || i - j);
    for (let third = 0; third < 3; third++) {
      const part = members.slice(Math.floor(third * members.length / 3), Math.floor((third + 1) * members.length / 3));
      if (!part.length) continue;
      for (const i of part) groupOf[i] = groups.length;
      groups.push(part);
    }
  }
  return { groups, groupOf };
}

function pick(pool, k, random, cut) {
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    cut[pool[i]] = 1;
  }
}

/** Percent of routes lost by the real cut set, and by random sets of the same size. */
export function compare(data, set, { count, draws, seed, matched = false }) {
  const nN = data.neurons.length;
  const cut = new Uint8Array(nN + data.muscles.length);
  const before = count(cut);
  for (const i of set) cut[i] = 1;
  const observed = 100 * (before - count(cut)) / before;
  const random = mulberry32(seed);

  let plan;
  if (matched) {
    const { groups, groupOf } = strata(data);
    const need = new Map();
    for (const i of set) need.set(groupOf[i], (need.get(groupOf[i]) || 0) + 1);
    plan = [...need].sort((a, b) => a[0] - b[0]).map(([g, k]) => [groups[g].slice(), k]);
  } else {
    plan = [[Array.from({ length: nN }, (_, i) => i), set.length]];
  }

  const lost = new Float64Array(draws);
  for (let d = 0; d < draws; d++) {
    cut.fill(0);
    for (const [pool, k] of plan) pick(pool, k, random, cut);
    lost[d] = 100 * (before - count(cut)) / before;
  }
  const atLeast = lost.filter(v => v >= observed - 1e-9).length;
  const atMost = lost.filter(v => v <= observed + 1e-9).length;
  const sorted = Float64Array.from(lost).sort();
  const q = p => sorted[Math.min(draws - 1, Math.floor(p * draws))];
  return {
    before, observed,
    mean: lost.reduce((s, v) => s + v, 0) / draws,
    low: q(0.025), median: q(0.5), high: q(0.975),
    p: (atLeast + 1) / (draws + 1),
    shareAtMost: (atMost + 1) / (draws + 1),
    lost,
  };
}
