# Unified Gameplay — implementation and verification

Base `583650b`: the inherited integrated worktree was preserved. Campaign schema v6 rejects older saves without deleting them. One canonical World and physical resource ledgers remain.

## Calibration and integration

National rounded industrial totals are apportioned deterministically to provincial integer cohorts, at one nominal work/day per establishment. Minor armament specialization reuses an existing civilian cohort. Expansion costs 65 work per establishment; conversion costs 30, or 45 if aircraft specialization is involved. Conversion, maintenance and prototypes reserve actual finite capacity. Research uses 0–4 funded slots; blocked work frees capacity. Research/theater legacy execution paths are removed: whitespace-insensitive net reductions of 613 lines in research, 104 in theaters, 165 in industry UI and 46 in industrial AI; new physical allocation, executable orders and validation deliberately add code elsewhere.

Generated initial forces use at most 75% of recruitable personnel; imported intact forces may use the full ceiling, and over-budget formations are omitted. LIE population is a rounded 10,000 estimate. These are gameplay approximations. Gear and instructors are shared between training and replacements (priority weights 1/2/3); early deployment requires reserved personnel, 60% training and 60% of each required gear family. Supply/replacements share a directed land/convoy graph. Replacement allocation uses delivered route availability and actual gear, personnel, supply and instructors, not a separate equipment cargo-tonnage simulation.

Hourly order authority, operations and combat precede daily settlement. At midnight: government, industrial budgets/extraction/trade, power/civilian needs, recruitment, projects, manufacturing, gear allocation, training/hulls/construction/replacements and research; then strategy/convoys, supply, politics/events and AI. Today's produced gear can be issued today; new establishments and later convoy deliveries affect subsequent eligible settlement. Orders reconcile at tick end. Save validation checks canonical costs, relationships, daily cursors and conservation.

## Reproducible verification

Run `npm run format:check`, `npm test`, `npm run build`, and `PLAYWRIGHT_CHANNEL=chrome npm run test:browser`. Run `npx tsx scripts/benchmark-economy.ts 180 --stress` for accelerated daily economic stress (not 180 days of hourly combat) and `npx tsx scripts/profile-economy.ts 30` for actual ticks. Added scenario/manpower, save-boundary and integrated manufacture-to-replacement tests. Raw logs and visual captures remain ignored in `test-results/unified-takeover/` and `test-results/visual-rereview/`.

Measured on the integrated simulation: 180-day stress on 25,948 provinces and 72 nations with war, embargo, coal shock and industrial occupation passed resource conservation and deterministic save/load checks (mean 687 ms/day, p95 1523 ms, save 20,875,524 bytes; concurrent test load, not a controlled performance comparison). Prior 30-day actual tick profile: mean 595 ms/day, p95 1086 ms. Separate actual 30-day tests on AND, SAN, LIE, LUX and ALB confirm positive workforce, production and research. No human playtesting or historical balance certification is implied.
