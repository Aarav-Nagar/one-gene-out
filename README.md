# One Gene Out

**[Interactive test](https://aarav-nagar.github.io/one-gene-out/twins.html)** · Nine suspect worms, one unknown. Cross out the ones that do not match, then name the gene or refuse because the evidence cannot separate them. Compare any two genes by hand. Trace an individual sender to every target and compare the model with published observations. Added December 28 with OpenAI Codex.

**Switch off one gene in a model of a tiny worm and see which nerve connections lose their chemical messenger.**

[**Open the site**](https://aarav-nagar.github.io/one-gene-out/) · [Full details and sources](DETAILS.md) · [Study plan](ANALYSIS.md)

![The worm's wiring map with one gene switched off](docs/screenshot.png)

## What it does

The worm *C. elegans* is 1 mm long and has 302 nerve cells. Scientists have mapped how they connect. Nerve cells talk using chemicals, and certain genes are needed for each chemical.

- **Pick a gene** and the connections that lose their chemical messenger go dark on the map.
- **Try a partial loss** on either page. This illustrative rule leaves stronger, multi-slice links partially active. Faint readings or single-slice links can go quiet. It does not estimate residual gene expression.
- **See the real worm.** Each gene links to published studies of worms that lack it.
- **Search any nerve cell** to see what it connects to and which messengers it uses.

## What it found

| Messenger | Gene switched off | Chemical connections left with no messenger |
|---|---|---|
| Acetylcholine | cha-1 or unc-17 | 46% |
| Glutamate | eat-4 | 21% |
| GABA | unc-25 or unc-47 | 6.7% |
| Dopamine | cat-2 | 3.5% |
| Serotonin | tph-1 | 0.4% |

**Does the flip rely on estimated links?** In the full map, *eat-4* leads *unc-25* across all links (1,032 to 325), yet trails on body-wall muscle links (28 to 145). Press **To muscle** and see the recount beneath the bars. On the 3,684 directed pairs that also appear in Cook SI 2, the same reversal survives, 906 to 182 overall and 25 to 43 on muscle. The gap shrinks. Among all nine fully switched-off genes, *cha-1* and *unc-17* tie for the most affected muscle pairs at 652 each (175 in the recount). Both affect acetylcholine. This is a later sensitivity check using the same study.

We also asked whether losing one messenger cuts more paths from senses to muscles than losing the same number of similar nerve cells at random. **In our main test, none clearly did.** Acetylcholine came closest, and its result changes with how you count. We wrote the plan down before counting any paths.

## Run it on your computer

```sh
python -m http.server -d docs      # open http://localhost:8000
npm test                           # Node 22
```

Browser tests and steps to rebuild the data are in [DETAILS.md](DETAILS.md).

## Good to know

- This is a teaching model. It is not a medical tool and says nothing about treating people.
- A wiring map does not show activity, so it can't tell you how a real worm will behave.
- The map comes from very few worms, and some connections are estimates.

## Credits

- **Wiring:** Cook et al. 2019, from [WormWiring](https://wormwiring.org/pages/adjacency.html). It has no stated open license. The data belong to the authors, and we will remove them if they ask.
- **Messengers:** [Wang et al. 2024](https://doi.org/10.7554/eLife.95402), CC BY 4.0. **Cell positions:** [OpenWorm c302](https://github.com/openworm/c302), MIT.
- **AI help:** Claude Code and OpenAI Codex wrote the code, tests, text and narrated demo at Aarav Nagar's request.
- Our [MIT license](LICENSE) covers the code only, not the data. Font: Atkinson Hyperlegible Next, SIL OFL.
