# Strategic Command — game systems and interaction redesign

Status: active game-system and UX contract; Strategic Command and Strategic
Experience Overhaul are implemented in substantial part, not fully certified.
The latest UX baseline is commit 6502410. MAP.md defines the approved pending
map visual rework and supersedes prior rendering requirements. Read
ART_BIBLE.md, MANPOWER.md, UNIT_MODELS.md, IMPORT.md and AGENTS.md.
All example coefficients are gameplay assumptions, not historical measurements.

## 1. Product and scope

Independent 1936–1948 browser grand strategy. Preserve military depth and
geography; replace administrative micromanagement with meaningful decisions.
The player sets goals, the nation plans and executes under physical constraints.
No required repetitive clicks to keep a major economy or research sector alive.
Manual intervention remains useful but never gives free resources or a second
budget. The same operations, validation, costs and planner apply to AI nations
and automated player nations. Seven main areas: Command, Economy, Production,
Research, Government, Diplomacy, Military. UI stays English, with centralized
formatting and terminology. No mods, multiplayer, unrelated realism overhaul,
or imitation of proprietary art. Implement all sections, not merely an MVP.

Core loop: strategic goal -> formation/equipment requirements -> production
and investment plan -> resource/trade/research bottlenecks -> funded execution
-> readiness and feedback -> revised priorities. Example: five armored
divisions requested for 1941 generate actual personnel and equipment demand,
capacity/shortage forecasts, import and investment proposals, and optionally
a new tank development goal. Each action can be inspected and approved; no
instant divisions, free stocks or fake forecasts.

## 2. Architecture and clean break

Apply deep-refactoring skill, including independent alternatives, subtraction
ledger, architecture/behavior/complexity gates. Keep a synchronous modular
monolith unless profiling establishes a better execution boundary. Consider
local UI repair, a policy/goal-driven replacement, and a distinct alternative
such as one unified allocation optimizer. Prefer minimal direct deterministic
domain operations and bounded planners over a speculative generic framework.
Do not add another research or production engine alongside the old one.
Use one canonical World; presentation consumes read-only projections, keeps
only navigation, draft, filter and focus state. Compute demand once per relevant
revision/day and reuse it across UI/AI, with explicit invalidation after orders.
Separate domain commands from rendering; retire giant dispatcher and DOM
augmentation based on heading text where replaced. Preserve drafts and scroll
while updating live metrics. No full panel rerender every tick, no simulation
work in render methods, no duplicate authoritative data.

Audit baseline symbols in research-system.ts, industrial-ai.ts, industry-types.ts,
industry-ui.ts, industry-workflows.ts, main.ts, ui-shell.ts, validation.ts,
strategy.ts, game.ts and saves.ts. Inventory all callers, tests and scenario/custom
initializers. Replace old per-institute/organization/project funding controls,
discipline weights, manual institute assignments, manual state programs, old
channel-specific queue actions, arbitrary stock reserve numbers, redundant
production planning and country dropdowns, not just hide them. Retain useful
phase accounting, organizational expertise and provenance only when they affect
actual decisions; derive rather than persist aggregates when possible.
Remove old aliases, fallback execution paths, retired types, exports, UI actions
and migration-specific fixtures. Do not retain obsolete implementations behind
advanced toggles. Keep map importer schema separate from campaign saves.

Current campaign format v5 rejects older formats and Iron Atlas. Preserve it
for visual changes. For genuinely incompatible state changes use the next
version, validate strictly, reject prior saves before replacing the current
world and use a separate storage namespace. Never delete old user data.
No migration or parallel legacy support. Keep
transactional persistence, failure recovery, map identity, current schema
validation, replay determinism, explicit errors and robust import/export.

## 3. Shared physical simulation invariants

Keep seven primary materials (coal, crude oil, ferrous metals, aluminum,
copper, rubber, strategic alloys), non-stockable daily energy, fuel, supplies,
money, integer personnel and gear. Quantities are normalized gameplay units,
not real tonnes or dollars. Five real sectors: civilian, armament, vehicle,
aircraft, shipbuilding; do not invent factory counts or a sixth sector.
Province sites and damage are authoritative, national ledgers are derived.
Preserve extraction/deposit limits, workforce and occupation effects,
power/refining/synthesis, civilian essentials, storage, investment/retool
downtime, repair, local docks and finite transport/merchant fleet.
No unbounded industrial conversion, food commodity or low-level supply chains.

Allocate actual work subject to funds, materials, energy and sector/dock
capacity. Debit executed work once, produce actual integer items with bounded
fractional carry, enforce storage/overflow and nonnegative balances.
Daily worldwide trade must not favor iteration order or spend incoming funds
twice. Respect embargoes, relations, routes, port capacity, lost cargo and
seller inventory. No phantom resources, equipment, research work or money.
Keep personnel separate from gear, reserves and casualty accounting; training,
refit, recycling, repair, capture, disband and cancellation conserve actual
resources. Ships require dock and crew. Substitutions need validated recipes
and research; line switch incurs real retool costs. All old useful technology
effects and military orders must survive. Keep deterministic stable ordering,
bounded decision cadence and histories, no wall-clock simulation randomness.

## 4. Art, HUD and navigation

[GAME_INTERFACE.md](GAME_INTERFACE.md) owns the expanded visual composition, asset-driven controls and Studio requirements; the functional contracts below remain binding.

All illustrative UI assets must be purpose-built 2D SVG/PNG artwork, not
rendered captures of the existing 3D models. The miniatures remain visual
references only. Replace previously baked icons and their obsolete generation
path; retain map/Model Studio and visual QA. Prioritize silhouette recognition
at actual HUD and equipment-row sizes.

ART_BIBLE.md defines Painted Military Miniatures style, shared tokens,
original generated icons and asset integration, including map coherence.
Keep persistent Three.js/PixiJS map with exact camera/selection on return.
Use full workspace management views, contextual collapsible inspectors,
bounded alerts and modal stack. HUD: nation/flag, manpower, usable industry,
treasury, fuel, resource risk, alerts, date/speed and menu. Remove persistent
all-material stock strip; resource risk links to resource ledger. Alerts persist
while unresolved, deduplicate, explain causes and link to exact material,
project, line or country, with severity conveyed by text as well as color.
Avoid blocking map hit-testing with permanent panels. Keep existing map modes,
right-click orders, mission selection, animation, zoom/LOD and diagnostics.
Map overview is not a permanent general dashboard sidebar.

Use clear screen-specific layouts, consistent spacing/type and action hierarchy.
Shared keyboard/focus behavior, Ctrl/Cmd+K search across nations/provinces/units/
technologies/equipment/materials, Esc back/modal rules, visible focus, semantic
controls, labels, accessible disabled reasons, reduced motion and responsive
text sizing. Preserve filters, favorites and scroll across navigation and
campaign session/reload as appropriate; no lost drafts during running simulation.
Test desktop 1280x720, 1920x1080, 2560x1080 and narrow 580x800, including large
text. No horizontal overflow except intentional graph/table scroll. Keep
keyboard shortcuts compatible with map and focused controls.

## 5. Numeric UX (all screens)

Single formatting/parse policy shared by all domains: compact stocks and
manpower (12.4k, 1.24M); exact integer gear and people in drilldown/tooltips;
signed net/day, meaningful one decimal work/day or small flow, integer
percentages, days to completion, explicit units. Small nonzero values must
not masquerade as zero. Never print raw floating point or internal IDs in
player UI, including input initial values and error messages. Internal
precision stays intact; rounding display must not mutate state.
Use presets, Low/Normal/High priorities, bounded discrete increments and
labeled sliders with predicted costs. Exact quantity orders retain integer
inputs; trade prices/quantities use justified precision. Advanced controls
only when they represent a meaningful decision. Validate finite ranges and
show why unavailable. Audit every input and replace or justify it.

## 6. Economy — resources and stockpile policy

Resources view: compact risk/energy/reserve overview, aligned resource table
with icon, stock, net/day, depletion date/status, strategic autonomy and
target; expand for actual flows, users, sources, deposits, contracts,
substitutions, routes and exact quantities. Energy is flow only.
Distinguish:

- Strategic autonomy = usable stock / expected gross consumption without inflow.
- Expected depletion = stock / negative forecast net flow; stable if net >= 0
  with no current unmet demand; distinguish current unmet demand/zero consumption.
- Target reserve = target days * forecast gross consumption, capped by storage
  and available policy means; explain unattainable target and storage constraint.

Replace per-material arbitrary reserve input with national policy Minimal
(7 days), Standard (30), Strategic (90), Wartime (180), tunable after
measurement. Derive each material target from smoothed actual/requested demand
without feedback runaway (include unmet needs, not only fulfilled consumption).
Optional material exception is a semantic priority/preset, not old numeric
reserve. Do not block essential domestic production simply because stock is
below target; govern export eligibility, accumulation and import planning.
No reserve for energy/money/manpower. Prevent daily order oscillation with
bounded review cadence and hysteresis. Trade can be manual, assisted or
automatic within explicit funds/risk/embargo limits. Show source reliability,
route, price, deliverable capacity and estimated remaining deficit; prefer
eligible suppliers, never assume nominal offered quantity will arrive.

Industry view: five sector utilization bars (installed/effective/used/idle,
unavailable), regional drilldowns, civilian needs and workforce, expansion,
repair and retool investment. Simple goal-oriented investment proposals plus
meaningful direct commands with preview of real cost/time/location.
Government: leadership presets Balanced, Scientific modernization,
Military mobilization, International influence; advanced normalized allocation
sums to 100%. Example research/officers/diplomacy/intelligence shares
40/30/20/10, 65/20/10/5, 20/60/10/10, 25/20/35/20 respectively. Same semantic
approach for civilian supply/investment/training policy and mobilization.
Avoid layering presets on top of conflicting independent state.

## 7. Production — Lines / Equipment needs

Production lines is the entry view. Equipment needs is a dedicated linked view. By equipment family show gross requirement (existing
reinforcements, queued formations, upgrades, reserve target), compatible usable
stock, committed/reserved inventory, expected net output over an explicit
horizon (30 days default), uncovered need. Distinguish immediate shortage
from projected deficit/surplus; do not double count stock or orders. Expose
model compatibility, losses, readiness, demand by theatre, cost and uncertainty.
Shared demand calculation is authoritative for AI and player forecasts.
No assumption that obsolete or incompatible gear fills every need.

Production: group lines by real sector, compact rows with original artwork,
model, assigned/actual capacity, +/- discrete capacity, items/day, efficiency,
goal, priority, lock/pause and status. Status must explain actual bottleneck
(material, work, dock, retool, funds, fulfilled target), not raw internal string
alone. Expand for inputs, costs, forecast, efficiency loss and model comparison.
Use appropriate small increments for minor economies; no invented factories.
Goals: Meet demand (derived requirement), Build reserves (policy derived),
Continuous, Fixed order (integer target). Pause, cancel, switch model and
lock remain real validated actions. Explain sunk work/gear and retool cost.
No infinite hidden overproduction after demand is met.

Industrial management modes: Manual (no autonomous line edits), Assisted
(recommend plan, inspect impact, accept all/individual or adjust), Automatic
(periodic rebalancing of unlocked lines only). Common planner considers
replacements vs expansion, resources, actual available capacity, forecast
demand, efficiency, retool cost and minimum commitments. Prioritize existing
units, expansion or stockpiles via the national production priority; Balanced retains the prior weighting. The policy changes planner weights, not the physical reinforcement and equipment distribution rules. No daily churn, no overriding locks or
explicit orders; explain unachievable goals and leave unspent capacity visible.
Assisted preview must not mutate world or reserve gear twice; acceptance
revalidates against current state. Reuse existing AI demand logic where sound,
replace duplicated logic rather than build another planner.

Recruitment lives under Military; construction under Economy. Recruitment: choose formation/template, count, reserve/active, deployment
location and priority; show manpower, gear, training, docks, availability
and estimated readiness before confirming. Queue creates real demand and
reserves personnel once; cancellation releases only unspent reservations.
Allow land/air/naval orders and existing HQ/brigade options. Separate
recruitment, hull building and infrastructure where their costs differ.
Create equipment plan from recruitment, not fake output. Show progress and
deployment conditions; select theater or province geographically.

## 8. Research — ownership-neutral goal-driven system

The current public/industrial split is not a player obligation. One national
knowledge network, project portfolio, capacity, budget, scheduler and validated
catalog. Public institutions/state design bureaus AND private contractors
can perform fundamental, applied, prototype, industrialization and doctrine
work, and originate new equipment proposals. Ownership/control affects how
work is directed and initiated, not blanket speed multipliers or exclusive
tech availability. Industrial specialization is not synonymous with private
ownership. No forced private work to unlock an industrial model, no forced
public micro for doctrines. At equal resources/skills and priorities every
channel can achieve equivalent required outcomes; any differences must be
grounded in actual competence, funding, facilities, materials or commitment.
Do not penalize nation for choosing automation or ownership model.

National policy: public work share 0–100% (step 5, complementary private
share), single investment level Limited/Standard/High with displayed actual
budget/capacity/work and daily cost. State-directed 100%, Mixed 50%, Private-led
20% illustrative presets. Example starts SOV 100%, USA 20%, GER 45%, ENG 50%
public; not claims of historical shares. Both endpoints fully viable for
every nation with sufficient resources. Real capacity depends on skilled
workforce/education/infrastructure/knowledge/leadership/funds; no duplicate
staff or independent budget multipliers. If privately financed work exists,
account for its actual source within the same resource/capacity ledger.
Changing ownership policy reassigns eligible work without deleting progress,
free completion, double debit or deadlock; explain transitions.

Priorities Low/Normal/High for land warfare, air, naval, industry, electronics,
logistics and fundamental science; include doctrines in appropriate domains.
Both public and private scheduling automated by default; optional explicit
pin/priority/pause/cancel or manual project selection uses same scheduler.
Goal (e.g. improved medium tank) expands real acyclic prerequisites and
remaining phases, deduplicates shared prerequisites/goals, exposes estimated
path, bottlenecks and resource requirements. Schedule feasible useful work
when another project is blocked, retain progress, prevent starvation and
unbounded project spam. No date-only arbitrary research lock or free points
from shortages. Use stable ordering and bounded commitment; test scarce
resources, zero funding, small nations and extreme investment.
Theory may progress without aluminum; physical tests/prototypes require
actual specific resources, work and funds, resume upon supply. Validated
design cannot be produced before required stages. Preserve experience,
knowledge effects, substitution, licensing and procurement.

Four R&D views: Strategy (default: share, investment, priorities, goals and
automation), Technologies (real prerequisite graph, inspect or pin target),
Projects (one portfolio, phase, allocated work, ETA/bottleneck, provider
provenance and controls), Designs (catalog, comparison, commission/offer,
license/procurement). Remove separate public-vs-industrial start buttons,
per-institute and organization funding, per-project funding shares, manual
discipline weights and manual participant/program assembly. Optional
organizational information is read-only unless demonstrably strategic.
Research providers may originate useful competing designs under same
constraints. Show stat deltas, production work/input costs, reliability,
retool time and adoption fee. Offer automation: keep, review, or accept
improvements within configurable meaningful cost/benefit limits; acceptance
does not silently switch locked or existing production lines. No automatic
licensing/foreign purchase without authorized budget and diplomatic eligibility.

## 9. Map-first country interaction

One reusable country selector/context used by diplomacy, trade, intelligence,
licenses/procurement, lend-lease, scenario and custom setup where applicable.
No enormous nation select as primary or fallback UI. Normal click on map
selects province; clickable nation flag/name opens Country panel with relations,
status, trade, diplomacy/intelligence/licensing tabs and real available actions.
Explicit select-partner mode opens interactive map, highlights eligible
territories, explains owner versus controller (choose by action semantics),
allows cancel/Esc, returns to originating screen with draft intact. Never issue
military orders accidentally in selection mode; restore normal click/right-click
behavior on exit. Handle sea, occupied/disputed territory, eliminated nations,
no eligible partners and invalidated selection. Search by tag/name and contextual
shortlists of neighbors, majors, allies, enemies, recent contacts and partners.
Country picker accessible by keyboard; no compulsory geography knowledge.
Trade shortage drilldown ranks actual eligible suppliers by deliverable
quantity/cost/reliability/route; show constraints, not invented availability.

## 10. Military and operational integration

Preserve detailed HQ hierarchy, land/air/naval/operations, logistics, theaters,
plans, missions and manual orders. Hierarchical overview with readiness,
personnel, supply and gear, expandable formations, posture and objectives.
Select formation vs Locate on map are separate clear actions. Theater requests
feed national demand without duplicating formation requirements. Follow MAP.md for the new visual geometry; preserve gameplay behavior and effects, including movement loops and combat
feedback in UNIT_MODELS.md. New UI must not cover critical targets or change
unit stats for visual purposes.

## 11. Pause menu / Credits

Remove Save, Load, Export and Main menu from permanent footer. Menu button
top right; Esc dismiss top overlay, then management view, then open pause
menu from map. Menu pauses simulation, remembers prior speed and restores
it on resume unless a loaded/new campaign or independent pause reason
supersedes it. Modal traps focus, background inert, prevents map shortcuts/
orders, handles nested confirmations and returns focus. Resume, Save, Load,
Export, Settings, Credits, Return to main menu, restart/quit current session
with confirmation. Keep import/load functionality and persistence errors.
Dedicated Credits page/modal accessible from main menu and in-game menu:
project, geography, art/asset provenance, generation notes, libraries,
actual licenses/attributions; preserve existing map credits text and links.
Remove scattered credits from map/HUD, not actual attribution obligations.
Settings covers graphics/interface/gameplay/controls including existing
auto-pause and scaling. Footer minimal contextual state only.

## 12. Delivery stages and acceptance

All mandatory; stages are dependency order, not stop points. Follow [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md), including separate independent visual and code reviewers for this hybrid redesign and a verified local commit after approval. Parent coordinates non-overlapping subagent ownership, reserves independent reviewer capacity, integrates and verifies.

1. Read skills/docs, identify HEAD and concurrent work, measure baseline
   tests/LOC/state owners/flows/performance; architecture alternatives and gates.
2. Art direction/pipeline and shared interactions/formatters; menu/credits/picker.
3. Research policy and portfolio replacement, AI, scenarios, save schema.
4. Production/needs/recruitment and economy reserve/trade/government integration.
5. Art integration (all relevant screens/map/miniatures), military/navigation
   polish, remove superseded code, audit every input and country selector.
6. Integrated QA, independent review, fixes, document actual design, commit.

Acceptance evidence:

- All current feature contracts remain reachable; no old duplicate UI/engine,
  migration paths, arbitrary weight fields, oversized country dropdowns or
  raw float leak. Verify search by source and exercised behavior, not LOC quota.
- 0%, 50%, 100% public research: progress and complete representative theory,
  technology, doctrine, model, phase and offer with actual constraints, same
  budget/people not double spent. Switch policy mid-project; stable save/replay.
  Run SOV/USA/GER/ENG and minor without per-project micro; shortage and zero
  funding cases, shared prerequisite dedup, no deadlock or free unlock.
- Demand, reserve forecasts and plan preview match actual steady-state results;
  test replacement/recruitment/reserve and incompatible stock, no double count,
  no stock lockout, energy flow, finite trade/docks, scarcity, embargo and
  occupation damage, zero capacity, locks, cancellation, retool hysteresis.
- Same planner commands/constraints for AI/player, all three production modes.
  Multi-month peace/stress simulations on actual map with repeat hashes and
  resource/personnel/gear/funding/capacity invariants. Test custom setup and
  scenarios, new schema round trips and malformed/old rejection.
- End-to-end map picker for every action and cancellation/focus/draft recovery;
  verify existing combat/LOD/zoom/idle/keyboard/order tests. Menu pause/resume,
  save/load/export, credits and confirmations. Test running simulation while
  editing. Check exact alerts and no broken controls, console errors or overflow.
- Capture and inspect real screenshots of every main/secondary view, modal and
  key map zoom at reference, smaller and ultrawide sizes; review all generated
  icons at actual HUD size and verify asset provenance/coverage. Keep generated
  QA captures ignored; commit actual assets and reproducible scripts/reports.
- Run npm run format:check, npm test, npm run build, full Playwright suite
  (PLAYWRIGHT_CHANNEL=chrome npm run test:browser), Python importer tests and
  ruff when affected. Run actual-map economic benchmark/profile scripts or
  update them to current contracts; compare p95 tick/frame/interaction cost
  and save size to measured baseline, justify regressions. Resolve baseline
  formatting issues without overwriting concurrent work. Do not claim parity,
  historical precision, performance gain or completion without evidence.
- Final implementation report maps each section to actual files, tests,
  measurements, retired symbols and decisions; honest open blockers only.
  No stopping at documentation, green partial slice or mockup. Commit all
  completed owned changes, no push unless authorized.

## Current UX implementation baseline

The seven command areas, compact HUD, sector-grouped production, equipment
needs, national production priority, Military recruitment and Economy
construction are implemented. Balanced, reinforcement, expansion and
stockpile weight assisted/automatic allocation; physical equipment issuance,
locked and fixed orders are unchanged. Recruitment previews personnel and
equipment without mutation, pins a deployment province, revalidates it
on confirmation, reserves personnel exactly once and optionally assigns HQ
on completion (independent fallback if the HQ is unavailable). Research,
laws, hierarchy and briefing have been reorganized. No React migration,
full division designer or independent prediction engine was introduced.

At 6502410: 143 unit tests, eight targeted browser cases and independent
source review passed; build passed with a large-bundle warning. Full browser
regression, long-war playtesting and global formatting were not certified.
This is historical evidence for that revision only; retest current HEAD.
Earlier implementation reports are available in Git, not active contracts.
