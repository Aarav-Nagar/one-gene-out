# One Gene Out: the full details

This is the long version, with the method, test results, sources and limits. The short version is in [README.md](README.md).

Switch off one gene and see which connections in a mapped nervous system lose their chemical
messenger. The animal is the hermaphrodite worm *C. elegans*: 302 neurons, with a published
wiring map. A teaching model, not a medical tool; it says nothing about treating human disease.

![The wiring map with unc-25 switched off](docs/screenshot.png)

## Run it

```sh
python -m http.server -d docs      # then open http://localhost:8000
npm test                           # data, model and analysis tests (Node 22)
pip install -r requirements-test.txt && playwright install chromium
python test/browser_test.py        # main path, search, layout, 320 px, keyboard
```

Rebuild the data (needs `pip install -r requirements.txt` and a network connection):

```sh
python scripts/fetch_data.py       # downloads the sources and checks each SHA-256
python scripts/build_data.py       # writes docs/data/worm.json
npm run analysis                   # writes docs/data/results.json
```

## Method

* A **connection** is one ordered pair of cells with at least one chemical synapse.
* Each neuron's messengers come from Wang et al. 2024. A gene removes one messenger (tdc-1
  removes two) from the neurons that make it.
* A connection is **left with no messenger** only if its sender has no other one. Neurons that
  only borrow a messenger are counted separately.
* Gap junctions are shown but never changed.
* The analysis was planned in [ANALYSIS.md](ANALYSIS.md) and committed before any route was
  counted (see the git history).

## Results

What each gene removes (4,879 chemical connections in all). The last column counts only neurons
that *make* the messenger. Neurons that only borrow it (ALA, AVF and AVJ for GABA, for example)
are reported separately in the app: 237 more connections for GABA, 168 for serotonin.

| Gene | Messenger | Neurons losing their only one | Keeping another | Connections left with none |
|---|---|---|---|---|
| unc-25, unc-47 | GABA | 28 | 0 | 325 (6.7%) |
| eat-4 | glutamate | 69 | 15 | 1,032 (21%) |
| cha-1, unc-17 | acetylcholine | 144 | 19 | 2,259 (46%) |
| tph-1 | serotonin | 2 | 4 | 21 (0.4%) |
| cat-2 | dopamine | 6 | 2 | 169 (3.5%) |
| tdc-1 | tyramine and octopamine | 0 | 4 | 0 |
| tbh-1 | octopamine | 0 | 2 | 0 |

Question: does losing a messenger cut the number of short sensory-to-motor routes (up to 3
connections) by more than silencing as many random neurons? 10,000 seeded draws each.

| Messenger | Routes lost | Random, same class and out-degree third: mean (p) | Random from all 302: mean (p) |
|---|---|---|---|
| GABA | 5.1% | 9.4% (0.97) | 25.1% (1.00) |
| glutamate | 74.3% | 72.0% (0.28) | 53.6% (0.0015) |
| acetylcholine | 81.2% | 72.4% (0.021) | 85.1% (0.83) |
| dopamine | 17.0% | 16.1% (0.29) | 5.8% (0.027) |
| serotonin | 0.0% | 0.0% (1.00) | 2.0% (1.00) |

**Answer:** against random neurons of the same kind, no messenger clears the pre-set bar of
p < 0.01 (0.05 divided by five tests). Glutamate beats neurons drawn from anywhere, but not
neurons of its own kind, which is consistent with the effect coming from the kinds of neurons that use it.
This is not stable for acetylcholine: it clears the bar when routes are limited to 2
connections (p = 0.0039) and when neurons keeping a second messenger are cut too
(p = 0.006), that is, in 2 of the 5 checks. All checks are on the page and in `docs/data/results.json`.

## Later check against the microscopy table

For each directed chemical pair in the corrected Cook SI 5 map, the build checks for a positive entry in the SI 2 hermaphrodite chemical table. Names are normalized for zero padding and case, with a guard against ambiguous labels. Of 3,701 scored pairs, 3,684 are in the full map. The 17 SI 2-only pairs stay out. This retains 310 of 956 body-wall muscle pairs. The paper's broader estimate of 45% extrapolation is a different statistic. A missing match could also reflect coverage or corrections.

This check keeps the same messenger assignments, gene settings and SI 5 weight rule for partial loss. It changes only which pairs we count. The model predicts silence, the images show anatomy. The two tables come from the same study, so the smaller set cannot independently validate the model. The original route test and study plan are unchanged.

## Sources

| Data | Used for | Version and licence | SHA-256 |
|---|---|---|---|
| [Cook et al. 2019](https://doi.org/10.1038/s41586-019-1352-7), [WormWiring](https://wormwiring.org/pages/adjacency.html) SI 5 | wiring | corrected July 2020. **No open licence is stated**; the page reads "Emmons Lab Copyright (c) 2020" | `1f4fdbf84746b69b49a8da0816f52787860ce349b638dce37924ba80f90c70c9` |
| Cook et al. 2019, [WormWiring SI 2](https://wormwiring.org/si/SI%202%20Synapse%20adjacency%20matrices.xlsx) | microscopy-scored chemical pairs for the recount | no open licence stated | `ae59aa8b4bdf8f12c3bf14bfb19e71225c3db0dbe42d9155e1f0bdf796d8f2e0` |
| Cook et al. 2019, WormWiring SI 4 | cell types | as above | `f5c524407e196ba8045cfb86fb996d41730e4b899a7c24b0c525a4d2ad0a7376` |
| [Wang et al. 2024](https://doi.org/10.7554/eLife.95402), Supplementary file 2 | messengers | eLife v1 file, CC BY 4.0 | `ad5175b5e53748acf77c6dfff1b5efcf15ed4364091239bd2def0095544eb18c` |
| [OpenWorm c302](https://github.com/openworm/c302) cell files (Virtual Worm positions) | positions | commit `d542a44`, MIT | all 302, in name order: `3ad1041eb9b79375b81f67c0a8701493f194c6f8a6f8caf3aebec30f0bdf708c` |
| [Gendrel et al. 2016](https://doi.org/10.7554/eLife.17686) | which neurons make GABA | CC BY | not downloaded as data |

### Who the wiring data belong to

* The wiring data belong to **Cook et al. 2019**.
* WormWiring states **no open licence** for them.
* The same table is distributed by OpenWorm in
  [openworm/ConnectomeToolbox](https://github.com/openworm/ConnectomeToolbox), an MIT-licensed
  repository (`cect/data/`). At commit `ffe570268b7cffb9329cd009a1bb37d60db2d465` its file
  `SI 5 Connectome adjacency matrices, corrected July 2020.xlsx` is byte-identical to the one
  we download from WormWiring (SHA-256
  `1f4fdbf84746b69b49a8da0816f52787860ce349b638dce37924ba80f90c70c9`, checked 22 December 2026).
* **Our MIT licence covers our code only, not the data.**
* We will remove the data if the authors ask.

The raw files are not redistributed here. `docs/data/worm.json` is a derived table: cell
names, types, messengers, positions and connection weights. The fonts are Atkinson
Hyperlegible Next (SIL OFL, `docs/fonts/OFL.txt`) and Host Grotesk (SIL OFL,
`docs/fonts/HOST-GROTESK-LICENSE.txt`). The 3D pictures use three.js (MIT,
`docs/vendor/THREE-LICENSE.txt`), stored with the page.

**Counts checked against the paper:** 302 neurons and 95 body-wall muscles match. The paper's
text gives 4,887 chemical and 1,447 gap junction connections; the published matrices give
4,879 and, in the corrected symmetric gap junction table, 1,450 (the uncorrected asymmetric
table gives exactly 1,447). We use the corrected matrices. GABA: 26 neurons from the 1990s
work plus the RIB pair added by Gendrel et al.

The papers behind each gene's behaviour are linked in the app and listed in
`docs/data/genes.json`. Where only a paper's abstract could be read, the app says
"only the abstract read" next to that source.

## Limits

A wiring map is not activity. Whether a synapse excites or inhibits depends on receptors.
The map comes from very few animals, and parts are estimates: Cook et al. added 45% of neuron-to-muscle
connections, and 3.6% of non-pharyngeal neuron-to-neuron ones, by extrapolation. Extrasynaptic and
neuropeptide signalling are missing, and mutants can compensate during development. Muscle
positions are placed by rule. The body outline is drawn by hand to fit the positions, not
measured; the small whole-worm picture is drawn thicker than life when the screen is narrow
(the page says so); the head view is straightened and dots are nudged apart. In the 3D
worm the neuron positions are data; the skin, organs, eggs, muscles and crawling are drawn.
Elle, the cartoon worm, and the flat unc-25 and tdc-1 drawings illustrate published behaviour
and are not data. Where a browser has no 3D, the page shows the flat map instead.

## AI disclosure

Claude Code and OpenAI Codex wrote the code, tests, text and narrated demo at Aarav Nagar's request.

## Explain it yourself

1. **What is *C. elegans*?** A 1 mm worm, used in labs because its cells and wiring are known.
2. **What is a neurotransmitter?** The chemical one neuron releases to signal the next cell.
3. **What does switching off a gene mean here?** Removing one messenger from the model.
4. **Why do some neurons only lose half?** They use two messengers and keep the other.
5. **What is a gap junction?** A direct electrical link. No messenger is involved.
6. **What was tested?** Whether a messenger's neurons matter more to sensory-to-motor routes than random ones.
7. **Why two kinds of random neurons?** Neurons of different kinds sit in different places. Comparing like with like is fairer.
8. **What was found?** No messenger clearly beat random neurons of the same kind, with one result that depends on choices.
9. **Why does GABA barely change routes but make worms shrink?** Few short sensory-to-motor routes run through GABA neurons' outputs, and shrinking happens at the muscles, which this route count does not measure.
10. **What can this not tell you?** How a real worm behaves. That comes from experiments on real worms.
