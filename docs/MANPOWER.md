# Manpower

Manpower is a count of individual people, not abstract resource points. The HUD uses k/M/B notation; tooltips show exact counts. Click MP to open the personnel ledger.

## Population and laws

`src/personnel/population.ts` defines rounded synthetic 1936 national and colonial population estimates. They are **not a sourced census or historical provincial population database**. Provincial totals are allocated deterministically using terrain, infrastructure and urban/VP weights. The fallback geography is itself approximate. Overseas boundaries use coarse coordinates. Population grows at a simplified annual 0.8%. Imported HOI3 maps are supported via the same approximate allocator when no population/core metadata is present.

A nation's recruiting ceiling is the sum of controlled core populations, 5% of owned non-core populations and up to 5% of occupied populations (limited by occupation policy), multiplied by its draft law:

| Law        | Share |
| ---------- | ----: |
| volunteer  |  0.5% |
| one-year   |  1.5% |
| two-year   |  2.5% |
| three-year |    5% |
| service    |   10% |
| emergency  |   20% |

Deployed personnel, training reservations, available reserves and unrecovered casualties count against the ceiling. At scenario initialization, 65% of remaining capacity is available. Mobilization and law changes release new recruits gradually, with fractional recruitment carried across days; lowering the ceiling gradually releases excess unassigned reserves. Higher draft laws reduce industrial efficiency and increase civilian demand. Initial wartime countries start mobilized.

## Personnel and casualties

The pending [Unified Gameplay](UNIFIED_GAMEPLAY.md) redesign replaces training and reinforcement controls, not integer personnel accounting. Its section 5 defines training throughput, deployment and inherited priorities. The rules below describe the current baseline except for those explicitly replaced.

Establishments are defined per brigade, air wing and naval group; a three-brigade infantry division requires 9,000 people. Strength remains the existing simulation's percentage of establishment; transfer and casualty counts are calculated in whole people. Production reserves manpower immediately, and cancellation returns it. Reserve land divisions can be ordered in peacetime at 60% strength, and fill up when mobilized; demobilization gradually returns surplus personnel. Custom setup, brigade changes, disbanding and reinforcement use the same headcount scale. Priority can be inherited through headquarters or overridden on a formation. The AI reserves manpower for replacements before construction and mobilizes in wartime.

Combat damage and supply attrition are tracked in people. Killed, wounded, captured and missing are gameplay estimates; wounded survivors return after 30 days depending on medical technology. Attrition is a subset of casualties, not an additional category. Opponent and battle attribution distributes observed combat losses proportionally to accumulated damage; a battle episode is grouped by location and service and ends after 24 hours without attributed losses. Surrenders and attrition are counted in national and command totals, not attributed to an unknown opponent. The most recent 256 battle episodes and 180 monthly snapshots are saved. The legacy campaign statistics retain their strength-point estimates and are not headcount.

## Saves

Current campaign format v7 validates demographic and personnel state and rejects older versions without deleting user files. Preserve integer headcount, reservations, casualty and recovery accounting, map identity and deterministic continuation. Visual map changes must not bump the save schema.
