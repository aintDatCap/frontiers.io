import { formatQuantity } from './ui-format';
import { SECTORS, type ProductionLine } from '../economy/industry-types';
import type { Nation, World } from '../types';
import { availableEstablishments, freeEstablishmentsAt } from '../economy/industry-establishments';
import { industrialProjectWork } from '../economy/industrial-projects';

const fmt = (n: number) => formatQuantity(n, 2);
let sectorFilter = '';
let sort = 'id';
const openForecasts = new Set<number>();
const openLineSettings = new Set<number>();
let productionPolicyOpen = false;
let alertsOpen = false;

export function industryWorkflowView() {
    const forecasts: ReadonlySet<number> = new Set(openForecasts);
    const settings: ReadonlySet<number> = new Set(openLineSettings);
    return {
        sectorFilter,
        sort,
        openForecasts: forecasts,
        openLineSettings: settings,
        productionPolicyOpen,
        alertsOpen,
    } as const;
}

export function productionLineComparator(
    state: NonNullable<Nation['industry']>,
    order: string,
    settled: boolean,
) {
    return (a: ProductionLine, b: ProductionLine) =>
        order === 'output' && settled
            ? b.output - a.output || a.id - b.id
            : order === 'model'
              ? state.models[a.model].name.localeCompare(state.models[b.model].name) || a.id - b.id
              : a.id - b.id;
}

export function resetIndustryWorkflows() {
    sectorFilter = '';
    sort = 'id';
    openForecasts.clear();
    openLineSettings.clear();
    productionPolicyOpen = false;
    alertsOpen = false;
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
function bindProduction(panel: HTMLElement, w: World, n: Nation) {
    const state = n.industry!;
    const settled = state.lastDay >= 0;
    panel.querySelector('.production-jump')?.addEventListener('click', () => {
        const line = [...panel.querySelectorAll<HTMLElement>('[data-line-id]')].find(
            (card) => card.getClientRects().length > 0,
        );
        const control = line?.querySelector<HTMLElement>(
            'button:not(:disabled), input:not(:disabled)',
        );
        (control ?? line)?.scrollIntoView({ block: 'center' });
        control?.focus({ preventScroll: true });
    });
    const policy = panel.querySelector<HTMLDetailsElement>('details.production-policy');
    policy?.addEventListener('toggle', () => {
        if (policy.isConnected) productionPolicyOpen = policy.open;
    });
    for (const details of panel.querySelectorAll<HTMLDetailsElement>(
        '.industry-forecast, .production-line-settings',
    )) {
        const id = Number(details.closest<HTMLElement>('[data-line-id]')?.dataset.lineId);
        const open = details.classList.contains('industry-forecast')
            ? openForecasts
            : openLineSettings;
        details.addEventListener('toggle', () => {
            if (!details.isConnected) return;
            if (details.open) open.add(id);
            else open.delete(id);
        });
    }
    const sector = panel.querySelector<HTMLSelectElement>('#industry-line-filter');
    const order = panel.querySelector<HTMLSelectElement>('#industry-line-sort');
    const count = panel.querySelector<HTMLElement>('.production-toolbar [role=status]');
    if (sector && order && count) {
        const apply = () => {
            sectorFilter = sector.value;
            sort = order.value;
            const rank = new Map(
                [...state.lines]
                    .filter((line) => !!state.models[line.model])
                    .sort(productionLineComparator(state, sort, settled))
                    .map((line, index) => [line.id, index]),
            );
            let shown = 0;
            let total = 0;
            for (const section of panel.querySelectorAll<HTMLElement>('.strategic-sector-group')) {
                section.hidden = !!sectorFilter && section.dataset.sector !== sectorFilter;
                const cards = [...section.querySelectorAll<HTMLElement>('[data-line-id]')];
                cards.sort(
                    (a, b) =>
                        rank.get(Number(a.dataset.lineId))! - rank.get(Number(b.dataset.lineId))!,
                );
                for (const card of cards) {
                    card.hidden = section.hidden;
                    if (!card.hidden) shown++;
                    total++;
                    section.append(card);
                }
            }
            count.textContent = shown + ' of ' + total + ' production lines';
        };
        sector.addEventListener('change', apply);
        order.addEventListener('change', apply);
    }
    panel
        .querySelector('.production-create')
        ?.addEventListener('input', () => syncIndustryAllocationInputs(panel, w, n));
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

export function bindIndustryPanel(panel: HTMLElement, tab: string, w: World) {
    const n = w.nations[w.player];
    if (!n.industry) return;
    const alerts = panel.querySelector<HTMLDetailsElement>('.economy-alerts details');
    alerts?.addEventListener('toggle', () => {
        if (alerts.isConnected) alertsOpen = alerts.open;
    });
    if (tab === 'production') bindProduction(panel, w, n);
    if (tab === 'industry') {
        panel
            .querySelector('.industry-project-preview')
            ?.closest('details')
            ?.addEventListener('input', () => syncIndustryAllocationInputs(panel, w, n));
        syncIndustryAllocationInputs(panel, w, n);
    }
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
