# Foundations — architecture decision and implementation contract

Baseline: 451dc61, clean master, 122/122 unit tests and production build passed.
Existing formatting check failed in 68 files (tab width changed previously).

## Requirements

One deterministic canonical world, no legacy runtime simulation. Preserve scenario
and local map import, personnel/equipment/material accounting, military orders,
HQ hierarchy, politics, diplomacy, intelligence, trade, logistics, phased
public/private R&D and campaign objectives. One supported save schema; reject
old/corrupt saves before swapping world; leave old storage untouched. Player
and AI use the same domain operations and constraints. No free resources or
unearned technology. Presentation must not duplicate simulation authority.

## Alternatives and decision

- Local cleanup (reformat/split main, retain state mirrors): rejected. The
  research queue is copied on every daily tick and legacy province IC can be
  written by bombing, forcing daily reconciliation. More modules cannot
  eliminate these causes.
- Minimal synchronous modular monolith (selected): domain functions operate
  on authoritative world state, ordered hourly/daily updates, direct validated
  commands; renderers read it, one persistent DOM shell owns view/selection
  and drafts. No general store, service/repository framework or global bus.
- Dedicated worker owns world, commands and clock, publishes revision-stamped
  map/view projections (independent reviewer alternative). Useful if measured
  long tasks cannot be solved locally. Rejected for now: current renderer reads
  World extensively, serialization of thousands of provinces and synchronization
  would add a second lifecycle and many conversions. Reconsider with comparable
  browser p95 tick/frame/interaction measurements, not merely large files.

Independent requirements-only designer and worker-oriented reviewer submitted
reports; parent grounds the selection in source. Neither ran tests. Preserve
bounded simulation catch-up, map resize/picking and deterministic replay.

## Ownership and retirement

- Research projects: researchSystem.projects alone; queueScientificProject,
  queueIndustrialResearch, configure/cancel are domain entry points. Remove
  ResearchJob, Nation.research, queueResearch wrapper, legacy import/export
  conversions, duplicate technology list. Annex/surrender cancel canonical
  projects (including joint programs).
- Industry: site installed sectors and damage are authoritative; national
  aggregates derive from actual controlled sites/settled work. Scenario seed
  capacity is input, not a second industrial simulation. Remove IC mirror and
  bombing reconciliation after migrating all readers and source fixtures.
- UI: explicit primary area + view, transient selection and drafts; direct
  navigation to relevant view, persistent map and context inspector.
  Prefer view-specific markup over heading-text DOM rewrites; eliminate
  superseded renderers, not simply hide them. No separate UI World.
- Save: version 4 only, independent browser storage namespace. Current robust
  IndexedDB transaction/fallback/tombstone semantics are not legacy; preserve
  them. Unknown schema fails before world publication.

## Gates

Architecture choice is scoped by replacement; incomplete areas are not
accepted merely because a local slice builds. Compare status quo, local repair,
minimal replacement and divergent design. Review retired symbols and callers,
measure production lines separately from docs/tests; no deletion quota.
Characterize failure/rejection and current round trips, validate no old data
deletion, supply/research phases and same-seed continuation. Run build, unit,
format and browser tests. Exercise screens at desktop and smaller resolutions,
verify no blocked map orders, draft resets, console errors or focus escapes.
Long-run profiling and full gameplay balance are separate evidence, not assumed.

## Implementation and verification

The canonical research and industry replacements and v4 clean break are in
place. The new UI shell and technology graph are separate modules, while
several view renderers and the central command dispatcher still live in
main.ts. Production demand now shares the industrial AI calculation.
Four subagents contributed architecture alternatives, SVG assets and review;
the parent integrated and tested the changes. The reviewer identified save
validation and map navigation issues; these were corrected in the integration.

Evidence: 122 unit tests passed; the 12 browser scenarios passed across
targeted runs, including the corrected map test after removing unnecessary
diagnostic redraws. The production build passed. No full performance
benchmark or exhaustive gameplay/visual audit was performed. Full modular
decomposition, finer-grained UI updates and strict schema auditing beyond
the identified fields remain open. No old storage was deleted.
