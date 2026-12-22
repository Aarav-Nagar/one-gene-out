# Analysis plan

Written and committed before any path was counted. Changes after results are seen go in a
"Changes after the fact" section at the end, with the reason.

## Question

When one chemical messenger is removed, do the short routes from sensory neurons to motor
neurons fall by more than they would if the same number of neurons, picked at random, lost
their outputs?

## Definitions

* **Wiring:** hermaphrodite chemical connections between neurons, Cook et al. 2019 matrices
  (corrected July 2020). One connection is one ordered pair of cells, whatever its size.
  Self-connections are ignored. Gap junctions are not used.
* **Messengers:** GABA, glutamate, acetylcholine, dopamine, serotonin, tyramine, octopamine,
  as assigned per neuron in Wang et al. 2024, Supplementary file 2. Dim or variable
  assignments (marked `*`) count. Betaine and "unknown" amines do not count.
* **Who loses a messenger:** neurons that make it. Neurons that only borrow it from
  neighbours are listed separately and are not cut in the primary run.
* **Cut rule:** a neuron's outgoing chemical connections are cut only if it has no other
  messenger left. A neuron with two messengers keeps its connections. A borrowed messenger
  in the table counts as "left".
* **Borrowers:** entries marked "uptake" or "alternative synthesis/uptake", and GABA-labelled
  neurons that do not express the GABA-making enzyme unc-25 (makers are DD, VD, RME, AVL,
  DVB, RIS and RIB; Gendrel et al. 2016).
* **Sensory and motor:** cell types from Cook et al. Supplementary Information 4, leaving
  out the 20 pharyngeal neurons.
* **Short route:** a directed path of 1 to 3 connections from a sensory neuron to a motor
  neuron that visits no neuron twice. Routes are counted, not just pairs.
* **Outcome:** percent of short routes lost.

## Comparison

* **Null A:** cut the outputs of k neurons drawn uniformly from all 302, where k is the number
  of neurons the messenger's loss cuts.
* **Null B:** the same, but the draw matches the cut set's mix of class (sensory, interneuron,
  motor, pharyngeal) and, inside each class, out-degree third.
* 10,000 draws each, seeded, so results reproduce exactly.
* p = (r + 1) / (n + 1), where r is the number of draws that lose at least as many routes.
  We also report the share of draws losing no more than the real set.
* One test per messenger, not per gene (two genes can share a messenger). Messengers with
  k = 0 are reported as "nothing to cut". With several messengers tested, only p below
  0.05 divided by the number tested is called clear.

## Checks on the choices (reported next to the primary result)

1. Routes of up to 2 and up to 4 connections.
2. Cut every neuron that loses any messenger, even if it keeps another.
3. Routes that end on a body-wall muscle (up to 4 connections) instead of a motor neuron.
4. Borrowing neurons cut as well.

## What this cannot show

A route on a wiring diagram is not a signal. The diagram has no synapse signs, strengths in
time, neuropeptides or extrasynaptic signalling, and comes from very few animals.

## Changes after the fact

* The two checks with routes of up to 4 connections (`upTo4`, `muscle4`) used 1,000 draws, not
  10,000, to keep the run time near a minute. The primary result and the other checks use 10,000.
