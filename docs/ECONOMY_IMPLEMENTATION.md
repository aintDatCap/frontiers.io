# Industrial economy implementation

**Historical reference:** pre-Foundations industrial economy implementation and benchmark evidence. Original specification at commit `1271a3a`; superseded requirements are now in [STRATEGIC_COMMAND.md](STRATEGIC_COMMAND.md). The v3 migration, IC mirrors and funding controls below are historical, not instructions to restore them. Foundations `0dd5b15` removed IC mirrors and v1–3 compatibility. This is an independent simulation, not an assertion of HOI3 historical or numerical parity. All coefficients, organization names, equipment establishments, and material geography below are synthetic gameplay balance assumptions. Food is intentionally omitted (optional scope); agricultural productivity modifies abstract civilian needs.

## Data and units

- Seven materials: coal, crude oil, ferrous metals (`metal` legacy key), aluminum, copper, rubber, strategic alloys (`rares` legacy key). Energy is a non-tradable daily flow and is zeroed on closing. Fuel and supplies are separate stocks; money is a normalized accounting unit. Personnel and equipment are integer counts; work, capacity and material quantities are normalized decimal units, not historical tonnes, dollars or MWh.
- `Province.industry` is the authoritative physical site. `Province.ic` reflects damaged physical capacity; `Nation.ic` is a derived national effective total, not a second production budget. `Nation.industry` has the national aggregate, ledgers, policies, lines, stock, maintenance and investment orders. `researchSystem` stores the shared scientific pool, institutes, organizations, projects, programs, offers and licenses.
- Initialization uses the existing map and scenario IC/resource fields (including local importer data if present), not newly measured deposits. Civilian/armament/vehicle/aircraft shares are 53/25/13/9 percent; at ports, 12 percentage points of civilian capacity start as shipbuilding. Old energy extraction becomes coal divided by 2.2. Old rare material extraction is split by country and approximate tropical geography (see `createSite`); strategic alloys get the remainder. Potential = 1.6 times initial development; quality starts at 1. Hydroelectric potential on mountain sites is capped at 3 and starts 30% developed. Power and refinery start at 2.15 and 0.14 work units per old IC. Storage is 150 units per old IC plus 300 at the capital, per stock type. No sea extraction or food commodity.
- Occupation, existing demographic estimates, infrastructure, damage, laws, ministers and technology determine usable capacity. There is no new real-world historical dataset, and imported-world geological fidelity is not certified.

## Daily order and accounting

The hourly simulation continues to run operations and combat. At midnight, government updates, `dailyEconomy` aggregates provinces and resets daily ledgers, extracts materials for all nations, and settles bilateral trade from a snapshot. In stable tag order it then generates power/refines fuel/synthesizes materials, satisfies civilian essentials and supplies, recruits and recovers personnel, reinforces and maintains equipment, spends civilian construction work, executes production lines, advances training and local hull orders, reinforces personnel/officers, and allocates research work. Strategy then updates convoys, logistics consumes supplies/fuel, politics/events/campaign/theaters and AI run, and the ledger is closed again. Trade and economy have day guards. AI decisions use the completed previous/current day reports, rather than a second production pool.

`allocateWork` uses the minimum of requested work, remaining sector/dock capacity and each available input divided by its recipe rate. Every input is debited only for executed work. A dock also debits the national shipbuilding pool. For each stock, closing = opening + extraction + imports + produced - exports - used - overflow. Storage overflow is discarded; all unused energy dissipates. The compatibility closing pass records existing military/diplomatic/event stock changes as external logistics/events consumption or production; it reconciles the totals but is not an independent proof of the provenance of every legacy event transfer. Trade contracts record shipped, delivered, lost and paid separately; no money is paid for cargo lost at sea. Maritime merchant hulls and port throughput are finite. Supply convoys spend actual cargo budgets along overseas paths, including chained routes. Direct foreign equipment purchases check diplomatic restrictions, route accessibility, capacity and funds before transfer. Maritime sales require an undisrupted route; individual equipment cargo in transit is not simulated.

## Main balance coefficients

| Mechanism           | Rule                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workforce           | 45% of controlled population (20% weight in occupied territory), less deployed/training/unavailable people. Skilled target 4% + up to 4% from education, daily convergence 0.003.                                                                                                                                                                                                                 |
| Effective sector    | Installed less retool downtime, multiplied by (0.2 + 0.8 × infrastructure/100), condition (1 − damage), labor factor, economy law (0.8–1.28), stability, government, occupation, industry tech. Dock throughput additionally capped at twice port level.                                                                                                                                          |
| Extraction          | min(potential, developed) × quality × site condition × occupation × bounded national factor × extraction tech (up to +30%).                                                                                                                                                                                                                                                                       |
| Civilian needs      | (0.20 × installed + 0.45 × sqrt(population/1e6)) / (1 + 0.015 × agriculture), mobilization factor 1.12 and government modifiers. Work recipe coal 0.10, metal 0.14, energy 0.65. Unmet fraction × 0.12 dissent/day; full provision reduces dissent 0.04/day.                                                                                                                                      |
| Revenue/maintenance | 0.65 money per fulfilled civilian work, adjusted by trade law. Maintenance 0.035 per installed unit + 0.06 per brigade-equivalent/day.                                                                                                                                                                                                                                                            |
| Supplies            | Target 15 per brigade-equivalent or reserve policy, 8 output/work before supply/logistics/government bonuses; energy 0.55, metal 0.15, coal 0.08 per work.                                                                                                                                                                                                                                        |
| Energy/fuel         | Coal power consumes 0.45 coal per energy, divided by (1 + 0.02 × energy efficiency). Oil refinery uses oil 1 and energy 0.15, fuel yield min(0.95, 0.72 + 0.035 × refining). Fuel target 20 per brigade-equivalent or reserve. Synthetic fuel uses coal 2.2 and energy 0.8; rubber uses coal 0.8, oil 0.6, energy 0.8. Both require technology and real plant capacity.                           |
| Investments         | Work per expansion/retool/extraction/hydro/power/refinery/synthesis/storage/repair unit: 65/95/30/50/25/35/65/2/20 respectively. Compatible retool limited to 35% of source installed capacity and removes that amount from usable capacity while pending; completion transfers the capacity, cancel loses spent work.                                                                            |
| Equipment           | Actual work × efficiency / model work cost, bounded fractional carry; output integer, cap at quantity/stock target. Learning and idle decay are bounded (minimum efficiency 0.15); retool consumes energy and metal, retains only model-dependent experience. Requested assignments can compete; actual spent capacity never exceeds effective capacity.                                          |
| Hulls               | Phased 45% structure, 35% fitting-out, 20% commissioning, distinct recipe multipliers; each job binds its original coastal dock and requires a reserved crew. Port class minimum 3 for carriers/battleships, 2 cruisers, 1 others.                                                                                                                                                                |
| Research            | Shared pool capped at 24 normalized work/day, depends on sqrt(skilled/1000), education, leadership allocation, unity, dissent and government. Public/industrial nominal shares 55/45%, scaled by funding and project/participant weights. Typical technological phases 40/25/20/15% of work, with money and increasingly specific materials/capacity. Knowledge-only projects can finish earlier. |
| Scarcity            | Exponential smoothing 0.96 previous shortage + 0.04 observed unmet fraction. Used in research and AI decisions, not free knowledge.                                                                                                                                                                                                                                                               |

The full family catalog and variant recipes are in `equipment.ts`, phase recipes and design bounds in `research-system.ts`, hull recipe multipliers in `naval-equipment.ts`. Reserve formations retain full equipment establishments with lower personnel targets; mobilization changes personnel needs, not the equipment stock. Maintenance/refit/recycling orders consume future daily work rather than pretending electricity is stocked between days. Salvage and repaired items are separate inventory operations. Training completion requires reserved personnel, compatible actual equipment or finished hulls, and paid training work.

AI executes weekly adjustments and four-week investment/design decisions, uses the same actions, respects locks, favors replacements/essentials, trades with eligible partners, and selects alternatives/expansion. Major economies can diversify deployment into armor/air/naval units; all recruitment is constrained. Public institutes and industrial organizations share actual research capacity; state programs coordinate rather than duplicate projects. Public automation is opt-in. Organizations can start their own research and offer validated designs.

## Historical migration and validation (retired)

Save version 3. Versions 1 and 2 are read using their original validation boundaries, then migrated. Version 1 personnel mapping follows MANPOWER.md. Legacy energy stock maps to coal at 1/2, rare stock to aluminum/copper/rubber/alloys 25/25/15/35%, other stock semantics retained within storage bounds. Legacy energy trades become coal contracts (half volume, double price). Provincial IC becomes sector capacity; existing equipment is seeded once from deployed strength/establishment with bounded starting spares and finite merchant fleet based on ports. Old training progress and personnel reservations are retained; actual missing equipment must be manufactured/acquired. Research progress is credited to mapped projects, not treated as an already industrialized design. Old leadership allocations are retained; industrial priorities use new default policy and obsolete generic production/upgrade weights no longer purchase units. Custom setup debits actual recipe-based stock and manpower and uses the existing separate setup-point budgets.

Validation covers new ledgers, numeric bounds, reference integrity, sectors, equipment establishments and canonical catalog, projects, lines, maintenance, hull state, research state, and trades. Current save data is not reinitialized on normal load. No cryptographic anti-cheat guarantee is intended for user-editable JSON.

## Acceptance and evidence

This table maps the specification to concrete automated checks, not blanket certification of historical accuracy or exhaustive gameplay.

| Specification                                                                    | Implementation and evidence                                                                                                           |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1–3.3 materials, stock/flow, energy/refining, trade                            | `industrial-core.test.ts`, `industrial-trade.test.ts`, `industrial-convoy.test.ts`, `core.test.ts`, long simulation ledger invariants |
| 4 five sectors, workforce, investment/downtime, damage/capture                   | `industrial-core.test.ts`, `world.test.ts`, `government.test.ts`, `manpower.test.ts`                                                  |
| 5.1 lines, carry, cost, efficiency, variants                                     | `equipment.test.ts`, `industrial-ai.test.ts`, `industry.spec.ts`, `industry-workflows.spec.ts`                                        |
| 5.2 personnel/equipment, damage, refit, recycling, hulls                         | `equipment.test.ts`, `naval-equipment.test.ts`, `manpower.test.ts`, `operations-advanced.test.ts`, `industrial-convoy.test.ts`        |
| 5.3 and 6 research, scarcity, phases, contracts, institutes, programs, licensing | `research-system.test.ts`, `industrial-ai.test.ts`, both industry browser tests                                                       |
| 7 AI and workflows                                                               | `industrial-ai.test.ts`, browser industry/manpower/map tests; full-world daily simulation with autonomous AI                          |
| 8 migrations and determinism                                                     | `industrial-core.test.ts`, `manpower.test.ts`, `world.test.ts`, `custom.test.ts`, benchmark save round trip                           |
| 9 food                                                                           | Intentionally omitted, as permitted.                                                                                                  |

Remaining verification scope: a full hourly military campaign to 1948, historical calibration of every country's geology/OOB, actual imported HOI3 assets/maps when present, extensive browser coverage of every interaction, all extreme policy combinations, and independent validation of every acceptance bullet are not established by the automated suites. The aggregate daily benchmark scripts inject controlled shocks rather than playing every hourly combat order; separate operations/military tests cover those interactions. Procurement is immediate subject to route/port/hull checks rather than tracking individual deliveries over multiple days. Foreign licensing and procurement use recognized catalog designs; a foreign-only design requires recognition/license before buying it. AI recruitment and priorities are heuristic, not a full strategic economic optimizer.

## Reproduce

```sh
npm run format:check
npm test
npm run build
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
npx tsx scripts/benchmark-economy.ts 180
npx tsx scripts/benchmark-economy.ts 180 --stress
npx tsx scripts/benchmark-economy.ts 180 --stress
npx tsx scripts/profile-economy.ts 10
```

The benchmark uses the actual bundled map and checks every nation's balances, equipment integer inventory, sector limits, energy closing stock, and save equality. Compare SHA-256 values across repeated identical runs, not wall-clock timings. The stress script declares GER–POL war, imposes an ENG embargo and German coal supply shock at day 30, and changes control/damages the largest German industrial province at day 60. The profiling script instead runs the normal hourly game tick for 10 days. See the recorded results below; machine-specific timing is not a universal FPS guarantee.

## Recorded execution — 2026-12-12

Initial clean revision: `1271a3a822ec27d96c67ca458157e0b81184f542`. Concurrent documentation commit `8e6ca75b0ebcc372ff7f393377498ee453bf3799` preserved. Baseline: 63 passing tests. Final: 109 passing tests, no failures or skips; production build passed (Vite reports large chunks); Chrome Playwright 4/4 passed in 30.7 seconds. No Python/importer modifications. Independent read-only review identified issues in convoy supply, hull production, maintenance, procurement and migration; these prompted additional fixes and regression checks.

The full-map daily benchmark has 25,948 provinces, 72 nations and 335 initial units. All checked invariants and save round trips passed.

| Run                                     | Days | Mean ms/day | p95 ms/day | Save bytes |
| --------------------------------------- | ---: | ----------: | ---------: | ---------: |
| Peace, before final cache optimization  |  180 |      236.88 |     373.53 | 21,567,875 |
| Stress, before final cache optimization |  180 |      266.33 |     410.88 | 21,570,125 |
| Identical stress replay                 |  180 |      246.55 |     433.80 | 21,570,125 |
| Stress, optimized                       |  180 |      195.48 |     312.53 | 21,570,125 |

Peace save SHA-256: `e2ec1b31183af59e030c3f6ed1b54336ab02361eefcaded63323d115d17dddf2`. All three stress runs produced exactly `e97a9afb374597e628c9f1ad04b79bdbbb6d6f8a5ce71e1494f8aabf6f2af20c`, including the optimized implementation. This establishes determinism for the tested sequence, not every possible action sequence.

At day 180 in peace, USA, GER, JAP, ENG, ITA, SOV and POL all satisfy 100% of civilian demand and have positive money and supply stocks. Under the deliberately persistent shock, Germany satisfies 0% at day 30, 32% at day 60, 60% at day 90 and 64% at day 180; installed capacity falls from 145 to 95 and coal remains exhausted. Poland ends at 77% civilian demand fulfillment and zero supplies. The other five sampled nations retain full civilian demand fulfillment. Recovery is therefore incomplete, and wartime balance is not certified. Daily zero output can reflect stock-target completion or binding shortages.

Normal full hourly ticks, 10-day profile on the same laptop/map:

| Revision                        | Mean ms/day | p95 ms/day | Save bytes |
| ------------------------------- | ----------: | ---------: | ---------: |
| Baseline 1271a3a                |      156.27 |     233.77 | 10,546,003 |
| Before final cache optimization |      277.07 |     552.10 | 21,235,743 |
| Optimized implementation        |      234.95 |     368.90 | 21,235,743 |

The optimization avoids unnecessary stock scans and uses exact geographic comparisons for route-cache invalidation. Despite the improvement, the full-tick profile is about 50% slower than the original and saves about twice as large. These are measured costs, not claims of unchanged performance.

A concurrent unstaged `.prettierrc.json` change from two to four spaces caused the working-tree `npm run format:check` to report 71 files. It was intentionally preserved and excluded from this implementation. The original tracked configuration passed the explicit Prettier check; the exact `npm run format:check` command also passed (exit 0) against an isolated copy of the staged tree.
