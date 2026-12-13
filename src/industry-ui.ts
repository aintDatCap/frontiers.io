import { formatQuantity, formatInput, formatCompact } from './ui-format';
import { equipmentIcon, resourceIcon, industryIcon, researchIcon } from './ui-assets';
import { technologyGraph } from './ui-research-graph';
import { previewImports, applyTradeProposal, setTradePolicy, type TradeProposal } from './strategy';
import {
    industrialDemand,
    equipmentDemand,
    productionGoalNeed,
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
    projectDomain,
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
    PRODUCTION_PRIORITIES,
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
    `<div class="line"><span>${esc(label)}</span><b>${settledText(value)}</b></div>`;
const btn = (
    label: string,
    action: string,
    value: string | number = '',
    disabled = false,
    accessibleLabel = '',
    hint = '',
) =>
    `<button type="button" data-action="${action}" data-value="${esc(value)}"${disabled ? ' disabled' : ''}${accessibleLabel ? ` aria-label="${esc(accessibleLabel)}"` : ''}${hint ? ` title="${esc(hint)}"` : ''}>${esc(label)}</button>`;
const opt = (v: string, label = v, selected = false) =>
    `<option value="${esc(v)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
const section = (s: string) => `<h3>${esc(s)}</h3>`;
const field = (label: string, html: string) =>
    `<label class="field-label">${esc(label)}${html}</label>`;
const choice = (id: string, values: readonly string[], selected: string) =>
    '<select id="' +
    id +
    '">' +
    values.map((v) => opt(v, humanize(v), v === selected)).join('') +
    '</select>';
const quantity = (id: string, value: number | '', min = 0, step = 1, max?: number) =>
    `<input id="${id}" type="number" min="${min}" step="${step}"${max === undefined ? '' : ` max="${max}"`} value="${value === '' ? '' : formatInput(value)}">`;
const value = (id: string) =>
    document.querySelector<HTMLInputElement | HTMLSelectElement>('#' + id)?.value ?? '';
const number = (id: string) => (value(id).trim() ? Number(value(id)) : NaN);
const valid = (x: number) => Number.isFinite(x) && x >= 0;
const unsettled = 'Not yet settled';
const pendingCell =
    '<span class="settlement-pending" role="img" aria-label="Not yet settled" title="Awaiting first daily settlement">—</span>';
const settlementNotice = (settled: boolean) =>
    settled
        ? ''
        : '<p class="muted industry-settlement-notice">Awaiting first daily settlement. Dashes mark unavailable daily measurements; existing stocks, assignments and policies are current.</p>';
const settledText = (v: string) => (v === unsettled ? pendingCell : esc(v));
const ratioPercent = (amount: number, total: number) =>
    total > 0 ? Math.min(100, Math.max(0, (100 * amount) / total)) : 0;
const capacityColors = {
    used: '--olive',
    idle: '--steel-blue',
    unavailable: '--slate',
    pending: '--muted',
};
const capacitySegment = (kind: keyof typeof capacityColors, amount: number, scale: number) =>
    '<span class="capacity-' +
    kind +
    '" style="width:' +
    ratioPercent(amount, scale) +
    '%;background:var(' +
    capacityColors[kind] +
    ')" aria-hidden="true"></span>';
const capacityLegend = (kind: keyof typeof capacityColors, label: string) =>
    '<span class="capacity-' +
    kind +
    '"><i aria-hidden="true" style="display:inline-block;width:0.75em;height:0.75em;background:var(' +
    capacityColors[kind] +
    ')"></i> ' +
    esc(label) +
    '</span>';
const lineConstraint = (bottleneck: string) =>
    /shortage|capacity|unavailable|no controlled port/i.test(bottleneck);
const bottleneckLabel = (reason: string) => {
    const resource = inputs.find((key) => reason === key + ' shortage');
    return resource ? names[resource] + ' shortage' : humanize(reason);
};
const humanize = (s: string) => s.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());
const stat = (label: string, value: string, warning = false) =>
    '<span class="strategic-stat' +
    (warning ? ' resource-shortage' : '') +
    '"><small>' +
    esc(label) +
    '</small><b>' +
    settledText(value) +
    '</b></span>';
const disclosure = (label: string, content: string, cls = '') =>
    '<details class="industry-disclosure ' +
    cls +
    '"><summary>' +
    esc(label) +
    '</summary><div class="industry-disclosure-body">' +
    content +
    '</div></details>';
const signed = (amount: number) => (amount > 0 ? '+' : '') + num(amount);

const unavailable =
    '<p class="muted">Industrial accounts are not initialized for this campaign.</p>';

const tradeProposals = new WeakMap<World, TradeProposal[]>();
export function resourceLedger(w: World, nation: Nation): string {
    const state = nation.industry;
    if (!state) return unavailable;
    const settled = state.lastDay >= 0;
    const risks = inputs.filter(
        (key) => settled && resourceOutlook(nation, key).status === 'unmet',
    );
    const depleting = inputs.filter(
        (key) =>
            key !== 'energy' &&
            key !== 'money' &&
            settled &&
            resourceOutlook(nation, key).depletion !== null,
    );
    const policy =
        '<div class="industry-card industry-policy-card"><b>National reserve policy</b><p class="muted">A buffer of expected consumption. Trade protects the buffer; domestic production can draw on it.</p><div class="row-actions">' +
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
        '</div></div>' +
        '<div class="industry-card production-create industry-policy-card"><b>Import authorization</b>' +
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
            quantity('trade-policy-risk', state.tradePolicy.minReliability * 100, 0, 5, 100),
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
            : '');
    return (
        section('Material and energy ledger') +
        '<div class="strategic-overview resource-risk-overview">' +
        stat('Current shortages', settled ? String(risks.length) : unsettled, risks.length > 0) +
        stat(
            'Depleting stocks',
            settled ? String(depleting.length) : unsettled,
            depleting.length > 0,
        ) +
        stat(
            'Reserve policy',
            humanize(state.reservePolicy) + ' · ' + RESERVE_DAYS[state.reservePolicy] + ' days',
        ) +
        '</div>' +
        (settled && risks.length
            ? '<p class="resource-shortage industry-risk-summary">Unmet demand: ' +
              risks.map((key) => esc(names[key])).join(' · ') +
              '</p>'
            : '') +
        '<p class="muted">Net/day is a demand-based forecast. Expand a resource for actual settled flows and exact stock. Energy is never stockpiled. — = not yet settled; N/A = not applicable.</p>' +
        '<div class="resource-columns strategic-resource-grid"><span>Resource</span><span>Stock (units)</span><span>Forecast net/day</span><span>Depletion / status</span><span>Autonomy</span><span>Reserve target</span></div>' +
        inputs
            .map((key) => {
                const flow = state.flows[key];
                const incoming = flow.extraction + flow.imports + flow.produced;
                const outgoing = flow.exports + flow.used + flow.overflow;
                const balance = incoming - outgoing;
                const unmet = Math.max(0, flow.demand - flow.used);
                const outlook = resourceOutlook(nation, key);
                const days = outlook.depletion;
                const reserveApplicable = key !== 'energy' && key !== 'money';
                const duration = !settled
                    ? unsettled
                    : !reserveApplicable
                      ? unmet > 0
                          ? 'Unmet demand'
                          : 'Not applicable'
                      : days !== null
                        ? num(days) + ' days'
                        : unmet > 0
                          ? 'Unmet demand'
                          : outlook.gross === 0
                            ? 'No demand'
                            : 'Stable';
                const autonomy = !reserveApplicable
                    ? 'N/A'
                    : !settled
                      ? unsettled
                      : outlook.autonomy === null
                        ? 'No demand'
                        : num(outlook.autonomy) + ' days';
                const target = !reserveApplicable
                    ? 'N/A'
                    : !settled
                      ? unsettled
                      : num(outlook.target) + (outlook.storageLimited ? ' · limited' : '');
                const stock =
                    key === 'energy'
                        ? 'Daily flow only'
                        : formatCompact(nation.resources[key]) + (key === 'money' ? ' funds' : '');
                return `<details class="industry-card resource-row ${settled && unmet > 0 ? 'industry-risk-row' : ''}" data-material="${key}"><summary class="strategic-resource-grid"><b>${resourceIcon(key)} ${names[key]}</b><span data-label="Stock">${esc(stock)}</span><span data-label="Forecast net/day" class="${settled && outlook.net < 0 ? 'resource-shortage' : ''}">${settledText(settled ? signed(outlook.net) + '/d' : unsettled)}</span><span data-label="Depletion / status" class="${settled && (unmet > 0 || outlook.net < 0) ? 'resource-shortage' : ''}">${settledText(duration)}${settled && unmet > 0 && days !== null ? ' · SHORTAGE' : ''}</span><span data-label="Autonomy">${settledText(autonomy)}</span><span data-label="Reserve target">${settledText(target)}</span></summary>
        ${key !== 'energy' ? row('Exact balance', num(nation.resources[key]) + (key === 'money' ? ' funds' : ' units')) : ''}
        ${settled ? row('Actual settled net/day', signed(balance)) : '<p class="muted">No daily industrial settlement yet.</p>'}
        ${
            settled
                ? `
        ${row('Domestic extraction / production', num(flow.extraction) + ' / ' + num(flow.produced) + '/d')}
        ${row('Imports / exports', num(flow.imports) + ' / ' + num(flow.exports) + '/d')}
        ${row('Used / demanded', num(flow.used) + ' / ' + num(flow.demand) + '/d')}
        ${row('Unmet demand', num(unmet) + '/d')}${row('Overflow', num(flow.overflow) + '/d')}
        ${row('Reserve duration at net rate', duration)}
        ${Object.entries(flow.byUse)
            .map(([k, v]) => row(k, num(v) + '/d'))
            .join('')}
        ${reserveApplicable ? row('Autonomy without inflows', outlook.autonomy === null ? 'No demand' : num(outlook.autonomy) + ' days') + row('Strategic reserve target', num(outlook.target) + ' units' + (outlook.storageLimited ? ' · storage limited' : '')) + (outlook.target > outlook.stock && outlook.net <= 0 ? '<p class="muted">Target is not currently accumulating; increase available supply or reduce demand.</p>' : '') : ''}
        `
                : ''
        }
        ${reserveApplicable ? btn('Review suppliers', 'industryPreviewImports', key) : ''}
      </details>`;
            })
            .join('') +
        ((tradeProposals.get(w) ?? []).length
            ? '<details open class="industry-disclosure resource-policy"><summary>Reserve and import policy</summary><div class="industry-disclosure-body">' +
              policy +
              '</div></details>'
            : disclosure('Reserve and import policy', policy, 'resource-policy'))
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
    const settled = state.lastDay >= 0;
    return (
        section('Industrial capacity · work/day') +
        settlementNotice(settled) +
        '<p class="muted">Meters use the larger of installed and effective capacity. Effective capacity above installed reflects productivity bonuses. Used and idle reflect the last settlement.</p>' +
        '<div class="industry-capacity-legend row-actions">' +
        (settled
            ? capacityLegend('used', 'Used') + capacityLegend('idle', 'Idle')
            : capacityLegend('pending', 'Effective · awaiting use')) +
        capacityLegend('unavailable', 'Unavailable') +
        '</div>' +
        '<div class="industry-sector-table"><div class="industry-sector-grid strategic-grid-header"><span>Sector</span><span>Installed</span><span>Effective</span><span>Used</span><span>Idle</span><span>Unavailable</span></div>' +
        SECTORS.map((sector) => {
            const installed = state.installed[sector];
            const effective = state.effective[sector];
            const used = state.used[sector];
            const idle = Math.max(0, effective - used);
            const unavailableWork = Math.max(0, installed - effective);
            const utilization = settled
                ? num(used) + ' used, ' + num(idle) + ' idle'
                : num(effective) + ' effective, use not yet settled';
            const scale = Math.max(installed, effective);
            const meter =
                scale > 0
                    ? '<div class="capacity-meter capacity-meter-segmented" style="display:flex" role="img" aria-label="' +
                      esc(
                          humanize(sector) +
                              ': ' +
                              utilization +
                              ', ' +
                              num(unavailableWork) +
                              ' unavailable; ' +
                              num(installed) +
                              ' installed, ' +
                              num(effective) +
                              ' effective work/day',
                      ) +
                      '">' +
                      (settled
                          ? capacitySegment('used', used, scale) +
                            capacitySegment('idle', idle, scale)
                          : capacitySegment('pending', effective, scale)) +
                      capacitySegment('unavailable', unavailableWork, scale) +
                      '</div>'
                    : '';
            return `<div class="industry-sector-grid"><b class="illustrated-heading">${industryIcon(sector)} ${humanize(sector)}</b>
                ${stat('Installed', num(installed))}${stat('Effective', num(effective))}
                ${stat('Used', settled ? num(used) : unsettled)}
                ${stat('Idle', settled ? num(idle) : unsettled)}
                ${stat('Unavailable', num(unavailableWork))}
                ${meter}
            </div>`;
        }).join('') +
        '</div>' +
        section('Civilian economy') +
        row('Workforce', num(state.workforce) + ' people') +
        row('Skilled workforce', num(state.skilled) + ' people') +
        row(
            'Civilian goods supplied / required',
            settled
                ? num(state.civilianFulfilled) + ' / ' + num(state.civilianDemand) + '/d'
                : unsettled,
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
            ? `<details class="industry-card industry-disclosure"><summary>Invest in ${esc(site.name)}</summary><div class="industry-disclosure-body">${field('Project', '<select id="industry-project-kind">' + projectKinds.map((k) => opt(k)).join('') + '</select>')}${field('Destination sector (expand / retool)', '<select id="industry-project-sector">' + SECTORS.map((s) => opt(s)).join('') + '</select>')}${field('Origin sector (retool only)', '<select id="industry-project-origin">' + SECTORS.map((s) => opt(s)).join('') + '</select>')}${field('Material (extraction only)', '<select id="industry-project-material">' + MATERIALS.map((m) => opt(m, names[m])).join('') + '</select>')}${field('Amount (capacity units)', quantity('industry-project-amount', 1, 0.1, 0.1))}${btn('Queue investment', 'industryQueueProject', site.id)}</div></details>`
            : '<p class="muted">Select an owned and controlled land province to invest.</p>')
    );
}

function productionPriorities(nation: Nation): string {
    const current = nation.industry?.productionPriority ?? 'balanced';
    return (
        '<div class="production-priorities"><b>National production priority</b><div class="row-actions">' +
        PRODUCTION_PRIORITIES.map((p) =>
            btn(humanize(p) + (p === current ? ' ✓' : ''), 'industryPriority', p, p === current),
        ).join(' ') +
        '</div><small>Weights assisted proposals and automatic allocations toward existing forces, recruitment or reserve targets. Manual orders and locked lines are unchanged.</small></div>'
    );
}
export function productionLines(nation: Nation, world?: World): string {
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
    const settled = state.lastDay >= 0;
    const demand = world
        ? equipmentDemand(
              nation,
              world.units.filter((u) => u.tag === nation.tag),
              false,
          )
        : undefined;
    const settings =
        '<div class="industry-card industry-policy-card"><b>Production management</b><p class="muted">Manual: your orders only. Assisted: review suggestions. Automatic: delegate unlocked lines.</p><div class="row-actions">' +
        INDUSTRIAL_MANAGEMENT.map((mode) =>
            btn(
                mode + (state.management === mode ? ' ✓' : ''),
                'industryManagement',
                mode,
                mode === state.management,
            ),
        ).join(' ') +
        '</div></div>' +
        `<div class="industry-card production-create">${field('Equipment model', '<select id="industry-line-model">' + options() + '</select>')}${field('Assigned work/day', quantity('industry-line-capacity', 1, 0.1, 0.1))}${field('Goal', choice('industry-line-goal', PRODUCTION_GOALS, 'meet-demand'))}${field('Fixed order quantity (items)', quantity('industry-line-target', '', 1))}${btn('Queue production line', 'industryQueueLine', '', models.length === 0)}</div>`;
    const lineRow = (l: (typeof state.lines)[number]) => {
        const m = state.models[l.model];
        const remaining = l.target === null ? null : Math.max(0, l.target - l.produced);
        const eta = !settled
            ? unsettled
            : remaining === null || l.output <= 0
              ? '—'
              : num(remaining / l.output) + ' days at last output';
        const status = l.paused
            ? 'Paused'
            : !m
              ? 'Unavailable model'
              : l.retool > 0
                ? 'Retooling'
                : l.capacity <= 0
                  ? 'No assigned work'
                  : l.target !== null && remaining === 0
                    ? 'Target reached'
                    : !settled
                      ? unsettled
                      : l.bottleneck
                        ? 'Last: ' + bottleneckLabel(l.bottleneck)
                        : l.output > 0
                          ? 'Produced last day'
                          : 'No items completed last day';
        const priorityLabel = l.priority < 38 ? 'Low' : l.priority > 62 ? 'High' : 'Normal';
        const goalNeed =
            m && demand ? productionGoalNeed(l, m, demand, demand.stock[m.family] ?? 0) : remaining;
        const targetText =
            goalNeed === null
                ? l.goal === 'continuous'
                    ? 'Continuous order'
                    : ''
                : Number.isFinite(goalNeed)
                  ? (l.goal === 'fixed-order'
                        ? 'Order'
                        : l.goal === 'build-reserves'
                          ? 'Family reserve'
                          : 'Family target') +
                    ': ' +
                    num(goalNeed) +
                    ' items outstanding'
                  : 'Continuous order';
        const constrained =
            settled && !l.paused && l.capacity > 0 && l.retool <= 0 && lineConstraint(l.bottleneck);
        const efficiency = ratioPercent(l.efficiency, 1);
        const effective = m ? state.effective[m.sector] : 0;
        const canIncrease =
            !!m &&
            Math.round((l.capacity + 0.1) * 10) / 10 <=
                Math.max(state.installed[m.sector], effective);
        const capacityGauge =
            effective > 0
                ? '<meter class="industry-inline-meter capacity-assignment-meter" min="0" max="' +
                  effective +
                  '" value="' +
                  Math.min(effective, l.capacity) +
                  '" aria-label="Assigned work as share of effective sector capacity" title="' +
                  esc(num(l.capacity) + ' of ' + num(effective) + ' work/day') +
                  '"></meter>'
                : '';
        return `<article class="industry-card strategic-production-row ${constrained ? 'industry-bottleneck-row' : ''}" data-line-id="${l.id}">
        <div class="strategic-line-overview">
            <div class="strategic-line-identity"><b class="illustrated-heading">${equipmentIcon(m?.family ?? l.model)} ${esc(m?.name ?? 'Unavailable model')}</b>${status === unsettled ? '' : `<span class="strategic-line-status ${constrained ? 'resource-shortage' : ''}">${settledText(status)}</span>`}<small>${esc(humanize(l.goal))} · ${priorityLabel} priority · ${l.locked ? 'Locked' : 'Unlocked'}</small>${targetText ? `<small class="industry-line-demand">${esc(targetText)}</small>` : ''}</div>
            <div class="strategic-line-capacity">${stat('Assigned work/day', num(l.capacity), effective > 0 && l.capacity > effective)}${capacityGauge}<div class="strategic-line-actions">${btn('− 0.1', 'industryCapacityDown', l.id, l.capacity <= 0, 'Decrease assigned work by 0.1 per day', l.capacity <= 0 ? 'No assigned work to reduce' : '')}${btn('+ 0.1', 'industryCapacityUp', l.id, !canIncrease, 'Increase assigned work by 0.1 per day', !canIncrease ? 'Sector capacity limit or unavailable model' : '')}</div></div>
            ${stat('Items/day · last', settled ? num(l.output) : unsettled)}
            <div class="strategic-line-efficiency">${stat('Efficiency', num(efficiency) + '%')}<meter class="industry-inline-meter efficiency-meter" min="0" max="100" value="${efficiency}" aria-label="Production efficiency"></meter></div>
            <div class="strategic-line-actions">${btn(l.paused ? 'Resume' : 'Pause', 'industryPauseLine', l.id)}${btn(l.locked ? 'Unlock' : 'Lock', 'industryLockLine', l.id)}</div>
        </div>
        <details class="industry-disclosure production-line-settings"><summary>Details and line settings</summary><div class="industry-disclosure-body">
        ${row('Experience', num(l.experience * 100) + '%')}
        ${row('Retool remaining', num(l.retool) + ' work')}
        ${m ? row('Nominal output (before constraints)', num((l.capacity * l.efficiency) / m.work) + ' items/day') : ''}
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
        ${field('Switch model', '<select id="line-switch-' + l.id + '">' + options(l.model, m?.sector) + '</select>')}
        ${btn('Switch model', 'industrySwitchLine', l.id)}${btn('Cancel line', 'industryCancelLine', l.id)}
        <p class="muted">Increasing assignment dilutes efficiency; switching models incurs retool work and efficiency loss. Cancelled unfinished work is not refunded.</p>
        </div></details></article>`;
    };
    return (
        (state.lines.length
            ? '<button class="production-jump" data-action="jumpProductionLines">View production lines ↓</button>'
            : '') +
        productionPriorities(nation) +
        section('Equipment production lines') +
        '<p class="muted production-bottleneck-overview">' +
        esc(String(state.lines.filter((l) => l.paused).length)) +
        ' paused · ' +
        (settled
            ? esc(
                  String(
                      state.lines.filter(
                          (l) =>
                              !l.paused &&
                              l.capacity > 0 &&
                              l.retool <= 0 &&
                              lineConstraint(l.bottleneck),
                      ).length,
                  ),
              ) + ' constrained last settlement'
            : 'Bottlenecks pending first settlement') +
        '</p>' +
        '<p class="muted">Assigned work is planned; items/day is last settled output. Actual work is measured by sector and model, not individual line. Family targets are shared, not additive.</p>' +
        (state.lines.length
            ? SECTORS.map((sector) => {
                  const lines = state.lines.filter((l) => state.models[l.model]?.sector === sector);
                  if (!lines.length) return '';
                  const assigned = lines.reduce((sum, l) => sum + (l.paused ? 0 : l.capacity), 0);
                  return (
                      '<section class="strategic-sector-group"><header class="strategic-group-header"><h3>' +
                      industryIcon(sector) +
                      ' ' +
                      humanize(sector) +
                      '</h3>' +
                      stat('Assigned (unpaused)', num(assigned) + ' work/day') +
                      stat('Effective', num(state.effective[sector]) + ' work/day') +
                      stat(
                          'Used last day · all sector work',
                          settled ? num(state.used[sector]) + ' work/day' : unsettled,
                      ) +
                      '</header>' +
                      lines.map(lineRow).join('') +
                      '</section>'
                  );
              }).join('') +
              state.lines
                  .filter((l) => !state.models[l.model])
                  .map(lineRow)
                  .join('')
            : '<p class="muted">No production lines. Queue a line below.</p>') +
        disclosure('Queue production line and management', settings, 'production-policy')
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
    const settled = (nation.industry?.lastDay ?? -1) >= 0;
    const proposal = industryProposals.get(w);
    const planning =
        productionPriorities(nation) +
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
        '</div>';
    return (
        section('National equipment needs') +
        '<p class="muted">Replacement, training, stock and constrained ' +
        d.horizon +
        '-day output share the production planner’s demand calculation.' +
        (!settled
            ? ' Forecasts use current plans and available inputs; no daily settlement yet.'
            : '') +
        '</p>' +
        '<div class="strategic-overview">' +
        stat(
            'Families short now',
            String(Object.values(d.immediate).filter((v) => v > 0).length),
            Object.values(d.immediate).some((v) => v > 0),
        ) +
        stat(
            'Families short in ' + d.horizon + ' days',
            String(Object.values(d.deficits).filter((v) => v > 0).length),
            Object.values(d.deficits).some((v) => v > 0),
        ) +
        '</div><div class="needs-list">' +
        Object.keys(d.deficits)
            .sort(
                (a, b) =>
                    Number((d.immediate[b] ?? 0) > 0) - Number((d.immediate[a] ?? 0) > 0) ||
                    Number((d.deficits[b] ?? 0) > 0) - Number((d.deficits[a] ?? 0) > 0) ||
                    a.localeCompare(b),
            )
            .map((family) => {
                const deficit = d.deficits[family] ?? 0;
                return (
                    '<details class="industry-card strategic-need-row' +
                    ((d.immediate[family] ?? 0) > 0
                        ? ' industry-risk-row'
                        : deficit > 0
                          ? ' industry-bottleneck-row'
                          : '') +
                    '"><summary class="strategic-need-grid"><b class="illustrated-heading">' +
                    equipmentIcon(family) +
                    ' ' +
                    esc(humanize(family)) +
                    '</b>' +
                    '<div class="industry-need-stock">' +
                    stat('Warehouse stock', num(d.stock[family] ?? 0)) +
                    '<small>Committed: ' +
                    esc(num(d.committed[family] ?? 0)) +
                    '</small></div>' +
                    '<div class="industry-need-shortage">' +
                    stat(
                        'Immediate deficit',
                        num(d.immediate[family] ?? 0),
                        (d.immediate[family] ?? 0) > 0,
                    ) +
                    '</div>' +
                    '<div class="industry-need-forecast">' +
                    stat('Output in ' + d.horizon + ' days', num(d.forecast[family] ?? 0)) +
                    '<small>Target: ' +
                    esc(num(d.targets[family] ?? 0)) +
                    '</small></div>' +
                    '<div class="industry-need-balance">' +
                    stat(
                        deficit > 0
                            ? 'Projected deficit'
                            : deficit < 0
                              ? 'Projected surplus'
                              : 'Projected balance',
                        num(Math.abs(deficit)),
                        deficit > 0,
                    ) +
                    '</div>' +
                    '</summary><div class="industry-disclosure-body">' +
                    row('Replacement needs', num(d.replacements[family] ?? 0)) +
                    row('Training needs remaining', num(d.training[family] ?? 0)) +
                    row('Reserved for formations', num(d.committed[family] ?? 0)) +
                    row('Warehouse stock', num(d.stock[family] ?? 0)) +
                    row('Immediate deficit', num(d.immediate[family] ?? 0)) +
                    row('Target incl. reserve', num(d.targets[family] ?? 0)) +
                    row('Forecast in ' + d.horizon + ' days', num(d.forecast[family] ?? 0)) +
                    row(
                        deficit > 0
                            ? 'Projected deficit'
                            : deficit < 0
                              ? 'Projected surplus'
                              : 'Projected balance',
                        num(Math.abs(deficit)),
                    ) +
                    '</div></details>'
                );
            })
            .join('') +
        '</div>' +
        (proposal
            ? '<details open class="industry-disclosure needs-policy"><summary>Production planning and management</summary><div class="industry-disclosure-body">' +
              planning +
              '</div></details>'
            : disclosure('Production planning and management', planning, 'needs-policy')) +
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
        case 'industryPriority': {
            const priority = PRODUCTION_PRIORITIES.find((p) => p === val);
            if (!priority) return 'Invalid production priority.';
            state.productionPriority = priority;
            industryProposals.delete(w);
            return 'National production priority updated.';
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
    const settled = s.lastDay >= 0;
    const projects = s.projects
        .map((p) => {
            const title =
                p.kind === 'science'
                    ? p.discipline
                    : p.kind === 'technology'
                      ? (researchCatalog().find((t) => t.id === p.technology)?.name ?? p.technology)
                      : p.model.name;
            const constrained = settled && !p.paused && p.priority > 0 && !!p.bottleneck;
            const phaseWork = phaseRequirements(p).work;
            return `<article class="industry-card strategic-research-row ${constrained ? 'industry-bottleneck-row' : ''}" data-research-id="${p.id}"><div class="strategic-research-overview"><div class="research-project-identity"><b class="illustrated-heading">${p.kind === 'design' ? equipmentIcon(p.model.family) : researchIcon(projectDomain(p))} ${esc(title)}</b><small class="research-project-priority">Priority ${esc(num(p.priority))} / 10</small></div>${stat('Phase', humanize(p.phase))}${stat('Status', p.paused ? 'Paused' : p.priority === 0 ? 'Priority zero' : !settled ? 'Queued' : p.bottleneck ? 'Last: ' + humanize(p.bottleneck) : p.lastWork > 0 ? 'Worked last day' : 'No recent work', constrained)}${stat('Work/day · last', settled ? num(p.lastWork) : unsettled)}</div>
      ${row('Work last day (public / private)', s.lastDay < 0 ? unsettled : num(p.publicWork) + ' / ' + num(p.privateWork))}
      <div class="research-phase-progress"><progress class="research-progress" aria-label="${esc(title)} phase progress" value="${p.progress}" max="${phaseWork}"></progress>${row('Progress / phase work', num(p.progress) + ' / ' + num(phaseWork))}</div>
      ${row('Estimated phase days', !settled ? unsettled : p.paused || p.priority === 0 ? 'Paused' : p.lastWork > 0 ? num(Math.max(0, Math.ceil((phaseWork - p.progress) / p.lastWork))) + ' days at last rate' : 'No recent work')}
      <details class="research-settings"><summary>Advanced project settings</summary>
      ${field('Priority (0–10)', quantity('research-priority-' + p.id, p.priority, 0, 0.1, 10))}
      ${btn('Apply research settings', 'researchSystemConfigure', p.id)}</details>
      ${btn(p.paused ? 'Resume' : 'Pause', 'researchSystemPause', p.id)}
      ${btn('Cancel research project', 'researchSystemCancel', p.id)}
    </article>`;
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
        settlementNotice(settled) +
        '<div class="strategic-overview research-investment-overview">' +
        stat('Capacity · work/day', settled ? num(s.capacity) : unsettled) +
        stat('Allocated work · last day', settled ? num(s.publicWork + s.privateWork) : unsettled) +
        stat(
            'Budget / spent · last day',
            settled ? num(s.budget) + ' / ' + num(s.spent) + ' funds' : unsettled,
        ) +
        stat(
            'Active projects',
            String(s.projects.filter((p) => !p.paused && p.priority > 0).length),
        ) +
        stat(
            'Constrained projects',
            settled
                ? String(
                      s.projects.filter((p) => p.bottleneck && !p.paused && p.priority > 0).length,
                  )
                : unsettled,
            settled && s.projects.some((p) => p.bottleneck && !p.paused && p.priority > 0),
        ) +
        '</div>';
    if (view === 'researchProjects')
        return (
            summary +
            section('Active research projects') +
            '<div class="strategic-research-list">' +
            (projects || '<p class="muted">No active science or industrial projects.</p>') +
            '</div>'
        );
    if (view === 'researchPolicy')
        return (
            summary +
            '<section class="research-strategy-overview"><h3>National research strategy</h3><div class="strategic-overview">' +
            stat('Investment', humanize(s.investment)) +
            stat('Public / private share', s.publicShare + '% / ' + (100 - s.publicShare) + '%') +
            stat('Planning', s.automation ? 'Automatic' : 'Manual') +
            stat('Adoption', humanize(s.adoption)) +
            '</div>' +
            '<div class="research-priority-overview row-actions">' +
            RESEARCH_DOMAINS.map(
                (d) =>
                    '<span class="research-priority-token illustrated-heading priority-' +
                    s.priorities[d] +
                    '">' +
                    researchIcon(d) +
                    stat(humanize(d), humanize(s.priorities[d])) +
                    '</span>',
            ).join('') +
            '</div></section>' +
            '<details class="industry-card research-policy industry-disclosure"><summary>National research strategy and ownership policy</summary><div class="industry-disclosure-body"><p class="muted">One shared scientific programme. Public and private institutions can contribute to every research phase; changing the split preserves progress.</p>' +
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
            row(
                'Budget / spent last day',
                s.lastDay < 0 ? unsettled : num(s.budget) + ' / ' + num(s.spent),
            ) +
            row(
                'Work last day (public / private)',
                s.lastDay < 0 ? unsettled : num(s.publicWork) + ' / ' + num(s.privateWork),
            ) +
            '</div></details>' +
            '<details class="industry-disclosure"><summary>Research domain priorities</summary><div class="industry-disclosure-body">' +
            '<div class="card-grid research-domain-priorities">' +
            RESEARCH_DOMAINS.map(
                (d) =>
                    '<div class="industry-card"><b class="illustrated-heading">' +
                    researchIcon(d) +
                    ' ' +
                    esc(humanize(d)) +
                    '</b><small>Current priority: ' +
                    esc(humanize(s.priorities[d])) +
                    '</small>' +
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
            '</div></div></details>' +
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
            section('Active research projects') +
            '<div class="strategic-research-list">' +
            (projects || '<p class="muted">No active science or industrial projects.</p>') +
            '</div>' +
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
                `<div class="industry-card research-design-contract">${field('Base model', '<select id="research-design-model">' + models.map((m) => opt(m.id, m.name, m.id === comparedModel)).join('') + '</select>')}
      <p class="muted">Design improvements are bounded 0–1. Higher demands increase work and production cost. Substitutions require relevant research. Preview before commissioning to inspect work and performance.</p>
      <div class="research-design-fields">${designStats.map((stat) => field(stat + ' (0–1)', quantity('research-design-' + stat, stat === 'firepower' ? 0.25 : 0, 0, 0.05, 1))).join('')}
      ${field('Substitution', '<select id="research-design-substitution">' + substitutions.map((v) => opt(v, humanize(v))).join('') + '</select>')}</div>
      <div class="row-actions">${btn('Preview design', 'researchSystemPreview', '', !models.length)}
      ${btn('Commission design', 'researchSystemCommission', '', !models.length)}</div>
      <p id="research-design-preview" aria-live="polite"></p>
    </div>` +
                section('Design offers') +
                (s.offers
                    .map(
                        (o) =>
                            `<div class="industry-card research-design-offer"><b class="illustrated-heading">${equipmentIcon(o.model.family)} ${esc(o.model.name)}</b>${row('Status', o.status)}${row('Adoption fee', num(o.fee) + ' funds')}${row('Work per item', num(o.model.work))}${btn('Adopt offer', 'researchSystemAdopt', o.model.id, o.status !== 'pending')}${btn('Decline offer', 'researchSystemDecline', o.model.id, o.status !== 'pending')}</div>`,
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
    return (
        '<section class="strategic-technology-graph">' +
        technologyGraph(nation, available, selectedTech) +
        '</section>' +
        summary
    );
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
        '<section id="model-comparison" class="industry-card research-model-comparison"><h3>Compare equipment models</h3><div class="two-fields">' +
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
