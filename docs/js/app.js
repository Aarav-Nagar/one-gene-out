import { drawing } from './drawings.js';
import { createMap } from './map.js';
import { joinNames, knockout, PATHWAY_NAMES, scoredCounts, wiringOverlay } from './model.js';

const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString('en-US');
const pct = (part, whole) => `${(100 * part / whole).toFixed(part / whole < 0.1 ? 1 : 0)}%`;
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

/** Gene names inside prose are set in italics, as geneticists write them. */
function prose(text) {
  return text.split(/\b([a-z]{3}-\d+)\b/).map((part, i) => (i % 2 ? el('i', {}, part) : part));
}

const load = name => fetch(`data/${name}.json`).then(r => {
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json();
});

const TYPE = { sensory: 'sensory neuron', inter: 'interneuron (passes signals on)', motor: 'motor neuron', pharynx: 'neuron of the feeding pump (pharynx)', other: 'neuron-like cell with no chemical output' };
const EFFECT = { none: 'unchanged', lost: 'loses its only messenger', partial: 'loses one messenger, keeps another', borrows: 'only borrowed it' };

async function start() {
  const [data, genes, results] = await Promise.all(['worm', 'genes', 'results'].map(load));
  const nN = data.neurons.length;
  const cellName = i => (i < nN ? data.neurons[i].name : i < nN + data.muscles.length ? data.muscles[i - nN] : data.others[i - nN - data.muscles.length]);
  const byName = new Map(data.neurons.map((n, i) => [n.name.toUpperCase(), i]));
  const order = data.neurons.map((n, i) => i).sort((a, b) => data.neurons[a].pos[0] - data.neurons[b].pos[0] || a - b);

  const state = { gene: null, allele: 'null', effects: [], k: null, selected: null, showGaps: false, progress: 1, clock: 0 };
  // The whole worm is a solid 3D body where the browser can draw one, and a flat map where it can't.
  const solid = await import('./worm3d.js').then(m => m.createWorm3D($('whole'), data, { onPick: select })).catch(() => null);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // Nothing moves if the reader asked for that, or if the computer can't keep up.
  const resting = () => calm.matches || !!(solid?.resting() && (!stage || stage.resting()));
  document.body.classList.toggle('flat', !solid);
  const maps = [
    createMap($('head'), data, { kind: 'head', onPick: select }),
    solid ?? createMap($('whole'), data, { kind: 'whole', onPick: select }),
  ];
  const layout = () => {
    maps[0].layout();
    const stretch = maps[1].layout();
    $('scale').textContent = stretch > 1.12 ? 'drawn thicker than life' : 'drawn to scale';
  };
  // On a narrow screen the pictures come first: mutants under the whole worm, the
  // introduction under the head. The elements move, so reading order matches what is seen.
  const narrow = matchMedia('(max-width: 1000px)');
  const arrange = () => {
    if (narrow.matches) {
      $('headFig').before($('real'));
      $('headFig').after($('intro'));
    } else {
      $('finder').before($('real'));
      $('result').before($('intro'));
    }
  };
  narrow.addEventListener('change', arrange);
  arrange();
  const redraw = () => { maps.forEach(m => m.draw(state)); stage?.draw(state.clock); };
  const talk = guessing => { stage?.show(state.gene?.id ?? 'none', guessing, state.clock); };

  const PLATES = { 'cha-1': 'ACh', 'unc-17': 'ACh', 'tdc-1': 'tyramine' };
  let quizMode = false;
  let guessAnswer = null;
  let target = 'chem';
  let other = genes.genes.find(g => g.id === 'eat-4');
  for (const g of genes.genes) $('otherGene').add(new Option(g.id, g.id));
  $('otherGene').onchange = () => {
    if (!state.k) return;
    other = genes.genes.find(g => g.id === $('otherGene').value);
    compare();
  };
  $('swap').onclick = () => { if (!state.k) return; if (state.selected != null) select(null); choose(other); };
  for (const [id, key] of [['everyLink', 'chem'], ['muscleLinks', 'toMuscle']]) {
    $(id).onclick = () => {
      if (!state.k || $('comparison').hidden) return;
      target = key;
      if (state.selected != null) select(null);
      compare();
      animate();
    };
  }

  function compare() {
    const { gene, k, allele } = state;
    const hidden = !gene || (quizMode && !guessAnswer);
    $('comparison').hidden = hidden;
    $('quickCompare').hidden = hidden;
    $('intro').querySelector('a').textContent = hidden ? 'Explore the wiring map.' :
      'Which quiets more muscle links, ' + gene.id + ' or ' + other.id + '?';
    const scope = hidden ? 'chem' : target;
    state.overlay = wiringOverlay(data, k, scope);
    chips(k[scope], scope);
    if (hidden) return;
    const muscle = scope === 'toMuscle';
    $('everyLink').setAttribute('aria-pressed', !muscle);
    $('muscleLinks').setAttribute('aria-pressed', muscle);
    $('activeGene').textContent = gene.id;
    $('otherGene').value = other.id;
    for (const option of $('otherGene').options) option.disabled = option.value === gene.id;
    $('swap').textContent = 'Show ' + other.id;
    const ref = knockout(data, other.removes, { allele });
    const a = k[scope].lost, b = ref[scope].lost;
    const delta = k.chem.lost - ref.chem.lost;
    const flip = delta * (k.toMuscle.lost - ref.toMuscle.lost) < 0;
    const landing = muscle ? 'links to muscle' : 'chemical links';
    const result = a === b ? 'Same count.' : (a > b ? gene.id : other.id) + ' silences more.';
    const change = flip ? (muscle ? ' Counting all links reverses the result.' : ' Try counting only links to muscle.') :
      (a === b ? ' Compare the published behaviors below.' : ' Counts alone can’t predict behavior.');
    $('finding').replaceChildren(
      el('b', {}, ...prose(`${gene.id} ${fmt(a)} vs ${other.id} ${fmt(b)}`)),
      ` quiet out of ${fmt(k[scope].total)} ${landing}. `, ...prose(result + change));
    const bar = (name, n) => el('div', {}, el('i', {}, name),
      el('span', { style: '--fill:' + (100 * n / Math.max(a, b, 1)) + '%' }), el('b', {}, fmt(n)));
    $('pairBars').replaceChildren(bar(gene.id, a), bar(other.id, b));
    const scoredA = scoredCounts(data, k), scoredB = scoredCounts(data, ref);
    const x = scoredA[scope], y = scoredB[scope];
    const keptFlip = (scoredA.chem.lost - scoredB.chem.lost) *
      (scoredA.toMuscle.lost - scoredB.toMuscle.lost) < 0;
    const caveat = muscle ? 'Cook et al. estimated 45% of neuron-to-muscle links across their study. ' : '';
    const verdict = muscle && flip ?
      (keptFlip ? 'The reversal holds.' : 'The reversal disappears.') :
      (x.lost === y.lost ? 'The smaller set ties.' :
        (a === b ? 'The tie breaks.' : Math.sign(x.lost - y.lost) === Math.sign(a - b) ? 'Same leader.' : 'The lead changes.'));
    $('recount').replaceChildren(...prose(caveat + 'Keep only the ' + fmt(x.total) +
      ' pairs also seen under the microscope. The model gives ' +
      gene.id + ' ' + fmt(x.lost) + ' vs ' + other.id + ' ' + fmt(y.lost) + '. '), el('b', {}, verdict));
    if (muscle && allele === 'null') $('recount').append(...prose(
      ' Across all nine switches, cha-1 and unc-17 tie for the most muscle links at 652 each. Both affect acetylcholine.'));
    $('whole').setAttribute('aria-label', `Showing ${gene.id}. ${$('finding').textContent}`);
  }

  function guessBucket(k) {
    const pctVal = (k.chem.lost / k.chem.total) * 100;
    if (pctVal < 2) return 'few';
    if (pctVal <= 15) return 'some';
    return 'many';
  }

  // Gene picker
  const picker = $('genes');
  for (const gene of [null, ...genes.genes]) {
    const input = el('input', { type: 'radio', name: 'gene', value: gene ? gene.id : 'none', onchange: () => choose(gene) });
    const messenger = gene ? (PLATES[gene.id] || gene.removes.map(k => PATHWAY_NAMES[k]).join(', ')) : 'normal';
    picker.append(el('label', { class: gene ? '' : 'plain' }, input, el('span', {}, el('b', {}, gene ? gene.id : 'all on'), el('small', {}, messenger))));
  }

  const stage = solid && await import('./stage.js').then(m => m.createStage($('hero'), picker)).catch(() => null);
  document.body.classList.toggle('staged', !!stage);

  let frame = 0, pulseBegan = 0;
  function animate() {
    cancelAnimationFrame(frame);
    const rest = () => { state.progress = 1; redraw(); };
    if (resting()) { rest(); return; }
    pulseBegan = performance.now();
    const step = now => {
      if (resting()) { rest(); return; }
      const t = state.selected != null ? 1 : Math.min(1, Math.max(0, (now - pulseBegan) / 2600));
      state.progress = t;
      state.clock = now * 0.001;
      maps[0].draw(state);
      stage?.draw(state.clock);
      maps[1].draw(state);
      // Both views share the graphics device. Once one has failed its low-detail
      // trial, keep both interactive but only draw them on input or resize.
      if (!calm.matches && (stage?.resting() || solid?.resting())) {
        solid?.rest();
        stage?.rest();
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  document.querySelectorAll('input[name="allele"]').forEach(el => {
    el.addEventListener('change', () => {
      state.allele = el.value;
      if (state.gene !== undefined) choose(state.gene);
    });
  });

  function choose(gene) {
    if (gene && gene === other) other = state.gene || genes.genes.find(g => g !== gene);
    state.gene = gene;
    guessAnswer = null;
    const k = knockout(data, gene ? gene.removes : [], { allele: state.allele });
    state.k = k;
    state.effects = k.effects;
    picker.querySelector(`input[value="${gene ? gene.id : 'none'}"]`).checked = true;
    sentence();
    genePanel();
    if (state.selected != null) neuronPanel();
    if ($('tableBox').open) table();
    animate();
  }

  // The finding, said first and plainly; everything else goes in the small print under it.
  function sentence() {
    const { gene, k } = state;
    $('whole').setAttribute('aria-label', 'The whole worm and its wiring. Explore all neurons in the table below.');
    compare();
    const out = $('result'), note = $('note');
    if (!gene) {
      out.replaceChildren('A normal worm: every neuron has its messengers.');
      note.textContent = `${plural(k.chem.total, 'chemical connection')} and ${plural(k.gapTotal, 'gap junction')} (direct electrical links). Choose a gene to switch off.`;
      return;
    }
    if (quizMode && !guessAnswer) {
      out.replaceChildren('Make a guess for ', el('i', {}, gene.id), ' before looking at the answer.');
      note.textContent = 'Pick how many connections go quiet in the panel to reveal the map count and the published mutant experiment.';
      return;
    }
    const what = joinNames(gene.removes);
    const lose = gene.action === 'load' ? 'cannot properly send' : 'lose';
    const hyp = state.allele === 'hypomorph';
    if (hyp) {
      out.replaceChildren('With ', el('i', {}, gene.id), ' mostly off in this model, ',
        el('b', {}, `${fmt(k.chem.lost)} connections go quiet`), ` and ${fmt(k.chem.partial)} keep some signal.`);
    } else if (k.chem.lost) {
      out.replaceChildren('Without ', el('i', {}, gene.id), `, ${plural(k.neurons.lost, 'neuron')} ${lose} their only known messenger. `,
        el('b', {}, `${fmt(k.chem.lost)} of ${fmt(k.chem.total)} chemical connections (${pct(k.chem.lost, k.chem.total)}) go quiet.`));
    } else {
      out.replaceChildren('Without ', el('i', {}, gene.id), ', ', el('b', {}, 'the map predicts no quiet connection'),
        '. Yet real mutants behave differently.');
    }
    const notes = [];
    if (!hyp && ['cha-1', 'unc-17'].includes(gene.id)) {
      notes.push(`Lethal null caveat: complete loss of ${gene.id} kills worms soon after hatching; behavioral studies use partial-loss alleles (toggle above).`);
    }
    if (!hyp && gene.id === 'cat-2') {
      notes.push('Residual dopamine note: published cat-2 mutants can retain ~30–40% of normal dopamine (try the partial-loss toggle above).');
    }
    if (hyp) {
      notes.push('This is a what-if rule. Where no other messenger remains, links go quiet if the marker is faint or the link spans one slice. Other affected links keep some signal. We did not measure how much remains.');
    } else if (k.neurons.partial) {
      notes.push(`${plural(k.neurons.partial, 'neuron')} ${k.neurons.partial === 1 ? 'loses' : 'lose'} ${what} but ${k.neurons.partial === 1 ? 'keeps' : 'keep'} another messenger (${plural(k.chem.partial, 'connection')}).`);
    }
    if (k.neurons.borrows) {
      notes.push(`${plural(k.neurons.borrows, 'neuron')} that only ${k.neurons.borrows === 1 ? 'borrows' : 'borrow'} ${what} from elsewhere ${k.neurons.borrows === 1 ? 'is' : 'are'} not counted above (${plural(k.chem.borrows, 'connection')}).`);
    }
    if (!hyp) notes.push('“Quiet” means no known messenger left on the map. Electrical links and other signals remain.');
    note.textContent = notes.join(' ').replaceAll('"Quiet"', '“Quiet”');
  }

  // The few colors in the picture right now, named on top of it.
  function chips(count, scope) {
    const list = [['gold', scope === 'toMuscle' ? 'Background wiring' : 'Still talking']];
    if (count.lost) list.push(['lost', 'Gone quiet']);
    if (count.partial) list.push(['part', 'Partial loss']);
    if (count.borrows) list.push(['borrow', 'Only borrowed it']);
    $('chips').replaceChildren(...list.map(([kind, words]) => el('li', { class: kind }, words)));
  }

  function cite(ids) {
    const p = el('p', { class: 'cite' }, 'Source: ');
    ids.forEach((id, i) => {
      const ref = genes.refs[id];
      p.append(i ? '; ' : '', el('a', { href: ref.url, title: `${ref.title}. ${ref.where}.` }, ref.short), `, ${ref.where}`);
    });
    return p;
  }

  function toggleQuiz(nextGene = false) {
    quizMode = !quizMode || nextGene;
    if (nextGene || (quizMode && state.gene?.id === 'unc-25')) {
      const pool = ['tph-1', 'eat-4', 'tdc-1', 'cha-1', 'cat-2'];
      const cur = state.gene?.id;
      const pick = pool[(pool.indexOf(cur) + 1) % pool.length];
      choose(genes.genes.find(g => g.id === pick));
      return;
    }
    guessAnswer = null;
    sentence();
    genePanel();
  }

  function genePanel() {
    const { gene, k } = state;
    const box = $('gene'), real = $('real');
    talk(Boolean(gene) && quizMode && !guessAnswer);
    if (!gene) {
      real.replaceChildren(el('h2', {}, 'A normal worm'), el('p', {}, 'A gene is an instruction for building one part of a cell. A mutant is a worm in which a gene is broken. Choose one above.'));
      box.replaceChildren();
      return;
    }
    const quizToggle = el('button', {
      type: 'button',
      class: 'link',
      id: 'quizToggle',
      onclick: () => toggleQuiz(false),
    }, quizMode ? 'Show answers right away' : 'Make a guess first');

    if (quizMode && !guessAnswer) {
      const choices = [
        ['few', 'Very few (<2% of links)'],
        ['some', 'Some (2%–15% of links)'],
        ['many', 'Many (>15% of links)'],
      ];
      const msg = joinNames(gene.removes);
      const buttons = el('div', { class: 'guess-row' }, ...choices.map(([id, label]) => el('button', {
        type: 'button',
        class: 'guess-btn',
        onclick: () => {
          guessAnswer = id;
          sentence();
          genePanel();
        },
      }, label)));
      real.replaceChildren(
        el('div', { class: 'real-head' }, el('h2', {}, 'Guess what ', el('i', {}, gene.id), ' does'), quizToggle),
        el('p', {}, `${gene.id} affects ${msg}. How many of the worm’s ${fmt(k.chem.total)} chemical links go quiet with this setting?`),
        buttons,
        el('p', { class: 'small' }, 'Pick an option to compare your hunch with both the connectome math and the real mutant experiment.'),
      );
      box.replaceChildren();
      return;
    }

    const items = gene.real.flatMap(item => [el('p', {}, ...prose(item.text)), cite(item.refs)]);
    const picture = stage ? null : drawing(gene.id);
    const guessNote = guessAnswer ? el('p', { class: 'guess-feedback' },
      guessAnswer === guessBucket(k)
        ? `Good eye: the connectome drops ${pct(k.chem.lost, k.chem.total)} (${fmt(k.chem.lost)} links).`
        : `Not quite: the connectome actually drops ${pct(k.chem.lost, k.chem.total)} (${fmt(k.chem.lost)} links).`,
      ' ',
      el('button', { type: 'button', class: 'link', onclick: () => toggleQuiz(true) }, 'Try another gene →'),
    ) : null;
    real.replaceChildren(
      el('div', { class: 'real-head' }, el('h2', {}, 'What real ', el('i', {}, gene.id), ' mutants do'), quizToggle),
      ...(guessNote ? [guessNote] : []),
      ...(picture ? [picture] : []),
      ...items,
      el('p', { class: 'small' }, ...prose(gene.job)),
    );
    const tally = el('dl', { class: 'tally' });
    const add = (n, text) => tally.append(el('dt', {}, fmt(n)), el('dd', {}, text));
    add(k.neurons.lost, 'neurons lose their only messenger');
    add(k.neurons.partial, 'neurons keep some messenger function');
    if (k.neurons.borrows) {
      add(k.neurons.borrows, `${gene.borrowNote || 'neurons that only borrow it are also affected'} (${fmt(k.chem.borrows)} connections)`);
    }
    add(k.toNeuron.lost, `of ${fmt(k.toNeuron.total)} neuron-to-neuron connections go quiet`);
    add(k.toMuscle.lost, `of ${fmt(k.toMuscle.total)} neuron-to-muscle connections go quiet`);
    add(0, `of ${fmt(k.gapTotal)} gap junctions changed`);
    box.replaceChildren(
      el('h3', {}, 'What the map predicts'), tally,
      el('h3', {}, 'What the map does not explain'), el('p', {}, ...prose(gene.gap)),
      el('p', { class: 'small' }, 'Receptor polarity: whether a synapse excites or inhibits depends on postsynaptic receptors not in the wiring matrix.'),
      cite(gene.gapRefs),
    );
  }

  function partnerList(title, list) {
    const items = list.sort((a, b) => b[1] - a[1]).map(([i, w]) => {
      const label = `${cellName(i)} (${w})`;
      return i < nN ? el('button', { type: 'button', class: 'link', onclick: () => select(i) }, label) : el('span', {}, label);
    });
    return [el('h3', {}, `${title}: ${list.length}`), el('div', { class: 'partners' }, ...(items.length ? items : ['None on this map.']))];
  }

  function messengerText(n) {
    if (!n.nt.length) return 'none known';
    return n.nt.map(m => PATHWAY_NAMES[m.t] + (m.role === 'borrows' ? ' (borrowed)' : '') + (m.dim ? ' (faint or variable reading)' : '')).join(', ');
  }

  function effectText(i) {
    const e = state.effects[i];
    if (e === 'partial' && state.allele === 'hypomorph') return 'keeps some messenger function';
    return e === 'none' ? 'is unchanged' : EFFECT[e];
  }
  const switchLabel = () => `With ${state.gene.id} ${state.allele === 'hypomorph' ? 'mostly ' : ''}off`;

  function neuronPanel() {
    const i = state.selected, n = data.neurons[i], box = $('selected');
    const sends = data.chem.filter(e => e[0] === i).map(e => [e[1], e[2]]);
    const gets = data.chem.filter(e => e[1] === i).map(e => [e[0], e[2]]);
    const gaps = data.gap.filter(e => e[0] === i || e[1] === i).map(e => [e[0] === i ? e[1] : e[0], e[2]]);
    box.hidden = false;
    box.replaceChildren(
      el('h2', {}, n.name),
      el('p', {}, `${n.type === 'inter' ? 'An' : 'A'} ${TYPE[n.type]}. Messenger: ${messengerText(n)}.`),
      el('p', {}, state.gene ? el('b', {}, `${switchLabel()} it ${effectText(i)}.`) : 'Normal worm.'),
      el('p', { class: 'small' }, 'Number in brackets: size of the connection, in electron-microscope slices.'),
      ...partnerList('Sends chemical connections to', sends),
      ...partnerList('Receives chemical connections from', gets),
      ...partnerList('Gap junctions with', gaps),
      el('p', {}, el('button', { type: 'button', onclick: () => select(null) }, 'Close neuron')),
    );
  }

  function select(i) {
    state.selected = i;
    if (i == null) { $('selected').hidden = true; $('selected').replaceChildren(); }
    else neuronPanel();
    state.progress = 1;
    redraw();
  }

  // Search
  for (const n of data.neurons) $('names').append(el('option', { value: n.name }));
  $('find').addEventListener('submit', event => {
    event.preventDefault();
    const text = $('q').value.trim().toUpperCase().replace(/^([A-Z]+)0(\d)$/, '$1$2');
    const i = byName.get(text);
    $('q').setCustomValidity('');
    if (i == null) {
      $('selected').hidden = false;
      $('selected').replaceChildren(el('p', {}, `No neuron is called “${$('q').value}”. Names look like AVAL, DD1 or RIS.`));
    } else select(i);
  });

  $('head').addEventListener('keydown', event => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (event.key === 'Escape') return select(null);
    if (!step) return;
    event.preventDefault();
    const at = state.selected == null ? (step > 0 ? -1 : order.length) : order.indexOf(state.selected);
    select(order[(at + step + order.length) % order.length]);
  });

  $('gaps').addEventListener('change', event => { state.showGaps = event.target.checked; state.progress = 1; redraw(); });

  // Table
  function table() {
    const only = $('onlyHit').checked;
    const body = el('tbody');
    const degree = data.neurons.map(() => [0, 0, 0]);
    for (const [a, b] of data.chem) { if (a < nN) degree[a][0] += 1; if (b < nN) degree[b][1] += 1; }
    for (const [a, b] of data.gap) { if (a < nN) degree[a][2] += 1; if (b < nN && a !== b) degree[b][2] += 1; }
    data.neurons.forEach((n, i) => {
      if (only && state.effects[i] === 'none') return;
      const show = el('button', { type: 'button', class: 'link', onclick: () => { select(i); $('selected').scrollIntoView({ block: 'start' }); } }, n.name);
      body.append(el('tr', {}, el('th', { scope: 'row' }, show), el('td', {}, n.type === 'inter' ? 'interneuron' : n.type === 'pharynx' ? 'pharynx' : n.type),
        el('td', {}, messengerText(n)), el('td', {}, effectText(i)), ...degree[i].map(d => el('td', {}, String(d)))));
    });
    const head = el('tr', {}, ...['Neuron', 'Type', 'Messenger', state.gene ? switchLabel() : 'Effect', 'Sends to', 'Receives from', 'Gap junctions'].map(t => el('th', { scope: 'col' }, t)));
    $('table').replaceChildren(el('table', {}, el('thead', {}, head), body));
  }
  $('tableBox').addEventListener('toggle', () => { if ($('tableBox').open) table(); });
  $('onlyHit').addEventListener('change', table);

  analysis(results);

  $('replay').addEventListener('click', () => { state.selected = null; select(null); animate(); });
  if (solid) {
    const look = where => {
      solid.look(where);
      $('lookWhole').setAttribute('aria-pressed', where === 'whole');
      $('lookHead').setAttribute('aria-pressed', where === 'head');
    };
    $('lookWhole').addEventListener('click', () => look('whole'));
    $('lookHead').addEventListener('click', () => look('head'));
    $('turnLeft').addEventListener('click', () => solid.turnBy(-0.35, 0));
    $('turnRight').addEventListener('click', () => solid.turnBy(0.35, 0));
  }
  calm.addEventListener('change', animate);
  const resize = () => { layout(); redraw(); };
  let width = 0;
  new ResizeObserver(() => {
    const now = $('head').clientWidth;
    if (now !== width) { width = now; resize(); }
  }).observe($('head'));
  await document.fonts.ready;
  layout();
  width = $('head').clientWidth;
  choose(genes.genes[0]);
  // Where a neuron is drawn in the head view; the browser test clicks it.
  window.oneGeneOut = { spot: name => maps[0].position(byName.get(name)), solid, stage };
  picker.disabled = false;
  $('wiring').inert = false;
  document.body.dataset.ready = 'true';
}

function analysis(results) {
  const tested = Object.entries(results.systems).filter(([, s]) => s.uniform.k);
  const bar = 0.05 / tested.length;
  $('bar').textContent = `${bar} (0.05 divided by ${tested.length})`;
  const clear = key => tested.filter(([, s]) => s[key].p < bar).map(([id]) => PATHWAY_NAMES[id]);
  const list = names => names.join(' and ');
  const byKind = clear('matched'), byAny = clear('uniform');
  $('verdict').replaceChildren(el('b', {}, byKind.length
    ? `Compared with random neurons of the same kind, losing ${list(byKind)} breaks clearly more routes.`
    : 'There is no clear evidence that losing any messenger breaks more routes than losing random neurons of the same kind.'),
    byAny.length && !byKind.length
      ? ` Losing ${list(byAny)} does beat neurons picked from anywhere, but that advantage disappears once the random neurons are of the same kind.`
      : '');

  // Say so when a different, equally reasonable choice would change the answer.
  const flips = [];
  for (const [id, s] of tested) {
    const n = Object.values(s.checks).filter(c => c.matched.k && c.matched.p < bar).length;
    if (n && s.matched.p >= bar) flips.push(`${PATHWAY_NAMES[id]} in ${n} of ${Object.keys(s.checks).length}`);
  }
  if (flips.length) $('verdict').append(` The answer is not rock solid: in some of the other ways of counting (below), one messenger does clear the bar (${flips.join(', ')}).`);

  // The drawing is 600 units wide with 14 units of margin, so a marker at 0% is whole.
  const x = v => v * 6;
  const at = v => `${(100 * (x(v) + 14) / 628).toFixed(2)}%`;
  const svgEl = (tag, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const axis = () => {
    const ticks = el('div', { class: 'ticks' });
    for (const v of [0, 25, 50, 75, 100]) {
      const tick = el('span', {}, `${v}%`);
      tick.style.left = at(v);
      ticks.append(tick);
    }
    return el('div', { class: 'row axis', 'aria-hidden': 'true' }, el('div', {}, 'Routes lost'), ticks, el('div', {}));
  };
  const chart = $('chart');
  chart.append(el('p', { class: 'chartkey' },
    el('span', {}, el('i', { class: 'swatch real' }), 'the real neurons'),
    el('span', {}, el('i', { class: 'swatch kind' }), 'middle 95% of random neurons of the same kind'),
    el('span', {}, el('i', { class: 'swatch any' }), 'middle 95% of neurons picked from anywhere')), axis());
  for (const [id, s] of Object.entries(results.systems)) {
    const name = el('div', {}, el('b', {}, PATHWAY_NAMES[id]));
    if (!s.uniform.k) {
      chart.append(el('div', { class: 'row' }, name, el('div', {}, 'Nothing to cut: every neuron that makes it also has another messenger.'), el('div', {})));
      continue;
    }
    name.append(el('span', { class: 'small' }, plural(s.uniform.k, 'neuron') + ' cut'));
    const svg = svgEl('svg', { viewBox: '-14 0 628 46', role: 'img', 'aria-label': `${PATHWAY_NAMES[id]}: ${s.uniform.observed}% of routes lost. Random neurons of the same kind: ${s.matched.low} to ${s.matched.high}%. Neurons from anywhere: ${s.uniform.low} to ${s.uniform.high}%.` });
    for (let v = 0; v <= 100; v += 25) svg.append(svgEl('rect', { x: x(v) - 0.5, y: 2, width: 1, height: 42, fill: '#9aaaa8' }));
    svg.append(svgEl('rect', { x: x(s.matched.low), y: 8, width: Math.max(2, x(s.matched.high - s.matched.low)), height: 13, fill: '#7f9593' }));
    for (let p = x(s.uniform.low); p <= Math.max(x(s.uniform.high), x(s.uniform.low) + 2); p += 5) svg.append(svgEl('rect', { x: p, y: 27, width: 2, height: 13, fill: '#5b7076' }));
    const cx = x(s.uniform.observed);
    svg.append(svgEl('path', { d: `M${cx - 8} 24 L${cx} 6 L${cx + 8} 24 L${cx} 42 Z`, fill: '#970d54', stroke: '#fff', 'stroke-width': 1.5 }));
    const nums = el('div', { class: 'nums' },
      el('div', {}, `Real: ${s.uniform.observed.toFixed(1)}% lost`),
      el('div', {}, `Same kind: ${s.matched.mean.toFixed(1)}% average, p\u00a0=\u00a0${s.matched.p}`),
      el('div', {}, `Anywhere: ${s.uniform.mean.toFixed(1)}% average, p\u00a0=\u00a0${s.uniform.p}`));
    chart.append(el('div', { class: 'row' }, name, svg, nums));
  }
  chart.append(axis());

  const names = { upTo2: 'Routes of up to 2', upTo4: 'Routes of up to 4 (1,000 draws)', anyLoss: 'Also cut neurons keeping a second messenger', muscle4: 'Routes to body muscles, up to 4 (1,000 draws)', borrowers: 'Also cut borrowing neurons' };
  const rows = [];
  for (const [id, s] of Object.entries(results.systems)) {
    for (const [key, c] of Object.entries(s.checks)) {
      if (!c.uniform.k) continue;
      rows.push(el('tr', {}, el('th', { scope: 'row' }, PATHWAY_NAMES[id]), el('td', {}, names[key]), el('td', {}, String(c.uniform.k)),
        el('td', {}, `${c.uniform.observed.toFixed(1)}%`), el('td', {}, `${c.matched.mean.toFixed(1)}%`), el('td', {}, String(c.matched.p)), el('td', {}, String(c.uniform.p))));
    }
  }
  $('checks').replaceChildren(el('table', {},
    el('thead', {}, el('tr', {}, ...['Messenger', 'Check', 'Neurons cut', 'Real loss', 'Same-kind average', 'p, same kind', 'p, anywhere'].map(t => el('th', { scope: 'col' }, t)))),
    el('tbody', {}, ...rows)));
}

start().catch(error => {
  $('result').textContent = `The data could not be loaded (${error.message}). Serve this folder over http, for example: python -m http.server -d docs`;
});
