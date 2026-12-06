# Rubik's Cube Solver — 6 December 2026

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/rendelsu/rubiks-cube-solver-01-run-20261206-entry/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/rendelsu/rubiks-cube-solver-01-run-20261206-entry/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

A two-phase Rubik's Cube solver written from scratch for make.fun's
"Build the best Rubik's Cube solver, 6 December 2026" bounty.

The program reads each scrambled cube from `/input/<id>/cube.txt` and writes a
half-turn-metric solution to `/output/<id>/solution.txt`. Cubie move tables are
derived from cube geometry at start-up; phase 1 drives orientations and the UD
slice into the phase-2 subgroup, and phase 2 finishes the permutation. Both
phases use iterative deepening over coordinate-pair pruning tables built at
start-up, with a fixed per-cube node budget so the output is deterministic.
