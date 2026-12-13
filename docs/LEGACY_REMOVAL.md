# Foundations — clean break policy

The current release uses format frontiers.io version 4. Versions 1–3 and
iron-atlas envelopes are intentionally unsupported. Do not convert, silently
reset, delete or overwrite old campaigns. Start a new campaign; old files
remain available to their originating release. Browser storage uses a new
namespace; former Iron Atlas data is untouched. Current IndexedDB failures
may use the current namespaced localStorage record.

## Removal ledger

- Removed: public research mirror, duplicate queue/list actions, legacy
  technology progress conversion, old AI research/training path, v1/v2/v3
  loader migration and old storage lookup. Current projects and phase accounting
  stay, and current saves validate required personnel/industrial state.
- Removed: IC runtime mirror/reconciliation; daily industry, equipment and research initialization; missing-equipment full readiness; unused generic production budgets; old research institute/program normalization; convoy route-count starting bonus.
- Current schema checks reject retired IC/research/budget fields, missing base models, missing strategy records and absent convoy initialization markers. Broader validation of optional subsystems remains an audit item.
- Preserve: scenario geography/import (including input capacity and deposits),
  legitimate sea/empty sites, missing optional missions, stable IDs,
  transactional storage, malformed state rejection, bounded diagnostics.
  Not every optional field or fallback is a legacy interface.
- Do not preserve obsolete runtime code for tests. Replace migration assertions
  with unsupported-version rejection and current behavior tests.
