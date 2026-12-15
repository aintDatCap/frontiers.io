import { formatManpower } from '../personnel/manpower';
import {
    createCustomSetup,
    validateCustomSetup,
    CUSTOM_TECH_OPTIONS,
    CUSTOM_DEPLOYMENT_OPTIONS,
    type CustomSetup,
} from '../custom';
import type { World } from '../types';
const esc = (x: unknown) =>
    String(x ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
const btn = (label: string, action: string, value: string | number = '', cls = '') =>
    `<button class="${cls}" data-action="${action}" data-value="${esc(value)}">${esc(label)}</button>`;
export function customCountryResults(w: World, d: CustomSetup, query = '') {
    const q = query.trim().toLowerCase();
    return (
        Object.values(w.nations)
            .filter(
                (x) =>
                    x.tag !== w.player &&
                    !d.relations.includes(x.tag) &&
                    (!q || x.tag.toLowerCase().includes(q) || x.name.toLowerCase().includes(q)),
            )
            .sort((a, b) => a.name.localeCompare(b.name))
            .slice(0, q ? 24 : 8)
            .map((x) => btn('Add ' + x.name, 'customRelationAdd', x.tag, 'list-row'))
            .join('') || '<p class="muted">No matching countries.</p>'
    );
}
export function customPage(w: World, d: CustomSetup, query = '') {
    const r = validateCustomSetup(w, d),
        n = w.nations[w.player],
        provs = w.provinces.filter(
            (p) => p.owner === w.player && p.controller === w.player && p.terrain !== 'sea',
        );
    const sites = [...provs].sort(
        (a, b) =>
            Number(b.id === n.capital) - Number(a.id === n.capital) ||
            b.vp - a.vp ||
            b.port - a.port ||
            a.name.localeCompare(b.name),
    );
    return `<div class="menu"><main class="menu-main custom-menu"><div class="kicker">CUSTOM GAME · ${esc(n.name)}</div><h2>Customize your campaign</h2><p class="muted">Allocate independent point budgets before starting. All deployments also cost actual stockpiles.</p><div class="metrics">${Object.entries(
        r.remaining,
    )
        .map(([k, v]) => `<div><small>${esc(k)}</small><b>${v} pts left</b></div>`)
        .join('')}</div>
 <div class="menu-grid"><section class="menu-panel"><h2>Diplomacy</h2><div class="line"><span>Neutrality reduction: ${d.neutralitySteps * 5}</span><div>${btn('−', 'customNeutral', -1)}${btn('+', 'customNeutral', 1)}</div></div><label class="field-label">Improve relations (4 points)<input id="customCountryQuery" value="${esc(query)}" placeholder="Country name or tag"></label><div id="customCountryResults">${customCountryResults(w, d, query)}</div>${d.relations.map((t) => `<div class="line"><b>${esc(w.nations[t]?.name)}</b>${btn('Remove', 'customRelationRemove', t)}</div>`).join('')}<h3>Technology</h3>${CUSTOM_TECH_OPTIONS.map((t) => `<div class="line"><span>${esc(t.name)} · ${t.points} pts</span>${btn(d.technology.includes(t.id) ? 'Remove' : 'Add', 'customTech', t.id)}</div>`).join('')}</section>
 <section class="menu-panel"><h2>Deployment</h2><label class="field-label">Formation<select id="customFormation">${CUSTOM_DEPLOYMENT_OPTIONS.map((t) => `<option value="${t.id}">${esc(t.name)} · ${t.points} pts · ${formatManpower(t.resources.manpower)} MP</option>`).join('')}</select></label><label class="field-label">Location<select id="customProvince">${sites.map((p) => `<option value="${p.id}">${esc(p.name)}${p.port ? ' · port' : ''}${p.airbase ? ' · air base' : ''}</option>`).join('')}</select></label>${btn('Add formation', 'customDeployAdd')}${d.deployments.map((x, i) => `<div class="line"><span>${esc(CUSTOM_DEPLOYMENT_OPTIONS.find((t) => t.id === x.item)?.name)} · ${esc(provs.find((p) => p.id === x.province)?.name)}</span>${btn('Remove', 'customDeployRemove', i)}</div>`).join('')}<h3>Resource cost</h3>${
     Object.entries(r.resources)
         .map(
             ([k, v]) =>
                 `<div class="line"><span>${esc(k)}</span><b>${k === 'manpower' ? formatManpower(v) : v}</b></div>`,
         )
         .join('') || '<p class="muted">No added formations.</p>'
 }
 ${r.errors.map((e) => `<p class="danger">${esc(e)}</p>`).join('')}<div class="menu-actions">${btn('Back', 'customBack')}${btn('Start customized game', 'customStart', '', 'primary')}</div></section></div></main></div>`;
}
