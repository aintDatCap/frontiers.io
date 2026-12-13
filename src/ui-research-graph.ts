import { researchCatalog, researchState, researchDomain } from './research-system';
import type { Nation } from './types';
import { equipmentIcon, industryIcon, researchIcon } from './ui-assets';

type Technology = ReturnType<typeof researchCatalog>[number];
const esc = (x: string) =>
    x.replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );

// Simulation-backed effects; design substitutions require a compatible model.
const benefits: Readonly<Record<string, string>> = {
    industry: 'Increases industrial productivity (up to +35%).',
    agriculture:
        'Reduces civilian goods demand: base demand is divided by 1 + 0.015 × technology level.',
    infantry: 'Improves applicable land brigade attack and defense.',
    armor: 'Improves armored combat stats; level 2 enables alloy-saving tank designs.',
    air: 'Improves air combat stats and range; level 2 enables mixed-construction fighter designs.',
    naval: 'Improves naval combat stats and range.',
    supply: 'Increases supply production efficiency.',
    education: 'Increases skilled workforce and leadership generation.',
    construction: 'Accelerates construction and industrial investment work.',
    logistics: 'Increases supply production efficiency.',
    refining: 'Improves refinery yield, up to 95%.',
    artillery: 'Improves artillery brigade attack and defense.',
    mechanization: 'Improves motorized and mechanized brigade attack and defense.',
    officer_training: 'Increases officer generation and combat effectiveness.',
    anti_tank: 'Improves anti-tank brigade attack, defense and piercing.',
    land_doctrine: 'Improves land combat effectiveness (+3% per level through level 20).',
    air_doctrine: 'Improves air combat effectiveness (+3% per level through level 20).',
    naval_doctrine: 'Improves naval combat effectiveness (+3% per level through level 20).',
    medicine: 'Improves wounded personnel recovery, capped at 85%.',
    extraction: 'Increases extraction output (up to +30%).',
    energy_efficiency: 'Reduces coal required per unit of power generated.',
    recycling: 'Increases recovered equipment materials.',
    material_efficiency: 'Level 1 enables alloy-saving designs, with extra energy and work costs.',
    standardization: 'Accelerates production-line efficiency gains through level 5.',
    synthetic_rubber: 'Level 1 enables synthetic rubber production and investment projects.',
    synthetic_fuel: 'Level 1 enables synthetic fuel production and investment projects.',
    mixed_airframe:
        'Level 1 enables aluminum-saving aircraft designs, with extra work and reduced speed.',
    electrical_substitution:
        'Level 1 enables copper-saving designs using aluminum, with extra work and lower reliability.',
};
const plateEquipment: Readonly<Record<string, string>> = {
    infantry: 'rifle',
    armor: 'armor',
    air: 'fighter',
    naval: 'destroyer',
    artillery: 'artillery',
    mechanization: 'truck',
    anti_tank: 'anti_tank',
    mixed_airframe: 'fighter',
};
const plateIndustry: Readonly<Record<string, string>> = {
    industry: 'civilian',
    construction: 'expand',
    refining: 'refinery',
    extraction: 'extract',
};
function illustration(t: Technology) {
    return plateEquipment[t.id]
        ? equipmentIcon(plateEquipment[t.id])
        : plateIndustry[t.id]
          ? industryIcon(plateIndustry[t.id])
          : researchIcon(researchDomain(t.id));
}
export function technologyGraph(nation: Nation, catalog: Technology[], selected: string): string {
    const research = researchState(nation);
    const active = research.projects;
    const byId = new Map(catalog.map((t) => [t.id, t]));
    const allById = new Map(researchCatalog().map((t) => [t.id, t]));
    const chosen = byId.get(selected) ?? catalog[0];
    if (!chosen) return '<p>No technologies available.</p>';
    const path = new Set<string>();
    const visit = (id: string) => {
        if (path.has(id)) return;
        path.add(id);
        for (const parent of Object.keys(allById.get(id)?.requires ?? {})) visit(parent);
    };
    visit(chosen.id);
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
    const nodeW = 248,
        nodeH = 84,
        dx = 300,
        dy = 96;
    const positions = new Map<string, { x: number; y: number }>();
    for (const [rank, group] of [...columns].sort(([a], [b]) => a - b)) {
        const parentY = (t: Technology) => {
            const ys = Object.keys(t.requires ?? {}).flatMap((id) => {
                const p = positions.get(id);
                return p ? [p.y] : [];
            });
            return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
        };
        group.sort((a, b) => parentY(a) - parentY(b));
        group.forEach((t, i) => positions.set(t.id, { x: 12 + dx * rank, y: 30 + dy * i }));
    }
    const width = Math.max(...columns.keys(), 0) * dx + nodeW + 24;
    const height = Math.max(...[...columns.values()].map((g) => g.length), 1) * dy + 30;
    const unmet = (t: Technology) =>
        Object.entries(t.requires ?? {}).filter(([id, l]) => (nation.tech[id] ?? 0) < l);
    const queued = (t: Technology) =>
        active.find((p) => p.kind === 'technology' && p.technology === t.id);
    const state = (t: Technology) =>
        (nation.tech[t.id] ?? 0) >= 100
            ? 'maxed'
            : queued(t)
              ? 'queued'
              : unmet(t).length
                ? 'locked'
                : 'available';
    const stateLabels = {
        maxed: 'Maximum level',
        queued: 'Project queued',
        locked: 'Needs prerequisites',
        available: 'Available',
    };
    const statusLabel = (t: Technology) => {
        const status = state(t);
        const project = queued(t);
        if (status !== 'queued' || !project) return stateLabels[status];
        if (project.paused) return 'Paused';
        if (project.priority === 0) return 'Priority zero';
        if (research.lastDay < 0) return 'Project queued';
        if (project.bottleneck)
            return 'Last: ' + project.bottleneck.replaceAll('_', ' ').replaceAll('-', ' ');
        return project.lastWork > 0 ? 'Worked last day' : 'Project queued';
    };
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
                const onPath = path.has(id) && path.has(t.id);
                return (
                    '<path class="tech-edge' +
                    (onPath ? ' dependency-path" stroke="#C5A46D" stroke-width="3' : '') +
                    '" d="M' +
                    x +
                    ' ' +
                    y +
                    ' H' +
                    mid +
                    ' V' +
                    ty +
                    ' H' +
                    tx +
                    '" />'
                );
            }),
        )
        .sort(
            (a, b) => Number(a.includes('dependency-path')) - Number(b.includes('dependency-path')),
        )
        .join('');
    const locked = !!queued(chosen) || (nation.tech[chosen.id] ?? 0) >= 100;
    const actions =
        '<button class="primary" data-action="researchSystemGoal" data-value="' +
        esc(chosen.id) +
        '" ' +
        (locked ? 'disabled' : '') +
        '>Set research goal</button>';
    return (
        '<section class="tech-inspector"><div class="tech-inspector-art">' +
        illustration(chosen) +
        '</div><div><h3>Selected technology · ' +
        esc(researchDomain(chosen.id)) +
        '</h3><h2>' +
        esc(chosen.name) +
        '</h2><p>Level ' +
        (nation.tech[chosen.id] ?? 0) +
        ' · ' +
        esc(statusLabel(chosen)) +
        '</p><p class="tech-benefit">' +
        esc(benefits[chosen.id] ?? 'Advances this technology by one level.') +
        '</p><p class="muted">Prerequisites: ' +
        (Object.entries(chosen.requires ?? {})
            .map(
                ([id, l]) =>
                    esc(allById.get(id)?.name ?? id) +
                    ' · Level ' +
                    (nation.tech[id] ?? 0) +
                    ' / ' +
                    l +
                    ((nation.tech[id] ?? 0) >= l ? ' (met)' : ' (required)'),
            )
            .join(' · ') || 'None') +
        '</p></div><div class="tech-inspector-actions">' +
        actions +
        '<button data-action="tab" data-value="researchProjects">View projects</button></div></section><h3>Technology dependencies</h3><p class="muted">Select a technical plate to trace its prerequisite path. Highlighted connections lead to the selected technology. Missing prerequisite levels are planned first when setting a goal.</p><div class="tech-scroll" tabindex="0" aria-label="Technology dependency graph"><div class="tech-graph" style="width:' +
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
                const status = state(t);
                return (
                    '<button class="tech-node tech-plate ' +
                    status +
                    (path.has(t.id) ? ' dependency-path' : '') +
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
                    '<span class="tech-plate-art">' +
                    illustration(t) +
                    '</span><span class="tech-plate-copy"><b>' +
                    esc(t.name) +
                    '</b><small>Level ' +
                    (nation.tech[t.id] ?? 0) +
                    ' · ' +
                    esc(statusLabel(t)) +
                    (path.has(t.id) && t.id !== chosen.id ? ' · Path' : '') +
                    '</small></span></button>'
                );
            })
            .join('') +
        '</div></div>'
    );
}
