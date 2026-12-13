import { formatQuantity, formatInput, formatCompact } from './ui-format';
import { equipmentIcon, resourceIcon, industryIcon, researchIcon } from './ui-assets';
import { technologyGraph } from './ui-research-graph';
import { previewImports, applyTradeProposal, setTradePolicy, type TradeProposal } from './strategy';
import {
    industrialDemand,
    planIndustry,
    applyIndustryPlan,
    type IndustryPlan,
} from './industrial-ai';
import {
    DISCIPLINES,
    researchState,
    researchCatalog,
    RESEARCH_DOMAINS,
    setResearchPolicy,
    setResearchPriority,
    phaseRequirements,
    queueResearchGoal,
    researchGoalPath,
    researchPartnerAllowed,
    configureResearchProject,
    cancelResearchProject,
    previewDesign,
    commissionDesign,
    adoptResearchOffer,
    licenseResearchModel,
    procureResearchEquipment,
    type DesignOptions,
} from './research-system';
import {
    MATERIALS,
    SECTORS,
    RESERVE_POLICIES,
    INDUSTRIAL_MANAGEMENT,
    PRODUCTION_GOALS,
    type IndustryProject,
    type Input,
} from './industry-types';
import type { Nation, Province, World } from './types';
import {
    queueIndustryProject,
    cancelIndustryProject,
    resourceOutlook,
    RESERVE_DAYS,
} from './industrial-core';
import {
    queueLine,
    updateLine,
    cancelLine,
    switchLine,
    queueRecycle,
    cancelEquipmentOrder,
} from './equipment';

const esc = (x: unknown) =>
    String(x ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
const num = (x: number) => formatQuantity(x, 2);
const names: Record<Input, string> = {
    coal: 'Coal',
    oil: 'Oil',
    metal: 'Ferrous metals',
    aluminum: 'Aluminum',
    copper: 'Copper',
    rubber: 'Rubber',
    rares: 'Strategic alloys',
    energy: 'Energy',
    fuel: 'Fuel',
    supplies: 'Supplies',
    money: 'Funds',
};
const inputs: Input[] = [...MATERIALS, 'energy', 'fuel', 'supplies', 'money'];
const row = (label: string, value: string) =>
    `<div class="line"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
const btn = (label: string, action: string, value: string | number = '', disabled = false) =>
    `<button data-action="${action}" data-value="${esc(value)}"${disabled ? ' disabled' : ''}>${esc(label)}</button>`;
const opt = (v: string, label = v, selected = false) =>
    `<option value="${esc(v)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
const section = (s: string) => `<h3>${esc(s)}</h3>`;
const field = (label: string, html: string) =>
    `<label class="field-label">${esc(label)}${html}</label>`;
const choice = (id: string, values: readonly string[], selected: string) =>
    '<select id="' +
    id +
    '">' +
    values.map((v) => opt(v, v[0].toUpperCase() + v.slice(1), v === selected)).join('') +
    '</select>';
const quantity = (id: string, value: number | '', min = 0, step = 1) =>
    `<input id="${id}" type="number" min="${min}" step="${step}" value="${value === '' ? '' : formatInput(value)}">`;
const value = (id: string) =>
    document.querySelector<HTMLInputElement | HTMLSelectElement>('#' + id)?.value ?? '';
const number = (id: string) => (value(id).trim() ? Number(value(id)) : NaN);
const valid = (x: number) => Number.isFinite(x) && x >= 0;
const unavailable =
    '<p class="muted">Industrial accounts are not initialized for this campaign.</p>';

const tradeProposals = new WeakMap<World, TradeProposal[]>();
export function resourceLedger(w: World, nation: Nation): string {
    const state = nation.industry;
    if (!state) return unavailable;
    return (
        section('Material and energy ledger') +
        '<div class="industry-card"><b>National reserve policy</b><p class="muted">A buffer of expected consumption. Trade protects the buffer; domestic production can draw on it.</p>' +
        RESERVE_POLICIES.map((policy) =>
            btn(
                policy +
                    ' · ' +
                    RESERVE_DAYS[policy] +
                    ' days' +
                    (state.reservePolicy === policy ? ' ✓' : ''),
                'industryReservePolicy',
                policy,
                state.reservePolicy === policy,
            ),
        ).join(' ') +
        '</div>' +
        '<div class="industry-card production-create"><b>Import authorization</b>' +
        field(
            'Trade management',
            choice('trade-policy-mode', INDUSTRIAL_MANAGEMENT, state.tradePolicy.management),
        ) +
        field(
            'Daily import budget (funds)',
            quantity('trade-policy-budget', state.tradePolicy.dailyBudget, 0, 1),
        ) +
        field(
            'Minimum expected delivery (%)',
            quantity('trade-policy-risk', state.tradePolicy.minReliability * 100, 0, 5),
        ) +
        btn('Apply trade policy', 'industryTradePolicy') +
        btn('Preview import options', 'industryPreviewImports') +
        '</div>' +
        ((tradeProposals.get(w) ?? []).length
            ? '<div class="card-grid">' +
              tradeProposals
                  .get(w)!
                  .map(
                      (p) =>
                          '<div class="industry-card"><b>' +
                          resourceIcon(p.resource) +
                          ' ' +
                          esc(w.nations[p.from]?.name) +
                          ' · ' +
                          names[p.resource] +
                          '</b>' +
                          row(
                              'Route / expected delivery',
                              p.mode + ' / ' + num(p.reliability * 100) + '%',
                          ) +
                          row('Expected delivery', num(p.deliverable) + ' units/day') +
                          row('Maximum daily cost', num(p.amount * p.price) + ' funds') +
                          row('Remaining daily deficit', num(p.remainingDeficit) + ' units') +
                          btn('Accept import contract', 'industryApplyImport', p.from) +
                          '</div>',
                  )
                  .join('') +
              '</div>'
            : '') +
        '<p class="muted">Normalized material units; daily flows reflect the last settled day. Forecast assumes the same net flow; energy is never stockpiled.</p>' +
        '<div class="resource-columns"><span>Material</span><span>Stock</span><span>Net / day</span><span>Reserve / status</span></div>' +
        inputs
            .map((key) => {
                const flow = state.flows[key];
                const incoming = flow.extraction + flow.imports + flow.produced;
                const outgoing = flow.exports + flow.used + flow.overflow;
                const balance = incoming - outgoing;
                const unmet = Math.max(0, flow.demand - flow.used);
                const outlook = resourceOutlook(nation, key);
                const days = outlook.depletion;
                const duration = days === null ? '—' : num(days) + ' days';
                const stock =
                    key === 'energy'
                        ? 'Daily flow only'
                        : formatCompact(nation.resources[key]) + ' units stored';
                return `<details class="industry-card resource-row" data-material="${key}"><summary><b>${resourceIcon(key)} ${names[key]}</b><span>${esc(stock)}</span><span class="${balance < 0 ? 'resource-shortage' : ''}">${balance >= 0 ? '+' : ''}${num(balance)}/d</span><span class="${unmet > 0 ? 'resource-shortage' : ''}">${duration}${unmet > 0 ? ' · SHORTAGE' : ''}</span></summary>
        ${row('Domestic extraction / production', num(flow.extraction) + ' / ' + num(flow.produced) + '/d')}
        ${row('Imports / exports', num(flow.imports) + ' / ' + num(flow.exports) + '/d')}
        ${row('Used / demanded', num(flow.used) + ' / ' + num(flow.demand) + '/d')}
        ${row('Unmet demand', num(unmet) + '/d')}${row('Overflow', num(flow.overflow) + '/d')}
        ${row('Reserve duration at net rate', duration)}
        ${Object.entries(flow.byUse)
            .map(([k, v]) => row(k, num(v) + '/d'))
            .join('')}
        ${key !== 'energy' && key !== 'money' ? btn('Review suppliers', 'industryPreviewImports', key) + row('Autonomy without inflows', outlook.autonomy === null ? 'No demand' : num(outlook.autonomy) + ' days') + row('Strategic reserve target', num(outlook.target) + ' units' + (outlook.storageLimited ? ' · storage limited' : '')) + (outlook.target > outlook.stock && outlook.net <= 0 ? '<p class="muted">Target is not currently accumulating; increase available supply or reduce demand.</p>' : '') : ''}
      </details>`;
            })
            .join('')
    );
}

export function provinceIndustry(province: Province): string {
    const site = province.industry;
    if (!site) return '';
    return `<details class="industry-card"><summary>Local industry and deposits</summary>
    ${SECTORS.map((s) => row(s + ' installed', num(site.installed[s]) + ' work/day')).join('')}
    ${MATERIALS.map((m) => row(names[m] + ' developed / potential', num(site.deposits[m].developed) + ' / ' + num(site.deposits[m].potential))).join('')}
    ${row('Power / hydro', num(site.power) + ' / ' + num(site.hydro) + ' energy/day')}
    ${row('Hydro potential', num(site.hydroPotential))}
    ${row('Refinery / synthetic fuel / rubber', [site.refinery, site.syntheticFuel, site.syntheticRubber].map(num).join(' / '))}
    ${row('Storage', num(site.storage) + ' units')}${row('Damage', num(site.damage))}
    </details>`;
}

const projectKinds: IndustryProject['kind'][] = [
    'expand',
    'retool',
    'extract',
    'hydro',
    'power',
    'refinery',
    'syntheticFuel',
    'syntheticRubber',
    'storage',
    'repair',
];

export function industryPanel(w: World, nation: Nation, province: Province | undefined): string {
    const state = nation.industry;
    if (!state) return unavailable;
    const site =
        province?.controller === nation.tag &&
        province.owner === nation.tag &&
        province.terrain !== 'sea'
            ? province
            : undefined;
    return (
        section('Industrial capacity · work/day') +
        '<p class="muted">Installed / effective / used / idle. Totals reflect actual controlled capacity and the last settlement.</p>' +
        SECTORS.map(
            (s) =>
                `<div class="industry-card"><b class="illustrated-heading">${industryIcon(s)} ${s}</b><div class="capacity-meter" role="meter" aria-label="${s} capacity used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(100 * Math.min(1, state.used[s] / Math.max(0.01, state.installed[s])))}"><span style="width:${100 * Math.min(1, state.used[s] / Math.max(0.01, state.installed[s]))}%"></span></div>${row('Installed / effective', num(state.installed[s]) + ' / ' + num(state.effective[s]))}${row('Used / idle', num(state.used[s]) + ' / ' + num(Math.max(0, state.effective[s] - state.used[s])))}${row('Capacity unavailable', num(Math.max(0, state.installed[s] - state.effective[s])))}</div>`,
        ).join('') +
        section('Civilian economy') +
        row('Workforce', num(state.workforce) + ' people') +
        row('Skilled workforce', num(state.skilled) + ' people') +
        row(
            'Civilian goods supplied / required',
            num(state.civilianFulfilled) + ' / ' + num(state.civilianDemand) + '/d',
        ) +
        row('Storage capacity', num(state.storage) + ' units') +
        btn('Civilian and mobilization laws', 'tab', 'politics') +
        section('Largest industrial sites') +
        w.provinces
            .filter((p) => p.controller === nation.tag && p.industry)
            .map((p) => ({
                p,
                total: SECTORS.reduce((sum, s) => sum + (p.industry?.installed[s] ?? 0), 0),
            }))
            .filter((x) => x.total > 0)
            .sort((a, b) => b.total - a.total)
            .slice(0, 10)
            .map(
                ({ p, total }) =>
                    '<div class="industry-card">' +
                    row(p.name, num(total) + ' work/day') +
                    btn('Locate site', 'locateProvince', p.id) +
                    '</div>',
            )
            .join('') +
        section('Construction and investment') +
        state.projects
            .map(
                (p) =>
                    `<div class="industry-card"><b class="illustrated-heading">${industryIcon(p.kind)} ${esc(p.kind)} · ${esc(w.provinces.find((v) => v.id === p.province)?.name ?? p.province)}</b>${row('Progress', num(p.progress) + ' / ' + num(p.work) + ' work')}${row('Amount', num(p.amount))}${btn('Locate site', 'locateProvince', p.province)}${btn('Cancel project', 'industryCancelProject', p.id)}</div>`,
            )
            .join('') +
        (!state.projects.length ? '<p class="muted">No industrial projects.</p>' : '') +
        (site
            ? `<div class="industry-card"><b>Invest in ${esc(site.name)}</b>${field('Project', '<select id="industry-project-kind">' + projectKinds.map((k) => opt(k)).join('') + '</select>')}${field('Destination sector (expand / retool)', '<select id="industry-project-sector">' + SECTORS.map((s) => opt(s)).join('') + '</select>')}${field('Origin sector (retool only)', '<select id="industry-project-origin">' + SECTORS.map((s) => opt(s)).join('') + '</select>')}${field('Material (extraction only)', '<select id="industry-project-material">' + MATERIALS.map((m) => opt(m, names[m])).join('') + '</select>')}${field('Amount (capacity units)', quantity('industry-project-amount', 1, 0.1, 0.1))}${btn('Queue investment', 'industryQueueProject', site.id)}</div>`
            : '<p class="muted">Select an owned and controlled land province to invest.</p>')
    );
}

export function productionLines(nation: Nation): string {
    const state = nation.industry;
    if (!state) return unavailable;
    const models = Object.values(state.models)
        .filter((m) => m.sector !== 'shipbuilding' || m.family === 'convoy')
        .filter((m) =>
            Object.entries(m.requires ?? {}).every(
                ([id, level]) => (nation.tech[id] ?? 0) >= level,
            ),
        )
        .sort((a, b) => a.name.localeCompare(b.name));
    const options = (selected = '', sector?: string) =>
        models
            .filter((m) => !sector || m.sector === sector)
            .map((m) => opt(m.id, m.name + ' · ' + m.sector, m.id === selected))
            .join('');
    return (
        section('Equipment production lines') +
        '<p class="muted">Assignments in work/day; output in equipment items/day. Choose a strategic goal or an exact order; demand and reserve goals track national requirements.</p>' +
        '<div class="industry-card"><b>Production management</b><p class="muted">Manual: your orders only. Assisted: review suggestions. Automatic: delegate unlocked lines.</p>' +
        INDUSTRIAL_MANAGEMENT.map((mode) =>
            btn(
                mode + (state.management === mode ? ' ✓' : ''),
                'industryManagement',
                mode,
                mode === state.management,
            ),
        ).join(' ') +
        '</div>' +
        `<div class="industry-card production-create">${field('Equipment model', '<select id="industry-line-model">' + options() + '</select>')}${field('Assigned work/day', quantity('industry-line-capacity', 1, 0.1, 0.1))}${field('Goal', choice('industry-line-goal', PRODUCTION_GOALS, 'meet-demand'))}${field('Fixed order quantity (items)', quantity('industry-line-target', '', 1))}${btn('Queue production line', 'industryQueueLine', '', models.length === 0)}</div>` +
        (state.lines
            .map((l) => {
                const m = state.models[l.model];
                const remaining = l.target === null ? null : Math.max(0, l.target - l.produced);
                const eta =
                    remaining === null || l.output <= 0
                        ? '—'
                        : num(remaining / l.output) + ' days at last output';
                return `<div class="industry-card" data-line-id="${l.id}"><b class="illustrated-heading">${equipmentIcon(m?.family ?? l.model)} ${esc(m?.name ?? l.model)}</b>
        ${row('Sector / status', (m?.sector ?? 'Unknown') + ' / ' + (l.paused ? 'Paused' : l.bottleneck || 'Active'))}
        ${row('Efficiency / experience', num(l.efficiency * 100) + '% / ' + num(l.experience * 100) + '%')}
        ${row('Retool remaining', num(l.retool))}${row('Actual output', num(l.output) + ' items/day')}${m ? row('Nominal output (before constraints)', num((l.capacity * l.efficiency) / m.work) + ' items/day') : ''}
        ${row('Produced', num(l.produced) + ' items')}${row('Quantity forecast', eta)}
        ${
            m
                ? row(
                      'Inputs per work unit',
                      Object.entries(m.recipe)
                          .map(([k, v]) => k + ': ' + num(v))
                          .join(' · '),
                  )
                : ''
        }
        ${field('Assigned work/day', quantity('line-capacity-' + l.id, l.capacity, 0, 0.1))}
        ${btn('− 0.1 work/day', 'industryCapacityDown', l.id)}${btn('+ 0.1 work/day', 'industryCapacityUp', l.id)}
        ${field(
            'Priority',
            '<select id="line-priority-' +
                l.id +
                '">' +
                [
                    [25, 'Low'],
                    [50, 'Normal'],
                    [75, 'High'],
                ]
                    .map(([v, label]) =>
                        opt(
                            String(v),
                            String(label),
                            Number(v) === (l.priority < 38 ? 25 : l.priority > 62 ? 75 : 50),
                        ),
                    )
                    .join('') +
                '</select>',
        )}
        ${field('Goal', choice('line-goal-' + l.id, PRODUCTION_GOALS, l.goal))}
        ${field('Fixed order quantity (total items)', quantity('line-target-' + l.id, l.target ?? '', 1))}
        ${btn('Apply line settings', 'industryUpdateLine', l.id)}
        ${btn(l.paused ? 'Resume' : 'Pause', 'industryPauseLine', l.id)}
        ${btn(l.locked ? 'Unlock' : 'Lock', 'industryLockLine', l.id)}
        ${field('Switch model', '<select id="line-switch-' + l.id + '">' + options(l.model, m?.sector) + '</select>')}
        ${btn('Switch model', 'industrySwitchLine', l.id)}${btn('Cancel line', 'industryCancelLine', l.id)}
      </div>`;
            })
            .join('') || '<p class="muted">No production lines.</p>')
    );
}

const industryProposals = new WeakMap<World, IndustryPlan>();
export function needsPanel(w: World, nation: Nation): string {
    const d = industrialDemand(
        nation,
        w.units.filter((u) => u.tag === nation.tag),
        false,
    );
    const management = nation.industry?.management;
    const proposal = industryProposals.get(w);
    return (
        section('National equipment needs') +
        '<p class="muted">Replacement, training, stock and constrained 30-day output share the production planner’s demand calculation.</p>' +
        '<div class="industry-card"><b>Production planning</b><p class="muted">Preview changes without assigning capacity. Locked lines are preserved. Apply only if the proposal is still current.</p>' +
        INDUSTRIAL_MANAGEMENT.map((mode) =>
            btn(
                mode + (management === mode ? ' ✓' : ''),
                'industryManagement',
                mode,
                mode === management,
            ),
        ).join(' ') +
        btn('Preview plan', 'industryPreviewPlan', '', management === 'manual') +
        (proposal
            ? '<h3>Proposed orders</h3>' +
              (proposal.actions.length
                  ? proposal.actions
                        .map(
                            (a, index) =>
                                row(
                                    a.kind === 'create'
                                        ? 'New: ' +
                                              (nation.industry?.models[a.model]?.name ?? a.model)
                                        : 'Line #' +
                                              a.id +
                                              (a.model
                                                  ? ' → ' +
                                                    (nation.industry?.models[a.model]?.name ??
                                                        a.model)
                                                  : ''),
                                    num(a.capacity) + ' work/day · Meet demand',
                                ) + btn('Apply this order', 'industryApplySingle', index),
                        )
                        .join('')
                  : '<p>No changes required.</p>') +
              btn(
                  'Apply plan',
                  'industryApplyPlan',
                  '',
                  management === 'manual' || !proposal.actions.length,
              )
            : '') +
        '</div>' +
        '<div class="card-grid">' +
        Object.keys(d.deficits)
            .sort()
            .map((family) => {
                const deficit = d.deficits[family] ?? 0;
                return (
                    '<div class="industry-card"><b class="illustrated-heading">' +
                    equipmentIcon(family) +
                    ' ' +
                    esc(family) +
                    '</b>' +
                    row('Replacement needs', num(d.replacements[family] ?? 0)) +
                    row('Training needs remaining', num(d.training[family] ?? 0)) +
                    row('Reserved for formations', num(d.committed[family] ?? 0)) +
                    row('Warehouse stock', num(d.stock[family] ?? 0)) +
                    row('Immediate deficit', num(d.immediate[family] ?? 0)) +
                    row('Target incl. reserve', num(d.targets[family] ?? 0)) +
                    row('Forecast in ' + d.horizon + ' days', num(d.forecast[family] ?? 0)) +
                    row(
                        deficit > 0 ? 'Projected deficit' : 'Projected surplus',
                        num(Math.abs(deficit)),
                    ) +
                    '</div>'
                );
            })
            .join('') +
        '</div>' +
        btn('Manage production', 'tab', 'production') +
        btn('Recruit formations', 'tab', 'recruitment')
    );
}

export function equipmentLedger(w: World, nation: Nation): string {
    const state = nation.industry;
    if (!state) return unavailable;
    const deployed: Record<string, number> = {};
    const reserved: Record<string, number> = {};
    for (const job of nation.production)
        for (const [model, count] of Object.entries(job.equipment ?? {}))
            reserved[model] = (reserved[model] ?? 0) + count;
    for (const unit of w.units) {
        if (unit.tag !== nation.tag) continue;
        for (const [model, count] of Object.entries(unit.equipment ?? {})) {
            deployed[model] = (deployed[model] ?? 0) + count;
        }
    }
    const demand = industrialDemand(
        nation,
        w.units.filter((u) => u.tag === nation.tag),
    );
    return (
        section('Equipment inventory · items') +
        section('Formation demand by family') +
        Object.entries(demand.replacements)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([family, count]) => row(family + ' replacement need', num(count)))
            .join('') +
        section('Pending equipment maintenance') +
        (state.maintenance.length
            ? state.maintenance
                  .map(
                      (j) =>
                          '<div class="industry-card"><b>' +
                          esc(j.kind + ' ' + (state.models[j.model]?.name ?? j.model)) +
                          '</b>' +
                          row('Remaining items', num(j.amount)) +
                          btn('Cancel order', 'industryCancelMaintenance', j.id) +
                          '</div>',
                  )
                  .join('')
            : '<p class="muted">No pending equipment work.</p>') +
        section('Model inventory') +
        Object.values(state.models)
            .sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name))
            .map(
                (m) =>
                    `<div class="industry-card"><b class="illustrated-heading">${equipmentIcon(m.family)} ${esc(m.name)}</b><small>${esc(m.family)} · ${esc(m.provenance)}</small>${row('Stock / deployed / reserved', [state.inventory[m.id] ?? 0, deployed[m.id] ?? 0, reserved[m.id] ?? 0].map(num).join(' / '))}${row('Damaged / lost / recovered', [state.damaged[m.id] ?? 0, state.losses[m.id] ?? 0, state.recovered[m.id] ?? 0].map(num).join(' / '))}${(state.damaged[m.id] ?? 0) > 0 ? field('Recycle damaged items', quantity('recycle-' + m.id, 1, 1)) + btn('Recycle equipment', 'industryRecycle', m.id) : ''}</div>`,
            )
            .join('')
    );
}

export function handleIndustryAction(w: World, key: string, val: string): string | undefined {
    if (!key.startsWith('industry')) return undefined;
    const tag = w.player,
        state = w.nations[tag].industry;
    if (!state) return 'Industry is not initialized.';
    const id = Number(val);
    const line = state.lines.find((l) => l.id === id);
    const result = (ok: boolean) =>
        ok
            ? 'Industrial order updated.'
            : 'Order rejected: check capacity, inputs, prerequisites or selected site.';
    switch (key) {
        case 'industryRecycle': {
            const amount = number('recycle-' + val);
            return Number.isSafeInteger(amount) &&
                amount > 0 &&
                confirm('Recycle damaged items for a partial material recovery?')
                ? result(queueRecycle(w.nations[tag], val, amount))
                : 'No change.';
        }
        case 'industryCancelMaintenance':
            return result(
                confirm('Cancel equipment work order? Paid work is lost.') &&
                    cancelEquipmentOrder(w.nations[tag], id),
            );
        case 'industryPreviewPlan':
            industryProposals.set(w, planIndustry(w, w.nations[tag]));
            return 'Production plan preview updated.';
        case 'industryApplySingle':
        case 'industryApplyPlan': {
            const proposal = industryProposals.get(w);
            if (!proposal || proposal.tag !== tag) return 'Preview a plan first.';
            const ok = applyIndustryPlan(
                w,
                proposal,
                key === 'industryApplySingle' ? Number(val) : undefined,
            );
            industryProposals.delete(w);
            return ok
                ? 'Production plan applied.'
                : 'Plan changed or no longer valid. Preview again.';
        }
        case 'industryManagement': {
            const mode = INDUSTRIAL_MANAGEMENT.find((m) => m === val);
            if (!mode) return 'Invalid management mode.';
            state.management = mode;
            industryProposals.delete(w);
            return 'Production management updated.';
        }
        case 'industryTradePolicy': {
            const mode = INDUSTRIAL_MANAGEMENT.find((m) => m === value('trade-policy-mode'));
            if (!mode) return 'Invalid trade management.';
            const ok = setTradePolicy(w, tag, {
                management: mode,
                dailyBudget: number('trade-policy-budget'),
                minReliability: number('trade-policy-risk') / 100,
            });
            tradeProposals.delete(w);
            return ok ? 'Trade authorization updated.' : 'Invalid trade budget or reliability.';
        }
        case 'industryPreviewImports': {
            const resource = [...MATERIALS, 'fuel', 'supplies'] as const;
            const proposals = previewImports(
                w,
                tag,
                resource.find((k) => k === val),
            );
            tradeProposals.set(w, proposals);
            return proposals.length
                ? 'Import options ready for review.'
                : 'No feasible import: check shortage, routes, supplier surplus, funds and authorization.';
        }
        case 'industryApplyImport': {
            const proposal = tradeProposals.get(w)?.find((p) => p.from === val);
            const ok = !!proposal && applyTradeProposal(w, proposal);
            tradeProposals.delete(w);
            return ok
                ? 'Import contract signed.'
                : 'Import unavailable or proposal stale. Preview again.';
        }
        case 'industryReservePolicy': {
            const policy = RESERVE_POLICIES.find((p) => p === val);
            if (!policy) return 'Invalid reserve policy.';
            state.reservePolicy = policy;
            return 'Reserve policy updated.';
        }
        case 'industryQueueProject': {
            const province = w.provinces.find(
                (p) =>
                    p.id === id && p.controller === tag && p.owner === tag && p.terrain !== 'sea',
            );
            const kind = projectKinds.find((k) => k === value('industry-project-kind'));
            const sector = SECTORS.find((s) => s === value('industry-project-sector'));
            const from = SECTORS.find((s) => s === value('industry-project-origin'));
            const material = MATERIALS.find((m) => m === value('industry-project-material'));
            const amount = number('industry-project-amount');
            if (!province || !kind || !valid(amount) || amount === 0)
                return 'Select a controlled site and positive project amount.';
            return result(
                queueIndustryProject(w, tag, {
                    province: province.id,
                    kind,
                    amount,
                    ...(kind === 'expand' || kind === 'retool' ? { sector } : {}),
                    ...(kind === 'retool' ? { from } : {}),
                    ...(kind === 'extract' ? { material } : {}),
                }),
            );
        }
        case 'industryCancelProject':
            return confirm('Cancel this industrial project?')
                ? result(cancelIndustryProject(w, tag, id))
                : 'No change.';
        case 'industryQueueLine': {
            const model = value('industry-line-model');
            const capacity = number('industry-line-capacity');
            const goal = PRODUCTION_GOALS.find((g) => g === value('industry-line-goal'));
            const target = goal === 'fixed-order' ? number('industry-line-target') : null;
            if (
                !state.models[model] ||
                !valid(capacity) ||
                capacity === 0 ||
                !goal ||
                (target !== null && (!Number.isInteger(target) || target <= 0))
            )
                return 'Choose a model, positive capacity and at most one valid target.';
            return result(queueLine(w, tag, model, capacity, target, goal));
        }
        case 'industryUpdateLine': {
            if (!line) return 'Line unavailable.';
            const capacity = number('line-capacity-' + id),
                priority = number('line-priority-' + id);
            const goal = PRODUCTION_GOALS.find((g) => g === value('line-goal-' + id));
            const target = goal === 'fixed-order' ? number('line-target-' + id) : null;
            if (
                !valid(capacity) ||
                !valid(priority) ||
                !Number.isInteger(priority) ||
                !goal ||
                (target !== null && (!Number.isInteger(target) || target <= 0))
            )
                return 'Check capacity, priority and targets.';
            return result(
                updateLine(w, tag, id, {
                    capacity,
                    priority,
                    goal,
                    target,
                }),
            );
        }
        case 'industryCapacityUp':
        case 'industryCapacityDown':
            return line
                ? result(
                      updateLine(w, tag, id, {
                          capacity: Math.max(
                              0,
                              Math.round(
                                  (line.capacity + (key === 'industryCapacityUp' ? 0.1 : -0.1)) *
                                      10,
                              ) / 10,
                          ),
                      }),
                  )
                : 'Line unavailable.';
        case 'industryPauseLine':
            return line
                ? result(updateLine(w, tag, id, { paused: !line.paused, locked: true }))
                : 'Line unavailable.';
        case 'industryLockLine':
            return line
                ? result(updateLine(w, tag, id, { locked: !line.locked }))
                : 'Line unavailable.';
        case 'industrySwitchLine':
            return line
                ? result(switchLine(w, tag, id, value('line-switch-' + id)))
                : 'Line unavailable.';
        case 'industryCancelLine':
            return confirm('Cancel this equipment production line?')
                ? result(cancelLine(w, tag, id))
                : 'No change.';
        default:
            return 'Unknown industry action.';
    }
}

export function researchPanel(
    w: World,
    nation: Nation,
    view: string,
    selectedTech: string,
    comparedModel = '',
): string {
    const s = researchState(nation);
    const projects = s.projects
        .map((p) => {
            const title =
                p.kind === 'science'
                    ? p.discipline
                    : p.kind === 'technology'
                      ? (researchCatalog().find((t) => t.id === p.technology)?.name ?? p.technology)
                      : p.model.name;
            return `<div class="industry-card" data-research-id="${p.id}"><b>${esc(title)}</b>
      ${row('Work last day (public / private)', num(p.publicWork) + ' / ' + num(p.privateWork))}
      ${row('Phase / status', p.phase + ' / ' + (p.paused ? 'Paused' : p.bottleneck || 'Active'))}
      <progress class="research-progress" aria-label="Phase progress" value="${p.progress}" max="${phaseRequirements(p).work}"></progress>${row('Progress / phase work', num(p.progress) + ' / ' + num(phaseRequirements(p).work))}
      ${row('Last work / estimated phase days', num(p.lastWork) + ' / ' + (p.lastWork > 0 ? num(Math.ceil((phaseRequirements(p).work - p.progress) / p.lastWork)) : 'Blocked'))}
      <details class="research-settings"><summary>Advanced project settings</summary>
      ${field('Priority (0–10)', quantity('research-priority-' + p.id, p.priority, 0, 0.1))}
      ${btn('Apply research settings', 'researchSystemConfigure', p.id)}</details>
      ${btn(p.paused ? 'Resume' : 'Pause', 'researchSystemPause', p.id)}
      ${btn('Cancel research project', 'researchSystemCancel', p.id)}
    </div>`;
        })
        .join('');
    const models = Object.values(nation.industry?.models ?? {});
    const partners = Object.values(w.nations).filter(
        (n) => researchPartnerAllowed(w, nation.tag, n.tag) && !!n.industry,
    );
    const partner = partners.find((n) => n.tag === researchPartner) ?? partners[0];
    const sellerModels = Object.values(partner?.industry?.models ?? {});
    const available = researchCatalog();
    const summary =
        section('Science and industrial R&D') +
        `<div class="metrics"><div><small>Research capacity</small><b>${num(s.capacity)}</b><small>work/day</small></div><div><small>Allocated work</small><b>${num(s.publicWork + s.privateWork)}</b></div><div><small>Active projects</small><b>${s.projects.length}</b><small>${s.projects.filter((p) => p.bottleneck && !p.paused).length} constrained</small></div></div>`;
    if (view === 'researchProjects')
        return (
            summary +
            section('Active research projects') +
            '<div class="card-grid">' +
            (projects || '<p class="muted">No active science or industrial projects.</p>') +
            '</div>'
        );
    if (view === 'researchPolicy')
        return (
            summary +
            '<div class="industry-card research-policy"><h3>National research strategy</h3><p class="muted">One shared scientific programme. Public and private institutions can contribute to every research phase; changing the split preserves progress.</p>' +
            field(
                'Public share (%)',
                '<input id="research-public-share" type="number" min="0" max="100" step="5" value="' +
                    s.publicShare +
                    '">',
            ) +
            [0, 20, 50, 75, 100]
                .map((share) =>
                    btn(share + '% public', 'researchSystemPreset', share, s.publicShare === share),
                )
                .join(' ') +
            '<div class="line"><span>Complementary share (draft)</span><b id="research-private-share-preview">' +
            (100 - s.publicShare) +
            '% private</b></div>' +
            field(
                'Investment',
                choice('research-investment', ['limited', 'standard', 'high'], s.investment),
            ) +
            field(
                'Design adoption',
                choice('research-adoption', ['keep', 'review', 'accept'], s.adoption),
            ) +
            field(
                'Maximum automatic adoption cost',
                quantity('research-adoption-cap', s.adoptionCostCap, 0, 1),
            ) +
            btn('Apply strategy', 'researchSystemPolicy') +
            btn(
                s.automation ? 'Pause automatic planning' : 'Enable automatic planning',
                'researchSystemAutomation',
            ) +
            row('Budget / spent last day', num(s.budget) + ' / ' + num(s.spent)) +
            row(
                'Work last day (public / private)',
                num(s.publicWork) + ' / ' + num(s.privateWork),
            ) +
            '</div>' +
            section('Research priorities') +
            '<div class="card-grid">' +
            RESEARCH_DOMAINS.map(
                (d) =>
                    '<div class="industry-card"><b class="illustrated-heading">' +
                    researchIcon(d) +
                    ' ' +
                    esc(d) +
                    '</b>' +
                    field(
                        'Priority',
                        choice(
                            'research-priority-domain-' + d,
                            ['low', 'normal', 'high'],
                            s.priorities[d],
                        ),
                    ) +
                    btn('Apply priority', 'researchSystemPriority', d) +
                    '</div>',
            ).join('') +
            '</div>' +
            section('Strategic goals') +
            (s.goals
                .map(
                    (g) =>
                        row(
                            researchCatalog().find((t) => t.id === g.id)?.name ??
                                nation.industry?.models[g.id]?.name ??
                                g.id.replace('science:', 'Science: '),
                            'Level ' + g.target,
                        ) +
                        '<p class="muted">Remaining path: ' +
                        esc(
                            (researchGoalPath(nation, g.id) ?? [])
                                .map(
                                    (id) =>
                                        researchCatalog().find((t) => t.id === id)?.name ??
                                        nation.industry?.models[id]?.name ??
                                        id.replace('science:', 'Science: '),
                                )
                                .join(' → '),
                        ) +
                        '</p>',
                )
                .join('') ||
                '<p class="muted">No explicit goals. Choose a technology to establish one.</p>') +
            btn('Choose research goal', 'tab', 'technology') +
            section('Scientific knowledge') +
            DISCIPLINES.map(
                (d) =>
                    '<div class="industry-card">' +
                    row(d, num(s.knowledge[d])) +
                    btn('Set science goal', 'researchSystemGoal', 'science:' + d) +
                    '</div>',
            ).join('')
        );
    if (view === 'researchDesigns')
        return (
            summary +
            modelComparison(nation, comparedModel) +
            (section('Government design contract') +
                `<div class="industry-card">${field('Base model', '<select id="research-design-model">' + models.map((m) => opt(m.id, m.name, m.id === comparedModel)).join('') + '</select>')}
      <p class="muted">Design improvements are bounded 0–1. Higher demands increase work and production cost. Substitutions require relevant research.</p>
      ${designStats.map((stat) => field(stat + ' (0–1)', quantity('research-design-' + stat, stat === 'firepower' ? 0.25 : 0, 0, 0.05))).join('')}
      ${field('Substitution', '<select id="research-design-substitution">' + substitutions.map((v) => opt(v)).join('') + '</select>')}
      ${btn('Preview design', 'researchSystemPreview', '', !models.length)}
      ${btn('Commission design', 'researchSystemCommission', '', !models.length)}
      <p id="research-design-preview" aria-live="polite"></p>
    </div>` +
                section('Design offers') +
                (s.offers
                    .map(
                        (o) =>
                            `<div class="industry-card"><b class="illustrated-heading">${equipmentIcon(o.model.family)} ${esc(o.model.name)}</b>${row('Status', o.status)}${row('Adoption fee', num(o.fee) + ' funds')}${row('Work per item', num(o.model.work))}${btn('Adopt offer', 'researchSystemAdopt', o.model.id, o.status !== 'pending')}${btn('Decline offer', 'researchSystemDecline', o.model.id, o.status !== 'pending')}</div>`,
                    )
                    .join('') || '<p class="muted">No design offers.</p>') +
                section('Foreign licensing and procurement') +
                (partner
                    ? `<div class="industry-card">${btn(partner.name + ' · Choose on map', 'pickCountry', 'research')}
    ${field('Foreign model', '<select id="research-foreign-model">' + sellerModels.map((m) => opt(m.id, m.name + ' · ' + num(partner.industry?.inventory[m.id] ?? 0) + ' items in stock · license ' + num(Math.max(10, m.work * 5)) + ' funds')).join('') + '</select>')}
    ${btn('Purchase manufacturing license', 'researchSystemLicense', partner.tag, !sellerModels.length)}
    ${field('Procure quantity', quantity('research-procure-count', 1, 1))}
    ${btn('Purchase equipment', 'researchSystemProcure', partner.tag, !sellerModels.length)}
    <p class="muted">Procurement requires compatible domestic models and actual foreign stock. Price per item depends on model work cost.</p></div>`
                    : '<p class="muted">No eligible foreign partners.</p>') +
                Object.entries(s.licenses)
                    .map(([id, l]) =>
                        row(
                            nation.industry?.models[id]?.name ?? id,
                            l.seller + ' · ' + num(l.price) + ' funds',
                        ),
                    )
                    .join(''))
        );
    return summary + technologyGraph(nation, available, selectedTech);
}

export function modelComparison(n: Nation, selected = '', other = ''): string {
    const models = Object.values(n.industry?.models ?? {});
    const a = models.find((m) => m.id === selected) ?? models[0];
    if (!a) return '';
    const peers = models.filter((m) => m.family === a.family);
    const b = peers.find((m) => m.id === other) ?? peers.find((m) => m.id !== a.id) ?? a;
    const options = (ms: typeof models, id: string) =>
        ms.map((m) => opt(m.id, m.name, m.id === id)).join('');
    const compare = (label: string, x: number, y: number) =>
        '<tr><th scope="row">' +
        esc(label) +
        '</th><td>' +
        num(x) +
        '</td><td>' +
        num(y) +
        '</td><td>' +
        (y - x > 0 ? '+' : '') +
        num(y - x) +
        '</td></tr>';
    return (
        '<section id="model-comparison" class="industry-card"><h3>Compare equipment models</h3><div class="two-fields">' +
        field(
            'Reference model',
            '<select id="compare-base" data-input="compareModel">' +
                options(models, a.id) +
                '</select>',
        ) +
        field(
            'Alternative (same family)',
            '<select id="compare-other" data-input="compareModel">' +
                options(peers, b.id) +
                '</select>',
        ) +
        '</div><table class="compare-table"><thead><tr><th>Attribute</th><th>' +
        equipmentIcon(a.family) +
        ' ' +
        esc(a.name) +
        '</th><th>' +
        equipmentIcon(b.family) +
        ' ' +
        esc(b.name) +
        '</th><th>Change</th></tr></thead><tbody>' +
        Object.entries(a.stats)
            .map(([k, v]) => compare(k, v, b.stats[k as keyof typeof b.stats]))
            .join('') +
        compare('Work / item', a.work, b.work) +
        inputs
            .filter((k) => a.recipe[k] || b.recipe[k])
            .map((k) => compare(names[k] + ' / work', a.recipe[k] ?? 0, b.recipe[k] ?? 0))
            .join('') +
        '</tbody></table></section>'
    );
}
const designStats = ['firepower', 'protection', 'mobility', 'reliability', 'range'] as const;
const substitutions: DesignOptions['substitution'][] = [
    'none',
    'mixed_airframe',
    'electrical_substitution',
    'material_efficiency',
];
let researchPartner = '';
export function setResearchPartner(tag: string) {
    researchPartner = tag;
}

export function handleResearchAction(w: World, key: string, val: string): string | undefined {
    if (!key.startsWith('researchSystem')) return undefined;
    const tag = w.player,
        n = w.nations[tag],
        s = researchState(n);
    const p = s.projects.find((p) => p.id === Number(val));
    const result = (ok: boolean) =>
        ok
            ? 'Research order updated.'
            : 'Research order rejected: check prerequisites, funding, capacity, model compatibility or relations.';
    switch (key) {
        case 'researchSystemPreset':
            return result(setResearchPolicy(w, tag, { publicShare: Number(val) }));
        case 'researchSystemPolicy': {
            const investment = (['limited', 'standard', 'high'] as const).find(
                (v) => v === value('research-investment'),
            );
            const adoption = (['keep', 'review', 'accept'] as const).find(
                (v) => v === value('research-adoption'),
            );
            if (!investment || !adoption) return 'Invalid research policy.';
            return result(
                setResearchPolicy(w, tag, {
                    publicShare: number('research-public-share'),
                    investment,
                    adoption,
                    adoptionCostCap: number('research-adoption-cap'),
                }),
            );
        }
        case 'researchSystemAutomation':
            return result(setResearchPolicy(w, tag, { automation: !s.automation }));
        case 'researchSystemPriority': {
            const domain = RESEARCH_DOMAINS.find((d) => d === val);
            const priority = (['low', 'normal', 'high'] as const).find(
                (v) => v === value('research-priority-domain-' + val),
            );
            return result(!!domain && !!priority && setResearchPriority(w, tag, domain, priority));
        }
        case 'researchSystemGoal':
            return result(queueResearchGoal(w, tag, val));
        case 'researchSystemConfigure':
            return result(
                !!p &&
                    configureResearchProject(
                        w,
                        tag,
                        p.id,
                        number('research-priority-' + p.id),
                        p.paused,
                    ),
            );
        case 'researchSystemPause':
            return result(!!p && configureResearchProject(w, tag, p.id, p.priority, !p.paused));
        case 'researchSystemCancel':
            return confirm('Cancel this research project?')
                ? result(cancelResearchProject(w, tag, Number(val)))
                : 'No change.';
        case 'researchSystemPreview':
        case 'researchSystemCommission': {
            const substitution = substitutions.find(
                (v) => v === value('research-design-substitution'),
            );
            if (!substitution) return 'Invalid substitution.';
            const options: DesignOptions = {
                firepower: number('research-design-firepower'),
                protection: number('research-design-protection'),
                mobility: number('research-design-mobility'),
                reliability: number('research-design-reliability'),
                range: number('research-design-range'),
                substitution,
            };
            const model = value('research-design-model'),
                preview = previewDesign(n, model, options);
            if (!preview) return 'Design exceeds competence or has unmet prerequisites.';
            if (key === 'researchSystemPreview') {
                const description =
                    'Design preview: work/item ' +
                    num(preview.model.work) +
                    ' · difficulty ' +
                    num(preview.difficulty) +
                    ' · ' +
                    Object.entries(preview.model.stats)
                        .map(([k, v]) => k + ' ' + num(v))
                        .join(', ');
                const node = document.getElementById('research-design-preview');
                if (node) node.textContent = description;
                return description;
            }
            return result(commissionDesign(w, tag, model, options) !== null);
        }
        case 'researchSystemAdopt':
        case 'researchSystemDecline':
            return result(adoptResearchOffer(w, tag, val, key === 'researchSystemAdopt'));
        case 'researchSystemLicense':
            return result(licenseResearchModel(w, tag, val, value('research-foreign-model')));
        case 'researchSystemProcure':
            return result(
                procureResearchEquipment(
                    w,
                    tag,
                    val,
                    value('research-foreign-model'),
                    number('research-procure-count'),
                ),
            );
        default:
            return 'Unknown research action.';
    }
}
