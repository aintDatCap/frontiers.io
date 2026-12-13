import { researchCatalog, researchState, industrialResearchAvailable } from './research-system';
import type { Nation } from './types';
import { navIcon } from './ui-assets';

type Technology = ReturnType<typeof researchCatalog>[number];
const esc = (x: string) =>
    x.replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );

export function technologyGraph(nation: Nation, catalog: Technology[], selected: string): string {
    const active = researchState(nation).projects;
    const byId = new Map(catalog.map((t) => [t.id, t]));
    const ranks = new Map<string, number>();
    const depth = (id: string, visiting = new Set<string>()): number => {
        if (ranks.has(id)) return ranks.get(id)!;
        if (visiting.has(id)) return 0;
        visiting.add(id);
        const parents = Object.keys(byId.get(id)?.requires ?? {}).filter((x) => byId.has(x));
        const rank = parents.length ? 1 + Math.max(...parents.map((x) => depth(x, visiting))) : 0;
        visiting.delete(id);
        ranks.set(id, rank);
        return rank;
    };
    const columns = new Map<number, Technology[]>();
    for (const t of catalog) {
        const rank = depth(t.id),
            group = columns.get(rank) ?? [];
        group.push(t);
        columns.set(rank, group);
    }
    const nodeW = 215,
        nodeH = 64,
        dx = 272,
        dy = 79;
    const positions = new Map<string, { x: number; y: number }>();
    for (const [rank, group] of columns)
        group.forEach((t, i) => positions.set(t.id, { x: 12 + dx * rank, y: 30 + dy * i }));
    const width = Math.max(...columns.keys(), 0) * dx + nodeW + 24;
    const height = Math.max(...[...columns.values()].map((g) => g.length), 1) * dy + 30;
    const unmet = (t: Technology) =>
        Object.entries(t.requires ?? {}).filter(([id, l]) => (nation.tech[id] ?? 0) < l);
    const queued = (t: Technology) =>
        active.find((p) => p.kind === 'technology' && p.technology === t.id);
    const edges = catalog
        .flatMap((t) =>
            Object.keys(t.requires ?? {}).map((id) => {
                const from = positions.get(id),
                    to = positions.get(t.id);
                if (!from || !to) return '';
                const x = from.x + nodeW,
                    y = from.y + nodeH / 2,
                    tx = to.x,
                    ty = to.y + nodeH / 2,
                    mid = (x + tx) / 2;
                return '<path d="M' + x + ' ' + y + ' H' + mid + ' V' + ty + ' H' + tx + '" />';
            }),
        )
        .join('');
    const chosen = byId.get(selected) ?? catalog[0];
    if (!chosen) return '<p>No technologies available.</p>';
    const locked =
        unmet(chosen).length > 0 || !!queued(chosen) || (nation.tech[chosen.id] ?? 0) >= 100;
    const actions =
        '<button data-action="researchSystemScience" data-value="' +
        esc(chosen.id) +
        '" ' +
        (locked ? 'disabled' : '') +
        '>Public research</button> <button data-action="researchSystemIndustrial" data-value="' +
        esc(chosen.id) +
        '" ' +
        (locked || !industrialResearchAvailable(chosen.id) ? 'disabled' : '') +
        '>Industrial research</button>';
    return (
        '<section class="tech-inspector"><div><h3>Selected technology</h3><h2>' +
        esc(chosen.name) +
        '</h2><p>Level ' +
        (nation.tech[chosen.id] ?? 0) +
        ' · ' +
        (queued(chosen)
            ? 'In progress'
            : unmet(chosen).length
              ? 'Prerequisites missing'
              : 'Available for next level') +
        '</p><p class="muted">' +
        (Object.entries(chosen.requires ?? {})
            .map(([id, l]) => esc(byId.get(id)?.name ?? id) + ' ≥ ' + l)
            .join(' · ') || 'No prerequisites') +
        '</p></div><div>' +
        actions +
        '<button data-action="tab" data-value="researchProjects">View projects</button></div></section><h3>Technology dependencies</h3><p class="muted">Select a node to inspect research channels. Lines connect actual prerequisite technologies; levels can be advanced repeatedly.</p><div class="tech-scroll" tabindex="0" aria-label="Technology dependency graph"><div class="tech-graph" style="width:' +
        width +
        'px;height:' +
        height +
        'px"><svg aria-hidden="true" width="' +
        width +
        '" height="' +
        height +
        '" viewBox="0 0 ' +
        width +
        ' ' +
        height +
        '" class="tech-edges">' +
        edges +
        '</svg>' +
        catalog
            .map((t) => {
                const pos = positions.get(t.id)!;
                const state = queued(t) ? 'queued' : unmet(t).length ? 'locked' : 'available';
                return (
                    '<button class="tech-node ' +
                    state +
                    (t.id === chosen.id ? ' active' : '') +
                    '" style="left:' +
                    pos.x +
                    'px;top:' +
                    pos.y +
                    'px;width:' +
                    nodeW +
                    'px;height:' +
                    nodeH +
                    'px" data-action="researchInspect" data-value="' +
                    esc(t.id) +
                    '" aria-pressed="' +
                    (t.id === chosen.id) +
                    '">' +
                    navIcon('research') +
                    '<span><b>' +
                    esc(t.name) +
                    '</b><small>Level ' +
                    (nation.tech[t.id] ?? 0) +
                    ' · ' +
                    state +
                    '</small></span></button>'
                );
            })
            .join('') +
        '</div></div>'
    );
}
