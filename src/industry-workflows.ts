import { MATERIALS, SECTORS, type Input } from './industry-types';
import type { Nation, World } from './types';
import { reserveDays } from './industrial-core';
import { industrialDemand } from './industrial-ai';
import { queueLine } from './equipment';
import {
  phaseRequirements,
  setPublicInstituteFunding,
  assignPublicInstitute,
  startStateProgram,
  researchCatalog,
} from './research-system';

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const inputs: Input[] = [...MATERIALS, 'energy', 'fuel', 'supplies', 'money'];
const display = (key: string) =>
  key === 'metal' ? 'Ferrous metals' : key === 'rares' ? 'Strategic alloys' : key;
let sectorFilter = '';
let sort = 'id';
const openForecasts = new Set<number>();
export function resetIndustryWorkflows() {
  sectorFilter = '';
  sort = 'id';
  openForecasts.clear();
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
function numeric(id: string, value: number, max: number, step = 0.1) {
  const input = el('input');
  input.id = id;
  input.type = 'number';
  input.min = '0';
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  return input;
}
function number(id: string) {
  const input = document.getElementById(id);
  return input instanceof HTMLInputElement && input.value.trim() ? Number(input.value) : NaN;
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
    (l) => !l.paused && /shortage|capacity|unavailable|no controlled port/i.test(l.bottleneck),
  ).length;
  if (blocked) items.push([blocked + ' constrained production lines', 'production']);
  const offers = n.researchSystem?.offers.filter((o) => o.status === 'pending').length ?? 0;
  if (offers) items.push([offers + ' design offers await adoption', 'researchDesigns']);
  if (!items.length) card.append(el('p', 'No severe economic alerts at last settlement.', 'muted'));
  for (const [label, tab] of items.slice(0, 12)) card.append(action(label + ' →', 'tab', tab));
  return card;
}
function production(panel: HTMLElement, w: World, n: Nation) {
  const s = n.industry;
  if (!s) return;
  const cards = [...panel.querySelectorAll<HTMLElement>('[data-line-id]')];
  const controls = el('div', '', 'industry-card');
  const sector = select(
    [['', 'All sectors'], ...SECTORS.map((k): [string, string] => [k, k])],
    sectorFilter,
  );
  sector.id = 'industry-line-filter';
  const order = select(
    [
      ['id', 'Creation order'],
      ['priority', 'Priority'],
      ['output', 'Actual output/day'],
      ['model', 'Model'],
    ],
    sort,
  );
  order.id = 'industry-line-sort';
  controls.append(field('Filter sector', sector), field('Sort lines', order));
  const group = el('div', '', 'industry-lines');
  const count = el('p', '', 'muted');
  count.setAttribute('role', 'status');
  controls.append(
    count,
    el(
      'p',
      'Forecasts extrapolate last settled rates; new orders, retooling, shortages and fractional carry may change the result. Requested demand is before allocation.',
      'muted',
    ),
  );
  const heading = [...panel.querySelectorAll('h3')].find(
    (h) => h.textContent === 'Recruitment and construction queue',
  );
  if (cards[0]) cards[0].before(controls, group);
  else if (heading) heading.before(controls, group);
  else panel.append(controls, group);
  const demand = industrialDemand(
    n,
    w.units.filter((u) => u.tag === n.tag),
    false,
  );
  const gaps = Object.keys(demand.targets)
    .map((family) => ({
      family,
      missing: Math.max(
        0,
        (demand.replacements[family] ?? 0) +
          (demand.training[family] ?? 0) -
          (demand.stock[family] ?? 0),
      ),
    }))
    .filter((x) => x.missing > 0);
  const plan = el('section', '', 'industry-card demand-plan');
  plan.append(
    el('h3', 'Replacement and recruitment demand'),
    el(
      'p',
      'Missing items after warehouse stock. Orders are suggestions; new lines compete for actual capacity and materials.',
      'muted',
    ),
  );
  for (const { family, missing } of gaps) {
    const item = el('div', '', 'line');
    item.append(el('b', family), el('span', fmt(missing) + ' missing'));
    const model = Object.values(s.models)
      .filter(
        (m) =>
          m.family === family &&
          (m.sector !== 'shipbuilding' || family === 'convoy') &&
          Object.entries(m.requires ?? {}).every(([id, l]) => (n.tech[id] ?? 0) >= l),
      )
      .sort((a, b) => a.work - b.work || a.id.localeCompare(b.id))[0];
    if (model) {
      const existing = s.lines.some(
        (l) =>
          s.models[l.model]?.family === family &&
          !l.paused &&
          (l.target === null || l.produced < l.target),
      );
      const add = action(
        existing ? 'Already in production' : 'Queue replacement line',
        'economyDemandLine',
        model.id,
      );
      add.disabled = existing || s.installed[model.sector] <= 0;
      item.append(add);
    }
    plan.append(item);
  }
  if (!gaps.length)
    plan.append(el('p', 'Current warehouse stock covers recorded demand.', 'muted'));
  controls.before(plan);
  const lines = cards.flatMap((card) => {
    const line = s.lines.find((l) => l.id === Number(card.dataset.lineId));
    if (!line) return [];
    const m = s.models[line.model];
    if (!m) return [];
    const remaining = line.target === null ? Infinity : Math.max(0, line.target - line.produced);
    const stockGap =
      line.stockTarget === null
        ? Infinity
        : Math.max(0, line.stockTarget - (s.inventory[line.model] ?? 0));
    const needed = Math.min(remaining, stockGap);
    const active =
      !line.paused &&
      line.capacity > 0 &&
      line.retool <= 0 &&
      needed > 0 &&
      Object.entries(m.requires ?? {}).every(([id, level]) => (n.tech[id] ?? 0) >= level) &&
      (m.sector !== 'shipbuilding' || Object.values(s.docks).some((d) => d.effective > 0));
    const requested = active
      ? Math.min(
          line.capacity,
          (Math.max(0, needed - line.carry) * m.work) / Math.max(0.15, line.efficiency),
        )
      : 0;
    const uniqueModel = s.lines.filter((l) => l.model === m.id).length === 1;
    const rates = inputs
      .filter((key) => (m.recipe[key] ?? 0) > 0)
      .map((key) => (s.flows[key].byUse['Equipment ' + m.id] ?? 0) / (m.recipe[key] ?? 1));
    const actualWork = uniqueModel && rates.length ? Math.min(...rates) : null;
    const forecast = active
      ? Math.min(
          needed,
          (requested * line.efficiency) / m.work,
          actualWork === null ? line.output : (actualWork * line.efficiency) / m.work,
        )
      : 0;
    const details = el('details', '', 'industry-forecast');
    details.open = openForecasts.has(line.id);
    details.addEventListener('toggle', () => {
      if (!details.isConnected) return;
      if (details.open) openForecasts.add(line.id);
      else openForecasts.delete(line.id);
    });
    details.append(
      el('summary', 'Demand, actual rate and forecast'),
      row('Last settled output', fmt(line.output) + ' items/day'),
      row('Forecast output at last rate', fmt(forecast) + ' items/day'),
      row(
        'Next day estimated completions',
        fmt(active ? Math.min(needed, Math.floor(forecast + line.carry + 1e-9)) : 0) + ' items',
      ),
      row(
        'Last allocated work',
        actualWork === null ? 'Model aggregate only' : fmt(actualWork) + ' work/day',
      ),
      row('Target outstanding', Number.isFinite(needed) ? fmt(needed) + ' items' : 'Continuous'),
      row(
        'Target forecast',
        needed === 0
          ? 'Target reached'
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
          fmt(s.flows[key].byUse['Equipment ' + m.id] ?? 0) + ' units/day',
        ),
      );
    }
    details.append(
      el(
        'p',
        'Actual resource use is recorded per model, not per line. A unique model line uses ledger work and current efficiency for fractional output; shared models fall back to last integer output. These model-use rows are not additive.',
        'muted',
      ),
    );
    card.append(details);
    card.dataset.sector = m.sector;
    card.dataset.priority = String(line.priority);
    card.dataset.output = String(line.output);
    return [{ card, line, m }];
  });
  const apply = () => {
    sectorFilter = sector.value;
    sort = order.value;
    lines.sort((a, b) =>
      sort === 'priority'
        ? b.line.priority - a.line.priority || a.line.id - b.line.id
        : sort === 'output'
          ? b.line.output - a.line.output || a.line.id - b.line.id
          : sort === 'model'
            ? a.m.name.localeCompare(b.m.name) || a.line.id - b.line.id
            : a.line.id - b.line.id,
    );
    let shown = 0;
    for (const { card, m } of lines) {
      card.hidden = !!sectorFilter && m.sector !== sectorFilter;
      if (!card.hidden) shown++;
      group.append(card);
    }
    count.textContent = shown + ' of ' + lines.length + ' production lines';
  };
  sector.addEventListener('change', apply);
  order.addEventListener('change', apply);
  apply();
}
function investment(panel: HTMLElement, w: World, n: Nation) {
  const s = n.industry;
  if (!s) return;
  const card = el('div', '', 'industry-card');
  card.append(
    el('h3', 'Civilian priorities'),
    el(
      'p',
      'Essentials are serviced first. Supply, investment and training policies govern competing civilian work; protected supply stock is a separate target.',
      'muted',
    ),
  );
  for (const key of ['supply', 'investment', 'training'] as const) {
    card.append(
      field(
        key + ' allocation weight (0–1)',
        numeric('civilian-priority-' + key, s.civilianPolicy[key], 1, 0.05),
      ),
    );
  }
  card.append(
    field(
      'Protected supply target (units)',
      numeric('civilian-supply-target', s.reserve.supplies ?? 0, Number.MAX_SAFE_INTEGER),
    ),
    action('Apply civilian priorities', 'economyCivilianPolicy'),
  );
  const title = [...panel.querySelectorAll('h3')].find(
    (h) => h.textContent === 'Largest industrial sites',
  );
  if (title) title.before(card);
  else panel.prepend(card);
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
    const eta =
      controlled && work > 0
        ? fmt(Math.max(0, project.work - project.progress) / work) + ' days at last rate'
        : controlled
          ? 'No work recorded last day'
          : 'Site not controlled';
    item.append(
      row('Last completed work', fmt(work) + ' work/day'),
      row('Completion forecast', eta),
    );
  }
}
function research(panel: HTMLElement, n: Nation) {
  const s = n.researchSystem;
  if (!s) return;
  const publicCard = el('div', '', 'industry-card public-institutes');
  publicCard.append(el('h3', 'Public research institutes'));
  for (const institute of s.publicInstitutes) {
    const card = el('div', '', 'industry-card');
    card.append(
      el('b', institute.name),
      row('Type', institute.kind.replaceAll('_', ' ')),
      row('Disciplines', institute.disciplines.join(', ')),
      field(
        'Institute funding (0–1)',
        numeric('institute-funding-' + institute.id, institute.funding, 1, 0.05),
      ),
      action('Set institute funding', 'economyInstituteFunding', institute.id),
    );
    publicCard.append(card);
  }
  const programCard = el('div', '', 'industry-card');
  programCard.append(
    el('h3', 'Joint state research programs'),
    el(
      'p',
      'Choose a technology and at least two organizations, including a public institute specializing in its discipline. Programs coordinate an existing or new project without duplicating research.',
      'muted',
    ),
  );
  const technologies = select(
    researchCatalog().map((t): [string, string] => [t.id, t.name]),
    '',
  );
  technologies.id = 'state-program-tech';
  technologies.selectedIndex = 0;
  programCard.append(field('Technology', technologies));
  const participants = el('fieldset');
  participants.append(el('legend', 'Participants'));
  for (const institution of [...s.publicInstitutes, ...s.organizations]) {
    const check = el('input');
    check.type = 'checkbox';
    check.value = institution.id;
    check.className = 'state-program-participant';
    participants.append(field(institution.name, check));
  }
  programCard.append(participants, action('Start state program', 'economyStartProgram'));
  for (const program of s.programs) {
    programCard.append(
      row(
        researchCatalog().find((t) => t.id === program.technology)?.name ?? program.technology,
        program.status,
      ),
      row(
        'Participants',
        program.participants
          .map(
            (id) =>
              [...s.publicInstitutes, ...s.organizations].find((o) => o.id === id)?.name ?? id,
          )
          .join(', '),
      ),
    );
  }
  const orgHeading = [...panel.querySelectorAll('h3')].find(
    (h) => h.textContent === 'Organizations',
  );
  if (orgHeading) orgHeading.before(publicCard, programCard);
  for (const o of s.organizations) {
    const button = [
      ...panel.querySelectorAll<HTMLButtonElement>('[data-action=researchSystemOrganization]'),
    ].find((b) => b.dataset.value === o.id);
    const card = button?.closest('.industry-card');
    if (card && o.experience)
      for (const [key, value] of Object.entries(o.experience))
        card.append(row(key + ' experience', fmt(value)));
  }
  for (const item of panel.querySelectorAll<HTMLElement>('[data-research-id]')) {
    const project = s.projects.find((p) => p.id === Number(item.dataset.researchId));
    if (!project) continue;
    const req = phaseRequirements(project);
    if (project.channel === 'public') {
      const choices =
        project.kind === 'science'
          ? s.publicInstitutes.filter((i) => i.disciplines.includes(project.discipline))
          : s.publicInstitutes;
      const institute = select(
        choices.map((i) => [i.id, i.name]),
        project.publicInstitute ?? '',
      );
      institute.id = 'project-institute-' + project.id;
      const button = action(
        'Assign public institute',
        'economyAssignInstitute',
        String(project.id),
      );
      const program = s.programs.some((p) => p.projectId === project.id && p.status === 'active');
      button.disabled = program || choices.length === 0;
      if (program) button.title = 'Institute assigned by active state program';
      (item.querySelector('.research-settings') ?? item).append(
        field('Public research institute', institute),
        button,
      );
    }
    item.append(
      row('Phase work', fmt(project.progress) + ' / ' + fmt(req.work) + ' work'),
      row(
        'Phase forecast',
        !project.paused && project.lastWork > 0
          ? fmt(Math.max(0, req.work - project.progress) / project.lastWork) +
              ' days at last allocated work (before research efficiency)'
          : 'No finite estimate',
      ),
    );
    for (const key of inputs)
      if (req.recipe[key])
        item.append(row(display(key) + ' per work', fmt(req.recipe[key] ?? 0) + ' units'));
  }
}
export function enhanceIndustryPanel(panel: HTMLElement, tab: string, w: World) {
  const n = w.nations[w.player];
  if (!n.industry) return;
  if (tab === 'overview' || tab === 'resources') panel.prepend(alerts(n));
  if (tab === 'production') production(panel, w, n);
  if (tab === 'industry') investment(panel, w, n);
  if (tab === 'researchPolicy' || tab === 'researchProjects') research(panel, n);
  for (const b of panel.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
    if (
      /^(industryCancel|researchSystemCancel|researchSystemDecline|industryRecycle|cancelTrade)/.test(
        b.dataset.action ?? '',
      )
    ) {
      b.classList.add('danger-btn');
      if (b.textContent === '×') b.setAttribute('aria-label', 'Cancel trade agreement');
    }
  }
}
export function handleWorkflowAction(w: World, key: string, value: string): string | undefined {
  const tag = w.player;
  if (key === 'economyDemandLine') {
    const n = w.nations[tag],
      s = n.industry,
      m = s?.models[value];
    if (!s || !m) return 'Model unavailable.';
    const d = industrialDemand(
      n,
      w.units.filter((u) => u.tag === tag),
      false,
    );
    const gap = Math.ceil(
      Math.max(
        0,
        (d.replacements[m.family] ?? 0) + (d.training[m.family] ?? 0) - (d.stock[m.family] ?? 0),
      ),
    );
    if (
      !gap ||
      s.lines.some(
        (l) =>
          s.models[l.model]?.family === m.family &&
          !l.paused &&
          (l.target === null || l.produced < l.target),
      )
    )
      return 'Demand already covered or queued.';
    const cap = Math.min(s.installed[m.sector], Math.max(0.1, (gap * m.work) / (30 * 0.35)));
    return queueLine(w, tag, m.id, cap, gap)
      ? 'Replacement line queued.'
      : 'No eligible production capacity.';
  }
  if (key === 'economyCivilianPolicy') return handleCivilianPolicy(w);
  if (key === 'economyInstituteFunding')
    return setPublicInstituteFunding(w, tag, value, number('institute-funding-' + value))
      ? 'Institute funding updated.'
      : 'Enter a funding share from 0 to 1.';
  if (key === 'economyAssignInstitute') {
    const select = document.getElementById('project-institute-' + value);
    return select instanceof HTMLSelectElement &&
      assignPublicInstitute(w, tag, Number(value), select.value)
      ? 'Research institute assigned.'
      : 'Institute must specialize in the project discipline and not be assigned by a state program.';
  }
  if (key === 'economyStartProgram') {
    const select = document.getElementById('state-program-tech');
    const participants = [
      ...document.querySelectorAll<HTMLInputElement>('.state-program-participant:checked'),
    ].map((e) => e.value);
    return select instanceof HTMLSelectElement &&
      startStateProgram(w, tag, select.value, participants) !== null
      ? 'Joint state research program started.'
      : 'Program rejected: check prerequisites, select at least two organizations including an eligible public institute, and avoid duplicate programs.';
  }
  return undefined;
}
function handleCivilianPolicy(w: World): string {
  const s = w.nations[w.player].industry;
  if (!s) return 'Industry not initialized.';
  const supply = number('civilian-priority-supply'),
    investment = number('civilian-priority-investment'),
    training = number('civilian-priority-training');
  const target = number('civilian-supply-target');
  if (
    ![supply, investment, training].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ||
    !Number.isFinite(target) ||
    target < 0 ||
    target > Number.MAX_SAFE_INTEGER
  )
    return 'Enter weights between 0 and 1 and a finite nonnegative reserve target.';
  s.civilianPolicy = { supply, investment, training };
  s.reserve.supplies = target;
  return 'Civilian priorities updated.';
}
