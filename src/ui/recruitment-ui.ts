import {
    BUILD_ITEMS,
    buildDuration,
    buildPersonnel,
    buildRestriction,
    buildRestrictionAt,
    trainingCapacity,
    trainingProgressLimit,
    earlyDeploymentRestriction,
    trainingRelocationPreview,
} from '../economy/economy';
import { equipmentDemand } from '../economy/industrial-ai';
import { equipmentRequirements, trainingEquipmentFraction } from '../economy/equipment';
import { formatCompact, formatQuantity } from './ui-format';
import { equipmentIcon } from '../ui-assets';
import type { Nation, World, Province } from '../types';

const esc = (x: unknown) =>
    String(x ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
const button = (label: string, action: string, value: string | number = '', cls = '') =>
    '<button class="' +
    cls +
    '" data-action="' +
    action +
    '" data-value="' +
    esc(value) +
    '">' +
    esc(label) +
    '</button>';
const number = (n: number) => formatQuantity(n, 0);
const names: Record<string, string> = {
    rifle: 'Infantry equipment',
    armor: 'Tanks',
    artillery: 'Artillery',
    support: 'Support equipment',
    truck: 'Motor transport',
    fighter: 'Fighters',
};
export type RecruitDraft = {
    item: string;
    count: string;
    reserve: boolean;
    priority: string;
    province: number | null;
    hq: number | null;
    domain: 'land' | 'air' | 'naval';
};
export const newRecruitDraft = (): RecruitDraft => ({
    item: 'infantry',
    count: '1',
    reserve: false,
    priority: '50',
    province: null,
    hq: null,
    domain: 'land',
});
type Item = (typeof BUILD_ITEMS)[number];
const itemFor = (draft: RecruitDraft) => BUILD_ITEMS.find((b) => b.id === draft.item && b.kind);
export function formationPreview(
    w: World,
    n: Nation,
    draft: RecruitDraft,
    p: Province | undefined,
) {
    const b = itemFor(draft);
    if (!b) return null;
    const count = Number(draft.count);
    const valid =
        draft.count.trim() !== '' && Number.isSafeInteger(count) && count >= 1 && count <= 100;
    const quantity = valid ? count : 0;
    const people = buildPersonnel(b, draft.reserve) * quantity;
    const demand = equipmentDemand(
        n,
        w.units.filter((u) => u.tag === n.tag),
    );
    const gear = Object.entries(equipmentRequirements(b.brigades ?? [])).map(([family, each]) => {
        const required = each * quantity;
        const stock = b.kind === 'naval' ? 0 : (demand.stock[family] ?? 0);
        const existingNeed =
            b.kind === 'naval'
                ? 0
                : (demand.replacements[family] ?? 0) + (demand.training[family] ?? 0);
        return { family, required, stock, gap: Math.max(0, required + existingNeed - stock) };
    });
    const reason = !valid
        ? 'Enter a whole number from 1 to 100.'
        : n.production.length + count > 10000
          ? 'The national order queue is full.'
          : people > n.resources.manpower
            ? 'Not enough available personnel.'
            : ![25, 50, 75].includes(Number(draft.priority))
              ? 'Choose a valid priority.'
              : draft.hq !== null &&
                  (!['land', 'hq'].includes(b.kind!) ||
                      !w.units.some(
                          (u) =>
                              u.id === draft.hq &&
                              u.tag === n.tag &&
                              u.kind === 'hq' &&
                              u.strength > 0,
                      ))
                ? 'Select an available headquarters.'
                : buildRestriction(w, n.tag, b.id, p?.id ?? -1, draft.reserve);
    return {
        people,
        remaining: n.resources.manpower - people,
        days: buildDuration(n, b),
        work: b.cost * quantity,
        gear,
        reason,
        naval: b.kind === 'naval',
    };
}
export function recruitSite(
    w: World,
    n: Nation,
    draft: RecruitDraft,
    selected: Province | undefined,
) {
    if (draft.province !== null) return w.provinces.find((p) => p.id === draft.province);
    const b = itemFor(draft);
    const candidates = [selected, w.provinces.find((p) => p.id === n.capital)];
    return (
        candidates.find((p) => p && b && !buildRestrictionAt(w, n.tag, b.id, p, draft.reserve)) ??
        w.provinces.find(
            (p) =>
                p.owner === n.tag &&
                p.controller === n.tag &&
                p.terrain !== 'sea' &&
                b &&
                !buildRestrictionAt(w, n.tag, b.id, p, draft.reserve),
        )
    );
}
export function recruitmentImpact(
    w: World,
    n: Nation,
    draft: RecruitDraft,
    selected: Province | undefined,
) {
    const p = recruitSite(w, n, draft, selected),
        q = formationPreview(w, n, draft, p);
    if (!q) return '';
    const gaps = q.gear.filter((g) => g.gap > 0);
    return (
        '<div class="recruit-impact"><h3>Order impact</h3><p class="recruit-order-context">' +
        esc(p?.name ?? 'No eligible deployment site') +
        ' · ' +
        (draft.reserve ? 'Reserve' : 'Active duty') +
        ' · ' +
        ({ 25: 'Low', 50: 'Normal', 75: 'High' }[Number(draft.priority)] ?? 'Invalid') +
        ' priority</p><div class="metrics"><div><small>Personnel required</small><b>' +
        number(q.people) +
        '</b></div><div><small>Available after queueing</small><b class="' +
        (q.remaining < 0 ? 'danger' : '') +
        '">' +
        number(q.remaining) +
        '</b></div><div><small>Training minimum</small><b>' +
        q.days +
        ' days</b></div></div><p class="muted">Current national instructor pool: ' +
        formatQuantity(trainingCapacity(n)) +
        ' work/day for queued formations. This order requests up to ' +
        formatQuantity(q.work) +
        ' instructor work/day before facility and supply limits. Basic training can start without equipment; specialist training requires issued equipment' +
        (q.naval ? ' and finished hulls' : '') +
        '.</p><h3>' +
        (q.naval ? 'Hull construction' : 'Equipment demand') +
        '</h3><p class="recruit-equipment-outlook ' +
        (!q.naval && gaps.length ? 'warning' : 'muted') +
        '">' +
        (q.naval
            ? 'The shipyard must construct the required hulls before deployment.'
            : gaps.length
              ? gaps.length +
                ' equipment family/families have a projected national shortfall. Equipment may delay deployment.'
              : 'No projected equipment shortfall at current compatible stock levels; actual delivery depends on competing demand.') +
        '</p><table class="atlas-table"><thead><tr><th>Equipment</th><th>Need</th><th>' +
        (q.naval ? 'Source' : 'Stock') +
        '</th><th>' +
        (q.naval ? 'Hull order' : 'National gap') +
        '</th></tr></thead><tbody>' +
        q.gear
            .map(
                (g) =>
                    '<tr><td>' +
                    esc(names[g.family] ?? g.family.replaceAll('_', ' ')) +
                    '</td><td>' +
                    number(g.required) +
                    '</td><td>' +
                    (q.naval ? 'Shipyard' : number(g.stock)) +
                    '</td><td class="' +
                    (g.gap > 0 ? 'danger' : '') +
                    '">' +
                    number(g.gap) +
                    '</td></tr>',
            )
            .join('') +
        '</tbody></table><p class="muted">' +
        (q.naval
            ? 'Hulls are built and fitted at the selected dock, not drawn from national warehouse stock.'
            : 'National gap includes this order, existing training and replacement needs, less current compatible warehouse stock. The preview reserves nothing.') +
        '</p><div class="row-actions">' +
        button('View production', 'tab', 'production') +
        '</div><p role="status" class="' +
        (q.reason ? 'danger recruit-blocked' : 'recruit-ready') +
        '">' +
        esc(
            q.reason ??
                'Ready to queue. Personnel are reserved immediately; training, equipment and deployment are fulfilled over time. Training minimum is not a readiness date.',
        ) +
        '</p><button class="primary wide" data-action="confirmRecruit" ' +
        (q.reason ? 'disabled' : '') +
        '>Queue ' +
        (Number.isSafeInteger(Number(draft.count)) ? esc(draft.count) : '') +
        ' ' +
        (q.naval ? 'naval order(s)' : 'formation(s)') +
        '</button></div>'
    );
}
export function recruitmentQueue(w: World, n: Nation, buildings = false) {
    const jobs = n.production.filter(
        (j) => Boolean(BUILD_ITEMS.find((b) => b.id === j.item)?.building) === buildings,
    );
    return (
        '<h3>' +
        (buildings ? 'Construction queue' : 'Training & naval orders') +
        ' <span class="muted">' +
        jobs.length +
        '</span></h3>' +
        (jobs
            .map((j) => {
                const b = BUILD_ITEMS.find((b) => b.id === j.item);
                const progress = Math.max(0, Math.min(100, (j.progress / j.days) * 100));
                const gear = b?.kind ? trainingEquipmentFraction(n, j, b.brigades ?? []) : 1;
                const limited =
                    b?.kind && j.progress + 1e-8 >= trainingProgressLimit(n, j, b) && gear < 1;
                const fallback = b?.kind ? trainingRelocationPreview(w, n.tag, j.id) : null;
                const destination =
                    fallback?.fallback === null || fallback?.fallback === undefined
                        ? undefined
                        : w.provinces.find((p) => p.id === fallback.fallback);
                const h = w.units.find(
                    (u) => u.id === j.deploymentHQ && u.tag === n.tag && u.kind === 'hq',
                );
                return (
                    '<div class="queue atlas-queue"><div class="line"><b>' +
                    esc(b?.name ?? j.item) +
                    (j.reserve ? ' (reserve)' : '') +
                    '</b><button aria-label="Cancel ' +
                    esc(b?.name ?? j.item) +
                    '" data-action="cancelProduction" data-value="' +
                    j.id +
                    '">Cancel</button>' +
                    (b?.kind === 'land' && !earlyDeploymentRestriction(w, n.tag, j.id)
                        ? button('Deploy early', 'deployFormationEarly', j.id)
                        : '') +
                    '</div><div class="meter"><i style="width:' +
                    progress +
                    '%"></i></div><small>' +
                    number(progress) +
                    '% ' +
                    (progress >= 100
                        ? '· Waiting for deployment requirements'
                        : limited
                          ? '· Specialist training blocked by equipment'
                          : '· ' +
                            formatQuantity(j.progress) +
                            ' / ' +
                            j.days +
                            ' training/work days') +
                    ' · ' +
                    esc(w.provinces.find((p) => p.id === j.province)?.name ?? 'Unknown site') +
                    (b?.kind
                        ? ' · ' + number(gear * 100) + '% minimum equipment-family coverage'
                        : '') +
                    (j.reservedPersonnel
                        ? ' · ' + number(j.reservedPersonnel) + ' personnel'
                        : '') +
                    (j.deploymentHQ !== undefined
                        ? ' · ' + esc(h?.name ?? 'Independent (HQ unavailable)')
                        : '') +
                    '</small>' +
                    (fallback?.reason
                        ? '<p class="danger" role="status">' +
                          esc(fallback.reason) +
                          (destination ? '' : ' No safe fallback available.') +
                          '</p>' +
                          (destination
                              ? button(
                                    (destination.id === j.province
                                        ? 'Deploy independently at '
                                        : 'Relocate to ') +
                                        destination.name +
                                        (fallback.clearHQ && destination.id !== j.province
                                            ? ' (independent command)'
                                            : ''),
                                    'relocateTraining',
                                    j.id + ':' + destination.id,
                                )
                              : '')
                        : '') +
                    (b?.kind && gear < 1
                        ? '<div class="row-actions">' +
                          button(
                              b.kind === 'naval'
                                  ? 'Review shipyard capacity'
                                  : 'Review shortages & production plan',
                              'tab',
                              'production',
                          ) +
                          '</div>'
                        : '') +
                    '</div>'
                );
            })
            .join('') ||
            '<p class="muted">No orders queued. ' +
                (buildings
                    ? 'Choose a project and province below.'
                    : 'Choose a formation to start a new order.') +
                '</p>')
    );
}
export function recruitmentPanel(
    w: World,
    n: Nation,
    draft: RecruitDraft,
    selected: Province | undefined,
) {
    const b = itemFor(draft),
        p = recruitSite(w, n, draft, selected);
    const domain = (kind: string | undefined) => (kind === 'hq' ? 'land' : kind);
    const reserveAllowed = b?.kind === 'land';
    const options = (values: [string, string][], selected: string) =>
        values
            .map(
                ([value, label]) =>
                    '<option value="' +
                    esc(value) +
                    '" ' +
                    (value === selected ? 'selected' : '') +
                    '>' +
                    esc(label) +
                    '</option>',
            )
            .join('');
    const sites = w.provinces
        .filter(
            (site) =>
                site.owner === n.tag &&
                site.controller === n.tag &&
                site.terrain !== 'sea' &&
                (draft.domain === 'land' ||
                    (draft.domain === 'air' ? site.airbase > 0 : site.port > 0)),
        )
        .sort((a, b) => b.vp - a.vp || a.name.localeCompare(b.name))
        .slice(0, 40);
    if (p && !sites.some((site) => site.id === p.id)) sites.unshift(p);
    const tabs = (['land', 'air', 'naval'] as const)
        .map(
            (d) =>
                '<button data-action="recruitDomain" data-value="' +
                d +
                '" aria-pressed="' +
                (d === draft.domain) +
                '" class="' +
                (d === draft.domain ? 'active' : '') +
                '">' +
                { land: 'Land', air: 'Air', naval: 'Navy' }[d] +
                '</button>',
        )
        .join('');
    const templates = BUILD_ITEMS.filter((item) => domain(item.kind) === draft.domain)
        .map(
            (item) =>
                '<button class="list-row ' +
                (item.id === draft.item ? 'active' : '') +
                '" aria-pressed="' +
                (item.id === draft.item) +
                '" data-action="recruitTemplate" data-value="' +
                item.id +
                '"><span class="recruitment-art">' +
                equipmentIcon(item.id) +
                '<span><b>' +
                esc(item.name) +
                '</b><small>' +
                formatCompact(item.manpower ?? 0) +
                ' personnel · ' +
                buildDuration(n, item) +
                ' days minimum</small></span></span></button>',
        )
        .join('');
    const catalog =
        '<div class="recruit-catalog"><h3>Formation templates</h3><div class="row-actions">' +
        tabs +
        '</div><div class="recruit-templates">' +
        templates +
        '</div></div>';
    const heading =
        '<div class="recruit-hero">' +
        (b ? equipmentIcon(b.id) : '') +
        '<div><h2>' +
        esc(b?.name ?? 'Select a formation') +
        '</h2><p class="muted">' +
        esc(b?.brigades?.map((x) => x.replaceAll('_', ' ')).join(' · ') ?? '') +
        '</p></div></div>';
    const fields =
        '<div class="two-fields"><label class="field-label">Number of formations<input id="recruit-count" type="number" min="1" max="100" step="1" value="' +
        esc(draft.count) +
        '"></label><label class="field-label">Priority<select id="recruit-priority">' +
        options(
            [
                ['25', 'Low'],
                ['50', 'Normal'],
                ['75', 'High'],
            ],
            draft.priority,
        ) +
        '</select></label></div>' +
        (reserveAllowed
            ? '<label class="field-label">Service status<select id="recruit-reserve">' +
              options(
                  [
                      ['active', 'Active duty'],
                      [
                          'reserve',
                          n.laws.mobilization === 'mobilized'
                              ? 'Reserve · unavailable while mobilized'
                              : 'Reserve · 60% personnel',
                      ],
                  ],
                  draft.reserve ? 'reserve' : 'active',
              ) +
              '</select></label>'
            : '');
    const location =
        '<label class="field-label">' +
        (draft.domain === 'naval'
            ? 'Shipyard'
            : draft.domain === 'air'
              ? 'Air base'
              : 'Deployment province') +
        '<select id="recruit-province">' +
        options(
            [
                ['', 'Select a site'],
                ...sites.map((site): [string, string] => [
                    String(site.id),
                    site.name + (draft.domain === 'naval' ? ' · Port ' + site.port : ''),
                ]),
            ],
            p ? String(p.id) : '',
        ) +
        '</select></label>' +
        button('Choose on map', 'recruitPickSite', '', 'wide');
    const hq = ['land', 'hq'].includes(b?.kind ?? '')
        ? '<label class="field-label">Assign on completion<select id="recruit-hq">' +
          options(
              [
                  ['', 'Independent command'],
                  ...(draft.hq !== null &&
                  !w.units.some(
                      (u) =>
                          u.id === draft.hq && u.tag === n.tag && u.kind === 'hq' && u.strength > 0,
                  )
                      ? [[String(draft.hq), 'Unavailable HQ — choose another'] as [string, string]]
                      : []),
                  ...w.units
                      .filter((u) => u.tag === n.tag && u.kind === 'hq' && u.strength > 0)
                      .map((u): [string, string] => [String(u.id), u.name]),
              ],
              draft.hq === null ? '' : String(draft.hq),
          ) +
          '</select></label>'
        : '';
    return (
        '<div class="atlas-recruit">' +
        catalog +
        '<div class="recruit-order">' +
        heading +
        fields +
        location +
        hq +
        '</div><div class="recruit-impact-column"><div id="recruit-impact">' +
        recruitmentImpact(w, n, draft, selected) +
        '</div><div class="recruit-queue">' +
        recruitmentQueue(w, n) +
        '</div></div></div>'
    );
}
export function constructionPanel(w: World, n: Nation, p: Province | undefined) {
    const site =
        p?.owner === n.tag && p.controller === n.tag
            ? p
            : w.provinces.find((p) => p.id === n.capital);
    return (
        '<div class="atlas-split"><section>' +
        recruitmentQueue(w, n, true) +
        '<h3>Industrial investments</h3>' +
        ((n.industry?.projects ?? [])
            .map(
                (j) =>
                    '<div class="atlas-queue"><b>' +
                    esc(j.kind.replaceAll('_', ' ')) +
                    ' · ' +
                    esc(w.provinces.find((p) => p.id === j.province)?.name ?? 'Unknown site') +
                    '</b><small>' +
                    number(j.progress) +
                    ' / ' +
                    number(j.work) +
                    ' work</small>' +
                    button('Manage', 'tab', 'industry') +
                    '</div>',
            )
            .join('') || '<p class="muted">No industrial investments queued.</p>') +
        '</section><section><h3>Build at ' +
        esc(site?.name ?? 'No site') +
        '</h3>' +
        button('Choose province on map', 'tab', 'overview') +
        BUILD_ITEMS.filter((b) => b.building)
            .map((b) => {
                const reason = buildRestriction(w, n.tag, b.id, site?.id ?? -1);
                return (
                    '<div class="list-row"><span class="recruitment-art">' +
                    equipmentIcon(b.id) +
                    '<span><b>' +
                    esc(b.name) +
                    '</b><small>' +
                    (b.building === 'ic'
                        ? 'Industrial expansion project'
                        : buildDuration(n, b) +
                          ' work days minimum · ' +
                          number(b.cost * buildDuration(n, b)) +
                          ' total work') +
                    '</small></span></span><button data-action="build" data-value="' +
                    esc(b.id + ':' + (site?.id ?? -1)) +
                    '" ' +
                    (reason ? 'disabled title="' + esc(reason) + '"' : '') +
                    '>Build</button></div>'
                );
            })
            .join('') +
        button('Manage industrial investments', 'tab', 'industry', 'wide') +
        '</section></div>'
    );
}
