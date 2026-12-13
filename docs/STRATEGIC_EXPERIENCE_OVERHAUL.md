# Strategic Experience Overhaul

Strategic Atlas revises the existing Strategic Command interface without
replacing the deterministic simulation or the persistent map. The seven
command areas remain. Implementation uses modular TypeScript, shared CSS
and existing original illustrated assets; no new UI framework.

## Interaction contracts

- Production opens the sector-grouped line list, with inline allocation,
  pause/lock, demand drilldowns and separate national equipment needs.
  Four national priorities (balanced, reinforcement, expansion, stockpile)
  weight assisted and automated plans only; fixed and locked orders are
  preserved. Balanced retains the original planner weighting.
- Military contains a hierarchical order of battle and Recruitment. The
  formation draft specifies domain, template, quantity, active/reserve,
  priority, a pinned deployment province and optional headquarters. Read-only
  previews show real personnel and family demand after existing needs, and
  minimum training work, not a guaranteed readiness date. Confirmation
  revalidates the same province and reserves personnel exactly once.
  Naval hulls require an eligible dock. An unavailable HQ at completion
  leaves the unit independent. Construction belongs to Economy, with
  existing construction and industrial investment queues.
- Economy distinguishes current stocks from settled flows, reserve targets
  and autonomy. Research emphasizes goals, projects and technology graph;
  ownership and policy are secondary. Government laws compare modeled effects.
- National briefing summarizes live shortages, low supply and design offers,
  with direct links. Prior to the first settlement unknown flows are labeled.
- Graphite/gunmetal/slate, ivory, brass, muted olive and steel blue form the
  shared palette. Map grading changes rendering only, not topology or orders.

## Verification and limits

The simulation remains authoritative. No independent prediction engine,
full division designer, new research engine or generalized force-planning
optimizer is introduced. Priority choices bias capacity planning, not the
canonical issuance rules. Detailed ETA remains conditional on measured
capacity and resource flows. Full long-war playtesting and further visual
polishing are separate acceptance work.

## Implementation acceptance

- TypeScript check and production build passed (Vite reports a large bundle).
- All 143 unit tests passed. Eight targeted browser cases passed across
  industrial workflows, recruitment, four command layouts and unit model domains.
- Independent source review passed after correcting deployment revalidation,
  picker ownership, invalid headquarters, selection state and mobilization.
- All changed files pass formatting; the repository-wide formatting check
  still reports unrelated pre-existing violations.
- Actual map, production and recruitment screens were inspected. Full browser
  regression and prolonged wartime playtesting were not performed.
