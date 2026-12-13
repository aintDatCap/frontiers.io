import { researchCatalog } from './research-system';
import { provinceIndustrialCapacity } from './industrial-core';
import { resourceIcon, nationFlag } from './ui-assets';
import { primaryNav, secondaryNav, viewTitle, isMapView } from './ui-shell';
import {
  formatManpower,
  manpowerSummary,
  manpowerState,
  personnel,
  establishment,
  targetPersonnel,
  cancelProduction,
  disbandUnit,
  CONSCRIPTION,
  reinforcementPriority,
} from './manpower';
import { populationAt } from './population';
import { decodeMapData } from './map-raster';
import {
  ensureTheaters,
  configureTheater,
  addObjective,
  removeObjective,
  STANCES,
} from './theaters';
import { customPage } from './custom-ui';
import './style.css';
import {
  resourceLedger,
  industryPanel,
  productionLines,
  equipmentLedger,
  provinceIndustry,
  handleIndustryAction,
  researchPanel,
  modelComparison,
  handleResearchAction,
  setResearchPartner,
} from './industry-ui';
import {
  enhanceIndustryPanel,
  handleWorkflowAction,
  resetIndustryWorkflows,
} from './industry-workflows';
import { newWorld, tick, availableScenarios, resources, save, load, type MapData } from './game';
import { WarMap, type MapMode } from './map';
import { dateOf, atWar, type World, type Province, type Unit } from './types';
import { BUILD_ITEMS, queueProduction, buildPersonnel } from './economy';
import { equipmentReadiness, equipmentRequirements, queueRefit } from './equipment';
import { issueOrder, BRIGADES, battleDetails } from './military';
import {
  ensureStrategy,
  tradeOffer,
  addConvoy,
  setSpyMission,
  mobilize,
  setTradeEmbargo,
  cancelTrade,
} from './strategy';
import { ensureOperations, MISSIONS, orderMission, changeBrigades, assignHQ } from './operations';
import { loadLocalMap } from './local-map';
import { influence } from './diplomacy';
import {
  ensureGovernment,
  PARTIES,
  MINISTER_ROLES,
  MINISTERS,
  OCCUPATION_POLICIES,
  organizeParty,
  appointMinister,
  setOccupationPolicy,
  holdElection,
} from './government';
import {
  createCustomSetup,
  validateCustomSetup,
  applyCustomSetup,
  CUSTOM_TECH_OPTIONS,
  CUSTOM_DEPLOYMENT_OPTIONS,
  type CustomSetup,
} from './custom';
import { storeSave, readSave, hasSave } from './saves';
import { checkMap } from './validation';
import {
  ensureCampaign,
  DECISIONS,
  DIPLO_ACTIONS,
  takeDecision,
  diplomacyAction,
} from './campaign';
import {
  ensurePlans,
  createPlan,
  addPlanArrow,
  addPlanMarker,
  removePlan,
  removePlanItem,
  togglePlanVisibility,
  visibleProvinceIds,
} from './plans';

const root = document.querySelector<HTMLDivElement>('#app')!;
const esc = (x: unknown) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const color = (n: number) => '#' + n.toString(16).padStart(6, '0');
const button = (label: string, action: string, value: string | number = '', cls = '') =>
  `<button class="${cls}" data-action="${action}" data-value="${esc(value)}">${esc(label)}</button>`;
const bar = (v: number, cls = '') =>
  `<div class="meter ${cls}"><i style="width:${Math.min(100, Math.max(0, v))}%"></i></div>`;
const section = (s: string) => `<h3>${esc(s)}</h3>`;
let inspectorOpen = true;
let formDirty = false;
const preferenceKey = 'frontiers-ui-v4';
let preferences = { autoPauseWar: false, textSize: 14 };
try {
  const stored = JSON.parse(localStorage.getItem(preferenceKey) ?? '{}');
  preferences.autoPauseWar = stored.autoPauseWar === true;
  if ([14, 16, 18].includes(stored.textSize)) preferences.textSize = stored.textSize;
} catch {
  /* browser storage may be unavailable */
}
function applyPreferences() {
  document.documentElement.style.setProperty('--ui-text-size', preferences.textSize + 'px');
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(preferences));
  } catch {
    /* session-only */
  }
}
let comparedModel = '';
let selectedTech = 'industry';
let casualtyView = 'service';
let casualtyNation = '';
let data: MapData,
  fallbackData: MapData,
  localData: MapData | null = null,
  w: World,
  map: WarMap,
  selected = -1,
  unitId = -1,
  panel = 'overview',
  speed = 0,
  lastSpeed = 2,
  targetTag = 'FRA',
  moveMode = false,
  message = '',
  mapMode: MapMode = 'political',
  interval: number | undefined,
  menuScenario = '1936',
  menuNation = 'GER',
  search = '',
  lastRender = 0,
  isRunning = false;
let missionMode = '',
  tradeResource = 'coal',
  tradeAmount = 5,
  tradePrice = 0.2,
  tradeDirection = 'import',
  convoyOrigin = -1,
  spyMission = 'military',
  brigadeDraft: string[] = [],
  brigadeUnit = -1;
const n = () => w.nations[w.player];
const p = () => w.provinces.find((p) => p.id === selected);
const u = () => w.units.find((u) => u.id === unitId);
const byId = (id: string) => document.getElementById(id)!;
const modes: MapMode[] = [
  'political',
  'terrain',
  'supply',
  'industry',
  'diplomacy',
  'infrastructure',
  'victory',
  'weather',
];
const capitals = ['GER', 'SOV', 'ENG', 'FRA', 'USA', 'ITA', 'JAP', 'CHI'];
let customWorld: World | null = null,
  customDraft: CustomSetup | null = null;
let saved = false,
  planId = -1,
  planOrigin = -1,
  planMarker = false,
  fog = true;
function toast(text: string) {
  message = text;
  const el = document.getElementById('toast');
  if (el) {
    el.textContent = text;
    el.classList.add('visible');
    setTimeout(() => {
      if (el.textContent === text) el.classList.remove('visible');
    }, 3500);
  }
}
function menu() {
  if (!availableScenarios(data).some((s) => s.id === menuScenario))
    menuScenario = availableScenarios(data)[0].id;
  if (interval) clearInterval(interval);
  speed = 0;
  isRunning = false;
  map?.destroy();
  root.innerHTML = `<div class="menu"><div class="menu-bg"></div><main class="menu-main"><div class="kicker">GRAND STRATEGY • 1936–1948</div><h1>frontiers<em>.io</em></h1><p class="subtitle">A world in the balance.</p><div class="menu-grid"><section class="menu-panel"><h2>Choose your campaign</h2><div class="scenario-list">${availableScenarios(
    data,
  )
    .map(
      (s) =>
        `<button data-action="scenario" data-value="${s.id}" class="scenario ${s.id === menuScenario ? 'active' : ''}"><strong>${s.year}</strong><span>${esc(s.name)}</span><small>${new Date(Date.UTC(s.year, s.month, s.day)).toLocaleDateString('en-GB', { timeZone: 'UTC' })}</small></button>`,
    )
    .join(
      '',
    )}</div><label class="field-label">Map source<select id="chooseMap"><option value="fallback" ${data.source !== 'local-hoi3' ? 'selected' : ''}>Independent fallback geography</option>${localData ? '<option value="local-hoi3" ' + (data.source === 'local-hoi3' ? 'selected' : '') + '>Local HOI3 imported snapshot</option>' : ''}</select></label><div class="warning">Independent reimplementation • approximate historical setup and mechanics.</div></section><section class="menu-panel"><h2>Choose your nation</h2><div class="nation-tiles">${capitals
    .filter((t) => data.capitals[t] !== undefined)
    .map(
      (t) =>
        `<button class="nation-tile ${menuNation === t ? 'active' : ''}" data-action="menuNation" data-value="${t}"><span class="tag">${nationFlag(t)} ${t}</span>${esc(data.names[t])}</button>`,
    )
    .join(
      '',
    )}</div><label class="field-label">All playable nations<select id="chooseNation">${Object.keys(
    data.capitals,
  )
    .sort((a, b) => data.names[a].localeCompare(data.names[b]))
    .map(
      (t) =>
        `<option value="${t}" ${t === menuNation ? 'selected' : ''}>${esc(data.names[t])}</option>`,
    )
    .join(
      '',
    )}</select></label><div class="menu-actions">${button('Begin campaign', 'start', '', 'primary')}${button('Custom setup', 'customOpen')}${button('Load save', 'import')}${saved ? button('Continue', 'continue') : ''}</div></section></div><footer>frontiers.io / DEVELOPMENT BUILD · TypeScript + PixiJS + Three.js · Map data: ${data.source === 'local-hoi3' ? 'Local installation' : 'Natural Earth'}</footer></main></div><input type="file" id="file" accept=".json" hidden>`;
  bindFile();
}
async function begin(world: World) {
  const source = world.mapSource === 'local-hoi3' ? localData : fallbackData;
  if (!source) throw Error('The local map required by this save is not installed.');
  checkMap(world, source);
  if (interval) clearInterval(interval);
  if (isRunning) map?.destroy();
  data = source;
  w = world;
  resetIndustryWorkflows();
  applyPreferences();
  speed = 0;
  lastSpeed = 2;
  selected = n().capital;
  unitId = -1;
  panel = 'overview';
  inspectorOpen = true;
  formDirty = false;
  selectedTech = 'industry';
  targetTag =
    Object.keys(w.nations).find((t) => t !== w.player && t === 'FRA') ??
    Object.keys(w.nations).find((t) => t !== w.player)!;
  moveMode = false;
  missionMode = '';
  brigadeUnit = -1;
  mapMode = 'political';
  isRunning = true;
  root.innerHTML = `<div class="game"><header class="topbar"><div class="brand"><b>frontiers<span>.io</span></b><small>COMMAND INTERFACE</small></div><div id="national" class="national"></div><div id="stocks" class="stocks"></div><div id="clock" class="clock"></div></header><nav id="nav" class="nav" aria-label="Main command areas"></nav><main class="workspace"><aside id="left" class="left sidebar"></aside><div class="map-area"><div id="map"></div><div class="map-top"><div id="map-label" class="map-label">POLITICAL MAP</div><div class="map-tools">${button('⌖ Capital', 'capital')}${button('−', 'zoom', -1)}${button('+', 'zoom', 1)}${button('World', 'worldView')}</div></div><div id="hover" class="hover"></div><div class="map-bottom"><div id="modes" class="modes"></div><small>Drag / WASD to pan · Wheel to zoom · Right-click to order · <a class="map-credits" href="/map-credits.txt" target="_blank" rel="noopener noreferrer">Map data credits</a></small></div></div><section id="right" class="right sidebar" aria-label="Management"></section><div id="toast" class="toast" role="status" aria-live="polite"></div></main><footer class="statusbar"><div id="status"></div><div class="save-tools">${button('Save', 'save')}${button('Export', 'export')}${button('Load', 'import')}${button('Main menu', 'menu')}</div></footer><input type="file" id="file" accept=".json" hidden></div>`;
  planId = -1;
  planOrigin = -1;
  planMarker = false;
  map = new WarMap(w, data.raster);
  map.fog = fog;
  await map.init(byId('map'));
  map.selected = selected;
  map.onSelect = (province, stack) => {
    if (planOrigin >= 0) {
      addPlanArrow(w, planId, planOrigin, province.id);
      planOrigin = -1;
      map.drawOverlay();
      renderRight();
      return;
    }
    if (planMarker) {
      planMarker = false;
      const label = prompt('Marker label', province.name);
      if (label !== null) addPlanMarker(w, planId, province.id, label);
      map.drawOverlay();
      renderRight();
      return;
    }
    if ((moveMode || missionMode) && u()?.tag === w.player) {
      sendOrder(province);
      moveMode = false;
      return;
    }
    inspectorOpen = true;
    byId('right').parentElement!.classList.remove('inspector-closed');
    selected = province.id;
    unitId = stack?.id ?? -1;
    map.selected = selected;
    map.unit = unitId;
    map.drawOverlay();
    renderLeft();
    if (['army', 'industry', 'production'].includes(panel)) renderRight();
  };
  map.onOrder = sendOrder;
  map.onHover = (province) => {
    byId('hover').textContent = province
      ? province.name +
        ' · ' +
        (w.nations[province.controller]?.name ?? 'International waters') +
        ' · ' +
        province.terrain
      : '';
  };
  bindFile();
  render();
  map.redraw();
  if (interval) clearInterval(interval);
  interval = window.setInterval(loop, 180);
}
function sendOrder(province: Province) {
  const unit = u();
  if (!unit || unit.tag !== w.player) {
    toast('Select one of your units first.');
    return;
  }
  if (missionMode) {
    const mission = missionMode;
    missionMode = '';
    toast(
      orderMission(w, unit.id, province.id, mission)
        ? 'Mission ordered: ' + mission.replaceAll('_', ' ')
        : 'Invalid mission target.',
    );
    map.drawOverlay();
    renderLeft();
    renderRight();
    return;
  }
  if (issueOrder(w, unit.id, province.id)) {
    toast('Order issued: ' + unit.name + ' → ' + province.name);
    moveMode = false;
    map.drawOverlay();
    renderLeft();
  } else toast('No valid route. Check access, terrain and war status.');
}
function render() {
  if (!isRunning) return;
  renderTop();
  renderLeft();
  renderRight();
  renderModes();
}
function renderTop() {
  const focus =
    document.activeElement instanceof HTMLElement && document.activeElement.closest('.topbar, #nav')
      ? document.activeElement
      : null;
  const a = n();
  byId('national').innerHTML =
    `<span class="nation-chip" style="--nation:${color(a.color)}">${nationFlag(a.tag)}<small>${a.tag}</small></span><div><strong>${esc(a.name)}</strong><small>${esc(a.faction || 'Non-aligned')}</small></div>`;
  const mp = manpowerSummary(w, a);
  const mpTitle = [
    'Available: ' + fmt(mp.available),
    'Daily recruitment: ' + fmt(mp.daily),
    'National population: ' + fmt(mp.nationalPopulation),
    'Controlled population: ' + fmt(mp.population),
    'Recruitable: ' + fmt(mp.recruitable),
    'Army: ' + fmt(mp.byKind.land + mp.byKind.hq),
    'Air force: ' + fmt(mp.byKind.air),
    'Navy: ' + fmt(mp.byKind.naval),
    'Training: ' + fmt(mp.training),
    'Replacements needed: ' + fmt(mp.replacements),
    'Recovering: ' + fmt(mp.recovering),
  ].join('\n');
  byId('stocks').innerHTML =
    '' +
    resources
      .map((r) =>
        r === 'manpower'
          ? `<button class="stock" data-action="tab" data-value="ledger" title="${esc(mpTitle)}" aria-label="Manpower: ${fmt(mp.available)}; open personnel ledger"><small>${resourceIcon(r)} MP</small><b>${formatManpower(mp.available)}</b><small class="mp-delta ${mp.daily < 0 ? 'danger' : ''}">${mp.daily >= 0 ? '+' : ''}${formatManpower(mp.daily)}/d</small></button>`
          : `<div class="stock ${a.industry && a.industry.flows[r].demand > a.industry.flows[r].used ? 'shortage' : ''}" title="${esc(r === 'energy' ? 'Daily energy used / generated (flow)' : r + ' stock, normalized units')}"><small>${resourceIcon(r)} ${{ energy: '⚡/d', coal: 'COAL', metal: 'FER', rares: 'ALLOY', aluminum: 'AL', copper: 'CU', rubber: 'RUB', oil: 'OIL', fuel: 'FUEL', supplies: 'SUP', money: '£' }[r]}</small><b>${r === 'energy' ? fmt(a.industry?.flows.energy.used ?? 0) + '/' + fmt(a.industry?.flows.energy.produced ?? 0) : fmt(a.resources[r])}</b></div>`,
      )
      .join('');
  const d = dateOf(w);
  byId('clock').innerHTML =
    `<div class="date"><b>${d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })}</b><small>${String(d.getUTCHours()).padStart(2, '0')}:00 UTC</small></div><div class="speed">${button(speed ? 'Ⅱ' : '▶', 'pause', '', speed ? '' : 'active')}${[1, 2, 3, 4, 5].map((i) => button(String(i), 'speed', i, speed === i ? 'active' : '')).join('')}${button('⏭', 'step')}</div>`;
  const nav = primaryNav(panel);
  if (byId('nav').dataset.view !== panel) {
    byId('nav').innerHTML = nav;
    byId('nav').dataset.view = panel;
  }
  byId('status').textContent =
    (speed ? 'Running ×' + speed : 'Paused') +
    '  ·  ' +
    w.wars.length +
    ' active wars  ·  ' +
    w.units.length +
    ' formations  ·  ' +
    w.provinces.filter((p) => p.terrain !== 'sea').length +
    ' land provinces';
  if (focus && !focus.isConnected && focus.dataset.action) {
    const controls = document.querySelectorAll<HTMLElement>(
      '.topbar [data-action], #nav [data-action]',
    );
    [...controls]
      .find(
        (candidate) =>
          candidate.dataset.action === focus.dataset.action &&
          candidate.dataset.value === focus.dataset.value,
      )
      ?.focus({ preventScroll: true });
  }
}
function renderModes() {
  byId('modes').innerHTML = modes
    .map((m) => button(m, 'mode', m, mapMode === m ? 'active' : ''))
    .join('');
  byId('map-label').textContent = mapMode.toUpperCase() + ' MAP';
}
function renderLeft() {
  const province = p(),
    unit = u();
  if (!province) {
    byId('left').innerHTML = '<p class="muted">Select a province.</p>';
    return;
  }
  const own = province.controller === w.player,
    nation = w.nations[province.controller];
  const visible = !fog || visibleProvinceIds(w, w.player).has(province.id);
  const stack = w.units.filter(
    (v) => v.province === province.id && (visible || v.tag === w.player),
  );
  byId('left').innerHTML =
    `<div class="panel-header"><div class="eyebrow">PROVINCE / ${province.id} ${button(inspectorOpen ? '−' : '+', 'toggleInspector', '', 'inspector-toggle')}</div><h2>${esc(province.name)}</h2><span class="muted">${nation ? nationFlag(nation.tag) : ''} ${esc(nation?.name ?? 'International waters')} · ${esc(province.terrain)}</span></div><div class="panel-body"><div class="metrics"><div><small>Industry</small><b>${fmt(provinceIndustrialCapacity(province))}</b></div><div><small>Victory</small><b>${province.vp}</b></div><div><small>Supply</small><b>${fmt(province.supply)}%</b></div></div><div class="line"><span>Population</span><b title="${fmt(populationAt(w, province))}">${formatManpower(populationAt(w, province))}</b></div><div class="line"><span>Infrastructure</span><b>${fmt(province.infrastructure)}%</b></div>${bar(province.infrastructure)}<div class="line"><span>Port / Airbase / Fort</span><b>${province.port} / ${province.airbase} / ${province.fort}</b></div><div class="line"><span>Owner</span><b>${esc(w.nations[province.owner]?.name ?? '—')}</b></div>${visible ? provinceIndustry(province) : ''}${own ? button('Invest in province', 'tab', 'industry', 'wide') : button('Diplomatic view', 'provinceDiplomacy', province.controller, 'wide')}${own ? button('Build in province', 'tab', 'production', 'wide') : ''}<h3>Formations <span class="muted">${stack.length}</span></h3>${stack.map((v) => `<button class="unit-row ${v.id === unitId ? 'active' : ''}" data-action="unit" data-value="${v.id}"><span class="unit-icon ${v.kind}">${v.kind === 'land' ? '×' : v.kind === 'hq' ? 'HQ' : v.kind === 'air' ? '✈' : '≈'}</span><span><b>${esc(v.name)}</b><small>${v.tag} · ${v.kind} · ${fmt(v.organization)}% org</small></span></button>`).join('') || '<p class="muted">No formations stationed here.</p>'}${unit ? `<h3>Selected formation</h3><div class="line"><b>${esc(unit.name)}</b></div><div class="line"><span>Strength</span><b>${fmt(unit.strength)}%</b></div>${bar(unit.strength)}<div class="line"><span>Personnel</span><b>${fmt(personnel(unit))} / ${fmt(establishment(unit.brigades))}</b></div>${unitEquipment(unit)}<div class="line"><span>Organization</span><b>${fmt(unit.organization)}%</b></div>${bar(unit.organization, 'blue')}<div class="line"><span>Supplies / Fuel</span><b>${fmt(unit.supply)} / ${fmt(unit.fuel)}</b></div><div class="line"><span>Brigades</span><b>${unit.brigades.length}</b></div><p class="muted">${unit.brigades.map(esc).join(' · ')}</p><p class="muted">${unit.order.length ? 'En route: ' + esc(w.provinces.find((p) => p.id === unit.order.at(-1))?.name) + ' (' + unit.order.length + ' steps)' : 'Standing by'}</p>${unit.tag === w.player ? `<div class="row-actions">${button(moveMode ? 'Choose destination…' : 'Move / attack', 'move', '', moveMode ? 'active' : 'primary')}${button('Halt', 'halt')}</div>${button('Manage formation', 'tab', 'army', 'wide')}` : ''}` : ''}</div>`;
}
const range = (key: string, value: number, action: string) =>
  `<label class="range"><span>${esc(key)} <b>${fmt(value)}</b></span><input type="range" min="0" max="100" step="1" value="${value}" data-input="${action}" data-key="${key}"></label>`;
function renderRight() {
  const a = n(),
    st = ensureStrategy(w),
    ops = ensureOperations(w);
  let html = '';
  const heading = viewTitle(panel);
  const owned = w.provinces.filter((p) => p.controller === w.player && p.terrain !== 'sea');
  const enemy = Object.values(w.nations).filter((b) => atWar(w, a.tag, b.tag));
  const units = w.units.filter((u) => u.tag === w.player);
  const allNations = Object.values(w.nations).sort((a, b) => a.name.localeCompare(b.name));
  const target = w.nations[targetTag];
  const tradeBlocked =
    !!target &&
    (atWar(w, a.tag, target.tag) ||
      a.laws['embargo:' + target.tag] === 'true' ||
      target.laws['embargo:' + a.tag] === 'true' ||
      [a, target].some((n) => ['closed', 'embargo', 'autarky'].includes(n.laws.trade)));
  switch (panel) {
    case 'overview':
      html = `<div class="callout"><div class="eyebrow">NATIONAL COMMAND</div><h2>${esc(a.name)}</h2><p>${a.faction ? esc(a.faction) + ' member' : 'Non-aligned nation'}</p></div><div class="metrics"><div><small>Land</small><b>${owned.length}</b></div><div><small>Forces</small><b>${units.length}</b></div><div><small>VP</small><b>${owned.reduce((s, p) => s + p.vp, 0)}</b></div></div>${section('National situation')}<div class="line"><span>National unity</span><b>${fmt(a.unity)}%</b></div>${bar(a.unity)}<div class="line"><span>Dissent</span><b>${fmt(a.dissent)}%</b></div>${bar(a.dissent, 'red')}<div class="line"><span>Neutrality</span><b>${fmt(a.neutrality)}%</b></div>${bar(a.neutrality, 'blue')}<div class="line"><span>Leadership</span><b>${a.leadership.toFixed(1)}</b></div>${section('At war')}${enemy.map((b) => `<button class="list-row" data-action="diplomacyTarget" data-value="${b.tag}"><span>${nationFlag(b.tag)} ${esc(b.name)}</span><span class="danger">AT WAR</span></button>`).join('') || '<p class="muted">Your nation is at peace.</p>'}${section('Campaign objectives')}<p class="muted">Secure strategic cities, sustain your war economy, and defeat opposing coalitions. The campaign is a sandbox.</p>${button('Find a province', 'tab', 'army', 'wide')}`;
      break;
    case 'preferences':
      html = `<div class="industry-card"><h3>Campaign preferences</h3><label class="field-label"><span>Auto-pause when a new war involves your nation</span><input type="checkbox" data-input="autoPauseWar" ${preferences.autoPauseWar ? 'checked' : ''}></label><label class="field-label">Management text size<select data-input="uiTextSize">${[14, 16, 18].map((v) => `<option value="${v}" ${v === preferences.textSize ? 'selected' : ''}>${v}px</option>`).join('')}</select></label><p class="muted">Ctrl/Cmd+K: global search · Esc: return to map · Space: pause · 1–5: speed</p></div>`;
      break;
    case 'search':
      html = `<label class="field-label">Find a province, nation, formation, technology or model<input id="provinceSearch" data-input="search" value="${esc(search)}" placeholder="Search the campaign…"></label><div id="searchResults">${searchResults()}</div>`;
      break;
    case 'resources':
      html = resourceLedger(a) + button('Manage trades', 'tab', 'diplomacy', 'wide');
      break;
    case 'industry':
      html = industryPanel(w, a, p());
      break;
    case 'production': {
      const buildProvince =
        p()?.controller === w.player ? p()! : w.provinces.find((p) => p.id === a.capital)!;
      html =
        productionLines(a) +
        `${section('Recruitment and construction queue')}${a.production.map((j) => `<div class="queue"><div class="line"><b>${esc(BUILD_ITEMS.find((b) => b.id === j.item)?.name ?? j.item)}${j.reserve ? ' (reserve)' : ''}</b>${button('×', 'cancelProduction', j.id)}</div>${bar((j.progress / j.days) * 100)}<small>${j.progress.toFixed(1)} / ${j.days} days · ${j.reservedPersonnel ? formatManpower(j.reservedPersonnel) + ' MP · ' : ''}${esc(w.provinces.find((p) => p.id === j.province)?.name)}</small></div>`).join('') || '<p class="muted">Queue is empty.</p>'}${section('Build at ' + buildProvince.name)}${BUILD_ITEMS.map((b) => `<button class="list-row" data-action="build" data-value="${b.id}" ${(b.manpower ?? 0) > a.resources.manpower ? 'disabled' : ''}><span><b>${esc(b.name)}</b><small>${b.days} training/build days${b.manpower ? ' · ' + formatManpower(b.manpower) + ' MP' : ''}</small></span><span>＋</span></button>${b.kind === 'land' && a.laws.mobilization !== 'mobilized' ? `<button class="list-row" data-action="buildReserve" data-value="${b.id}" ${buildPersonnel(b, true) > a.resources.manpower ? 'disabled' : ''}><span><small>Reserve · ${formatManpower(buildPersonnel(b, true))} MP</small></span><span>＋</span></button>` : ''}`).join('')}`;
      break;
    }
    case 'technology':
    case 'researchProjects':
    case 'researchDesigns':
    case 'researchPolicy':
      html = researchPanel(w, a, panel, selectedTech, comparedModel);
      break;
    case 'politics':
      html =
        `<div class="metrics"><div><small>Unity</small><b>${fmt(a.unity)}%</b></div><div><small>Dissent</small><b>${fmt(a.dissent)}%</b></div><div><small>Officers</small><b>${fmt(a.officers)}</b></div></div>${section('National laws')}${Object.entries(
          {
            economy: ['civilian', 'basic', 'full', 'war', 'total'],
            conscription: [
              'volunteer',
              'one-year',
              'two-year',
              'three-year',
              'service',
              'emergency',
            ],
            trade: ['free', 'restricted', 'closed'],
            press: ['free', 'censored', 'state'],
            mobilization: ['reserve', 'mobilized'],
          },
        )
          .map(
            ([k, opts]) =>
              `<label class="field-label">${k}<select data-input="law" data-key="${k}">${opts.map((v) => `<option value="${v}" ${v === a.laws[k] ? 'selected' : ''}>${v}${k === 'conscription' ? ' · ' + (CONSCRIPTION[v] * 100).toFixed(1) + '%' : ''}</option>`).join('')}</select></label>`,
          )
          .join(
            '',
          )}<p class="muted">Conscription determines the recruitable population. Higher laws mobilize people gradually and reduce industrial efficiency.</p><div class="row-actions">${button(a.laws.mobilization === 'mobilized' ? 'Mobilized' : 'Mobilize reserves', 'mobilize')}${button('Demobilize', 'demobilize')}</div>${section('Government')}` +
        button(a.ai ? 'Disable automation' : 'Enable automation', 'automation', '', 'wide') +
        section('Leadership allocation') +
        Object.entries(a.leadershipBudget)
          .map(([k, v]) => range(k, v, 'leadership'))
          .join('');
      break;
    case 'diplomacy':
      html = `<label class="field-label">Diplomatic partner<select id="targetTag" data-input="target">${allNations
        .filter((b) => b.tag !== a.tag)
        .map(
          (b) =>
            `<option value="${b.tag}" ${b.tag === targetTag ? 'selected' : ''}>${esc(b.name)}</option>`,
        )
        .join('')}</select></label>${
        target
          ? `<div class="callout"><h2>${nationFlag(target.tag)} ${esc(target.name)}</h2><p>${esc(target.faction || 'Non-aligned')} · ${atWar(w, a.tag, target.tag) ? 'At war' : 'At peace'}</p></div><div class="line"><span>Relations</span><b>${fmt(a.relations[target.tag] ?? 0)}</b></div><div class="line"><span>Neutrality</span><b>${fmt(target.neutrality)}%</b></div><div class="line"><span>National unity</span><b>${fmt(target.unity)}%</b></div><div class="row-actions">${button('Locate capital', 'targetCapital')}${button('Influence', 'influence')}</div>${atWar(w, a.tag, target.tag) ? button('Make peace', 'peace', '', 'wide') : button('Declare war', 'war', '', 'danger-btn wide')}<p class="muted">War declarations and influence use simplified campaign rules.</p>${section('Trade agreement')}<div class="industry-card"><p>${a.laws['embargo:' + target.tag] === 'true' ? 'Your embargo is active.' : target.laws['embargo:' + a.tag] === 'true' ? 'Partner embargo is active.' : tradeBlocked ? 'Trade blocked by war or trade law.' : 'Trade subject to route, relations, stock and funds.'}</p>${button(a.laws['embargo:' + target.tag] === 'true' ? 'Lift embargo' : 'Impose embargo', 'tradeEmbargo', target.tag, a.laws['embargo:' + target.tag] === 'true' ? '' : 'danger-btn')}</div><div class="line"><span>Diplomatic points</span><b>${(st.diplomaticPoints[a.tag] ?? 0).toFixed(1)}</b></div><label class="field-label">Direction<select data-input="tradeDirection"><option value="import" ${tradeDirection === 'import' ? 'selected' : ''}>Import from partner</option><option value="export" ${tradeDirection === 'export' ? 'selected' : ''}>Export to partner</option></select></label><label class="field-label">Resource<select data-input="tradeResource">${resources
              .filter((r) => r !== 'energy' && r !== 'money' && r !== 'manpower')
              .map(
                (r) => '<option ' + (r === tradeResource ? 'selected' : '') + '>' + r + '</option>',
              )
              .join(
                '',
              )}</select></label><div class="two-fields"><label class="field-label">Units/day<input type="number" min="0.1" max="1000" step="0.1" value="${tradeAmount}" data-input="tradeAmount"></label><label class="field-label">Price/unit<input type="number" min="0.01" step="0.01" value="${tradePrice}" data-input="tradePrice"></label></div>${tradeBlocked ? '<button class="wide" disabled title="Trade blocked by war, embargo or trade law">Create trade</button>' : button('Create trade', 'trade', '', 'wide')}${st.trades
              .filter((t) => t.from === a.tag || t.to === a.tag)
              .map(
                (t) =>
                  `<div class="industry-card"><div class="line"><span>${esc(t.from)} → ${esc(t.to)} · ${esc(t.resource)}</span>${button('Cancel trade', 'cancelTrade', [t.from, t.to, t.resource].join(':'), 'danger-btn')}</div><small>Delivered ${(t.delivered ?? 0).toFixed(2)} / ${t.amount} units/day · Lost ${(t.lost ?? 0).toFixed(2)} · Paid ${(t.paid ?? 0).toFixed(2)} funds · ${esc(t.mode ?? 'Route pending')} · ${esc(t.reason ?? '')}</small></div>`,
              )
              .join('')}`
          : ''
      }${section('Global conflicts')}${w.wars.map((k) => `<div class="line"><span>${esc(k.replace(':', ' vs '))}</span><span class="danger">WAR</span></div>`).join('') || '<p class="muted">No active wars.</p>'}`;
      break;
    case 'intelligence':
      html = `<div class="metrics"><div><small>Domestic</small><b>${(a.spies[a.tag] ?? 0).toFixed(1)}</b></div><div><small>Foreign</small><b>${Object.keys(a.spies).length - Number(a.spies[a.tag] !== undefined)}</b></div></div>${range('espionage', a.leadershipBudget.espionage, 'leadership')}${section('Assign mission')}<label class="field-label">Target<select data-input="spyTarget">${allNations.map((b) => '<option value="' + b.tag + '" ' + (b.tag === targetTag ? 'selected' : '') + '>' + esc(b.name) + '</option>').join('')}</select></label><label class="field-label">Mission<select data-input="spyMission">${['counterintelligence', 'military', 'disrupt', 'support', 'none'].map((v) => '<option ' + (v === spyMission ? 'selected' : '') + '>' + v + '</option>').join('')}</select></label>${button('Assign mission', 'spyAssign', '', 'wide')}${st.intelligence
        .filter((m) => m.tag === a.tag)
        .map(
          (m) =>
            `<div class="line"><span>${esc(m.target)} · ${esc(m.mission)}</span>${button('×', 'spyCancel', m.target)}</div>`,
        )
        .join('')}${section('Networks')}${
        allNations
          .filter((b) => (a.spies[b.tag] ?? 0) > 0)
          .sort((x, y) => (a.spies[y.tag] ?? 0) - (a.spies[x.tag] ?? 0))
          .map(
            (b) =>
              `<div class="line"><span>${esc(b.name)}</span><b>${(a.spies[b.tag] ?? 0).toFixed(1)} / 10</b></div>`,
          )
          .join('') || '<p class="muted">Invest leadership to establish spy networks.</p>'
      }`;
      break;
    case 'army':
      html = `<div class="metrics"><div><small>Land</small><b>${units.filter((u) => u.kind === 'land').length}</b></div><div><small>Air</small><b>${units.filter((u) => u.kind === 'air').length}</b></div><div><small>Sea</small><b>${units.filter((u) => u.kind === 'naval').length}</b></div></div>${section('Search provinces')}<input id="provinceSearch" data-input="search" value="${esc(search)}" placeholder="City, province, country…"><div id="searchResults">${searchResults()}</div>${formationManagement()}${section('Order of battle')}${units.map((v) => `<button class="list-row ${v.id === unitId ? 'active' : ''}" data-action="locateUnit" data-value="${v.id}"><span><b>${esc(v.name)}</b><small>${esc(w.provinces.find((p) => p.id === v.province)?.name)} · ${v.kind} · HQ ${v.parent ?? '—'}</small></span><span>${fmt(v.strength)}%</span></button>`).join('')}`;
      break;
    case 'logistics':
      html =
        equipmentLedger(w, a) +
        `<div class="metrics"><div><small>Supplies</small><b>${fmt(a.resources.supplies)}</b></div><div><small>Fuel</small><b>${fmt(a.resources.fuel)}</b></div><div><small>Ports</small><b>${owned.filter((p) => p.port > 0).length}</b></div></div>${button('Show supply map', 'mode', 'supply', 'wide')}${section('Convoy routes')}<label class="field-label">Origin port<select data-input="convoyOrigin"><option value="-1">Select a port</option>${owned
          .filter((p) => p.port > 0)
          .map(
            (p) =>
              '<option value="' +
              p.id +
              '" ' +
              (p.id === convoyOrigin ? 'selected' : '') +
              '>' +
              esc(p.name) +
              '</option>',
          )
          .join(
            '',
          )}</select></label><p class="muted">Select a destination port on the map, then create the convoy.</p>${button('Create convoy to selected province', 'convoy', '', 'wide')}${st.convoys
          .filter((c) => c.tag === a.tag)
          .map(
            (c) =>
              `<div class="queue"><div class="line"><b>${esc(w.provinces.find((p) => p.id === c.origin)?.name)} → ${esc(w.provinces.find((p) => p.id === c.dest)?.name)}</b>${button('×', 'cancelConvoy', st.convoys.indexOf(c))}</div><small>${c.route.length} provinces · ${c.delivered.toFixed(1)} delivered</small></div>`,
          )
          .join('')}${section('Supply status')}${
          units
            .filter((u) => u.supply < 90)
            .sort((a, b) => a.supply - b.supply)
            .map(
              (v) =>
                `<button class="list-row" data-action="locateUnit" data-value="${v.id}"><span>${esc(v.name)}</span><b class="${v.supply < 30 ? 'danger' : ''}">${fmt(v.supply)}%</b></button>`,
            )
            .join('') || '<p class="muted">All formations adequately supplied.</p>'
        }`;
      break;
    case 'theaters': {
      const ts = ensureTheaters(w);
      html =
        '<p class="muted">Assign a headquarters its own objectives. Only idle, supplied land formations in its command hierarchy will receive orders.</p>' +
        units
          .filter((u) => u.kind === 'hq')
          .map((h) => {
            const t = ts.commands[h.id];
            return `<div class="callout"><b>${esc(h.name)}</b><p>${t?.enabled ? 'Automation active' : 'Manual control'}</p><label class="field-label">Stance<select data-input="theaterStance" data-key="${h.id}">${STANCES.map((s) => `<option value="${s}" ${(t?.stance ?? 'defend') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>${button(t?.enabled ? 'Disable' : 'Enable', 'theaterToggle', h.id, 'wide')}${button('Add selected province', 'theaterAdd', h.id, 'wide')}${(t?.objectives ?? []).map((id) => `<div class="line"><span>${esc(w.provinces.find((p) => p.id === id)?.name)}</span>${button('×', 'theaterRemove', h.id + ':' + id)}</div>`).join('')}</div>`;
          })
          .join('');
      break;
    }
    case 'government': {
      const g = ensureGovernment(w).nations[a.tag];
      html =
        `<div class="callout"><h2>${esc(PARTIES.find((p) => p.id === g.rulingParty)?.name)}</h2><p>${esc(g.regime)} · Political capital: ${fmt(g.politicalCapital)}</p><p>${g.nextElectionDay === null ? 'No scheduled election' : 'Next election: ' + new Date(Date.UTC(1936, 0, 1) + g.nextElectionDay * 86400000).toISOString().slice(0, 10)}</p></div>` +
        section('Party support') +
        PARTIES.map(
          (p) =>
            `<div class="line"><span>${esc(p.name)}</span><b>${fmt(g.parties[p.id].popularity)}%</b></div>${bar(g.parties[p.id].popularity)}<div class="line"><span>Organization ${fmt(g.parties[p.id].organization)}%</span>${button('Organize (5)', 'partyOrganize', p.id)}</div>`,
        ).join('') +
        button('Hold due election', 'election', '', 'wide') +
        section('Ministers') +
        MINISTER_ROLES.map(
          (role) =>
            `<label class="field-label">${role}<select data-input="minister" data-key="${role}">${MINISTERS.filter(
              (m) => m.role === role,
            )
              .map(
                (m) =>
                  `<option value="${m.id}" ${g.ministers[role] === m.id ? 'selected' : ''}>${esc(m.name)}</option>`,
              )
              .join('')}</select></label>`,
        ).join('') +
        '<p class="muted">Appointments cost 8 political capital.</p>' +
        section('Occupation policy') +
        Object.entries(OCCUPATION_POLICIES)
          .map(
            ([id, o]) =>
              `<div class="callout"><b>${esc(o.name)}</b><p>Industry ${fmt(o.industry * 100)}% · Resistance target ${o.targetResistance}%</p>${button(g.occupationPolicy === id ? 'Active' : 'Adopt (10)', 'occupation', id, 'wide')}</div>`,
          )
          .join('');
      break;
    }
    case 'decisions': {
      const c = ensureCampaign(w),
        date = dateOf(w).toISOString().slice(0, 10);
      html =
        section('National decisions') +
        DECISIONS.filter((d) => !d.tag || d.tag === w.player)
          .map(
            (d) =>
              `<div class="callout"><b>${esc(d.name)}</b><p>${esc(d.description)}</p>${c.completed[w.player + ':' + d.id] !== undefined ? 'Completed' : d.date && date < d.date ? 'Available ' + d.date : d.expires && date >= d.expires ? 'Expired' : button('Enact', 'decision', d.id, 'wide')}</div>`,
          )
          .join('') +
        section('Advanced diplomacy') +
        `<label class="field-label">Partner<select data-input="target">${allNations
          .filter((b) => b.tag !== a.tag)
          .map(
            (b) =>
              `<option value="${b.tag}" ${b.tag === targetTag ? 'selected' : ''}>${esc(b.name)}</option>`,
          )
          .join('')}</select></label>` +
        DIPLO_ACTIONS.map((d) => button(d.name, 'diploAction', d.id, 'wide')).join('') +
        section('Agreements') +
        c.agreements
          .filter((d) => d.from === a.tag || d.to === a.tag)
          .map(
            (d) =>
              `<div class="line"><span>${esc(d.kind)} · ${esc(d.from)} → ${esc(d.to)}</span></div>`,
          )
          .join('');
      break;
    }
    case 'plans': {
      const ps = ensurePlans(w);
      html =
        section('Operational plans') +
        button('New plan', 'newPlan', '', 'wide') +
        button(fog ? 'Fog of war: on' : 'Fog of war: off', 'fog', '', 'wide') +
        ps.plans
          .map(
            (pl) =>
              `<div class="callout"><b>${esc(pl.name)}</b><p>${pl.items.length} annotations</p>${button('Add arrow from selected province', 'planArrow', pl.id, 'wide')}${button('Add marker on map', 'planMarker', pl.id, 'wide')}${button(pl.visible ? 'Hide' : 'Show', 'planToggle', pl.id)}${button('Delete', 'planDelete', pl.id)}${pl.items.map((i) => button('Remove ' + i.kind, 'planItem', pl.id + ':' + i.id, 'wide')).join('')}</div>`,
          )
          .join('') +
        '<p class="muted">Annotations do not issue unit orders.</p>';
      break;
    }
    case 'ledger': {
      const c = ensureCampaign(w);
      html =
        personnelLedger() +
        section('Campaign statistics') +
        (c.end ? `<div class="callout">Campaign ended: ${esc(c.end.reason)}</div>` : '') +
        Object.entries(c.statistics[a.tag] ?? {})
          .map(
            ([k, v]) =>
              `<div class="line"><span>${esc(k.replace(/([A-Z])/g, ' $1'))}</span><b>${fmt(v)}</b></div>`,
          )
          .join('') +
        section('War goals') +
        c.warGoals
          .filter((g) => g.from === a.tag)
          .map(
            (g) =>
              `<div class="line"><span>${esc(g.kind)} · ${esc(g.to)}</span><b>${g.achieved ? 'Achieved' : 'Open'}</b></div>`,
          )
          .join('') +
        section('Active battles') +
        battleDetails(w)
          .filter((b) =>
            [...b.attackers, ...b.defenders].some((id) => units.some((u) => u.id === id)),
          )
          .map(
            (b) =>
              `<div class="callout"><b>${esc(w.provinces.find((p) => p.id === b.target)?.name)}</b><p>${b.kind} · ${b.attackers.length} vs ${b.defenders.length} · frontage ${b.width} · reserves ${b.reserveCount}</p>${button('Locate', 'locateProvince', b.target)}</div>`,
          )
          .join('');
      break;
    }
    case 'chronicle':
      html = `<p class="muted">Campaign notifications and completed actions.</p>${[...w.log]
        .reverse()
        .map((l) => `<div class="event">${esc(l)}</div>`)
        .join('')}`;
      break;
  }
  const active = document.activeElement;
  const focused = active instanceof HTMLElement && byId('right').contains(active) ? active : null;
  const openMaterials = [
    ...byId('right').querySelectorAll<HTMLDetailsElement>('details[data-material][open]'),
  ].map((e) => e.dataset.material);
  const sameView = byId('right').dataset.view === panel;
  const graph = byId('right').querySelector('.tech-scroll');
  const graphScroll = [graph?.scrollLeft ?? 0, graph?.scrollTop ?? 0];
  const openProjects = [
    ...byId('right').querySelectorAll<HTMLDetailsElement>('[data-research-id] details[open]'),
  ].map((e) => e.closest<HTMLElement>('[data-research-id]')?.dataset.researchId);
  const management = !isMapView(panel);
  const workspace = byId('right').parentElement!;
  workspace.classList.toggle('management-open', management);
  workspace.classList.toggle('plans-open', panel === 'plans');
  workspace.classList.toggle('inspector-closed', !inspectorOpen);
  byId('left').inert = management;
  workspace.querySelector<HTMLElement>('.map-area')!.inert = management;
  byId('right').dataset.view = panel;
  byId('right').innerHTML =
    `<div class="panel-header management-header"><div class="management-title"><div><div class="eyebrow">WAR ROOM / ${esc(w.player)}</div><h2>${heading}</h2></div>${management || panel === 'plans' ? button('Return to map', 'tab', 'overview') : ''}</div><nav id="screen-nav" class="screen-nav" aria-label="Area navigation">${secondaryNav(panel)}</nav></div><div class="panel-body">${html}</div>`;
  for (const detail of byId('right').querySelectorAll<HTMLDetailsElement>(
    'details[data-material]',
  )) {
    if (openMaterials.includes(detail.dataset.material)) detail.open = true;
  }
  const body = byId('right').querySelector<HTMLElement>('.panel-body');
  if (body) enhanceIndustryPanel(body, panel, w);
  if (sameView) {
    byId('right').querySelector('.tech-scroll')?.scrollTo(graphScroll[0], graphScroll[1]);
    for (const d of byId('right').querySelectorAll<HTMLDetailsElement>(
      '[data-research-id] details',
    ))
      if (openProjects.includes(d.closest<HTMLElement>('[data-research-id]')?.dataset.researchId))
        d.open = true;
  } else byId('right').scrollTop = 0;
  if (focused && !focused.isConnected) {
    const replacement = focused.id
      ? document.getElementById(focused.id)
      : [...byId('right').querySelectorAll<HTMLElement>('[data-action], [data-input]')].find(
          (candidate) =>
            focused.dataset.action
              ? candidate.dataset.action === focused.dataset.action &&
                candidate.dataset.value === focused.dataset.value
              : focused.dataset.input
                ? candidate.dataset.input === focused.dataset.input &&
                  candidate.dataset.key === focused.dataset.key
                : false,
        );
    if (
      replacement &&
      !replacement.closest('[hidden]') &&
      !(replacement instanceof HTMLButtonElement && replacement.disabled)
    )
      replacement.focus({ preventScroll: true });
    else if (focused.matches('button')) {
      const heading = byId('right').querySelector<HTMLElement>('h2');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
  }
}
function personnelLedger() {
  const a = n(),
    mp = manpowerSummary(w, a),
    state = manpowerState(a);
  const selectedNation = w.nations[casualtyNation] ?? a;
  const report = manpowerState(selectedNation);
  const line = (label: string, value: number) =>
    `<div class="line"><span>${esc(label)}</span><b title="${fmt(value)}">${formatManpower(value)}</b></div>`;
  const total = mp.byKind.land + mp.byKind.hq + mp.byKind.air + mp.byKind.naval;
  const history = state.history.slice(-24);
  const max = Math.max(1, ...history.flatMap((h) => [h.available, h.deployed, h.casualties]));
  const series = (key: 'available' | 'deployed' | 'casualties') =>
    history
      .map(
        (h, i) => `${8 + (i * 304) / Math.max(1, history.length - 1)},${104 - (96 * h[key]) / max}`,
      )
      .join(' ');
  return (
    section('Military personnel') +
    `<div class="metrics"><div><small>Available</small><b>${formatManpower(mp.available)}</b></div><div><small>In service</small><b>${formatManpower(total)}</b></div><div><small>Training</small><b>${formatManpower(mp.training)}</b></div></div>` +
    line('National population', mp.nationalPopulation) +
    line('Population under control', mp.population) +
    line('Recruitable ceiling', mp.recruitable) +
    line('Daily net recruitment', mp.daily) +
    line('Army & HQ', mp.byKind.land + mp.byKind.hq) +
    line('Air force', mp.byKind.air) +
    line('Navy', mp.byKind.naval) +
    line('Replacement demand', mp.replacements) +
    line('Recovering', mp.recovering) +
    section('Casualties') +
    line('Total casualties', mp.casualties) +
    line('Killed', state.losses.killed) +
    line('Wounded', state.losses.wounded) +
    line('Captured', state.losses.captured) +
    line('Missing', state.losses.missing) +
    line('Attrition (included)', state.losses.attrition) +
    line('Recovered', state.recovered) +
    section('Casualty breakdown') +
    `<label class="field-label">Nation<select data-input="casualtyNation">${Object.values(w.nations)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (v) =>
          `<option value="${v.tag}" ${v.tag === selectedNation.tag ? 'selected' : ''}>${esc(v.name)}</option>`,
      )
      .join(
        '',
      )}</select></label><label class="field-label">Group by<select data-input="casualtyView">${[
      ['service', 'Service'],
      ['opponent', 'War / opponent'],
      ['theater', 'Theater / HQ'],
      ['battle', 'Battle episode'],
    ]
      .map(
        ([value, label]) =>
          `<option value="${value}" ${value === casualtyView ? 'selected' : ''}>${label}</option>`,
      )
      .join('')}</select></label>` +
    (casualtyView === 'battle'
      ? (report.battles ?? [])
          .slice()
          .reverse()
          .map((b) =>
            line(
              `${w.provinces.find((p) => p.id === b.province)?.name ?? b.province} · ${b.kind} · ${new Date(Date.UTC(1936, 0, 1) + b.startHour * 3600000).toISOString().slice(0, 10)}`,
              b.count,
            ),
          )
          .join('') || '<p class="muted">No attributed battles yet.</p>'
      : Object.entries(
          casualtyView === 'opponent'
            ? (report.byOpponent ?? {})
            : casualtyView === 'theater'
              ? (report.byTheater ?? {})
              : report.byKind,
        )
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) =>
            line(
              casualtyView === 'opponent'
                ? (w.nations[k]?.name ?? k)
                : casualtyView === 'theater'
                  ? k === '0'
                    ? 'Independent'
                    : (w.units.find((u) => u.id === Number(k))?.name ?? 'HQ ' + k)
                  : k,
              v,
            ),
          )
          .join('') || '<p class="muted">No recorded losses yet.</p>') +
    '<p class="muted">Opponent and battle attribution covers recorded combat damage; surrender and attrition are included in national totals. Battle episodes close after 24 hours without attributed losses.</p>' +
    section('Personnel trend · monthly') +
    (history.length < 2
      ? '<p class="muted">Monthly samples appear as the campaign progresses.</p>'
      : `<svg viewBox="0 0 320 112" width="100%" role="img" aria-label="Monthly available manpower, deployed personnel and casualties"><path d="M8 8 V104 H312" stroke="currentColor" opacity=".3" fill="none"/><polyline points="${series('available')}" stroke="#92bb80" fill="none" stroke-width="2"/><polyline points="${series('deployed')}" stroke="#80a8d1" fill="none" stroke-width="2"/><polyline points="${series('casualties')}" stroke="#d28478" fill="none" stroke-width="2"/></svg><p class="muted">Green: available · Blue: deployed · Red: cumulative casualties</p>`) +
    '<p class="muted">Population and casualty categories are simulation estimates; attrition is included in total casualties.</p>'
  );
}
function unitEquipment(unit: Unit) {
  const nation = w.nations[unit.tag];
  const models = nation?.industry?.models ?? {};
  const items = Object.entries(unit.equipment ?? {});
  const requirements = equipmentRequirements(unit.brigades);
  const held: Record<string, number> = {};
  for (const [id, count] of items) {
    const family = models[id]?.family;
    if (family) held[family] = (held[family] ?? 0) + count;
  }
  const readiness = equipmentReadiness(unit, nation) * 100;
  return `<div class="line"><span>Equipment readiness</span><b>${fmt(readiness)}%</b></div>${bar(readiness, 'blue')}${Object.entries(
    requirements,
  )
    .map(
      ([family, count]) =>
        `<div class="line"><span>${esc(family)}</span><b>${fmt(held[family] ?? 0)} / ${fmt(count)} items</b></div>`,
    )
    .join(
      '',
    )}<div class="line"><span>Equipment issued</span><b>${fmt(items.reduce((sum, [, count]) => sum + count, 0))} items</b></div><p class="muted">${items.map(([id, count]) => esc(models[id]?.name ?? id) + ': ' + fmt(count)).join(' · ') || 'No equipment recorded'}</p>`;
}
function refitControls(v: Unit) {
  const industry = n().industry;
  if (!industry) return '';
  const families = equipmentRequirements(v.brigades);
  const models = Object.values(industry.models).filter(
    (m) =>
      families[m.family] &&
      ((industry.inventory[m.id] ?? 0) > 0 || (v.kind === 'naval' && m.sector === 'shipbuilding')),
  );
  return models.length
    ? `<details class="industry-card"><summary>Refit equipment</summary><label class="field-label">Replacement model<select id="refit-model">${models.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} · ${fmt(industry.inventory[m.id])} in stock</option>`).join('')}</select></label><label class="field-label">Quantity<input id="refit-count" type="number" min="1" step="1" value="1"></label>${button('Refit equipment', 'refitEquipment', '', 'wide')}</details>`
    : '';
}
function formationManagement() {
  const v = u();
  if (!v || v.tag !== w.player) return '<p class="muted">Select your formation to manage it.</p>';
  if (brigadeUnit !== v.id) {
    brigadeUnit = v.id;
    brigadeDraft = [...v.brigades];
  }
  const op = ensureOperations(w).missions[v.id],
    leader = ensureStrategy(w).leaders[v.id];
  return `<div class="callout"><h3>${esc(v.name)}</h3><div class="line"><span>Commander</span><b>${esc(leader?.name ?? 'Unassigned')} · ${leader?.skill ?? 0}</b></div>${op ? '<p class="muted">Mission: ' + esc(op.mission.replaceAll('_', ' ')) + ' · ' + op.remaining + ' h</p>' : ''}</div>${section('Personnel')}<div class="line"><span>Active / target</span><b>${fmt(personnel(v))} / ${fmt(targetPersonnel(n(), v))}</b></div>${unitEquipment(v)}${refitControls(v)}${button('Reinforcement: ' + (v.reinforcementPriority === undefined ? 'Inherited (' + ['Low', 'Normal', 'High'][reinforcementPriority(v, new Map(w.units.map((u) => [u.id, u])))] + ')' : ['Low', 'Normal', 'High'][v.reinforcementPriority]), 'priority', '', 'wide')}${button('Disband formation', 'disband', '', 'wide')}${section('Orders')}${MISSIONS.filter(
    (m) => m.kind === v.kind || (v.kind === 'hq' && m.id === 'strategic_redeployment'),
  )
    .map((m) => button(m.name, 'mission', m.id, 'wide'))
    .join('')}${
    v.kind === 'land' || v.kind === 'hq'
      ? `<label class="field-label">Command hierarchy<select data-input="assignHQ"><option value="-1">Independent command</option>${w.units
          .filter((h) => h.kind === 'hq' && h.tag === w.player && h.id !== v.id)
          .map(
            (h) =>
              '<option value="' +
              h.id +
              '" ' +
              (v.parent === h.id ? 'selected' : '') +
              '>' +
              esc(h.name) +
              '</option>',
          )
          .join('')}</select></label>`
      : ''
  }${
    v.kind === 'land'
      ? `${section('Division composition')}${[0, 1, 2, 3, 4]
          .map(
            (i) =>
              `<label class="field-label">Brigade ${i + 1}<select data-input="brigade" data-key="${i}"><option value="">Empty</option>${BRIGADES.filter(
                (b) => b.kind === 'land',
              )
                .map(
                  (b) =>
                    '<option value="' +
                    b.id +
                    '" ' +
                    (brigadeDraft[i] === b.id ? 'selected' : '') +
                    '>' +
                    esc(b.name) +
                    '</option>',
                )
                .join('')}</select></label>`,
          )
          .join('')}${button('Reorganize division', 'reorganize', '', 'wide')}`
      : ''
  }`;
}
function searchResults() {
  if (!search.trim()) return '';
  const q = search.trim().toLowerCase();
  if (panel === 'search') {
    const matches = (x: string) => x.toLowerCase().includes(q);
    const results = [
      ...Object.values(w.nations)
        .filter((a) => matches(a.name) || matches(a.tag))
        .slice(0, 8)
        .map((a) => button(a.name + ' · Nation', 'diplomacyTarget', a.tag, 'list-row')),
      ...w.units
        .filter((v) => v.tag === w.player && matches(v.name))
        .slice(0, 12)
        .map((v) => button(v.name + ' · Formation', 'searchUnit', v.id, 'list-row')),
      ...researchCatalog()
        .filter((t) => matches(t.name) || matches(t.id))
        .slice(0, 12)
        .map((t) => button(t.name + ' · Technology', 'searchTech', t.id, 'list-row')),
      ...Object.values(n().industry?.models ?? {})
        .filter((m) => matches(m.name) || matches(m.family))
        .slice(0, 12)
        .map((m) => button(m.name + ' · Equipment', 'searchModel', m.id, 'list-row')),
      ...w.provinces
        .filter((p) => p.terrain !== 'sea' && matches(p.name))
        .slice(0, 12)
        .map((p) => button(p.name + ' · Province', 'locateProvince', p.id, 'list-row')),
    ];
    return results.join('') || '<p class="muted">No matching records.</p>';
  }
  return (
    w.provinces
      .filter(
        (p) =>
          p.terrain !== 'sea' &&
          (p.name.toLowerCase().includes(q) ||
            w.nations[p.controller]?.name.toLowerCase().includes(q)),
      )
      .slice(0, 12)
      .map(
        (p) =>
          `<button class="list-row" data-action="locateProvince" data-value="${p.id}"><span>${esc(p.name)}</span><small>${esc(p.controller)}</small></button>`,
      )
      .join('') || '<p class="muted">No matching provinces.</p>'
  );
}
function loop() {
  if (!isRunning || !speed) return;
  if (ensureCampaign(w).end) {
    speed = 0;
    render();
    toast('Campaign ended: ' + ensureCampaign(w).end?.reason);
    return;
  }
  const start = performance.now();
  const steps = [0, 1, 3, 6, 12, 24][speed];
  let actual = 0;
  const previousWars = preferences.autoPauseWar ? new Set(w.wars) : null;
  while (actual < steps && (actual === 0 || performance.now() - start < 70)) {
    tick(w);
    actual++;
    if (
      previousWars &&
      w.wars.some((k) => !previousWars.has(k) && k.split(':').includes(w.player))
    ) {
      speed = 0;
      map.setModelAnimationPaused(true);
      toast('New war — auto-paused.');
      break;
    }
  }
  renderTop();
  if (w.hour % 24 < actual || performance.now() - lastRender > 850) {
    map.redraw();
    if (!formDirty && !document.activeElement?.matches('input, select, textarea, summary')) {
      renderLeft();
      renderRight();
    }
    lastRender = performance.now();
  }
  if (w.hour >= Math.round((Date.UTC(1949, 0, 1) - Date.UTC(1936, 0, 1)) / 3600000)) {
    speed = 0;
    toast('Campaign end date reached. Save or begin a new campaign.');
    renderTop();
  }
}
function bindFile() {
  const el = document.querySelector<HTMLInputElement>('#file');
  if (el)
    el.onchange = async () => {
      if (!el.files?.[0]) return;
      try {
        const world = load(await el.files[0].text());
        await begin(world);
      } catch (e) {
        alert('Cannot load save: ' + String(e));
      }
    };
}
function focusProvince(id: number) {
  const province = w.provinces.find((p) => p.id === id);
  if (!province) return;
  selected = id;
  unitId = -1;
  map.selected = id;
  map.unit = -1;
  map.focus(id, Math.max(map.zoom, 3));
  renderLeft();
  if (['industry', 'production'].includes(panel)) renderRight();
}
function focusUnit(id: number) {
  const v = w.units.find((u) => u.id === id);
  if (!v) return;
  unitId = id;
  selected = v.province;
  map.selected = selected;
  map.unit = id;
  map.focus(selected, Math.max(map.zoom, 3));
  renderLeft();
  renderRight();
}
async function action(key: string, val: string) {
  if (key === 'customOpen') {
    customWorld = newWorld(data, menuNation, menuScenario);
    customDraft = createCustomSetup(customWorld.player);
    root.innerHTML = customPage(customWorld, customDraft);
    return;
  }
  if (key.startsWith('custom') && customWorld && customDraft) {
    const d = customDraft,
      cw = customWorld;
    switch (key) {
      case 'customBack':
        customWorld = null;
        customDraft = null;
        menu();
        return;
      case 'customNeutral':
        d.neutralitySteps = Math.min(4, Math.max(0, d.neutralitySteps + Number(val)));
        break;
      case 'customRelationAdd': {
        const tag = (byId('customRelation') as HTMLSelectElement).value;
        if (tag && !d.relations.includes(tag)) d.relations.push(tag);
        break;
      }
      case 'customRelationRemove':
        d.relations = d.relations.filter((t) => t !== val);
        break;
      case 'customTech':
        d.technology = d.technology.includes(val)
          ? d.technology.filter((t) => t !== val)
          : [...d.technology, val];
        break;
      case 'customDeployAdd':
        d.deployments.push({
          item: (byId('customFormation') as HTMLSelectElement).value,
          province: Number((byId('customProvince') as HTMLSelectElement).value),
          count: 1,
        });
        break;
      case 'customDeployRemove':
        d.deployments.splice(Number(val), 1);
        break;
      case 'customStart': {
        const r = applyCustomSetup(cw, d);
        if (!r.ok) {
          alert(r.errors.join(' / '));
          return;
        }
        customWorld = null;
        customDraft = null;
        await begin(cw);
        return;
      }
    }
    root.innerHTML = customPage(cw, d);
    return;
  }
  if (key === 'scenario') {
    menuScenario = val;
    menu();
    return;
  }
  if (key === 'menuNation') {
    menuNation = val;
    menu();
    return;
  }
  if (key === 'start') {
    const world = newWorld(data, menuNation, menuScenario);
    if (!world.provinces.some((p) => p.owner === world.player && p.terrain !== 'sea')) {
      alert('This nation is unavailable at the selected date.');
      return;
    }
    await begin(world);
    return;
  }
  if (key === 'continue') {
    try {
      const raw = await readSave();
      if (!raw) throw Error('No saved campaign');
      await begin(load(raw));
    } catch (e) {
      alert(String(e));
    }
    return;
  }
  if (key === 'import') {
    byId('file').click();
    return;
  }
  if (!isRunning) return;
  formDirty = false;
  const industryMessage =
    handleWorkflowAction(w, key, val) ??
    handleIndustryAction(w, key, val) ??
    handleResearchAction(w, key, val);
  if (industryMessage !== undefined) {
    toast(industryMessage);
    if (key !== 'researchSystemPreview') render();
    return;
  }
  switch (key) {
    case 'menu':
      speed = 0;
      if (!confirm('Return to menu? Unsaved progress will be lost.')) return;
      menu();
      return;
    case 'theaterToggle': {
      const id = Number(val),
        t = ensureTheaters(w).commands[id];
      configureTheater(w, w.player, id, t?.stance ?? 'defend', !t?.enabled);
      break;
    }
    case 'theaterAdd':
      toast(
        addObjective(w, w.player, Number(val), selected)
          ? 'Objective added.'
          : 'Invalid or duplicate objective.',
      );
      break;
    case 'theaterRemove': {
      const [id, p] = val.split(':').map(Number);
      removeObjective(w, w.player, id, p);
      break;
    }
    case 'partyOrganize':
      toast(organizeParty(w, w.player, val) ? 'Party organization increased.' : 'Unavailable.');
      break;
    case 'election':
      toast(holdElection(w, w.player) ? 'Election completed.' : 'No election due.');
      break;
    case 'occupation':
      toast(setOccupationPolicy(w, w.player, val) ? 'Occupation policy adopted.' : 'Unavailable.');
      break;
    case 'decision':
      toast(takeDecision(w, w.player, val) ? 'Decision enacted.' : 'Conditions not met.');
      map.redraw();
      break;
    case 'diploAction':
      if (val === 'declare-war' && !confirm('Declare war?')) return;
      toast(
        diplomacyAction(w, w.player, targetTag, val)
          ? 'Diplomatic action completed.'
          : 'Conditions not met.',
      );
      map.redraw();
      break;
    case 'newPlan': {
      const name = prompt('Plan name', 'Operation');
      if (name) createPlan(w, name);
      break;
    }
    case 'planArrow':
      planId = Number(val);
      planOrigin = selected;
      planMarker = false;
      moveMode = false;
      missionMode = '';
      toast('Select arrow destination');
      return;
    case 'planMarker':
      planId = Number(val);
      planMarker = true;
      planOrigin = -1;
      moveMode = false;
      missionMode = '';
      toast('Select marker location');
      return;
    case 'planToggle':
      togglePlanVisibility(w, Number(val));
      map.drawOverlay();
      break;
    case 'planDelete':
      removePlan(w, Number(val));
      map.drawOverlay();
      break;
    case 'planItem': {
      const [id, item] = val.split(':').map(Number);
      removePlanItem(w, id, item);
      map.drawOverlay();
      break;
    }
    case 'fog':
      fog = !fog;
      map.fog = fog;
      unitId = -1;
      map.unit = -1;
      map.drawOverlay();
      break;
    case 'searchTech':
      selectedTech = val;
      panel = 'technology';
      render();
      return;
    case 'searchUnit':
      panel = 'overview';
      focusUnit(Number(val));
      renderTop();
      return;
    case 'searchModel':
      comparedModel = val;
      panel = 'researchDesigns';
      render();
      return;
    case 'researchInspect':
      selectedTech = val;
      renderRight();
      return;
    case 'toggleInspector':
      inspectorOpen = !inspectorOpen;
      byId('right').parentElement!.classList.toggle('inspector-closed', !inspectorOpen);
      renderLeft();
      return;
    case 'tab':
      panel = val;
      renderTop();
      renderRight();
      return;
    case 'mode':
      mapMode = val as MapMode;
      map.setMode(mapMode);
      if (!isMapView(panel)) {
        panel = 'overview';
        renderTop();
        renderRight();
      }
      renderModes();
      return;
    case 'pause':
      if (speed) {
        lastSpeed = speed;
        speed = 0;
      } else speed = lastSpeed;
      map.setModelAnimationPaused(speed === 0);
      break;
    case 'speed':
      speed = Number(val);
      lastSpeed = speed;
      map.setModelAnimationPaused(false);
      break;
    case 'step':
      speed = 0;
      map.setModelAnimationPaused(false);
      tick(w, 24);
      map.redraw();
      break;
    case 'capital':
      if (!isMapView(panel)) {
        panel = 'overview';
        renderTop();
        renderRight();
      }
      focusProvince(n().capital);
      return;
    case 'targetCapital':
      panel = 'overview';
      renderTop();
      renderRight();
      focusProvince(w.nations[targetTag].capital);
      return;
    case 'zoom':
      map.zoomBy(Number(val) > 0 ? 1.3 : 1 / 1.3);
      return;
    case 'worldView':
      map.worldView();
      return;
    case 'unit':
      unitId = Number(val);
      map.unit = unitId;
      map.drawOverlay();
      renderLeft();
      if (['army', 'industry', 'production'].includes(panel)) renderRight();
      return;
    case 'locateUnit':
      if (panel !== 'army') {
        panel = 'overview';
        renderTop();
      }
      focusUnit(Number(val));
      return;
    case 'locateProvince':
      focusProvince(Number(val));
      panel = 'overview';
      renderTop();
      renderRight();
      return;
    case 'move':
      missionMode = '';
      moveMode = !moveMode;
      renderLeft();
      toast(moveMode ? 'Click destination province to issue order.' : 'Order mode cancelled.');
      return;
    case 'halt':
      if (u()?.tag === w.player) {
        u()!.order = [];
        u()!.progress = 0;
        delete ensureOperations(w).missions[u()!.id];
        map.drawOverlay();
      }
      break;
    case 'mission':
      if (u()?.tag === w.player) {
        panel = 'overview';
        renderTop();
        renderRight();
        missionMode = val;
        moveMode = false;
        toast('Choose mission target on the map.');
      }
      return;
    case 'disband': {
      const v = u();
      if (
        v &&
        v.tag === w.player &&
        !Object.values(ensureOperations(w).missions).some(
          (o) => o.unitId === v.id || o.carrier === v.id,
        ) &&
        confirm('Disband ' + v.name + ' and return surviving personnel?')
      ) {
        if (disbandUnit(w, v.id)) {
          unitId = -1;
          map.unit = -1;
          map.drawOverlay();
          toast('Formation disbanded.');
        } else toast('Must be idle in friendly territory.');
      }
      break;
    }
    case 'priority': {
      const v = u();
      if (v && v.tag === w.player)
        v.reinforcementPriority =
          v.reinforcementPriority === 2 ? undefined : (v.reinforcementPriority ?? -1) + 1;
      break;
    }
    case 'reorganize':
      if (u()?.tag === w.player)
        toast(
          changeBrigades(w, u()!.id, brigadeDraft.filter(Boolean))
            ? 'Division reorganized.'
            : 'Cannot reorganize this division.',
        );
      break;
    case 'mobilize':
      toast(mobilize(w, w.player) ? 'Reserves mobilized.' : 'Already mobilized.');
      n().laws.mobilization = 'mobilized';
      break;
    case 'demobilize':
      ensureStrategy(w).mobilized[w.player] = false;
      n().laws.mobilization = 'reserve';
      toast('Reserves demobilized.');
      break;
    case 'trade': {
      const from = tradeDirection === 'import' ? targetTag : w.player,
        to = tradeDirection === 'import' ? w.player : targetTag;
      toast(
        tradeOffer(
          w,
          from,
          to,
          tradeResource as (typeof resources)[number],
          tradeAmount,
          tradePrice,
        )
          ? 'Trade agreement created.'
          : 'Trade unavailable; check resources, money and points.',
      );
      break;
    }
    case 'tradeEmbargo': {
      if (!w.nations[val] || val === w.player) break;
      const enabled = n().laws['embargo:' + val] !== 'true';
      if (
        enabled &&
        !confirm(
          'Impose a bilateral trade embargo on ' +
            w.nations[val].name +
            '? Existing shipments will be blocked.',
        )
      )
        break;
      toast(
        setTradeEmbargo(w, w.player, val, enabled)
          ? enabled
            ? 'Trade embargo imposed.'
            : 'Trade embargo lifted.'
          : 'Embargo unavailable.',
      );
      break;
    }
    case 'cancelTrade': {
      const [from, to, key] = val.split(':');
      const resource = resources.find((r) => r === key);
      if (
        resource &&
        (from === w.player || to === w.player) &&
        confirm('Cancel this trade agreement?')
      )
        toast(
          cancelTrade(w, from, to, resource)
            ? 'Trade agreement cancelled.'
            : 'Trade agreement unavailable.',
        );
      break;
    }
    case 'convoy':
      toast(
        addConvoy(w, w.player, convoyOrigin, selected)
          ? 'Convoy established.'
          : 'Two controlled ports and a sea route are required.',
      );
      break;
    case 'cancelConvoy': {
      const st = ensureStrategy(w),
        i = Number(val);
      if (st.convoys[i]?.tag === w.player) st.convoys.splice(i, 1);
      break;
    }
    case 'spyAssign':
      toast(
        setSpyMission(w, w.player, targetTag, spyMission)
          ? 'Intelligence mission assigned.'
          : 'Invalid intelligence mission.',
      );
      break;
    case 'spyCancel':
      setSpyMission(w, w.player, val, 'none');
      break;
    case 'buildReserve':
    case 'build': {
      const province =
        p()?.controller === w.player ? p()! : w.provinces.find((p) => p.id === n().capital)!;
      toast(
        queueProduction(w, w.player, val, province.id, key === 'buildReserve')
          ? 'Production queued.'
          : 'Cannot build here or insufficient manpower.',
      );
      break;
    }
    case 'cancelProduction':
      cancelProduction(n(), Number(val));
      break;
    case 'refitEquipment': {
      const unit = u();
      const model = document.querySelector<HTMLSelectElement>('#refit-model')?.value ?? '';
      const count = Number(document.querySelector<HTMLInputElement>('#refit-count')?.value);
      toast(
        unit?.tag === w.player &&
          Number.isSafeInteger(count) &&
          count > 0 &&
          queueRefit(w, unit.id, model, count)
          ? 'Refit queued for the next available work day.'
          : 'Refit unavailable: check stock, family, supplies and location.',
      );
      break;
    }
    case 'provinceDiplomacy':
    case 'diplomacyTarget':
      if (w.nations[val]) {
        targetTag = val;
        panel = 'diplomacy';
      }
      break;
    case 'war':
      if (confirm('Declare war on ' + w.nations[targetTag].name + '?'))
        toast(
          diplomacyAction(w, w.player, targetTag, 'declare-war')
            ? 'War declared.'
            : 'Declaration is unavailable.',
        );
      map.redraw();
      break;
    case 'peace':
      toast(
        diplomacyAction(w, w.player, targetTag, 'peace') ? 'Peace concluded.' : 'No active war.',
      );
      map.redraw();
      break;
    case 'influence':
      toast(
        influence(w, w.player, targetTag)
          ? 'Relations improved.'
          : 'Insufficient money or invalid target.',
      );
      break;
    case 'automation':
      n().ai = !n().ai;
      toast('Automation flag ' + (n().ai ? 'enabled' : 'disabled') + '.');
      break;
    case 'save':
      try {
        await storeSave(save(w));
        saved = true;
        toast('Campaign saved in this browser.');
      } catch {
        toast('Browser storage is full; use Export instead.');
      }
      return;
    case 'export': {
      const url = URL.createObjectURL(new Blob([save(w)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download =
        'frontiers.io-' + w.player + '-' + dateOf(w).toISOString().slice(0, 10) + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('Save exported.');
      return;
    }
  }
  render();
}
root.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (el)
    void action(el.dataset.action!, el.dataset.value ?? '').catch((e) => {
      console.error(e);
      toast(String(e));
    });
});
root.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'chooseMap') {
    data = el.value === 'local-hoi3' && localData ? localData : fallbackData;
    if (data.capitals[menuNation] === undefined) menuNation = Object.keys(data.capitals)[0];
    menu();
    return;
  }
  if (el.id === 'chooseNation') {
    menuNation = el.value;
    menu();
    return;
  }
  if (!isRunning) return;
  if (el.closest('#right') && !el.dataset.input) formDirty = true;
  const k = el.dataset.key;
  switch (el.dataset.input) {
    case 'autoPauseWar':
      preferences.autoPauseWar = el.checked;
      applyPreferences();
      break;
    case 'uiTextSize':
      if ([14, 16, 18].includes(Number(el.value))) preferences.textSize = Number(el.value);
      applyPreferences();
      break;
    case 'leadership':
      if (k && k in n().leadershipBudget) {
        (n().leadershipBudget as unknown as Record<string, number>)[k] = Number(el.value);
        el.parentElement!.querySelector('b')!.textContent = el.value;
      }
      break;
    case 'theaterStance':
      if (k) {
        const id = Number(k),
          t = ensureTheaters(w).commands[id];
        configureTheater(w, w.player, id, el.value, t?.enabled ?? false);
        renderRight();
      }
      break;
    case 'minister':
      if (k) {
        toast(
          appointMinister(w, w.player, k, el.value)
            ? 'Minister appointed.'
            : 'Appointment unavailable.',
        );
        renderRight();
      }
      break;
    case 'casualtyView':
      casualtyView = el.value;
      renderRight();
      break;
    case 'casualtyNation':
      casualtyNation = el.value;
      renderRight();
      break;
    case 'law':
      if (k) {
        n().laws[k] = el.value;
        if (k === 'mobilization') ensureStrategy(w).mobilized[w.player] = el.value === 'mobilized';
        renderTop();
        renderRight();
      }
      break;
    case 'tradeDirection':
      tradeDirection = el.value;
      break;
    case 'tradeResource':
      tradeResource = el.value;
      break;
    case 'tradeAmount':
      tradeAmount = Number(el.value);
      break;
    case 'tradePrice':
      tradePrice = Number(el.value);
      break;
    case 'convoyOrigin':
      convoyOrigin = Number(el.value);
      break;
    case 'spyTarget':
      targetTag = el.value;
      break;
    case 'spyMission':
      spyMission = el.value;
      break;
    case 'brigade':
      if (k !== undefined) brigadeDraft[Number(k)] = el.value;
      break;
    case 'assignHQ':
      if (u()?.tag === w.player) {
        toast(
          assignHQ(w, u()!.id, Number(el.value) < 0 ? null : Number(el.value))
            ? 'Command hierarchy updated.'
            : 'Invalid command hierarchy.',
        );
        renderRight();
      }
      break;
    case 'compareModel': {
      const base = document.querySelector<HTMLSelectElement>('#compare-base')?.value ?? '';
      const other = el.id === 'compare-other' ? el.value : '';
      comparedModel = base;
      byId('model-comparison').outerHTML = modelComparison(n(), base, other);
      byId(el.id).focus();
      break;
    }
    case 'researchPartner':
      setResearchPartner(el.value);
      renderRight();
      break;
    case 'target':
      targetTag = el.value;
      renderRight();
      break;
    case 'search':
      search = el.value;
      byId('searchResults').innerHTML = searchResults();
      break;
  }
});
window.addEventListener('keydown', (e) => {
  if (isRunning && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    void action('tab', 'search').then(() => byId('provinceSearch').focus());
    return;
  }
  if (isRunning && e.key === 'Escape' && panel !== 'overview' && !isMapView(panel)) {
    e.preventDefault();
    void action('tab', 'overview');
    return;
  }
  if (
    !isRunning ||
    (e.target as HTMLElement)?.closest(
      'input, select, textarea, button, summary, a, [contenteditable]',
    )
  )
    return;
  if (e.code === 'Space') {
    e.preventDefault();
    void action('pause', '');
  } else if (e.key === 'Escape') {
    moveMode = false;
    missionMode = '';
    planOrigin = -1;
    planMarker = false;
    speed = 0;
    map.setModelAnimationPaused(true);
    render();
  } else if (/^[1-5]$/.test(e.key)) void action('speed', e.key);
});

async function boot() {
  root.innerHTML = '<div class="loading">frontiers.io · Loading world…</div>';
  try {
    const res = await fetch('/map.json');
    if (!res.ok) throw Error('World map not available');
    fallbackData = decodeMapData(await res.json());
    fallbackData.source = 'fallback';
    localData = await loadLocalMap();
    data = localData ?? fallbackData;
    saved = await hasSave().catch(() => false);
    if (data.capitals[menuNation] === undefined) menuNation = Object.keys(data.capitals)[0];
    menu();
  } catch (e) {
    root.innerHTML = '<div class="loading">Cannot initialize world: ' + esc(e) + '</div>';
  }
}
void boot();
