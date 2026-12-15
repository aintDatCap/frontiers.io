import { queueIndustryProject, cancelIndustryProject } from '../economy/industrial-projects';
import { industrialProjectWork } from '../economy/industrial-projects';
import { industryWorkflowView, productionLineComparator } from './industry-workflows';
import {
    availableEstablishments,
    lineEstablishments,
    controlledEstablishments,
    freeEstablishmentsAt,
} from '../economy/industry-establishments';
import { formatQuantity, formatInput, formatCompact } from './ui-format';
import { equipmentIcon, resourceIcon, industryIcon, researchIcon } from '../ui-assets';
import { technologyGraph } from './ui-research-graph';
import {
    previewImports,
    applyTradeProposal,
    setTradePolicy,
    type TradeProposal,
} from '../politics/strategy';
import {
    industrialDemand,
    planIndustry,
    applyIndustryPlan,
    type IndustryPlan,
} from '../economy/industrial-ai';
import {
    researchState,
    researchEstimateDays,
    researchFundingPreview,
    researchCatalog,
    setResearchPolicy,
    queueResearchGoal,
    researchGoalPath,
    researchPartnerAllowed,
    pauseResearchGoal,
    cancelResearchGoal,
    reorderResearchGoal,
    licenseResearchModel,
    procureResearchEquipment,
} from '../economy/research-system';
import {
    MATERIALS,
    SECTORS,
    RESERVE_POLICIES,
    INDUSTRIAL_MANAGEMENT,
    type IndustryProject,
    type ProductionLine,
    type Input,
} from '../economy/industry-types';
import type { Nation, Province, World } from '../types';
import { resourceOutlook, reserveDays, RESERVE_DAYS } from '../economy/industrial-core';
import {
    queueLine,
    updateLine,
    transferLineEstablishments,
    cancelLine,
    switchLine,
    queueRecycle,
    cancelEquipmentOrder,
} from '../economy/equipment';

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
const disclosure = (label: string, content: string, cls = '', open = false) =>
    '<details' +
    (open ? ' open' : '') +
    ' class="industry-disclosure ' +
    cls +
    '"><summary>' +
    esc(label) +
    '</summary><div class="industry-disclosure-body">' +
    content +
    '</div></details>';
const signed = (amount: number) => (amount > 0 ? '+' : '') + num(amount);

const unavailable =
    '<p class="muted">Industrial accounts are not initialized for this campaign.</p>';

const beforeSettlement = 'Not available before first settlement';
const displayInput = (key: Input) =>
    key === 'metal' ? 'Ferrous metals' : key === 'rares' ? 'Strategic alloys' : key;
type IndustrialDemand = ReturnType<typeof industrialDemand>;

export function economicAlerts(nation: Nation): string {
    const s = nation.industry;
    if (!s) return '';
    const items: [string, string][] = [];
    if (s.lastDay >= 0) {
        for (const key of inputs) {
            const f = s.flows[key];
            const missing = Math.max(0, f.demand - f.used);
            const days = reserveDays(nation, key);
            if (f.demand > 0 && missing / f.demand >= 0.1)
                items.push([
                    displayInput(key) + ': ' + num(missing) + ' units/day unmet',
                    'resources',
                ]);
            else if (days !== null && days <= 7 && f.used > 0)
                items.push([
                    displayInput(key) + ': ' + num(days) + ' days of stock left',
                    'resources',
                ]);
        }
        if (s.civilianDemand > 0 && s.civilianFulfilled < s.civilianDemand * 0.9)
            items.push(['Civilian essentials below 90% of demand', 'industry']);
        const blocked = s.lines.filter((l) => !l.paused && lineConstraint(l.bottleneck)).length;
        if (blocked) items.push([blocked + ' constrained production lines', 'production']);
    }
    const alerts = (entries: [string, string][]) =>
        entries.map(([label, tab]) => btn(label + ' →', 'tab', tab)).join('');
    return (
        '<section class="industry-card economy-alerts" aria-label="Economic alerts"><h3>Economic alerts</h3>' +
        (s.lastDay < 0
            ? '<p class="muted">Awaiting first daily settlement; resource and output risks are not yet measured.</p>'
            : !items.length
              ? '<p class="muted">No severe economic alerts at last settlement.</p>'
              : '') +
        alerts(items.slice(0, 2)) +
        (items.length > 2
            ? '<details' +
              (industryWorkflowView().alertsOpen ? ' open' : '') +
              '><summary>' +
              (items.length - 2) +
              ' more alerts</summary>' +
              alerts(items.slice(2)) +
              '</details>'
            : '') +
        '</section>'
    );
}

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
        economicAlerts(nation) +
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
    ${SECTORS.map((s) => row(s + ' installed', num(site.installed[s]) + ' establishments')).join('')}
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
        '<div class="industry-card"><h3>Civilian commitments</h3>' +
        row('Establishments committed to essentials', String(state.civilianCommitted)) +
        row('Remaining general civilian work', num(state.freeWork.civilian)) +
        '<p class="muted">Essentials are reserved first; military supplies and investment compete for remaining work.</p></div>' +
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
            const installed = controlledEstablishments(w, nation.tag, sector);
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
                    row(p.name, num(total) + ' establishments') +
                    btn('Locate site', 'locateProvince', p.id) +
                    '</div>',
            )
            .join('') +
        section('Construction and investment') +
        state.projects
            .map((p) => {
                const province = w.provinces.find((v) => v.id === p.province);
                const controlled =
                    province?.owner === nation.tag && province.controller === nation.tag;
                // The construction recipe charges 0.55 metal per unit of executed work.
                const work = (state.flows.metal.byUse['industrial project ' + p.id] ?? 0) / 0.55;
                const eta = !controlled
                    ? 'Site not controlled'
                    : !settled
                      ? beforeSettlement
                      : work > 0
                        ? num(Math.max(0, p.work - p.progress) / work) + ' days at last rate'
                        : 'No work recorded last day';
                return `<div class="industry-card" data-project-id="${p.id}"><b class="illustrated-heading">${industryIcon(p.kind)} ${esc(p.kind)} · ${esc(province?.name ?? p.province)}</b>${row('Progress', num(p.progress) + ' / ' + num(p.work) + ' work')}${row('Amount', num(p.amount))}${btn('Locate site', 'locateProvince', p.province)}${btn('Cancel project', 'industryCancelProject', p.id)}${row('Last completed work', settled ? num(work) + ' work/day' : beforeSettlement)}${row('Completion forecast', eta)}</div>`;
            })
            .join('') +
        (!state.projects.length ? '<p class="muted">No industrial projects.</p>' : '') +
        (site
            ? `<details class="industry-card industry-disclosure"><summary>Invest in ${esc(site.name)}</summary><div class="industry-disclosure-body">${field('Project', '<select id="industry-project-kind">' + projectKinds.map((k) => opt(k)).join('') + '</select>')}${field('Destination sector (expand / retool)', '<select id="industry-project-sector">' + SECTORS.map((s) => opt(s)).join('') + '</select>')}${field('Origin sector (retool only)', '<select id="industry-project-origin">' + SECTORS.map((s) => opt(s, s + ' (' + freeEstablishmentsAt(nation, site, s) + ' uncommitted)')).join('') + '</select>')}${field('Material (extraction only)', '<select id="industry-project-material">' + MATERIALS.map((m) => opt(m, names[m])).join('') + '</select>')}${field('Amount (establishments for expansion / conversion)', quantity('industry-project-amount', 1, 0.01, 0.01, 100))}<p class="muted industry-project-preview" role="status"></p>${btn('Queue investment', 'industryQueueProject', site.id)}</div></details>`
            : '<p class="muted">Select an owned and controlled land province to invest.</p>')
    );
}

function productionForecast(
    nation: Nation,
    line: ProductionLine,
    demand: IndustrialDemand,
    open: boolean,
): string {
    const state = nation.industry!;
    const m = state.models[line.model];
    const settled = state.lastDay >= 0;
    const needed = Math.max(0, (demand.targets[m.family] ?? 0) - (demand.stock[m.family] ?? 0));
    const active =
        !line.paused &&
        lineEstablishments(line) > 0 &&
        line.retool <= 0 &&
        Object.entries(m.requires ?? {}).every(([id, level]) => (nation.tech[id] ?? 0) >= level) &&
        (m.sector !== 'shipbuilding' || Object.values(state.docks).some((d) => d.effective > 0));
    const requested = active ? (state.lineWork[line.id]?.effective ?? 0) : 0;
    const actualWork = state.lineWork[line.id]?.used ?? 0;
    const forecast = !settled ? null : active ? (actualWork * line.efficiency) / m.work : 0;
    const forecastUnavailable = settled ? 'No individual work rate available' : beforeSettlement;
    return (
        '<details class="industry-forecast"' +
        (open ? ' open' : '') +
        '><summary>Demand, actual rate and forecast</summary>' +
        row('Last settled output', settled ? num(line.output) + ' items/day' : beforeSettlement) +
        row(
            'Forecast output at last rate',
            forecast === null ? forecastUnavailable : num(forecast) + ' items/day',
        ) +
        row(
            'Next day estimated completions',
            forecast === null
                ? forecastUnavailable
                : num(active ? Math.floor(forecast + line.carry + 1e-9) : 0) + ' items',
        ) +
        row('Last executed work', settled ? num(actualWork) + ' work/day' : beforeSettlement) +
        row(
            'National family shortage',
            Number.isFinite(needed) ? num(needed) + ' items' : 'Continuous',
        ) +
        row(
            'Shortage coverage estimate',
            needed === 0
                ? 'No current shortage'
                : forecast === null
                  ? forecastUnavailable
                  : Number.isFinite(needed) && forecast > 0
                    ? num(needed / forecast) + ' days (no new demand)'
                    : 'No finite estimate',
        ) +
        row(
            'Formation and recruitment shortage after stock',
            num(
                Math.max(
                    0,
                    (demand.replacements[m.family] ?? 0) +
                        (demand.training[m.family] ?? 0) -
                        (demand.stock[m.family] ?? 0),
                ),
            ) +
                ' ' +
                m.family +
                ' items',
        ) +
        row('Requested capacity', num(requested) + ' work/day') +
        inputs
            .map((key) => {
                const rate = m.recipe[key] ?? 0;
                return rate <= 0
                    ? ''
                    : row(displayInput(key) + ' requested', num(requested * rate) + ' units/day') +
                          row(
                              displayInput(key) + ' used (all lines of model)',
                              settled
                                  ? num(state.flows[key].byUse['Equipment ' + m.id] ?? 0) +
                                        ' units/day'
                                  : beforeSettlement,
                          );
            })
            .join('') +
        '<p class="muted">Executed work is recorded per line. Model-use rows aggregate all lines of that model and are not additive. Carry and shortages can change the next settlement.</p></details>'
    );
}

export function productionPanel(
    nation: Nation,
    world: World,
    composition: { navigation?: string; stockpile?: boolean } = {},
): string {
    const state = nation.industry;
    const navigation = composition.navigation ?? '';
    const stockpile = (demand?: IndustrialDemand) =>
        composition.stockpile
            ? '<details id="production-stockpile"><summary>Stockpile and maintenance</summary>' +
              equipmentLedger(world, nation, demand) +
              '</details>'
            : '';
    if (!state) return navigation + unavailable + stockpile();
    const demand = industrialDemand(
        nation,
        world.units.filter((u) => u.tag === nation.tag),
        false,
    );
    const view = industryWorkflowView();
    const models = Object.values(state.models)
        .filter(
            (m) =>
                (m.sector !== 'shipbuilding' || m.family === 'convoy') &&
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
    const free = (sector: (typeof SECTORS)[number]) =>
        availableEstablishments(world, nation, sector);
    const settled = state.lastDay >= 0;
    const groups = SECTORS.map((sector) => ({
        sector,
        lines: state.lines.filter((l) => state.models[l.model]?.sector === sector),
        installed: controlledEstablishments(world, nation.tag, sector),
    }))
        .filter(({ lines, installed }) => lines.length || installed)
        .sort((a, b) => Number(!!b.lines.length) - Number(!!a.lines.length));
    const total = groups.reduce((sum, group) => sum + group.lines.length, 0);
    const shown = groups.reduce(
        (sum, group) =>
            sum +
            (!view.sectorFilter || group.sector === view.sectorFilter ? group.lines.length : 0),
        0,
    );
    const order = productionLineComparator(state, view.sort, settled);
    const createFree = models[0] ? free(models[0].sector) : 0;
    const settings =
        '<div class="industry-card production-create">' +
        field('Equipment model', '<select id="industry-line-model">' + options() + '</select>') +
        field('Establishments', quantity('industry-line-capacity', 1, 1, 1, createFree)) +
        btn('Queue production line', 'industryQueueLine', '', createFree < 1) +
        '<p class="muted production-create-availability">' +
        createFree +
        ' uncommitted establishments in this specialization</p></div>';
    return (
        (total
            ? '<button type="button" class="production-jump">Jump to production lines</button>'
            : '') +
        navigation +
        section('Equipment production lines') +
        '<p class="muted">Each assigned establishment is exclusive. Paused lines retain their assignments; unlock a line to delegate it.</p>' +
        '<div class="industry-card production-toolbar"><div class="two-fields">' +
        field(
            'Filter sector',
            '<select id="industry-line-filter">' +
                opt('', 'All sectors', !view.sectorFilter) +
                SECTORS.map((sector) =>
                    opt(sector, humanize(sector), view.sectorFilter === sector),
                ).join('') +
                '</select>',
        ) +
        field(
            'Sort within sector',
            '<select id="industry-line-sort">' +
                opt('id', 'Creation order', view.sort === 'id') +
                opt('output', 'Last settled output/day', view.sort === 'output') +
                opt('model', 'Model', view.sort === 'model') +
                '</select>',
        ) +
        '</div><p class="muted" role="status">' +
        shown +
        ' of ' +
        total +
        ' production lines</p><p class="muted">' +
        (settled
            ? 'Actual: last daily settlement. Forecast: conditional on current orders and the last measured rate.'
            : 'No daily settlement yet. Assigned work and requests are plans, not actual output.') +
        '</p></div><div class="industry-lines production-sector-groups" style="grid-template-columns: minmax(0, 1fr);">' +
        groups
            .map(({ sector, lines, installed }) => {
                const hidden = !!view.sectorFilter && sector !== view.sectorFilter;
                return (
                    '<section class="strategic-sector-group' +
                    (!lines.length ? ' empty-sector' : '') +
                    '" data-sector="' +
                    sector +
                    '"' +
                    (hidden ? ' hidden' : '') +
                    '><header class="strategic-group-header"><h3>' +
                    industryIcon(sector) +
                    ' ' +
                    humanize(sector) +
                    '</h3>' +
                    stat('Installed', String(installed)) +
                    stat('Uncommitted', String(free(sector))) +
                    stat(
                        'Assigned to lines',
                        String(lines.reduce((sum, l) => sum + lineEstablishments(l), 0)),
                    ) +
                    stat('Effective work/day', settled ? num(state.effective[sector]) : unsettled) +
                    '</header>' +
                    [...lines]
                        .sort(order)
                        .map((l) => {
                            const m = state.models[l.model],
                                count = lineEstablishments(l),
                                available = free(sector),
                                work = state.lineWork[l.id];
                            const status =
                                l.retool > 0
                                    ? l.paused
                                        ? 'Paused · Retooling pending'
                                        : 'Retooling'
                                    : l.paused
                                      ? 'Paused'
                                      : !count
                                        ? 'No establishments assigned'
                                        : settled
                                          ? l.bottleneck || 'Operating'
                                          : 'Awaiting first input settlement';
                            const sources = lines.filter(
                                (x) => x.id !== l.id && lineEstablishments(x) > 0,
                            );
                            const transfer = sources.length
                                ? field(
                                      'Transfer from line',
                                      '<select id="transfer-source-' +
                                          l.id +
                                          '">' +
                                          sources
                                              .map((x) =>
                                                  opt(
                                                      String(x.id),
                                                      state.models[x.model].name +
                                                          ' (' +
                                                          lineEstablishments(x) +
                                                          ' assigned)',
                                                  ),
                                              )
                                              .join('') +
                                          '</select>',
                                  ) +
                                  field(
                                      'Transfer establishments',
                                      quantity('transfer-count-' + l.id, 1, 1, 1),
                                  ) +
                                  btn('Transfer assignments', 'industryTransferLine', l.id)
                                : '';
                            const constrained =
                                settled && !l.paused && lineConstraint(l.bottleneck);
                            return (
                                '<article class="industry-card strategic-production-row ' +
                                (constrained ? 'industry-bottleneck-row' : '') +
                                '" data-line-id="' +
                                l.id +
                                '" data-sector="' +
                                sector +
                                '" data-output="' +
                                (settled ? String(l.output) : '') +
                                '"' +
                                (hidden ? ' hidden' : '') +
                                '><div class="strategic-line-overview"><div class="strategic-line-identity"><b class="illustrated-heading">' +
                                equipmentIcon(m.family) +
                                ' ' +
                                esc(m.name) +
                                '</b><small>' +
                                settledText(status) +
                                ' · ' +
                                (l.locked ? 'Manual' : 'Delegated') +
                                '</small><small class="strategic-line-demand">' +
                                esc(
                                    num(demand.stock[m.family] ?? 0) +
                                        ' family stock · ' +
                                        num(demand.immediate[m.family] ?? 0) +
                                        ' immediate shortage',
                                ) +
                                '</small></div>' +
                                '<div class="strategic-line-capacity">' +
                                stat('Establishments', String(count)) +
                                '<div class="strategic-line-actions">' +
                                btn('−5', 'industryCapacityDown5', l.id, !count) +
                                btn(
                                    '−1',
                                    'industryCapacityDown',
                                    l.id,
                                    !count,
                                    '',
                                    'Shift-click: remove up to five',
                                ) +
                                btn(
                                    '+1',
                                    'industryCapacityUp',
                                    l.id,
                                    !available,
                                    '',
                                    'Shift-click: assign up to five',
                                ) +
                                btn('+5', 'industryCapacityUp5', l.id, !available) +
                                btn('All free', 'industryCapacityAll', l.id, !available) +
                                '</div></div>' +
                                stat('Items/day · last', settled ? num(l.output) : unsettled) +
                                stat(
                                    'Estimated/day',
                                    settled
                                        ? num(((work?.used ?? 0) * l.efficiency) / m.work)
                                        : l.paused || !count || l.retool > 0
                                          ? '0 · inactive'
                                          : num((count * l.efficiency) / m.work) + ' · nominal',
                                ) +
                                stat('Efficiency', num(l.efficiency * 100) + '%') +
                                btn(l.paused ? 'Resume' : 'Pause', 'industryPauseLine', l.id) +
                                btn(l.locked ? 'Delegate' : 'Lock', 'industryLockLine', l.id) +
                                '</div>' +
                                '<details class="industry-disclosure production-line-settings"' +
                                (view.openLineSettings.has(l.id) ? ' open' : '') +
                                '><summary>Details and line settings</summary><div class="industry-disclosure-body">' +
                                row(
                                    'Last executed work',
                                    settled ? num(work?.used ?? 0) : unsettled,
                                ) +
                                row('Produced', num(l.produced)) +
                                row('Retool remaining', num(l.retool)) +
                                row('Experience', num(l.experience * 100) + '%') +
                                field(
                                    'Establishments',
                                    quantity(
                                        'line-capacity-' + l.id,
                                        count,
                                        0,
                                        1,
                                        count + available,
                                    ),
                                ) +
                                field(
                                    'Adjust assignment (0–' + (count + available) + ')',
                                    '<input type="range" data-allocation-input="line-capacity-' +
                                        l.id +
                                        '" min="0" max="' +
                                        (count + available) +
                                        '" step="1" value="' +
                                        count +
                                        '">',
                                ) +
                                btn('Apply assignment', 'industryUpdateLine', l.id) +
                                transfer +
                                field(
                                    'Switch model',
                                    '<select id="line-switch-' +
                                        l.id +
                                        '">' +
                                        options(l.model, sector) +
                                        '</select>',
                                ) +
                                btn('Switch model', 'industrySwitchLine', l.id) +
                                btn('Cancel line', 'industryCancelLine', l.id) +
                                '<p class="muted">Additional establishments dilute efficiency; model changes require retooling. Cancelling scraps unfinished work.</p></div></details>' +
                                productionForecast(
                                    nation,
                                    l,
                                    demand,
                                    view.openForecasts.has(l.id),
                                ) +
                                '</article>'
                            );
                        })
                        .join('') +
                    '</section>'
                );
            })
            .join('') +
        '</div>' +
        disclosure(
            'Queue production line',
            settings,
            'production-policy',
            view.productionPolicyOpen,
        ) +
        needsPanel(world, nation, demand) +
        stockpile(demand)
    );
}
const industryProposals = new WeakMap<World, IndustryPlan>();
function needsPanel(w: World, nation: Nation, d: IndustrialDemand): string {
    const management = nation.industry?.management;
    const settled = (nation.industry?.lastDay ?? -1) >= 0;
    const proposal = industryProposals.get(w);
    const planning =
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
                                    String(a.capacity) + ' establishments',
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

export function equipmentLedger(w: World, nation: Nation, demand?: IndustrialDemand): string {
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
    demand ??= industrialDemand(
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
            const request = {
                province: province.id,
                kind,
                amount,
                ...(kind === 'expand' || kind === 'retool' ? { sector } : {}),
                ...(kind === 'retool' ? { from } : {}),
                ...(kind === 'extract' ? { material } : {}),
            };
            if ((kind === 'expand' || kind === 'retool') && !Number.isSafeInteger(amount))
                return 'Enter a whole number of establishments.';
            if (kind === 'retool') {
                if (
                    !from ||
                    !sector ||
                    from === sector ||
                    from === 'shipbuilding' ||
                    sector === 'shipbuilding'
                )
                    return 'Choose distinct general specializations.';
                const free = freeEstablishmentsAt(w.nations[tag], province, from);
                if (free < amount)
                    return (
                        'Only ' +
                        free +
                        ' uncommitted establishments at this site. Release existing allocations first.'
                    );
                const work = industrialProjectWork(request);
                const lines = state.lines
                    .filter((l) => state.models[l.model]?.sector === sector)
                    .map((l) => state.models[l.model].name);
                if (
                    !confirm(
                        'Convert ' +
                            amount +
                            ' ' +
                            from +
                            ' establishments to ' +
                            sector +
                            '? Available source: ' +
                            free +
                            '. They will be unavailable throughout conversion. Required work: ' +
                            num(work) +
                            ' (at least ' +
                            Math.ceil(work / (amount * 1.44)) +
                            ' days; actual time depends on the reserved site and materials). Destination lines: ' +
                            (lines.join(', ') || 'none yet') +
                            '.',
                    )
                )
                    return 'No change.';
            }
            return result(queueIndustryProject(w, tag, request));
        }
        case 'industryCancelProject':
            return confirm('Cancel this industrial project?')
                ? result(cancelIndustryProject(w, tag, id))
                : 'No change.';
        case 'industryQueueLine':
            return result(
                queueLine(w, tag, value('industry-line-model'), number('industry-line-capacity')),
            );
        case 'industryTransferLine': {
            if (!line) return 'Line unavailable.';
            const source = state.lines.find((x) => x.id === number('transfer-source-' + id));
            const count = number('transfer-count-' + id);
            if (
                !source ||
                !Number.isSafeInteger(count) ||
                count <= 0 ||
                count > lineEstablishments(source)
            )
                return 'Invalid source or amount.';
            if (
                !confirm(
                    'Transfer ' +
                        count +
                        ' establishments from ' +
                        state.models[source.model].name +
                        ' to ' +
                        state.models[line.model].name +
                        '? Source output decreases; destination efficiency is diluted.',
                )
            )
                return 'No change.';
            return result(transferLineEstablishments(w, tag, source.id, id, count));
        }
        case 'industryUpdateLine':
            return result(updateLine(w, tag, id, { capacity: number('line-capacity-' + id) }));
        case 'industryCapacityUp':
        case 'industryCapacityDown':
        case 'industryCapacityUp5':
        case 'industryCapacityDown5':
        case 'industryCapacityAll': {
            if (!line) return 'Line unavailable.';
            const count = lineEstablishments(line);
            const free = availableEstablishments(
                w,
                w.nations[tag],
                state.models[line.model].sector,
            );
            const delta =
                key === 'industryCapacityAll'
                    ? free
                    : key === 'industryCapacityUp5'
                      ? Math.min(5, free)
                      : key === 'industryCapacityDown5'
                        ? -5
                        : key === 'industryCapacityUp'
                          ? 1
                          : -1;
            return result(updateLine(w, tag, id, { capacity: Math.max(0, count + delta) }));
        }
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
    _view: string,
    selectedTech: string,
    comparedModel = '',
): string {
    const s = researchState(nation),
        settled = s.lastDay >= 0,
        catalog = researchCatalog(),
        projected = researchFundingPreview(w, nation);
    const byId = new Map(catalog.map((c) => [c.id, c]));
    const partnerList = Object.values(w.nations).filter(
        (n) => researchPartnerAllowed(w, nation.tag, n.tag) && !!n.industry,
    );
    const partner = partnerList.find((n) => n.tag === researchPartner) ?? partnerList[0];
    const models = Object.values(partner?.industry?.models ?? {});
    const goals = s.goals
        .map((g, index) => {
            const path = researchGoalPath(nation, g.id) ?? [];
            return (
                '<article class="industry-card strategic-research-row" data-research-id="' +
                esc(g.id) +
                '"><b>' +
                esc(byId.get(g.id)?.name ?? nation.industry?.models[g.id]?.name ?? g.id) +
                '</b><p>' +
                (g.paused ? 'Paused' : path.length + ' capabilities remaining') +
                '</p>' +
                path
                    .map((id) => {
                        const c = byId.get(id)!,
                            p = s.programs[id],
                            progress = p?.progress ?? 0,
                            eta = researchEstimateDays(nation, c);
                        return (
                            '<div class="line"><span>' +
                            esc(c.name) +
                            '</span><b>' +
                            num(progress * 100) +
                            '%</b></div><progress class="research-progress" aria-label="' +
                            esc(c.name) +
                            ' progress" value="' +
                            progress +
                            '" max="1"></progress><small>' +
                            esc(p?.bottleneck || (p?.lastWork ? 'Advancing' : 'Queued')) +
                            (eta !== null
                                ? ' · ' + num(eta) + ' days at last work rate (approx.)'
                                : '') +
                            '</small>'
                        );
                    })
                    .join('') +
                '<div class="row-actions">' +
                btn(g.paused ? 'Resume' : 'Pause', 'researchSystemPause', g.id) +
                btn('Move up', 'researchSystemUp', g.id, index === 0) +
                btn('Move down', 'researchSystemDown', g.id, index === s.goals.length - 1) +
                btn('Cancel goal', 'researchSystemCancel', g.id) +
                '</div></article>'
            );
        })
        .join('');
    return (
        section('National research') +
        '<div class="strategic-overview research-investment-overview">' +
        stat(
            'Program slots',
            String(settled ? s.slots : projected.slots) + (settled ? '' : ' projected'),
        ) +
        stat(
            'Research work / funded capacity',
            settled
                ? num(s.work) + ' / ' + num(s.capacity)
                : 'Pending / ' + num(projected.capacity),
        ) +
        stat(
            'Funds spent / budget',
            settled ? num(s.spent) + ' / ' + num(s.budget) : 'Pending / ' + num(projected.budget),
        ) +
        '</div><div class="row-actions">' +
        (['limited', 'standard', 'high'] as const)
            .map((v) => btn(humanize(v), 'researchSystemInvestment', v, s.investment === v))
            .join('') +
        '</div>' +
        section('Research goals') +
        '<details class="industry-card"><summary>Choose equipment capability</summary>' +
        field(
            'Model',
            '<select id="research-model-goal">' +
                Object.values(nation.industry?.models ?? {})
                    .filter((m) =>
                        Object.entries(m.requires ?? {}).some(
                            ([id, level]) => (nation.tech[id] ?? 0) < level,
                        ),
                    )
                    .map((m) => opt(m.id, m.name))
                    .join('') +
                '</select>',
        ) +
        btn('Set model research goal', 'researchSystemModelGoal') +
        '</details>' +
        (goals ||
            '<p class="muted">Choose a capability below. Missing prerequisites are scheduled automatically.</p>') +
        technologyGraph(nation, catalog, selectedTech) +
        '<details class="industry-card"><summary>Equipment comparison and foreign procurement</summary>' +
        modelComparison(nation, comparedModel) +
        (partner
            ? btn(partner.name + ' · Choose partner', 'pickCountry', 'research') +
              field(
                  'Foreign model',
                  '<select id="research-foreign-model">' +
                      models
                          .map((m) =>
                              opt(
                                  m.id,
                                  m.name +
                                      ' · ' +
                                      num(partner.industry?.inventory[m.id] ?? 0) +
                                      ' in stock',
                              ),
                          )
                          .join('') +
                      '</select>',
              ) +
              btn('Purchase license', 'researchSystemLicense', partner.tag, !models.length) +
              field('Quantity', quantity('research-procure-count', 1, 1)) +
              btn('Purchase equipment', 'researchSystemProcure', partner.tag, !models.length)
            : '<p>No eligible partners.</p>') +
        '</details>'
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
let researchPartner = '';
export function setResearchPartner(tag: string) {
    researchPartner = tag;
}

export function handleResearchAction(w: World, key: string, val: string): string | undefined {
    if (!key.startsWith('researchSystem')) return undefined;
    const tag = w.player,
        n = w.nations[tag],
        s = researchState(n);
    const result = (ok: boolean) =>
        ok
            ? 'Research order updated.'
            : 'Research order rejected: check prerequisites, funding, capacity or relations.';
    switch (key) {
        case 'researchSystemInvestment': {
            const investment = (['limited', 'standard', 'high'] as const).find((v) => v === val);
            return result(!!investment && setResearchPolicy(w, tag, { investment }));
        }
        case 'researchSystemModelGoal':
            return result(queueResearchGoal(w, tag, value('research-model-goal')));
        case 'researchSystemGoal':
            return result(queueResearchGoal(w, tag, val));
        case 'researchSystemPause': {
            const g = s.goals.find((g) => g.id === val);
            return result(!!g && pauseResearchGoal(w, tag, val, !g.paused));
        }
        case 'researchSystemUp':
        case 'researchSystemDown':
            return result(
                reorderResearchGoal(
                    w,
                    tag,
                    val,
                    s.goals.findIndex((g) => g.id === val) + (key === 'researchSystemUp' ? -1 : 1),
                ),
            );
        case 'researchSystemCancel':
            return result(cancelResearchGoal(w, tag, val));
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
