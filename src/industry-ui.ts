import { equipmentIcon, resourceIcon } from './ui-assets';
import { technologyGraph } from './ui-research-graph';
import { atWar } from './types';
import {
  DISCIPLINES,
  researchState,
  researchCatalog,
  setResearchFunding,
  setResearchAutomation,
  setDisciplineWeight,
  setOrganizationFunding,
  assignPublicInstitute,
  phaseRequirements,
  queueScientificProject,
  queueIndustrialResearch,
  configureResearchProject,
  cancelResearchProject,
  previewDesign,
  commissionDesign,
  adoptResearchOffer,
  licenseResearchModel,
  procureResearchEquipment,
  type DesignOptions,
} from './research-system';
import { MATERIALS, SECTORS, type IndustryProject, type Input } from './industry-types';
import type { Nation, Province, World } from './types';
import { queueIndustryProject, cancelIndustryProject, reserveDays } from './industrial-core';
import {
  queueLine,
  updateLine,
  cancelLine,
  switchLine,
  equipmentRequirements,
  queueRecycle,
  cancelEquipmentOrder,
} from './equipment';

const esc = (x: unknown) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const num = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });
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
const quantity = (id: string, value: number | '', min = 0, step = 1) =>
  `<input id="${id}" type="number" min="${min}" step="${step}" value="${value}">`;
const value = (id: string) =>
  document.querySelector<HTMLInputElement | HTMLSelectElement>('#' + id)?.value ?? '';
const number = (id: string) => (value(id).trim() ? Number(value(id)) : NaN);
const valid = (x: number) => Number.isFinite(x) && x >= 0;
const unavailable =
  '<p class="muted">Industrial accounts are not initialized for this campaign.</p>';

export function resourceLedger(nation: Nation): string {
  const state = nation.industry;
  if (!state) return unavailable;
  return (
    section('Material and energy ledger') +
    '<p class="muted">Normalized material units; daily flows reflect the last settled day. Forecast assumes the same net flow; energy is never stockpiled.</p>' +
    '<div class="resource-columns"><span>Material</span><span>Stock</span><span>Net / day</span><span>Reserve / status</span></div>' +
    inputs
      .map((key) => {
        const flow = state.flows[key];
        const incoming = flow.extraction + flow.imports + flow.produced;
        const outgoing = flow.exports + flow.used + flow.overflow;
        const balance = incoming - outgoing;
        const unmet = Math.max(0, flow.demand - flow.used);
        const days = reserveDays(nation, key);
        const duration = days === null ? '—' : num(days) + ' days';
        const stock =
          key === 'energy' ? 'Daily flow only' : num(nation.resources[key]) + ' units stored';
        return `<details class="industry-card resource-row" data-material="${key}"><summary><b>${resourceIcon(key)} ${names[key]}</b><span>${esc(stock)}</span><span class="${balance < 0 ? 'resource-shortage' : ''}">${balance >= 0 ? '+' : ''}${num(balance)}/d</span><span class="${unmet > 0 ? 'resource-shortage' : ''}">${duration}${unmet > 0 ? ' · SHORTAGE' : ''}</span></summary>
        ${row('Domestic extraction / production', num(flow.extraction) + ' / ' + num(flow.produced) + '/d')}
        ${row('Imports / exports', num(flow.imports) + ' / ' + num(flow.exports) + '/d')}
        ${row('Used / demanded', num(flow.used) + ' / ' + num(flow.demand) + '/d')}
        ${row('Unmet demand', num(unmet) + '/d')}${row('Overflow', num(flow.overflow) + '/d')}
        ${row('Reserve duration at net rate', duration)}
        ${Object.entries(flow.byUse)
          .map(([k, v]) => row(k, num(v) + '/d'))
          .join('')}
        ${key !== 'energy' ? field('Protected reserve (units)', quantity('reserve-' + key, state.reserve[key] ?? 0, 0, 0.1)) + btn('Set reserve', 'industryReserve', key) : ''}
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
        `<div class="industry-card"><b>${s}</b><div class="capacity-meter" role="meter" aria-label="${s} capacity used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(100 * Math.min(1, state.used[s] / Math.max(0.01, state.installed[s])))}"><span style="width:${100 * Math.min(1, state.used[s] / Math.max(0.01, state.installed[s]))}%"></span></div>${row('Installed / effective', num(state.installed[s]) + ' / ' + num(state.effective[s]))}${row('Used / idle', num(state.used[s]) + ' / ' + num(Math.max(0, state.effective[s] - state.used[s])))}${row('Capacity unavailable', num(Math.max(0, state.installed[s] - state.effective[s])))}</div>`,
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
          `<div class="industry-card"><b>${esc(p.kind)} · ${esc(w.provinces.find((v) => v.id === p.province)?.name ?? p.province)}</b>${row('Progress', num(p.progress) + ' / ' + num(p.work) + ' work')}${row('Amount', num(p.amount))}${btn('Locate site', 'locateProvince', p.province)}${btn('Cancel project', 'industryCancelProject', p.id)}</div>`,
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
      Object.entries(m.requires ?? {}).every(([id, level]) => (nation.tech[id] ?? 0) >= level),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const options = (selected = '', sector?: string) =>
    models
      .filter((m) => !sector || m.sector === sector)
      .map((m) => opt(m.id, m.name + ' · ' + m.sector, m.id === selected))
      .join('');
  return (
    section('Equipment production lines') +
    '<p class="muted">Assignments in work/day; output in equipment items/day. Quantity and stock targets are optional and mutually exclusive.</p>' +
    btn(
      state.automation ? 'Disable stock automation' : 'Enable stock automation',
      'industryAutomation',
    ) +
    `<div class="industry-card">${field('Equipment model', '<select id="industry-line-model">' + options() + '</select>')}${field('Assigned work/day', quantity('industry-line-capacity', 1, 0.1, 0.1))}${field('Quantity target (blank = continuous)', quantity('industry-line-target', '', 1))}${field('Stock target (blank = continuous)', quantity('industry-line-stock', '', 1))}${btn('Queue production line', 'industryQueueLine', '', models.length === 0)}</div>` +
    (state.lines
      .map((l) => {
        const m = state.models[l.model];
        const remaining = l.target === null ? null : Math.max(0, l.target - l.produced);
        const eta =
          remaining === null || l.output <= 0
            ? '—'
            : num(remaining / l.output) + ' days at last output';
        return `<div class="industry-card" data-line-id="${l.id}"><b>${equipmentIcon(m?.family ?? l.model)} ${esc(m?.name ?? l.model)}</b>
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
        ${field('Priority', quantity('line-priority-' + l.id, l.priority, 0))}
        ${field('Quantity target', quantity('line-target-' + l.id, l.target ?? '', 1))}
        ${field('Stock target', quantity('line-stock-' + l.id, l.stockTarget ?? '', 1))}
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

export function equipmentLedger(w: World, nation: Nation): string {
  const state = nation.industry;
  if (!state) return unavailable;
  const deployed: Record<string, number> = {};
  const reserved: Record<string, number> = {};
  const needed: Record<string, number> = {};
  const familyHeld: Record<string, number> = {};
  for (const job of nation.production)
    for (const [model, count] of Object.entries(job.equipment ?? {}))
      reserved[model] = (reserved[model] ?? 0) + count;
  for (const unit of w.units) {
    if (unit.tag !== nation.tag) continue;
    for (const [family, count] of Object.entries(equipmentRequirements(unit.brigades)))
      needed[family] = (needed[family] ?? 0) + count;
    for (const [model, count] of Object.entries(unit.equipment ?? {})) {
      deployed[model] = (deployed[model] ?? 0) + count;
      const family = state.models[model]?.family ?? model;
      familyHeld[family] = (familyHeld[family] ?? 0) + count;
    }
  }
  return (
    section('Equipment inventory · items') +
    section('Formation demand by family') +
    Object.entries(needed)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([family, count]) =>
        row(
          family + ' missing / required',
          num(Math.max(0, count - (familyHeld[family] ?? 0))) + ' / ' + num(count),
        ),
      )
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
          `<div class="industry-card"><b>${equipmentIcon(m.family)} ${esc(m.name)}</b><small>${esc(m.family)} · ${esc(m.provenance)}</small>${row('Stock / deployed / reserved', [state.inventory[m.id] ?? 0, deployed[m.id] ?? 0, reserved[m.id] ?? 0].map(num).join(' / '))}${row('Damaged / lost / recovered', [state.damaged[m.id] ?? 0, state.losses[m.id] ?? 0, state.recovered[m.id] ?? 0].map(num).join(' / '))}${(state.damaged[m.id] ?? 0) > 0 ? field('Recycle damaged items', quantity('recycle-' + m.id, 1, 1)) + btn('Recycle equipment', 'industryRecycle', m.id) : ''}</div>`,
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
    case 'industryAutomation':
      state.automation = !state.automation;
      return 'Industry automation ' + (state.automation ? 'enabled.' : 'disabled.');
    case 'industryReserve': {
      const input = inputs.find((k) => k === val && k !== 'energy');
      const amount = number('reserve-' + val);
      if (!input || !valid(amount) || amount > Number.MAX_SAFE_INTEGER)
        return 'Enter a finite nonnegative reserve.';
      state.reserve[input] = amount;
      return 'Protected reserve updated.';
    }
    case 'industryQueueProject': {
      const province = w.provinces.find(
        (p) => p.id === id && p.controller === tag && p.owner === tag && p.terrain !== 'sea',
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
      const target = number('industry-line-target');
      const stock = number('industry-line-stock');
      if (
        !state.models[model] ||
        !valid(capacity) ||
        capacity === 0 ||
        (value('industry-line-target') && (!Number.isInteger(target) || target <= 0)) ||
        (value('industry-line-stock') && (!Number.isInteger(stock) || stock <= 0)) ||
        (Number.isFinite(target) && Number.isFinite(stock))
      )
        return 'Choose a model, positive capacity and at most one valid target.';
      return result(
        queueLine(
          w,
          tag,
          model,
          capacity,
          Number.isFinite(target) ? target : undefined,
          Number.isFinite(stock) ? stock : undefined,
        ),
      );
    }
    case 'industryUpdateLine': {
      if (!line) return 'Line unavailable.';
      const capacity = number('line-capacity-' + id),
        priority = number('line-priority-' + id);
      const target = number('line-target-' + id),
        stock = number('line-stock-' + id);
      if (
        !valid(capacity) ||
        !valid(priority) ||
        !Number.isInteger(priority) ||
        (value('line-target-' + id) && (!Number.isInteger(target) || target <= 0)) ||
        (value('line-stock-' + id) && (!Number.isInteger(stock) || stock <= 0)) ||
        (Number.isFinite(target) && Number.isFinite(stock))
      )
        return 'Check capacity, priority and targets.';
      return result(
        updateLine(w, tag, id, {
          capacity,
          priority,
          target: Number.isFinite(target) ? target : null,
          stockTarget: Number.isFinite(stock) ? stock : null,
        }),
      );
    }
    case 'industryPauseLine':
      return line ? result(updateLine(w, tag, id, { paused: !line.paused })) : 'Line unavailable.';
    case 'industryLockLine':
      return line ? result(updateLine(w, tag, id, { locked: !line.locked })) : 'Line unavailable.';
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
      ${row('Channel / organization', p.channel + ' / ' + (p.organization ?? 'Public science'))}
      ${row('Phase / status', p.phase + ' / ' + (p.paused ? 'Paused' : p.bottleneck || 'Active'))}
      <progress class="research-progress" aria-label="Phase progress" value="${p.progress}" max="${phaseRequirements(p).work}"></progress>${row('Progress / phase work', num(p.progress) + ' / ' + num(phaseRequirements(p).work))}
      ${row('Last work / estimated phase days', num(p.lastWork) + ' / ' + (p.lastWork > 0 ? num(Math.ceil((phaseRequirements(p).work - p.progress) / p.lastWork)) : 'Blocked'))}
      <details class="research-settings"><summary>Advanced project settings</summary>
      ${field('Priority (0–10)', quantity('research-priority-' + p.id, p.priority, 0, 0.1))}
      ${field('Funding share (0–1)', quantity('research-project-funding-' + p.id, p.funding, 0, 0.05))}
      ${btn('Apply research settings', 'researchSystemConfigure', p.id)}</details>
      ${btn(p.paused ? 'Resume' : 'Pause', 'researchSystemPause', p.id)}
      ${btn('Cancel research project', 'researchSystemCancel', p.id)}
    </div>`;
    })
    .join('');
  const models = Object.values(nation.industry?.models ?? {});
  const partners = Object.values(w.nations).filter(
    (n) => n.tag !== nation.tag && !atWar(w, nation.tag, n.tag),
  );
  const partner = partners.find((n) => n.tag === researchPartner) ?? partners[0];
  const sellerModels = Object.values(partner?.industry?.models ?? {});
  const available = researchCatalog();
  const summary =
    section('Science and industrial R&D') +
    `<div class="metrics"><div><small>Research capacity</small><b>${num(s.capacity)}</b><small>work/day</small></div><div><small>Allocated work</small><b>${num(s.spent)}</b></div><div><small>Active projects</small><b>${s.projects.length}</b><small>${s.projects.filter((p) => p.bottleneck && !p.paused).length} constrained</small></div></div>`;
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
      (field(
        'Public funding share (0–1)',
        quantity('research-public-funding', s.publicFunding, 0, 0.05),
      ) +
        field(
          'Industrial funding share (0–1)',
          quantity('research-industrial-funding', s.industrialFunding, 0, 0.05),
        ) +
        btn('Apply funding', 'researchSystemFunding') +
        btn(
          s.publicAutomation ? 'Disable public automation' : 'Enable public automation',
          'researchSystemAutomation',
        ) +
        section('Scientific knowledge') +
        DISCIPLINES.map(
          (d) =>
            `<div class="industry-card"><b>${d}</b>${row('Knowledge level', num(s.knowledge[d]))}${field('Funding weight (0–10)', quantity('research-weight-' + d, s.disciplineWeights[d], 0, 0.1))}${btn('Set weight', 'researchSystemWeight', d)}${btn('Advance theory', 'researchSystemScience', d)}</div>`,
        ).join('') +
        section('Organizations') +
        s.organizations
          .map(
            (o) =>
              `<div class="industry-card"><b>${esc(o.name)}</b>${row('Sector / ownership', o.sector + ' / ' + o.ownership)}${row('Practical knowledge', num(o.practical))}${field('Funding share (0–1)', quantity('research-org-' + o.id, o.funding, 0, 0.05))}${btn('Set organization funding', 'researchSystemOrganization', o.id)}</div>`,
          )
          .join(''))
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
        section('Private design offers') +
        (s.offers
          .map(
            (o) =>
              `<div class="industry-card"><b>${esc(o.model.name)}</b>${row('Organization / status', o.organization + ' / ' + o.status)}${row('Adoption fee', num(o.fee) + ' funds')}${row('Work per item', num(o.model.work))}${btn('Adopt offer', 'researchSystemAdopt', o.model.id, o.status !== 'pending')}${btn('Decline offer', 'researchSystemDecline', o.model.id, o.status !== 'pending')}</div>`,
          )
          .join('') || '<p class="muted">No private design offers.</p>') +
        section('Foreign licensing and procurement') +
        (partner
          ? `<div class="industry-card">${field('Seller', '<select id="research-partner" data-input="researchPartner">' + partners.map((n) => opt(n.tag, n.name, n.tag === partner.tag)).join('') + '</select>')}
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
      '<select id="compare-base" data-input="compareModel">' + options(models, a.id) + '</select>',
    ) +
    field(
      'Alternative (same family)',
      '<select id="compare-other" data-input="compareModel">' + options(peers, b.id) + '</select>',
    ) +
    '</div><table class="compare-table"><thead><tr><th>Attribute</th><th>' +
    esc(a.name) +
    '</th><th>' +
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
    case 'researchSystemFunding': {
      const a = number('research-public-funding'),
        b = number('research-industrial-funding');
      if (![a, b].every((v) => valid(v) && v <= 1))
        return 'Funding shares must be between 0 and 1.';
      return result(
        setResearchFunding(w, tag, 'public', a) && setResearchFunding(w, tag, 'industrial', b),
      );
    }
    case 'researchSystemAutomation':
      return result(setResearchAutomation(w, tag, !s.publicAutomation));
    case 'researchSystemWeight': {
      const d = DISCIPLINES.find((v) => v === val);
      return result(!!d && setDisciplineWeight(w, tag, d, number('research-weight-' + d)));
    }
    case 'researchSystemOrganization': {
      const sector = SECTORS.find((v) => v === val);
      return result(
        !!sector && setOrganizationFunding(w, tag, sector, number('research-org-' + sector)),
      );
    }
    case 'researchSystemAssignInstitute':
      return result(
        !!p && assignPublicInstitute(w, tag, p.id, value('research-institute-' + p.id)),
      );
    case 'researchSystemScience':
      return result(queueScientificProject(w, tag, val));
    case 'researchSystemIndustrial':
      return result(queueIndustrialResearch(w, tag, val));
    case 'researchSystemConfigure':
      return result(
        !!p &&
          configureResearchProject(
            w,
            tag,
            p.id,
            number('research-priority-' + p.id),
            number('research-project-funding-' + p.id),
            p.paused,
          ),
      );
    case 'researchSystemPause':
      return result(
        !!p && configureResearchProject(w, tag, p.id, p.priority, p.funding, !p.paused),
      );
    case 'researchSystemCancel':
      return confirm('Cancel this research project?')
        ? result(cancelResearchProject(w, tag, Number(val)))
        : 'No change.';
    case 'researchSystemPreview':
    case 'researchSystemCommission': {
      const substitution = substitutions.find((v) => v === value('research-design-substitution'));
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
