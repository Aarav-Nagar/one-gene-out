import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compare, cutSet, knockout, mulberry32, neuronEffect, routeCounter, scoredCounts, wiringOverlay } from '../docs/js/model.js';

const read = name => JSON.parse(readFileSync(new URL(`../docs/data/${name}.json`, import.meta.url), 'utf8'));
const data = read('worm');
const results = read('results');
const genes = read('genes');
const byName = Object.fromEntries(data.neurons.map((n, i) => [n.name, i]));
const makers = t => data.neurons.filter(n => n.nt.some(m => m.t === t && m.role === 'makes')).map(n => n.name);

test('limited to directed pairs also found in Cook SI 2, the reversal survives', () => {
  const subset = (t, allele = 'null') => scoredCounts(data, knockout(data, [t], { allele }));
  assert.equal(new Set(data.scored).size, 3684);
  assert.ok(data.scored.every((n, i) => Number.isInteger(n) && n >= 0 &&
    n < data.chem.length && (!i || n > data.scored[i - 1])));
  assert.deepEqual(subset('gaba'), { chem: { total: 3684, lost: 182 }, toMuscle: { total: 310, lost: 43 } });
  assert.deepEqual(subset('glu'), { chem: { total: 3684, lost: 906 }, toMuscle: { total: 310, lost: 25 } });
  assert.equal(subset('gaba', 'hypomorph').toMuscle.lost, 3);
  assert.equal(subset('glu', 'hypomorph').toMuscle.lost, 2);
  for (const gene of genes.genes) for (const allele of ['null', 'hypomorph']) {
    const result = knockout(data, gene.removes, { allele });
    const check = scoredCounts(data, result);
    for (const key of ['chem', 'toMuscle']) assert.ok(check[key].lost <= result[key].lost);
  }
});

test('counts match Cook et al. 2019', () => {
  assert.equal(data.neurons.length, 302);
  assert.equal(data.neurons.filter(n => n.type === 'pharynx').length, 20);
  assert.equal(data.muscles.length, 95); // "a set of 95 body-wall muscles"
  assert.equal(data.gap.length, 1450); // corrected July 2020 table; paper text: 1,447
  assert.equal(data.chem.length, 4879); // published table; paper text: 4,887
  assert.ok(Math.abs(data.chem.length - 4887) / 4887 < 0.002);
});

test('no connection is listed twice, and gap junctions have no direction', () => {
  const chem = new Set(data.chem.map(([a, b]) => `${a}>${b}`));
  assert.equal(chem.size, data.chem.length);
  // One entry per unordered pair; build_data.py stops if the source matrix is not symmetric.
  const gap = new Set(data.gap.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
  assert.equal(gap.size, data.gap.length);
});

test('every neuron has a position', () => {
  assert.ok(data.neurons.every(n => n.pos.length === 3 && n.pos.every(Number.isFinite)));
});

test('messenger counts agree with the sources', () => {
  // Jin et al. 1999 and McIntire et al. 1993 describe 26 GABA neurons; Gendrel et al. 2016 add the two RIB.
  assert.equal(makers('gaba').length, 28);
  assert.deepEqual(makers('da').sort(), ['ADEL', 'ADER', 'CEPDL', 'CEPDR', 'CEPVL', 'CEPVR', 'PDEL', 'PDER']);
  assert.deepEqual(makers('5ht').sort(), ['ADFL', 'ADFR', 'HSNL', 'HSNR', 'NSML', 'NSMR']);
  assert.deepEqual(makers('tyr'), ['RIML', 'RIMR']);
  assert.deepEqual(makers('oct'), ['RICL', 'RICR']);
});

test('co-transmission is handled neuron by neuron', () => {
  const effect = (name, removed) => neuronEffect(data.neurons[byName[name]], removed);
  assert.equal(effect('VD1', ['gaba']), 'lost');
  assert.equal(effect('ALA', ['gaba']), 'borrows');
  assert.equal(effect('RICL', ['oct']), 'partial'); // keeps glutamate
  assert.equal(effect('RIML', ['oct']), 'none'); // tbh-1 spares tyramine
  assert.equal(effect('RIML', ['tyr', 'oct']), 'partial');
  assert.equal(effect('ADFL', ['5ht']), 'partial'); // keeps acetylcholine
  assert.equal(effect('NSML', ['5ht']), 'lost');
  assert.equal(effect('AVAL', ['gaba']), 'none');
});

test('each listed gene has sources that exist', () => {
  assert.ok(genes.genes.length >= 6 && genes.genes.length <= 10);
  for (const gene of genes.genes) {
    assert.ok(gene.real.length && gene.gap, gene.id);
    for (const id of [...gene.gapRefs, ...gene.real.flatMap(r => r.refs)]) assert.ok(genes.refs[id]?.url, `${gene.id}: ${id}`);
    assert.ok(results.systems[gene.analysis], gene.id);
  }
});

test('the two-gene example is distinct from the joint muscle leaders', () => {
  const all = genes.genes.map(gene => {
    const k = knockout(data, gene.removes);
    return [gene.id, k.toMuscle.lost, scoredCounts(data, k).toMuscle.lost];
  });
  assert.equal(all.length, 9);
  assert.deepEqual(all.filter(row => row[1] >= 652).sort(), [['cha-1', 652, 175], ['unc-17', 652, 175]]);
});

test('knockout counts add up', () => {
  const k = knockout(data, ['gaba']);
  assert.equal(k.chem.total, 4879);
  assert.equal(k.toNeuron.lost + k.toMuscle.lost + k.toOther.lost, k.chem.lost);
  const by = data.chem.filter(([a]) => a < 302 && neuronEffect(data.neurons[a], ['gaba']) === 'lost').length;
  assert.equal(k.chem.lost, by);
});

test('partial-loss hypomorph model keeps multi-slice strong links partial and drops faint or 1-slice links', () => {
  const full = knockout(data, ['da'], { allele: 'null' });
  const hypo = knockout(data, ['da'], { allele: 'hypomorph' });
  assert.ok(full.chem.lost > hypo.chem.lost, 'hypomorph must lose fewer links completely than full null');
  assert.ok(hypo.chem.partial > full.chem.partial, 'hypomorph must shift strong dopamine links to partial');
  assert.equal(hypo.chem.lost + hypo.chem.partial + hypo.chem.borrows, full.chem.lost + full.chem.partial + full.chem.borrows);
});

// A worm small enough to check by hand.
function toy(types, edges, muscles = 0) {
  return { neurons: types.map(type => ({ type, nt: [] })), muscles: new Array(muscles).fill('m'), chem: edges.map(([a, b]) => [a, b, 1]), gap: [] };
}

test('all nine genes use the same per-link rule for the map, totals and target comparison', () => {
  for (const allele of ['null', 'hypomorph']) {
    for (const g of genes.genes) {
      const k = knockout(data, g.removes, { allele });
      const all = wiringOverlay(data, k, 'chem'), muscle = wiringOverlay(data, k, 'toMuscle');
      for (const effect of ['lost', 'partial', 'borrows']) {
        assert.equal(all.links.filter(e => e === effect).length, k.chem[effect]);
        assert.equal(muscle.links.filter(e => e === effect).length, k.toMuscle[effect]);
      }
      data.chem.forEach(([, b], i) => {
        const isMuscle = b >= data.neurons.length && b < data.neurons.length + data.muscles.length;
        assert.equal(muscle.links[i], isMuscle ? all.links[i] : 'none');
      });
    }
    const [gaba, glu] = ['gaba', 'glu'].map(t => knockout(data, [t], { allele }));
    assert.ok(gaba.chem.lost < glu.chem.lost && gaba.toMuscle.lost > glu.toMuscle.lost);
  }
});

test('two outputs from one partially affected sender can differ', () => {
  const mini = { neurons: [{ nt: [{ t: 'gaba', role: 'makes' }] }], muscles: ['x', 'y'], chem: [[0, 1, 1], [0, 2, 4]], gap: [] };
  assert.deepEqual(knockout(mini, ['gaba'], { allele: 'hypomorph' }).links, ['lost', 'partial']);
  assert.deepEqual(knockout(mini, ['gaba']).links, ['lost', 'lost']);
});

test('route counting on a hand-checked case', () => {
  // 0 sensory, 1 and 2 interneurons, 3 motor. Routes: 0-3, 0-1-3, 0-1-2-3.
  const data = toy(['sensory', 'inter', 'inter', 'motor'], [[0, 3], [0, 1], [1, 3], [1, 2], [2, 3], [2, 1], [1, 1]]);
  assert.equal(routeCounter(data, { maxLen: 1 })(), 1);
  assert.equal(routeCounter(data, { maxLen: 2 })(), 2);
  assert.equal(routeCounter(data, { maxLen: 3 })(), 3);
  assert.equal(routeCounter(data, { maxLen: 3 })(Uint8Array.from([0, 1, 0, 0])), 1);
});

test('route counting agrees with brute force on random wiring', () => {
  const random = mulberry32(7);
  const kinds = ['sensory', 'inter', 'motor'];
  for (let trial = 0; trial < 40; trial++) {
    const n = 9, muscles = 2;
    const types = Array.from({ length: n }, () => kinds[Math.floor(random() * 3)]);
    const edges = [];
    for (let a = 0; a < n; a++) for (let b = 0; b < n + muscles; b++) if (random() < 0.3) edges.push([a, b]);
    const data = toy(types, edges, muscles);
    const cut = Uint8Array.from({ length: n + muscles }, (_, i) => (i < n && random() < 0.2 ? 1 : 0));
    for (const target of ['motor', 'muscle']) {
      const isTarget = v => (target === 'motor' ? types[v] === 'motor' : v >= n);
      for (let maxLen = 1; maxLen <= 4; maxLen++) {
        let expected = 0;
        const walk = (v, seen) => {
          if (seen.length > maxLen || v >= n || cut[v]) return;
          for (const [a, b] of edges) {
            if (a !== v || seen.includes(b) || (target === 'muscle' ? false : b >= n)) continue;
            if (isTarget(b)) expected += 1;
            walk(b, [...seen, b]);
          }
        };
        types.forEach((t, i) => t === 'sensory' && walk(i, [i]));
        assert.equal(routeCounter(data, { maxLen, target })(cut), expected, `trial ${trial} ${target} ${maxLen}`);
      }
    }
  }
});

test('seeded draws reproduce the published results', () => {
  const count = routeCounter(data, { maxLen: 3 });
  for (const id of ['gaba', 'da']) {
    for (const [key, matched] of [['uniform', false], ['matched', true]]) {
      const r = compare(data, cutSet(data, [id]), { count, draws: results.draws, seed: results.seed, matched });
      const saved = results.systems[id][key];
      assert.ok(Math.abs(r.observed - saved.observed) < 0.001);
      assert.ok(Math.abs(r.mean - saved.mean) < 0.001);
      assert.equal(Number(r.p.toPrecision(3)), saved.p);
    }
  }
});

test('at least 1,000 draws everywhere, and no result for an empty cut', () => {
  assert.ok(results.draws >= 1000);
  for (const s of Object.values(results.systems)) for (const c of Object.values(s.checks)) if (c.uniform.k) assert.ok(c.uniform.draws >= 1000);
  assert.equal(results.systems.tyr.uniform.k, 0);
  assert.equal(results.tested, 5);
});
