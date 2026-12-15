import { resourceOutlook, ECONOMY_LAW_FACTORS } from '../economy/industrial-core';
import { CONSCRIPTION } from '../personnel/manpower';
import { STOCKS } from '../economy/industry-types';
import { equipmentDemand } from '../economy/industrial-ai';
import { equipmentReadiness } from '../economy/equipment';
import { formatCompact } from './ui-format';
import { equipmentIcon, nationFlag } from '../ui-assets';
import type { Nation, World, Unit } from '../types';
import { atWar } from '../types';
const esc = (x: unknown) =>
    String(x ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
const name = (k: string) =>
    ({
        metal: 'Ferrous metals',
        rares: 'Strategic alloys',
        rifle: 'Infantry equipment',
        armor: 'Tanks',
        truck: 'Motor transport',
        support: 'Support equipment',
    })[k] ?? k.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const button = (label: string, action: string, value: string | number, cls = '') =>
    '<button class="' +
    cls +
    '" data-action="' +
    action +
    '" data-value="' +
    esc(value) +
    '">' +
    esc(label) +
    '</button>';
export function resourceAlerts(n: Nation) {
    if (!n.industry || n.industry.lastDay < 0) return [];
    return [...STOCKS, 'energy' as const]
        .flatMap((key) => {
            const o = resourceOutlook(n, key);
            return o.unmet > 0.001 || (o.depletion !== null && o.depletion <= 30)
                ? [
                      {
                          key,
                          critical: o.unmet > 0.001 || (o.depletion !== null && o.depletion <= 7),
                          detail:
                              o.unmet > 0.001
                                  ? formatCompact(o.unmet) + ' daily demand unmet'
                                  : 'Expected depletion in ' + Math.ceil(o.depletion!) + ' days',
                      },
                  ]
                : [];
        })
        .sort((a, b) => Number(b.critical) - Number(a.critical) || a.key.localeCompare(b.key));
}
type Alert = {
    title: string;
    detail: string;
    action: string;
    value: string;
    severity: 'critical' | 'warning' | 'info';
};
export function nationalAlerts(w: World, n: Nation): Alert[] {
    const units = w.units.filter((u) => u.tag === n.tag && u.strength > 0);
    const demand = equipmentDemand(n, units);
    const shortages = Object.entries(demand.replacements)
        .filter(([family, need]) => need > (demand.stock[family] ?? 0))
        .sort((a, b) => b[1] - (demand.stock[b[0]] ?? 0) - (a[1] - (demand.stock[a[0]] ?? 0)));
    const alerts: Alert[] = resourceAlerts(n).map((a) => ({
        title: name(a.key) + ' supply risk',
        detail: a.detail,
        action: 'searchMaterial',
        value: a.key,
        severity: a.critical ? 'critical' : 'warning',
    }));
    if (shortages.length) {
        const [family, q] = shortages[0];
        alerts.push({
            title:
                shortages.length +
                ' equipment replacement shortage' +
                (shortages.length === 1 ? '' : 's'),
            detail:
                name(family) +
                ': ' +
                formatCompact(q - (demand.stock[family] ?? 0)) +
                ' missing. Review equipment demand and production.',
            action: 'tab',
            value: 'production',
            severity: 'warning',
        });
    }
    const blocked =
        n.industry?.lines.filter(
            (l) =>
                !l.paused && /shortage|capacity|unavailable|no controlled port/i.test(l.bottleneck),
        ).length ?? 0;
    if (blocked)
        alerts.push({
            title: blocked + ' constrained production lines',
            detail: 'Review industrial capacity and material bottlenecks.',
            action: 'tab',
            value: 'production',
            severity: 'warning',
        });
    const low = units.filter((u) => u.supply < 40).length;
    if (low)
        alerts.push({
            title: low + ' formations low on supplies',
            detail: 'Inspect affected formations and supply routes.',
            action: 'tab',
            value: 'army',
            severity: 'critical',
        });
    const blockedResearch = Object.values(n.researchSystem?.programs ?? {}).filter(
        (p) =>
            p.bottleneck &&
            p.lastWork === 0 &&
            !['prerequisites', 'not queued or paused', 'waiting for program slot'].includes(
                p.bottleneck,
            ),
    ).length;
    if (blockedResearch)
        alerts.push({
            title: blockedResearch + ' constrained research programs',
            detail: 'Review program funding, materials and industrial capacity.',
            action: 'tab',
            value: 'technology',
            severity: 'warning',
        });
    return alerts.sort(
        (a, b) =>
            ['critical', 'warning', 'info'].indexOf(a.severity) -
            ['critical', 'warning', 'info'].indexOf(b.severity),
    );
}
export function nationalBriefing(w: World, n: Nation) {
    const alerts = nationalAlerts(w, n);
    const units = w.units.filter((u) => u.tag === n.tag && u.strength > 0);
    const opponents = Object.values(w.nations).filter((b) => atWar(w, n.tag, b.tag));
    return (
        '<div class="atlas-briefing"><section><div class="callout"><h2>' +
        nationFlag(n.tag) +
        ' ' +
        esc(n.name) +
        '</h2><p>' +
        esc(n.faction || 'Non-aligned') +
        ' · ' +
        (opponents.length ? 'At war' : 'At peace') +
        '</p></div><h3>Requires attention</h3><div class="briefing-alert-summary">' +
        ['critical', 'warning', 'info']
            .map(
                (severity) =>
                    '<span class="briefing-alert-count ' +
                    severity +
                    '"><b>' +
                    alerts.filter((a) => a.severity === severity).length +
                    '</b> ' +
                    (severity === 'info'
                        ? 'advisories'
                        : severity === 'warning'
                          ? 'warnings'
                          : 'critical') +
                    '</span>',
            )
            .join('') +
        '</div>' +
        (n.industry?.lastDay === -1
            ? '<p class="muted">Economy has not settled its first day. Current stocks and unit readiness are shown; daily flows are pending.</p>'
            : '') +
        (alerts
            .map(
                (a) =>
                    '<article class="atlas-alert atlas-alert-' +
                    a.severity +
                    '"><div><small class="' +
                    (a.severity === 'critical'
                        ? 'danger'
                        : a.severity === 'warning'
                          ? 'warning'
                          : 'muted') +
                    '">' +
                    esc(a.severity.toUpperCase()) +
                    '</small><h4>' +
                    esc(a.title) +
                    '</h4><p>' +
                    esc(a.detail) +
                    '</p></div>' +
                    button(
                        a.action === 'searchMaterial'
                            ? 'Review supply'
                            : a.value === 'needs'
                              ? 'Review needs'
                              : a.value === 'production'
                                ? 'Review production'
                                : a.value === 'logistics'
                                  ? 'Review logistics'
                                  : 'Review designs',
                        a.action,
                        a.value,
                    ) +
                    '</article>',
            )
            .join('') || '<p class="muted">No current alerts.</p>') +
        '</section><section><h3>National situation</h3><div class="metrics"><div><small>Unity</small><b>' +
        Math.round(n.unity) +
        '%</b></div><div><small>Dissent</small><b>' +
        Math.round(n.dissent) +
        '%</b></div></div><h3>Military readiness</h3><div class="metrics"><div><small>Formations</small><b>' +
        units.length +
        '</b></div><div><small>Training orders</small><b>' +
        n.production.filter((j) => j.reservedPersonnel !== undefined && j.reservedPersonnel > 0)
            .length +
        '</b></div></div>' +
        button('Review forces', 'tab', 'army', 'wide') +
        '<h3>Conflicts</h3>' +
        (opponents.map((b) => button(b.name, 'diplomacyTarget', b.tag, 'wide')).join('') ||
            '<p class="muted">Your nation is at peace.</p>') +
        '<h3>Recent events</h3>' +
        (w.log
            .slice(-6)
            .reverse()
            .map((l) => '<div class="event">' + esc(l) + '</div>')
            .join('') || '<p class="muted">No events recorded.</p>') +
        button('Open chronicle', 'tab', 'chronicle', 'wide') +
        '</section></div>'
    );
}
const domainLabels: Record<Unit['kind'], string> = {
    hq: 'Headquarters',
    land: 'Land',
    air: 'Air',
    naval: 'Naval',
};
function formationSymbol(u: Unit): string {
    const mark =
        u.kind === 'hq'
            ? '<path d="M3 21V27M8 11V17M8 14H12M12 11V17M17 11V16L20 19M17 11C12 11 12 17 17 17C22 17 22 11 17 11Z"/>'
            : u.kind === 'air'
              ? '<path d="M14 7V20M4 13L14 10L24 13M10 19L14 17L18 19"/>'
              : u.kind === 'naval'
                ? '<path d="M14 7V19M8 11H20M5 15Q14 25 23 15"/>'
                : u.brigades.some((b) => b.includes('armor') || b === 'tank_destroyer')
                  ? '<ellipse cx="14" cy="14" rx="8" ry="4"/>'
                  : '<path d="M4 7L24 21M24 7L4 21"/>';
    return (
        '<svg class="force-symbol" width="32" height="32" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="6" width="24" height="16" rx="1"/>' +
        mark +
        '</g></svg>'
    );
}
function readiness(label: string, value: number): string {
    const pct = Math.max(0, Math.min(100, Math.round(value)));
    return (
        '<span class="readiness-item"><span>' +
        label +
        '</span><b class="' +
        (pct < 60 ? 'danger' : '') +
        '">' +
        pct +
        '%</b><meter class="readiness-bar" min="0" max="100" low="60" optimum="100" value="' +
        pct +
        '" aria-label="' +
        label +
        '"></meter></span>'
    );
}
export function forceHierarchy(
    w: World,
    n: Nation,
    units: Unit[],
    selected: number,
    selection: ReadonlySet<number> = new Set(),
) {
    const own = new Map(units.map((u) => [u.id, u]));
    const provinces = new Map(w.provinces.map((p) => [p.id, p.name]));
    const child = new Map<number, Unit[]>();
    for (const u of units)
        if (u.parent !== null && own.has(u.parent)) {
            const list = child.get(u.parent) ?? [];
            list.push(u);
            child.set(u.parent, list);
        }
    const seen = new Set<number>();
    const row = (u: Unit): string => {
        if (seen.has(u.id)) return '';
        seen.add(u.id);
        const equip = Math.round(equipmentReadiness(u, n) * 100);
        const location = provinces.get(u.province) ?? 'Unknown location';
        const subordinate = child.get(u.id) ?? [];
        return (
            '<div class="tree-node"><div class="list-row force-row ' +
            (selected === u.id || selection.has(u.id) ? 'active' : '') +
            '"><div class="force-row-body"><button class="force-select" data-action="inspectFormation" data-value="' +
            u.id +
            '" aria-pressed="' +
            (selected === u.id) +
            '"><span class="force-identity">' +
            formationSymbol(u) +
            '<span class="force-name"><b>' +
            esc(u.name) +
            '</b><small>' +
            domainLabels[u.kind] +
            ' · ' +
            esc(location) +
            (u.reserve ? ' · Reserve' : '') +
            (subordinate.length ? ' · ' + subordinate.length + ' subordinate(s)' : '') +
            '</small></span></span></button><div class="readiness">' +
            readiness('Strength', u.strength) +
            readiness('Equipment', equip) +
            readiness('Supply', u.supply) +
            '</div></div><div class="force-row-actions">' +
            '<span class="force-equipment">' +
            equipmentIcon(
                u.kind === 'hq'
                    ? 'hq'
                    : (u.brigades[0] ??
                          { land: 'infantry', air: 'fighter', naval: 'destroyer' }[u.kind]),
            ) +
            '</span><button data-action="toggleUnit" data-value="' +
            u.id +
            '" aria-pressed="' +
            selection.has(u.id) +
            '">' +
            (selection.has(u.id) ? 'Remove' : 'Add') +
            '</button><button data-action="locateUnit" data-value="' +
            u.id +
            '" aria-label="Locate ' +
            esc(u.name) +
            '">Locate</button></div>' +
            '</div>' +
            subordinate.map(row).join('') +
            '</div>'
        );
    };
    const roots = units.filter((u) => u.parent === null || !own.has(u.parent));
    const groups = (['hq', 'land', 'air', 'naval'] as const)
        .map((kind) => {
            const group = roots.filter((u) => u.kind === kind);
            return group.length
                ? '<section class="force-group"><h4>' +
                      domainLabels[kind] +
                      ' <small>' +
                      group.length +
                      ' independent command(s)</small></h4>' +
                      group.map(row).join('') +
                      '</section>'
                : '';
        })
        .join('');
    return (
        '<div class="atlas-tree">' +
        (units.length
            ? groups +
              units
                  .filter((u) => !seen.has(u.id))
                  .map(row)
                  .join('')
            : '<p class="muted">No formations. Recruit a formation to establish a command.</p>') +
        '</div>'
    );
}
export const nationalLaws = {
    economy: Object.keys(ECONOMY_LAW_FACTORS),
    conscription: Object.keys(CONSCRIPTION),
    trade: ['free', 'restricted', 'closed'],
    press: ['free', 'censored', 'state'],
    mobilization: ['reserve', 'mobilized'],
};
export function lawChoices(n: Nation) {
    const effect = (key: string, value: string) => {
        if (key === 'economy')
            return Math.round(100 * ECONOMY_LAW_FACTORS[value]) + '% industrial law factor';
        if (key === 'conscription')
            return (
                (100 * CONSCRIPTION[value]).toLocaleString('en-US') +
                '% of eligible population recruitable'
            );
        if (key === 'trade')
            return value === 'closed'
                ? 'Blocks international trade and licensing'
                : value === 'restricted'
                  ? 'Trade and licensing subject to tighter eligibility'
                  : 'Trade and licensing permitted subject to relations and routes';
        if (key === 'mobilization')
            return value === 'mobilized'
                ? 'Full reserve establishments; +12% civilian demand'
                : '60% reserve personnel target';
        return 'Press policy (no separately modeled effect)';
    };
    return (
        '<div class="atlas-law-grid">' +
        Object.entries(nationalLaws)
            .map(
                ([key, values]) =>
                    '<section class="law-group"><h3>' +
                    esc(name(key)) +
                    '</h3>' +
                    values
                        .map(
                            (value) =>
                                '<div class="law-choice ' +
                                (n.laws[key] === value ? 'selected' : '') +
                                '"><div><b>' +
                                esc(name(value)) +
                                '</b><small>' +
                                esc(effect(key, value)) +
                                '</small></div>' +
                                (n.laws[key] === value
                                    ? '<span class="law-current">Current</span>'
                                    : button('Adopt', 'adoptLaw', key + ':' + value)) +
                                '</div>',
                        )
                        .join('') +
                    '</section>',
            )
            .join('') +
        '</div>'
    );
}
