import { formatQuantity } from './ui-format';
import { MATERIALS, SECTORS, type Input } from './industry-types';
import type { Nation, World } from './types';
import { reserveDays } from './industrial-core';
import { industrialDemand } from './industrial-ai';
import {
    availableEstablishments,
    freeEstablishmentsAt,
    lineEstablishments,
} from './industry-establishments';
import { industrialProjectWork } from './industrial-projects';
const fmt = (n: number) => formatQuantity(n, 2);
const inputs: Input[] = [...MATERIALS, 'energy', 'fuel', 'supplies', 'money'];
const display = (key: string) =>
    key === 'metal' ? 'Ferrous metals' : key === 'rares' ? 'Strategic alloys' : key;
let sectorFilter = '';
let sort = 'id';
const openForecasts = new Set<number>();
const openLineSettings = new Set<number>();
let productionPolicyOpen = false;
let alertsOpen = false;
const sectorName = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);
const beforeSettlement = 'Not available before first settlement';
export function resetIndustryWorkflows() {
    sectorFilter = '';
    sort = 'id';
    openForecasts.clear();
    openLineSettings.clear();
    productionPolicyOpen = false;
    alertsOpen = false;
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = cls;
    return node;
}
function action(label: string, key: string, value = '') {
    const b = el('button', label);
    b.type = 'button';
    b.dataset.action = key;
    b.dataset.value = value;
    return b;
}
function row(label: string, value: string) {
    const line = el('div', '', 'line');
    line.append(el('span', label), el('b', value));
    return line;
}
function field(label: string, input: HTMLElement) {
    const wrapper = el('label', label, 'field-label');
    wrapper.append(input);
    return wrapper;
}
function select(options: [string, string][], value: string) {
    const node = el('select');
    for (const [id, label] of options) {
        const option = el('option', label);
        option.value = id;
        node.append(option);
    }
    node.value = value;
    return node;
}
function alerts(n: Nation) {
    const card = el('section', '', 'industry-card economy-alerts');
    card.setAttribute('aria-label', 'Economic alerts');
    card.append(el('h3', 'Economic alerts'));
    const s = n.industry;
    if (!s) return card;
    const items: [string, string][] = [];
    if (s.lastDay >= 0) {
        for (const key of inputs) {
            const f = s.flows[key];
            const missing = Math.max(0, f.demand - f.used);
            const days = reserveDays(n, key);
            if (f.demand > 0 && missing / f.demand >= 0.1)
                items.push([display(key) + ': ' + fmt(missing) + ' units/day unmet', 'resources']);
            else if (days !== null && days <= 7 && f.used > 0)
                items.push([display(key) + ': ' + fmt(days) + ' days of stock left', 'resources']);
        }
        if (s.civilianDemand > 0 && s.civilianFulfilled < s.civilianDemand * 0.9)
            items.push(['Civilian essentials below 90% of demand', 'industry']);
        const blocked = s.lines.filter(
            (l) =>
                !l.paused && /shortage|capacity|unavailable|no controlled port/i.test(l.bottleneck),
        ).length;
        if (blocked) items.push([blocked + ' constrained production lines', 'production']);
    } else {
        card.append(
            el(
                'p',
                'Awaiting first daily settlement; resource and output risks are not yet measured.',
                'muted',
            ),
        );
    }
    if (!items.length && s.lastDay >= 0)
        card.append(el('p', 'No severe economic alerts at last settlement.', 'muted'));
    for (const [label, tab] of items.slice(0, 2)) card.append(action(label + ' →', 'tab', tab));
    if (items.length > 2) {
        const summary = el('details');
        summary.open = alertsOpen;
        summary.addEventListener('toggle', () => {
            if (summary.isConnected) alertsOpen = summary.open;
        });
        summary.append(el('summary', items.length - 2 + ' more alerts'));
        for (const [label, tab] of items.slice(2)) summary.append(action(label + ' →', 'tab', tab));
        card.append(summary);
    }
    return card;
}
export function syncIndustryAllocationInputs(panel: HTMLElement, w: World, n: Nation) {
    const model = panel.querySelector<HTMLSelectElement>('#industry-line-model');
    const count = panel.querySelector<HTMLInputElement>('#industry-line-capacity');
    const create = panel.querySelector<HTMLButtonElement>('[data-action=industryQueueLine]');
    const selected = model && n.industry?.models[model.value];
    if (count && create) {
        const free = selected ? availableEstablishments(w, n, selected.sector) : 0;
        count.max = String(free);
        create.disabled =
            !Number.isSafeInteger(count.valueAsNumber) ||
            count.valueAsNumber < 1 ||
            count.valueAsNumber > free;
        const hint = panel.querySelector<HTMLElement>('.production-create-availability');
        if (hint) hint.textContent = free + ' uncommitted establishments in this specialization';
    }
    const project = panel.querySelector<HTMLButtonElement>('[data-action=industryQueueProject]');
    const preview = panel.querySelector<HTMLElement>('.industry-project-preview');
    const value = (id: string) =>
        panel.querySelector<HTMLSelectElement>('#industry-project-' + id)?.value;
    const amount = panel.querySelector<HTMLInputElement>('#industry-project-amount');
    if (project && preview && amount) {
        const kind = value('kind');
        const sector = SECTORS.find((s) => s === value('sector'));
        const from = SECTORS.find((s) => s === value('origin'));
        const site = w.provinces.find((p) => p.id === Number(project.dataset.value));
        const integer = kind === 'expand' || kind === 'retool';
        const free = kind === 'retool' && from && site ? freeEstablishmentsAt(n, site, from) : 100;
        amount.min = integer ? '1' : '0.01';
        amount.step = integer ? '1' : '0.01';
        amount.max = String(Math.min(100, free));
        const q = amount.valueAsNumber;
        const valid =
            !!site &&
            site.owner === n.tag &&
            site.controller === n.tag &&
            Number.isFinite(q) &&
            q > 0 &&
            q <= Math.min(100, free) &&
            (!integer || (Number.isSafeInteger(q) && !!sector)) &&
            (kind !== 'retool' ||
                (!!from &&
                    from !== sector &&
                    from !== 'shipbuilding' &&
                    sector !== 'shipbuilding')) &&
            (kind !== 'expand' || sector !== 'shipbuilding' || site.port > 0);
        project.disabled = !valid;
        if (kind === 'retool' && valid && from && sector && site) {
            const work = industrialProjectWork({
                kind,
                province: site.id,
                amount: q,
                from,
                sector,
            });
            const lines = n.industry!.lines.filter(
                (l) => n.industry!.models[l.model]?.sector === sector,
            );
            preview.textContent =
                q +
                ' of ' +
                free +
                ' free establishments reserved; ' +
                fmt(work) +
                ' work. No production from the reserved plants during conversion. Destination lines: ' +
                (lines.map((l) => n.industry!.models[l.model].name).join(', ') || 'none yet') +
                '.';
        } else
            preview.textContent = valid
                ? ''
                : 'Choose a valid controlled site, specialization and available amount.';
    }
    for (const range of panel.querySelectorAll<HTMLInputElement>('[data-allocation-input]')) {
        const number = document.getElementById(range.dataset.allocationInput ?? '');
        if (number instanceof HTMLInputElement && Number.isFinite(number.valueAsNumber))
            range.value = number.value;
    }
}
function production(panel: HTMLElement, w: World, n: Nation) {
    const s = n.industry;
    if (!s) return;
    const cards = [...panel.querySelectorAll<HTMLElement>('[data-line-id]')];
    if (cards.length) {
        const jump = document.createElement('button');
        jump.type = 'button';
        jump.textContent = 'Jump to production lines';
        jump.className = 'production-jump';
        jump.addEventListener('click', () => {
            const line = [...panel.querySelectorAll<HTMLElement>('[data-line-id]')].find(
                (card) => card.getClientRects().length > 0,
            );
            const control = line?.querySelector<HTMLElement>(
                'button:not(:disabled), input:not(:disabled)',
            );
            (control ?? line)?.scrollIntoView({ block: 'center' });
            control?.focus({ preventScroll: true });
        });
        panel.prepend(jump);
    }

    const nativeGroups = [...panel.querySelectorAll<HTMLElement>('.strategic-sector-group')].sort(
        (a, b) =>
            Number(!!b.querySelector('[data-line-id]')) -
            Number(!!a.querySelector('[data-line-id]')),
    );
    const policy = panel.querySelector<HTMLDetailsElement>('details.production-policy');
    if (policy) {
        policy.open = productionPolicyOpen;
        policy.addEventListener('toggle', () => {
            if (policy.isConnected) productionPolicyOpen = policy.open;
        });
    }
    const settled = s.lastDay >= 0;
    const controls = el('div', '', 'industry-card production-toolbar');
    const sector = select(
        [['', 'All sectors'], ...SECTORS.map((k): [string, string] => [k, sectorName(k)])],
        sectorFilter,
    );
    sector.id = 'industry-line-filter';
    const order = select(
        [
            ['id', 'Creation order'],
            ['output', 'Last settled output/day'],
            ['model', 'Model'],
        ],
        sort,
    );
    order.id = 'industry-line-sort';
    const filters = el('div', '', 'two-fields');
    filters.append(field('Filter sector', sector), field('Sort within sector', order));
    controls.append(filters);
    const group = el('div', '', 'industry-lines production-sector-groups');
    group.style.gridTemplateColumns = 'minmax(0, 1fr)';
    const count = el('p', '', 'muted');
    count.setAttribute('role', 'status');
    controls.append(
        count,
        el(
            'p',
            settled
                ? 'Actual: last daily settlement. Forecast: conditional on current orders and the last measured rate.'
                : 'No daily settlement yet. Assigned work and requests are plans, not actual output.',
            'muted',
        ),
    );
    // Place the list before line creation, even when the renderer puts forms first.
    const create =
        panel.querySelector<HTMLElement>('.production-create') ??
        panel.querySelector<HTMLElement>('[data-action=industryQueueLine]');
    const anchor =
        panel.querySelector<HTMLElement>('.strategic-sector-group') ??
        (create?.closest('details') || create);
    if (anchor) anchor.before(controls, group);
    else panel.append(controls, group);
    const demand = industrialDemand(
        n,
        w.units.filter((u) => u.tag === n.tag),
        false,
    );
    const lines = cards.flatMap((card) => {
        const line = s.lines.find((l) => l.id === Number(card.dataset.lineId));
        if (!line) return [];
        const m = s.models[line.model];
        if (!m) return [];
        const needed = Math.max(0, (demand.targets[m.family] ?? 0) - (demand.stock[m.family] ?? 0));
        const active =
            !line.paused &&
            lineEstablishments(line) > 0 &&
            line.retool <= 0 &&
            Object.entries(m.requires ?? {}).every(([id, level]) => (n.tech[id] ?? 0) >= level) &&
            (m.sector !== 'shipbuilding' || Object.values(s.docks).some((d) => d.effective > 0));
        const requested = active ? (s.lineWork[line.id]?.effective ?? 0) : 0;
        const actualWork = s.lineWork[line.id]?.used ?? 0;
        const forecast = !settled ? null : active ? (actualWork * line.efficiency) / m.work : 0;
        const forecastUnavailable = settled
            ? 'No individual work rate available'
            : beforeSettlement;
        const settings = card.querySelector<HTMLDetailsElement>('.production-line-settings');
        if (settings) {
            settings.open = openLineSettings.has(line.id);
            settings.addEventListener('toggle', () => {
                if (!settings.isConnected) return;
                if (settings.open) openLineSettings.add(line.id);
                else openLineSettings.delete(line.id);
            });
        }
        const details = el('details', '', 'industry-forecast');
        details.open = openForecasts.has(line.id);
        details.addEventListener('toggle', () => {
            if (!details.isConnected) return;
            if (details.open) openForecasts.add(line.id);
            else openForecasts.delete(line.id);
        });
        details.append(
            el('summary', 'Demand, actual rate and forecast'),
            row(
                'Last settled output',
                settled ? fmt(line.output) + ' items/day' : beforeSettlement,
            ),
            row(
                'Forecast output at last rate',
                forecast === null ? forecastUnavailable : fmt(forecast) + ' items/day',
            ),
            row(
                'Next day estimated completions',
                forecast === null
                    ? forecastUnavailable
                    : fmt(active ? Math.floor(forecast + line.carry + 1e-9) : 0) + ' items',
            ),
            row('Last executed work', !settled ? beforeSettlement : fmt(actualWork) + ' work/day'),
            row(
                'National family shortage',
                Number.isFinite(needed) ? fmt(needed) + ' items' : 'Continuous',
            ),
            row(
                'Shortage coverage estimate',
                needed === 0
                    ? 'No current shortage'
                    : forecast === null
                      ? forecastUnavailable
                      : Number.isFinite(needed) && forecast > 0
                        ? fmt(needed / forecast) + ' days (no new demand)'
                        : 'No finite estimate',
            ),
            row(
                'Formation and recruitment shortage after stock',
                fmt(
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
            ),
            row('Requested capacity', fmt(requested) + ' work/day'),
        );
        for (const key of inputs) {
            const rate = m.recipe[key] ?? 0;
            if (rate <= 0) continue;
            details.append(
                row(display(key) + ' requested', fmt(requested * rate) + ' units/day'),
                row(
                    display(key) + ' used (all lines of model)',
                    settled
                        ? fmt(s.flows[key].byUse['Equipment ' + m.id] ?? 0) + ' units/day'
                        : beforeSettlement,
                ),
            );
        }
        details.append(
            el(
                'p',
                'Executed work is recorded per line. Model-use rows aggregate all lines of that model and are not additive. Carry and shortages can change the next settlement.',
                'muted',
            ),
        );
        card.append(details);
        card.querySelector('.strategic-line-identity')?.append(
            el(
                'small',
                fmt(demand.stock[m.family] ?? 0) +
                    ' family stock · ' +
                    fmt(demand.immediate[m.family] ?? 0) +
                    ' immediate shortage',
                'strategic-line-demand',
            ),
        );
        card.dataset.sector = m.sector;
        card.dataset.output = settled ? String(line.output) : '';
        return [{ card, line, m }];
    });
    // Keep even empty sectors inside the filter and preserve their capacity summaries.
    const sections = new Map(nativeGroups.map((section) => [section.dataset.sector, section]));
    for (const section of nativeGroups) {
        section.classList.toggle('empty-sector', !section.querySelector('[data-line-id]'));
        group.append(section);
    }
    const apply = () => {
        sectorFilter = sector.value;
        sort = order.value;
        lines.sort((a, b) =>
            sort === 'output' && settled
                ? b.line.output - a.line.output || a.line.id - b.line.id
                : sort === 'model'
                  ? a.m.name.localeCompare(b.m.name) || a.line.id - b.line.id
                  : a.line.id - b.line.id,
        );
        let shown = 0;
        for (const key of SECTORS) {
            const section = sections.get(key);
            if (!section) continue;
            section.hidden = !!sectorFilter && key !== sectorFilter;
            for (const { card, m } of lines) {
                if (m.sector !== key) continue;
                card.hidden = section.hidden;
                if (!card.hidden) shown++;
                section.append(card);
            }
        }
        count.textContent = shown + ' of ' + lines.length + ' production lines';
    };
    sector.addEventListener('change', apply);
    order.addEventListener('change', apply);
    apply();
    const createForm = panel.querySelector('.production-create');
    createForm?.append(el('p', '', 'muted production-create-availability'));
    createForm?.addEventListener('input', () => syncIndustryAllocationInputs(panel, w, n));
    for (const range of panel.querySelectorAll<HTMLInputElement>('[data-allocation-input]')) {
        const number = document.getElementById(range.dataset.allocationInput ?? '');
        if (!(number instanceof HTMLInputElement)) continue;
        range.addEventListener('input', () => {
            number.value = range.value;
            number.dispatchEvent(new Event('input', { bubbles: true }));
        });
        number.addEventListener('input', () => {
            if (Number.isFinite(number.valueAsNumber)) range.value = number.value;
        });
    }
    syncIndustryAllocationInputs(panel, w, n);
}
function investment(panel: HTMLElement, w: World, n: Nation) {
    const s = n.industry;
    if (!s) return;
    const card = el('div', '', 'industry-card');
    card.append(
        el('h3', 'Civilian commitments'),
        row('Establishments committed to essentials', String(s.civilianCommitted)),
        row('Remaining general civilian work', fmt(s.freeWork.civilian)),
        el(
            'p',
            'Essentials are reserved first; military supplies and investment compete for remaining work.',
            'muted',
        ),
    );
    panel.prepend(card);
    panel
        .querySelector('.industry-project-preview')
        ?.closest('details')
        ?.addEventListener('input', () => syncIndustryAllocationInputs(panel, w, n));
    syncIndustryAllocationInputs(panel, w, n);
    for (const project of s.projects) {
        const b = [
            ...panel.querySelectorAll<HTMLButtonElement>('[data-action=industryCancelProject]'),
        ].find((b) => Number(b.dataset.value) === project.id);
        const item = b?.closest<HTMLElement>('.industry-card');
        if (!item) continue;
        item.dataset.projectId = String(project.id);
        const province = w.provinces.find((p) => p.id === project.province);
        const controlled = province?.owner === n.tag && province.controller === n.tag;
        // The construction allocation recipe charges 0.55 metal per unit of work.
        // The core ledger records actual input consumption against this exact project ID.
        const work = (s.flows.metal.byUse['industrial project ' + project.id] ?? 0) / 0.55;
        const eta = !controlled
            ? 'Site not controlled'
            : s.lastDay < 0
              ? beforeSettlement
              : work > 0
                ? fmt(Math.max(0, project.work - project.progress) / work) + ' days at last rate'
                : 'No work recorded last day';
        item.append(
            row('Last completed work', s.lastDay < 0 ? beforeSettlement : fmt(work) + ' work/day'),
            row('Completion forecast', eta),
        );
    }
}
export function enhanceIndustryPanel(panel: HTMLElement, tab: string, w: World) {
    const n = w.nations[w.player];
    if (!n.industry) return;
    if (tab === 'overview' || tab === 'resources') panel.prepend(alerts(n));
    if (tab === 'production') production(panel, w, n);
    if (tab === 'industry') investment(panel, w, n);
    for (const b of panel.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
        if (
            /^(industryCancel|researchSystemCancel|industryRecycle|cancelTrade)/.test(
                b.dataset.action ?? '',
            )
        ) {
            b.classList.add('danger-btn');
            if (b.textContent === '×') b.setAttribute('aria-label', 'Cancel trade agreement');
        }
    }
}
