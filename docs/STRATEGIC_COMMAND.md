# Strategic Command — shared simulation and interaction contracts

Status: active shared contracts. [UNIFIED_GAMEPLAY.md](UNIFIED_GAMEPLAY.md)
owns the approved, not-yet-implemented redesign of industry, production,
research, training and operational command. This document retains shared
constraints, not superseded gameplay controls. Baseline 55f9c11; actual
runtime remains v5 until implementation. Read ART_BIBLE.md, MANPOWER.md,
MAP.md, UNIT_MODELS.md, IMPORT.md and AGENTS.md.
Example coefficients are gameplay assumptions, not historical measurements.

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
production planning and country dropdowns, not just hide them. Retain necessary physical cost accounting, relevant expertise and provenance
under the unified gameplay contract; derive rather than persist aggregates.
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
not real tonnes or dollars. Industrial establishments, shipyards and specialization are defined in
[UNIFIED_GAMEPLAY.md](UNIFIED_GAMEPLAY.md). Province sites and damage are
authoritative, national ledgers are derived.
Preserve extraction/deposit limits, workforce and occupation effects,
power/refining/synthesis, civilian essentials, storage, investment/retool
downtime, repair, local docks and finite transport/merchant fleet.
No unbounded industrial conversion, food commodity or low-level supply chains.

Allocate actual work subject to funds, materials, energy and exclusively assigned establishment/dock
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
signed net/day, integer establishment assignments, meaningful small flows, integer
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

Industrial establishments, production, construction, research, training and
national priorities are specified in [UNIFIED_GAMEPLAY.md](UNIFIED_GAMEPLAY.md)
sections 2–5. Do not retain fractional production assignments, five independent
capacity pools, mandatory public/private funding shares, four line goals or
arbitrary competing budget sliders as legacy controls. Preserve physical costs,
capacity, demand, stock, experience and legal trade constraints.

## 7. Map-first country interaction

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

## 8. Military and operational integration

Follow [UNIFIED_GAMEPLAY.md](UNIFIED_GAMEPLAY.md) sections 5–7 for contextual
multi-selection, hierarchy, executable plans and single order ownership.
Preserve valid movement, land/air/naval missions, logistics, combat mechanisms
and casualty accounting except where explicitly replaced. Theater priorities
and equipment requests must not duplicate formation requirements. Preserve
MAP.md geometry and UNIT_MODELS.md visual effects. Select versus Locate remains
distinct; do not expose hidden enemy state.

## 9. Pause menu / Credits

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

## 10. Delivery and acceptance

Follow the implementation order and end-to-end acceptance in
[UNIFIED_GAMEPLAY.md](UNIFIED_GAMEPLAY.md), [GAME_DESIGN_GUIDE.md](GAME_DESIGN_GUIDE.md)
and [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md). Additional cross-cutting gates:

- Test actual eligible suppliers, reserves, finite transport, embargoes,
  trade drafts, country picker actions, cancellation/focus and invalidation.
- Verify menu pause/resume, save/load/export, credits, settings, search and
  persistence. Keep map identity, camera, selected entities and shortcuts.
- Preserve political, diplomatic, intelligence and campaign actions and
  custom setup. Update scenario initializers and validation with the new state.
- Capture actual integrated UI, verify art provenance and asset coverage,
  map interaction/LOD/zoom, performance and deterministic simulation. Do not
  claim parity, historical precision, measured improvements or completion
  without evidence. Retired contracts and earlier reports are in Git history.

The seven command areas and existing v5 production/research interfaces are the
implementation baseline, not a second target. The visual overhaul at 55f9c11
retains its art direction; new gameplay is pending and must supersede the
old mechanics rather than layering a second implementation on them.
