import { researchPartnerAllowed } from './economy/research-system';
import {
    resourceAlerts,
    nationalBriefing,
    forceHierarchy,
    nationalLaws,
    lawChoices,
} from './ui/atlas-views';
import { formatCompact, formatInput } from './ui/ui-format';
import { researchCatalog } from './economy/research-system';
import { provinceIndustrialCapacity } from './economy/industrial-core';
import {
    resourceIcon,
    nationFlag,
    equipmentIcon,
    industryIcon,
    navIcon,
    controlIcon,
} from './ui-assets';
import { primaryNav, secondaryNav, viewTitle, isMapView } from './ui/ui-shell';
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
} from './personnel/manpower';
import { populationAt } from './personnel/population';
import { decodeMapData } from './map-raster';
import { belongsToGroup } from './command/theaters';
import { customPage, customCountryResults } from './ui/custom-ui';
import './style.css';
import './atlas-layout.css';
import { installInterfaceTooltips } from './ui-tooltip';
import {
    resourceLedger,
    industryPanel,
    productionPanel,
    equipmentLedger,
    provinceIndustry,
    handleIndustryAction,
    researchPanel,
    modelComparison,
    handleResearchAction,
    setResearchPartner,
} from './ui/industry-ui';
import {
    bindIndustryPanel,
    resetIndustryWorkflows,
    syncIndustryAllocationInputs,
} from './ui/industry-workflows';
import { newWorld, tick, availableScenarios, resources, save, load, type MapData } from './game';
import { WarMap, type MapMode } from './map';
import {
    dateOf,
    atWar,
    missionOf,
    carrierReserved,
    setLeadershipBudget,
    type World,
    type Province,
    type Unit,
} from './types';
import {
    BUILD_ITEMS,
    queueProduction,
    queueFormationBatch,
    deployFormationEarly,
} from './economy/economy';
import {
    newRecruitDraft,
    recruitmentPanel,
    recruitmentImpact,
    recruitSite,
    formationPreview,
    constructionPanel,
} from './ui/recruitment-ui';
import { equipmentReadiness, equipmentRequirements, queueRefit } from './economy/equipment';
import { issueOrders, previewOrders, haltUnits, BRIGADES, battleDetails } from './command/military';
import {
    ensureStrategy,
    tradeOffer,
    tradeRestriction,
    addConvoy,
    setSpyMission,
    mobilize,
    setTradeEmbargo,
    cancelTrade,
} from './politics/strategy';
import {
    ensureOperations,
    MISSIONS,
    orderMissions,
    previewMissions,
    changeBrigades,
    assignHQ,
} from './command/operations';
import { loadLocalMap } from './local-map';
import { influence } from './politics/diplomacy';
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
} from './politics/government';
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
} from './politics/campaign';
import {
    ensurePlans,
    createPlan,
    preparePlan,
    executePlan,
    pausePlan,
    returnToPlan,
    previewPlan,
    type PlanIntent,
    removePlan,
    visibleProvinceIds,
} from './command/plans';

const LEADERSHIP_PRESETS: Record<
    string,
    { research: number; officers: number; diplomacy: number; espionage: number }
> = {
    Balanced: { research: 40, officers: 30, diplomacy: 20, espionage: 10 },
    'Scientific modernization': { research: 65, officers: 20, diplomacy: 10, espionage: 5 },
    'Military mobilization': { research: 20, officers: 60, diplomacy: 10, espionage: 10 },
    'International influence': { research: 25, officers: 20, diplomacy: 35, espionage: 20 },
};
const root = document.querySelector<HTMLDivElement>('#app')!;
installInterfaceTooltips(root);
const esc = (x: unknown) =>
    String(x ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const compact = formatCompact;
const color = (n: number) => '#' + n.toString(16).padStart(6, '0');
const button = (
    label: string,
    action: string,
    value: string | number = '',
    cls = '',
    disabled = false,
) =>
    `<button class="${cls}" data-action="${action}" data-value="${esc(value)}" ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;
const bar = (v: number, cls = '') =>
    `<div class="meter ${cls}"><i style="width:${Math.min(100, Math.max(0, v))}%"></i></div>`;
const section = (s: string) => `<h3>${esc(s)}</h3>`;
let inspectorOpen = true;
let modalReturnSpeed = 0;
let modalPauseActive = false;
function settingsMarkup() {
    return (
        '<label class="field-label">Auto-pause when a new war involves your nation<input type="checkbox" data-input="autoPauseWar" ' +
        (preferences.autoPauseWar ? 'checked' : '') +
        '></label>' +
        '<label class="field-label">Interface sound feedback<input type="checkbox" data-input="soundFeedback" ' +
        (preferences.soundFeedback ? 'checked' : '') +
        '></label>' +
        '<label class="field-label">Interface text size<select data-input="uiTextSize">' +
        [14, 16, 18]
            .map(
                (v) =>
                    '<option value="' +
                    v +
                    '" ' +
                    (v === preferences.textSize ? 'selected' : '') +
                    '>' +
                    v +
                    ' px</option>',
            )
            .join('') +
        '</select></label>' +
        (isRunning
            ? '<label class="field-label">Map fog of war<input type="checkbox" data-input="fogSetting" ' +
              (fog ? 'checked' : '') +
              '></label>'
            : '') +
        '<p class="muted">Ctrl/Cmd+K: search · Esc: back/menu · Space: pause · 1–5: speed · WASD: pan · Mouse wheel: zoom</p>'
    );
}
function modal(title: string, content: string) {
    const first = !document.querySelector('dialog[open]');
    const trigger = document.activeElement;
    const background = root.querySelector<HTMLElement>('.game, .menu');
    if (first && isRunning) {
        modalPauseActive = true;
        modalReturnSpeed = speed;
        speed = 0;
        map.setModelAnimationPaused(true);
        renderTop();
    }
    if (first && background) background.inert = true;
    const dialog = document.createElement('dialog');
    dialog.className = 'command-modal';
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML =
        '<header><h2>' +
        esc(title) +
        '</h2>' +
        button('Close', 'closeModal') +
        '</header><div class="modal-body">' +
        content +
        '</div>';
    dialog.addEventListener('close', () => {
        dialog.remove();
        if (!document.querySelector('dialog[open]')) {
            if (background) background.inert = false;
            if (isRunning && background?.isConnected && modalPauseActive) {
                modalPauseActive = false;
                speed = modalReturnSpeed;
                modalReturnSpeed = 0;
                map.setModelAnimationPaused(speed === 0);
                renderTop();
            }
        }
        if (trigger instanceof HTMLElement && trigger.isConnected)
            trigger.focus({ preventScroll: true });
    });
    root.append(dialog);
    dialog.showModal();
    return dialog;
}
function closeModal() {
    [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)?.close();
}
function pauseMenu() {
    if (document.querySelector('dialog[open]')) return;
    modal(
        'Campaign menu',
        '<div class="modal-actions">' +
            button('Resume', 'closeModal', '', 'primary') +
            button('Save', 'save') +
            button('Load browser save', 'confirmLoad') +
            button('Import save file', 'confirmImport') +
            button('Export', 'export') +
            button('Settings', 'settings') +
            button('Credits', 'credits') +
            button('Restart campaign', 'confirmRestart') +
            button('Return to main menu', 'confirmMenu', '', 'danger-btn') +
            '</div><p id="menuFeedback" role="status"></p>',
    );
}
function credits() {
    modal(
        'Credits',
        '<p>frontiers.io — independent browser grand strategy. Geography is an approximate historical reconstruction; procedural provinces and terrain are not original commercial-game assets.</p><h3>Geography and terrain</h3><p>Natural Earth (public domain); elevation from Mapzen / Tilezen AWS Terrain Tiles. Full source and regional attributions: <a href="/map-credits.txt" target="_blank" rel="noopener noreferrer">Map data credits and licenses</a>.</p><h3>Libraries</h3><p>TypeScript (Apache-2.0), PixiJS, Three.js, Vite, d3-delaunay (MIT), topojson-client and world-atlas (ISC).</p><h3>Art</h3><p>Original procedural terrain and miniature models. UI illustrations are original LLM-authored SVG drawings, not captures or traces of the 3D assets. Local imported geography, if installed, is supplied by the player.</p>',
    );
}

type CountryPurpose = 'target' | 'trade' | 'spy' | 'research' | 'casualty';
let countryPicker: {
    purpose: CountryPurpose;
    origin: string;
    query: string;
    mode: MapMode;
} | null = null;
const recentCountries: string[] = [];
function countryButton(purpose: CountryPurpose, tag: string) {
    const name = w.nations[tag]?.name ?? 'Choose country';
    return (
        '<button class="country-choice wide" data-action="pickCountry" data-value="' +
        purpose +
        '">' +
        (w.nations[tag] ? nationFlag(tag) : '') +
        ' ' +
        esc(name) +
        ' · Choose on map</button>'
    );
}
function countryReason(tag: string, purpose: CountryPurpose): string {
    const other = w.nations[tag];
    if (!other) return 'Unknown country';
    if (tag === w.player && !['spy', 'casualty'].includes(purpose)) return 'Your country';
    if (tag !== w.player && !w.provinces.some((p) => p.controller === tag && p.terrain !== 'sea'))
        return 'No controlled land';
    if (purpose === 'research' && (!other.industry || !researchPartnerAllowed(w, w.player, tag)))
        return 'Research trade unavailable: relations, war or trade law';
    if (purpose === 'trade') return tradeRestriction(w, n(), other);
    return '';
}
function eligibleCountry(tag: string, purpose: CountryPurpose) {
    return !countryReason(tag, purpose);
}
function countryResults() {
    if (!countryPicker) return '';
    const { purpose, query } = countryPicker;
    const q = query.trim().toLowerCase();
    const controllers = new Set(
        w.provinces.filter((p) => p.terrain !== 'sea').map((p) => p.controller),
    );
    const candidates = Object.values(w.nations).filter(
        (a) =>
            (purpose === 'spy' || purpose === 'casualty' || a.tag !== w.player) &&
            (controllers.has(a.tag) || a.tag === w.player) &&
            (!q || a.name.toLowerCase().includes(q) || a.tag.toLowerCase().includes(q)),
    );
    const rank = (tag: string) =>
        (recentCountries.includes(tag) ? 8 : 0) +
        (atWar(w, w.player, tag) ? 4 : 0) +
        (n().faction && n().faction === w.nations[tag]?.faction ? 2 : 0) +
        Number(capitals.includes(tag));
    candidates.sort((a, b) => rank(b.tag) - rank(a.tag) || a.name.localeCompare(b.name));
    return (
        candidates
            .slice(0, q ? 30 : 12)
            .map((a) => {
                const reason = countryReason(a.tag, purpose);
                return reason
                    ? '<button class="list-row" disabled title="' +
                          esc(reason) +
                          '">' +
                          esc(a.name) +
                          ' · ' +
                          esc(reason) +
                          '</button>'
                    : button(a.name + ' · ' + a.tag, 'chooseCountry', a.tag, 'list-row');
            })
            .join('') || '<p class="muted">No eligible countries match.</p>'
    );
}
function openCountryPicker(purpose: CountryPurpose) {
    if (countryPicker) return;
    countryPicker = { purpose, origin: panel, query: '', mode: mapMode };
    mapMode = 'political';
    map.setCountryFilter(
        new Set(Object.keys(w.nations).filter((tag) => eligibleCountry(tag, purpose))),
    );
    map.setMode(mapMode);
    renderModes();
    panel = 'countryPicker';
    renderTop();
    renderRight();
    document.getElementById('countryQuery')?.focus();
}
function finishCountryPicker(tag?: string) {
    if (!countryPicker) return;
    const { origin, purpose, mode } = countryPicker;
    if (tag && !eligibleCountry(tag, purpose)) {
        toast(countryReason(tag, purpose) || 'That country is not eligible.');
        return;
    }
    countryPicker = null;
    panel = origin;
    mapMode = mode;
    map.setCountryFilter(null);
    map.setMode(mode);
    if (tag) {
        const index = recentCountries.indexOf(tag);
        if (index >= 0) recentCountries.splice(index, 1);
        recentCountries.unshift(tag);
        if (recentCountries.length > 12) recentCountries.pop();
        if (purpose === 'research') setResearchPartner(tag);
        else if (purpose === 'casualty') casualtyNation = tag;
        else targetTag = tag;
    }
    render();
    byId('right')
        .querySelector<HTMLElement>('[data-action="pickCountry"][data-value="' + purpose + '"]')
        ?.focus();
}

let formDirty = false;
let recruitDraft = newRecruitDraft();
let recruitPicking = false;
const scrollByView = new Map<string, number>();
const disclosureByView = new Map<string, Map<string, boolean>>();
const disclosureKey = (e: HTMLDetailsElement, i: number) =>
    e.id ||
    e.dataset.material ||
    [
        e.closest<HTMLElement>('[data-line-id]')?.dataset.lineId ?? '',
        e.closest<HTMLElement>('[data-research-id]')?.dataset.researchId ?? '',
        e.className,
        i,
    ].join(':');
const draftByView = new Map<string, Map<string, { value: string; checked: boolean }>>();
function draftKey(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
    return el.id || (el.dataset.input ? el.dataset.input + ':' + (el.dataset.key ?? '') : '');
}
function rememberDraft(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
    const key = draftKey(el);
    if (!key || !el.closest('#right')) return;
    if (
        el.dataset.input &&
        ![
            'tradeAmount',
            'tradePrice',
            'tradeResource',
            'tradeDirection',
            'spyMission',
            'search',
        ].includes(el.dataset.input)
    )
        return;
    const draft = draftByView.get(panel) ?? new Map();
    draft.set(key, { value: el.value, checked: el instanceof HTMLInputElement && el.checked });
    draftByView.set(panel, draft);
}

function restoreDraft() {
    const draft = draftByView.get(panel);
    if (!draft) return;
    for (const el of byId('right').querySelectorAll<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >('input, select, textarea')) {
        const value = draft.get(draftKey(el));
        if (!value) continue;
        if (
            !(el instanceof HTMLSelectElement) ||
            [...el.options].some((o) => o.value === value.value)
        )
            el.value = value.value;
        if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = value.checked;
    }
}

const preferenceKey = 'frontiers-ui-v4';
let preferences = { autoPauseWar: false, textSize: 14, soundFeedback: false };
try {
    const stored = JSON.parse(localStorage.getItem(preferenceKey) ?? '{}');
    preferences.autoPauseWar = stored.autoPauseWar === true;
    preferences.soundFeedback = stored.soundFeedback === true;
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
let feedbackAudio: AudioContext | undefined;
let lastFeedback = -Infinity;
function playInterfaceFeedback(action: string) {
    if (!preferences.soundFeedback || performance.now() - lastFeedback < 90) return;
    if (typeof AudioContext === 'undefined') return;
    try {
        const audio = (feedbackAudio ??= new AudioContext());
        lastFeedback = performance.now();
        // This function is called only from trusted user activation.
        if (audio.state === 'suspended') void audio.resume().catch(() => undefined);
        if (audio.state !== 'running') return;
        const now = audio.currentTime;
        const oscillator = audio.createOscillator();
        const volume = audio.createGain();
        const navigation = ['tab', 'mode', 'scenario', 'menuNation'].includes(action);
        oscillator.type = 'triangle';
        oscillator.frequency.setValueAtTime(navigation ? 420 : 290, now);
        oscillator.frequency.exponentialRampToValueAtTime(navigation ? 310 : 210, now + 0.045);
        volume.gain.setValueAtTime(0.001, now);
        volume.gain.linearRampToValueAtTime(0.035, now + 0.006);
        volume.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        oscillator.connect(volume);
        volume.connect(audio.destination);
        oscillator.onended = () => {
            oscillator.disconnect();
            volume.disconnect();
        };
        oscillator.start(now);
        oscillator.stop(now + 0.07);
    } catch {
        // Audio is optional; unsupported devices must not interrupt game input.
    }
}
let comparedModel = '';
let selectedTech = 'industry:2';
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
const selection = new Set<number>();
let planDraft: PlanIntent | null = null;
let planPick: 'front' | 'objectives' | null = null;
function selectedIds(): number[] {
    const valid = new Set(
        w.units.filter((u) => u.tag === w.player && u.strength > 0).map((u) => u.id),
    );
    for (const id of selection) if (!valid.has(id)) selection.delete(id);
    const ids = [...selection].sort((a, b) => a - b);
    if (unitId >= 0 && !w.units.some((u) => u.id === unitId && u.strength > 0))
        unitId = ids.at(-1) ?? -1;
    if (map) {
        map.selectedUnits = new Set(ids);
        map.unit = unitId;
    }
    return ids;
}
function selectFormation(id: number, toggle = false) {
    const unit = w.units.find((u) => u.id === id);
    if (!toggle) selection.clear();
    if (unit?.tag === w.player && unit.strength > 0) {
        if (toggle && selection.has(id)) selection.delete(id);
        else selection.add(id);
    }
    unitId = toggle && !selection.has(id) ? ([...selection].at(-1) ?? -1) : id;
    map.unit = unitId;
    map.selectedUnits = new Set(selectedIds());
}
const n = () => w.nations[w.player];
const p = () => w.provinces.find((p) => p.id === selected);
const u = () => w.units.find((u) => u.id === unitId);
const byId = (id: string) => document.getElementById(id)!;
const renderedMarkup = new WeakMap<HTMLElement, string>();
function setMarkup(el: HTMLElement, html: string, force = false): boolean {
    if (!force && renderedMarkup.get(el) === html) return false;
    el.innerHTML = html;
    renderedMarkup.set(el, html);
    return true;
}
function labeledControl(
    label: string,
    text: string,
    action: string,
    value: string | number = '',
    active?: boolean,
) {
    return `<button class="${active ? 'active' : ''}" data-action="${action}" data-value="${esc(value)}" aria-label="${esc(label)}" title="${esc(label)}"${active === undefined ? '' : ` aria-pressed="${active}"`}>${text === '−' ? controlIcon('minus') : text === '+' ? controlIcon('plus') : text === 'Ⅱ' ? controlIcon('pause') : text === '▶' ? controlIcon('play') : text === '⏭' ? controlIcon('fastForward') : esc(text)}</button>`;
}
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
let customQuery = '';
let menuNationQuery = '';
let customWorld: World | null = null,
    customDraft: CustomSetup | null = null;
let saved = false,
    fog = true;
function toast(text: string) {
    message = text;
    const feedback = document.getElementById('menuFeedback');
    if (feedback) feedback.textContent = text;
    const el = document.getElementById('toast');
    if (el) {
        el.textContent = text;
        el.classList.add('visible');
        setTimeout(() => {
            if (el.textContent === text) el.classList.remove('visible');
        }, 3500);
    }
}
function menuNationResults() {
    const q = menuNationQuery.trim().toLowerCase();
    if (!q) return '';
    return (
        Object.keys(data.capitals)
            .filter(
                (tag) => tag.toLowerCase().includes(q) || data.names[tag].toLowerCase().includes(q),
            )
            .sort((a, b) => data.names[a].localeCompare(data.names[b]))
            .slice(0, 24)
            .map(
                (tag) =>
                    `<button class="list-row ${tag === menuNation ? 'active' : ''}" data-action="menuNation" data-value="${esc(tag)}" aria-pressed="${tag === menuNation}">${nationFlag(tag)} ${esc(data.names[tag])} · ${esc(tag)}</button>`,
            )
            .join('') || '<p class="muted">No matching countries.</p>'
    );
}
function menu() {
    const focus = document.activeElement;
    const menuScroll =
        root.querySelector('.menu-main:not(.custom-menu) .menu-grid')?.scrollTop ?? 0;
    if (!availableScenarios(data).some((s) => s.id === menuScenario))
        menuScenario = availableScenarios(data)[0].id;
    if (interval) clearInterval(interval);
    speed = 0;
    isRunning = false;
    map?.destroy();
    modalReturnSpeed = 0;
    modalPauseActive = false;
    root.innerHTML = `<div class="menu"><div class="menu-bg"></div><main class="menu-main"><header class="menu-title"><div class="kicker">GRAND STRATEGY • 1936–1948</div><h1>frontiers<em>.io</em></h1><p class="subtitle">A world in the balance.</p></header><div class="menu-grid"><section class="menu-panel campaign-picker"><h2><small class="stage-number">01</small> Choose your campaign</h2><div class="scenario-list">${availableScenarios(
        data,
    )
        .map(
            (s) =>
                `<button data-action="scenario" data-value="${s.id}" class="scenario ${s.id === menuScenario ? 'active' : ''}" aria-pressed="${s.id === menuScenario}"><strong>${s.year}</strong><span>${esc(s.name)}</span><small>${new Date(Date.UTC(s.year, s.month, s.day)).toLocaleDateString('en-GB', { timeZone: 'UTC' })}</small></button>`,
        )
        .join(
            '',
        )}</div><label class="field-label">Map source<select id="chooseMap"><option value="fallback" ${data.source !== 'local-hoi3' ? 'selected' : ''}>Independent fallback geography</option>${localData ? '<option value="local-hoi3" ' + (data.source === 'local-hoi3' ? 'selected' : '') + '>Local HOI3 imported snapshot</option>' : ''}</select></label><div class="warning">Independent reimplementation • approximate historical setup and mechanics.</div></section><section class="menu-panel nation-picker"><h2><small class="stage-number">02</small> Choose your nation</h2><div class="nation-tiles">${capitals
        .filter((t) => data.capitals[t] !== undefined)
        .map(
            (t) =>
                `<button class="nation-tile ${menuNation === t ? 'active' : ''}" data-action="menuNation" data-value="${t}" aria-pressed="${menuNation === t}"><span class="tag">${nationFlag(t)} ${t}</span>${esc(data.names[t])}</button>`,
        )
        .join(
            '',
        )}</div><label class="field-label">Find playable nation<input id="menuNationQuery" value="${esc(menuNationQuery)}" placeholder="Country name or tag"></label><div id="menuNationResults" class="country-results">${menuNationResults()}</div></section></div><div class="menu-launch"><div class="campaign-selection">${nationFlag(menuNation)}<div><small>Selected command</small><strong>${esc(data.names[menuNation])}</strong></div></div><div class="menu-actions">${button('Begin campaign', 'start', '', 'primary')}${button('Custom setup', 'customOpen')}${button('Load save', 'import')}${saved ? button('Continue', 'continue') : ''}${button('Settings', 'settings')}${button('Credits', 'credits')}</div></div><footer>DEVELOPMENT BUILD · Map data: ${data.source === 'local-hoi3' ? 'Local installation' : 'Natural Earth'}</footer></main></div><input type="file" id="file" accept=".json" hidden>`;
    bindFile();
    const choices = root.querySelector('.menu-main:not(.custom-menu) .menu-grid');
    if (choices) choices.scrollTop = menuScroll;
    if (focus instanceof HTMLElement && !focus.isConnected) {
        if (focus.id) document.getElementById(focus.id)?.focus({ preventScroll: true });
        else if (focus.dataset.action)
            [...root.querySelectorAll<HTMLElement>('[data-action]')]
                .find(
                    (el) =>
                        el.dataset.action === focus.dataset.action &&
                        el.dataset.value === focus.dataset.value,
                )
                ?.focus({ preventScroll: true });
    }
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
    recruitDraft = newRecruitDraft();
    recruitPicking = false;
    applyPreferences();
    speed = 0;
    lastSpeed = 2;
    selected = n().capital;
    unitId = -1;
    panel = 'overview';
    inspectorOpen = true;
    formDirty = false;
    countryPicker = null;
    recentCountries.length = 0;
    modalReturnSpeed = 0;
    modalPauseActive = false;
    draftByView.clear();
    scrollByView.clear();
    disclosureByView.clear();
    selectedTech = 'industry:2';
    targetTag =
        Object.keys(w.nations).find((t) => t !== w.player && t === 'FRA') ??
        Object.keys(w.nations).find((t) => t !== w.player)!;
    moveMode = false;
    missionMode = '';
    brigadeUnit = -1;
    mapMode = 'political';
    isRunning = true;
    root.innerHTML = `<div class="game"><header class="topbar"><div id="national" class="national"></div><div id="stocks" class="stocks"></div><div id="clock" class="clock"></div>${button('Menu', 'pauseMenu', '', 'menu-trigger')}</header><nav id="nav" class="nav departments" aria-label="Main command areas"></nav><main class="workspace"><aside id="left" class="left sidebar province-inspector" aria-label="Province inspector"></aside><div class="map-area"><div id="map"></div><div class="map-top"><div id="map-label" class="map-label">POLITICAL MAP</div><div class="map-tools">${button('⌖ Capital', 'capital')}${labeledControl('Zoom out', '−', 'zoom', -1)}${labeledControl('Zoom in', '+', 'zoom', 1)}${button('World', 'worldView')}${button('Search', 'tab', 'search')}${button('Chronicle', 'tab', 'chronicle')}${button('Briefing', 'tab', 'briefing')}</div></div><div id="hover" class="hover"></div><div class="map-bottom"><div id="modes" class="modes"></div><small>Drag / WASD to pan · Shift-click / Shift-drag to select · Right-click to order</small></div></div><section id="right" class="right sidebar" aria-label="Management"></section><div id="toast" class="toast" role="status" aria-live="polite"></div></main><footer class="statusbar"><div id="status"></div></footer><input type="file" id="file" accept=".json" hidden></div>`;
    selection.clear();
    planDraft = null;
    planPick = null;
    map = new WarMap(w, data.raster);
    map.fog = fog;
    await map.init(byId('map'));
    map.selected = selected;
    map.onSelect = (province, stack, toggle) => {
        if (document.querySelector('dialog[open]')) return;
        if (recruitPicking) {
            if (
                province.terrain === 'sea' ||
                province.controller !== w.player ||
                province.owner !== w.player
            ) {
                toast('Choose an owned and controlled land province.');
                return;
            }
            recruitDraft.province = province.id;
            recruitPicking = false;
            panel = 'recruitment';
            render();
            return;
        }
        if (countryPicker) {
            if (province.terrain === 'sea') toast('Select a land territory.');
            else finishCountryPicker(province.controller);
            return;
        }
        if (planDraft && planPick) {
            const list = planPick === 'front' ? planDraft.front : planDraft.objectives;
            const index = list.indexOf(province.id);
            if (index >= 0) list.splice(index, 1);
            else list.push(province.id);
            map.draftPlan = planDraft;
            map.drawOverlay();
            renderLeft();
            return;
        }
        if ((moveMode || missionMode) && selectedIds().length) {
            sendOrder(province);
            moveMode = false;
            return;
        }
        inspectorOpen = true;
        byId('right').parentElement!.classList.remove('inspector-closed');
        selected = province.id;
        selectFormation(stack?.id ?? -1, toggle);
        map.selected = selected;
        map.unit = unitId;
        map.drawOverlay();
        renderLeft();
        if (['army', 'industry', 'production'].includes(panel)) renderRight();
    };
    map.onBoxSelect = (ids) => {
        if (
            recruitPicking ||
            countryPicker ||
            planPick ||
            moveMode ||
            missionMode ||
            document.querySelector('dialog[open]')
        )
            return;
        inspectorOpen = true;
        byId('right').parentElement!.classList.remove('inspector-closed');
        for (const id of ids) selection.add(id);
        unitId = [...selection].at(-1) ?? -1;
        map.unit = unitId;
        map.selectedUnits = new Set(selectedIds());
        const unit = u();
        if (unit) {
            selected = unit.province;
            map.selected = selected;
        }
        map.drawOverlay();
        renderLeft();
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
    if (countryPicker || recruitPicking || document.querySelector('dialog[open]')) return;
    const ids = selectedIds();
    if (!ids.length) {
        toast('Select your formations first.');
        return;
    }
    if (missionMode) {
        const mission = missionMode;
        const preview = previewMissions(w, w.player, ids, province.id, mission);
        const accepted = preview.orders.map((o) => o.operation.unitId);
        if (!accepted.length) {
            toast('No selected formation can perform this mission.');
            return;
        }
        if (
            preview.rejected.length &&
            !confirm(
                'Order ' +
                    accepted.length +
                    ' eligible formations; ' +
                    preview.rejected.length +
                    ' rejected (range, access, type or transport)?',
            )
        )
            return;
        toast(
            orderMissions(w, w.player, accepted, province.id, mission)
                ? 'Mission ordered.'
                : 'Invalid mission target.',
        );
        missionMode = '';
    } else {
        const preview = previewOrders(w, w.player, ids, province.id);
        const accepted = preview.orders.map((o) => o.unitId);
        if (!accepted.length) {
            toast('No valid route. Check access, terrain and war status.');
            return;
        }
        if (
            preview.rejected.length &&
            !confirm(
                'Order ' +
                    accepted.length +
                    ' eligible formations; ' +
                    preview.rejected.length +
                    ' have no legal route?',
            )
        )
            return;
        toast(
            issueOrders(w, w.player, accepted, province.id) ? 'Orders issued.' : 'Orders rejected.',
        );
        moveMode = false;
    }
    map.drawOverlay();
    renderLeft();
    renderRight();
}

function render() {
    if (!isRunning) return;
    selectedIds();
    map.draftPlan = planDraft;
    renderTop();
    renderLeft();
    renderRight();
    renderModes();
}
function renderTop() {
    const focus =
        document.activeElement instanceof HTMLElement &&
        document.activeElement.closest('.topbar, #nav')
            ? document.activeElement
            : null;
    const a = n();
    setMarkup(
        byId('national'),
        `<span class="nation-chip" style="--nation:${color(a.color)}">${nationFlag(a.tag)}<small>${a.tag}</small></span><div><strong>${esc(a.name)}</strong><small>${esc(a.faction || 'Non-aligned')}</small></div>`,
    );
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
    const effective = Object.values(a.industry?.effective ?? {}).reduce(
        (sum, value) => sum + value,
        0,
    );
    const risks = resourceAlerts(a);
    const stockButton = (
        key: string,
        label: string,
        value: string,
        action: string,
        target: string,
        hint: string,
        warning = false,
    ) =>
        '<button class="stock' +
        (warning ? ' shortage' : '') +
        '" data-action="' +
        action +
        '" data-value="' +
        esc(target) +
        '" aria-label="' +
        esc(label + ': ' + value) +
        '" data-tooltip="' +
        esc(hint) +
        '"><small>' +
        (key === 'industry'
            ? industryIcon('civilian')
            : key === 'ledger' || key === 'logistics'
              ? navIcon(key)
              : resourceIcon(key)) +
        ' ' +
        esc(label) +
        '</small><b>' +
        esc(value) +
        '</b></button>';
    setMarkup(
        byId('stocks'),
        stockButton(
            'manpower',
            'Manpower',
            formatManpower(mp.available),
            'tab',
            'ledger',
            mpTitle,
        ) +
            stockButton(
                'industry',
                'Usable industry',
                compact(effective),
                'tab',
                'industry',
                'Effective sector work/day',
            ) +
            stockButton(
                'money',
                'Treasury',
                compact(a.resources.money),
                'tab',
                'resources',
                fmt(a.resources.money) + ' funds',
            ) +
            stockButton(
                'fuel',
                'Fuel',
                compact(a.resources.fuel),
                'searchMaterial',
                'fuel',
                fmt(a.resources.fuel) + ' fuel units',
            ) +
            stockButton(
                'logistics',
                'Resource risk',
                a.industry?.lastDay === -1
                    ? 'Pending'
                    : risks.length
                      ? risks.length + ' alerts'
                      : 'Stable',
                risks.length ? 'searchMaterial' : 'tab',
                risks[0]?.key ?? 'resources',
                a.industry?.lastDay === -1
                    ? 'Awaiting first economic settlement'
                    : risks.length
                      ? risks.map((r) => r.detail).join('; ')
                      : 'No near-term resource alerts',
                risks.length > 0,
            ) +
            stockButton(
                'ledger',
                'Briefing',
                'Review',
                'tab',
                'briefing',
                'National situation, equipment demand, research offers and military alerts',
            ),
    );
    const d = dateOf(w);
    setMarkup(
        byId('clock'),
        `<div class="date"><b>${d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })}</b><small>${String(d.getUTCHours()).padStart(2, '0')}:00 UTC</small></div><div class="speed">${labeledControl(speed ? 'Pause campaign' : 'Resume campaign', speed ? 'Ⅱ' : '▶', 'pause', '', !speed)}${[1, 2, 3, 4, 5].map((i) => labeledControl('Speed ' + i, String(i), 'speed', i, speed === i)).join('')}${labeledControl('Advance one day', '⏭', 'step')}</div>`,
    );
    const nav = primaryNav(countryPicker?.origin ?? panel);
    if (byId('nav').dataset.view !== panel) {
        setMarkup(byId('nav'), nav);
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
    const region = byId('modes');
    const active = document.activeElement;
    setMarkup(
        region,
        modes.map((m) => labeledControl(m + ' map', m, 'mode', m, mapMode === m)).join(''),
    );
    if (active instanceof HTMLElement && !active.isConnected && active.dataset.action === 'mode')
        [...region.querySelectorAll<HTMLElement>('[data-action="mode"]')]
            .find((el) => el.dataset.value === active.dataset.value)
            ?.focus({ preventScroll: true });
    byId('map-label').textContent = recruitPicking
        ? 'SELECT DEPLOYMENT SITE · ESC TO CANCEL'
        : mapMode.toUpperCase() + ' MAP';
}
function contextualCommand(): string {
    const ids = selectedIds();
    if (!ids.length && !planDraft) return '';
    const units = w.units.filter((u) => ids.includes(u.id));
    const groups = units.filter((u) => u.kind === 'hq');
    const land = units.filter((u) => u.kind === 'land');
    const common = MISSIONS.filter(
        (m) =>
            units.length &&
            units.every(
                (u) => m.kind === u.kind || (u.kind === 'hq' && m.id === 'strategic_redeployment'),
            ),
    );
    // Resolve the nearest common command, never an arbitrary ancestor in world order.
    let group: Unit | undefined;
    if (units.length === land.length + groups.length) {
        if (groups.length === 1 && land.every((u) => belongsToGroup(w, u, groups[0].id))) {
            group = groups[0];
        } else if (!groups.length && land.length) {
            const byId = new Map(w.units.map((u) => [u.id, u]));
            const seen = new Set<number>();
            let parent = land[0].parent;
            while (parent !== null && !seen.has(parent)) {
                seen.add(parent);
                const candidate = byId.get(parent);
                if (!candidate || candidate.kind !== 'hq' || candidate.tag !== w.player) break;
                if (land.every((u) => belongsToGroup(w, u, candidate.id, byId))) {
                    group = candidate;
                    break;
                }
                parent = candidate.parent;
            }
        }
    }
    let html =
        '<section class="contextual-command"><b>Command · ' +
        ids.length +
        ' selected</b>' +
        '<div class="row-actions">' +
        button(
            moveMode ? 'Choose destination…' : 'Move / attack',
            'move',
            '',
            'primary',
            !ids.length,
        ) +
        button('Halt / hold', 'halt') +
        '</div>';
    let secondary =
        '<details class="command-secondary"><summary>Selected formations, missions and assignments</summary>' +
        units
            .map(
                (u) =>
                    '<div class="line"><span>' +
                    esc(u.name) +
                    '</span>' +
                    button('Remove', 'toggleUnit', u.id) +
                    '</div>',
            )
            .join('') +
        common.map((m) => button(m.name, 'mission', m.id, 'wide')).join('');
    if (land.length)
        secondary +=
            '<label class="field-label">Assign selected land formations to army<select id="command-group"><option value="-1">Independent</option>' +
            w.units
                .filter((h) => h.tag === w.player && h.kind === 'hq')
                .map((h) => '<option value="' + h.id + '">' + esc(h.name) + '</option>')
                .join('') +
            '</select></label>' +
            button('Assign to army', 'assignSelected', '', 'wide');
    let newPlans = '';
    if (group) {
        const ownerId = group.id;
        const eligible = w.units.filter((u) => belongsToGroup(w, u, ownerId) && u.tag === w.player);
        newPlans +=
            '<small class="muted">' +
            esc(group.name) +
            ' · ' +
            (land.length || eligible.length) +
            ' eligible land formations</small><div class="row-actions">' +
            button('New defensive plan', 'newPlan', ownerId + ':defend', '', !eligible.length) +
            button('New offensive plan', 'newPlan', ownerId + ':attack', '', !eligible.length) +
            '</div>';
    }
    for (const pl of (w.plans?.plans ?? []).filter(
        (pl) =>
            pl.tag === w.player &&
            (ids.includes(pl.ownerId) || pl.unitIds.some((id) => ids.includes(id))),
    )) {
        const preview = previewPlan(w, w.player, pl, pl.id);
        html +=
            '<div class="callout command-plan"><b>' +
            esc(pl.name) +
            '</b><p>' +
            esc(pl.status) +
            ' · ' +
            preview.ready +
            '/' +
            preview.total +
            ' ready · ' +
            preview.controlled +
            ' controlled</p>' +
            button(
                'Prepare',
                'planPrepare',
                pl.id,
                '',
                !preview.valid || !['draft', 'paused', 'blocked', 'ready'].includes(pl.status),
            ) +
            button(
                'Execute',
                'planExecute',
                pl.id,
                'primary',
                pl.status !== 'ready' || !preview.canExecute,
            ) +
            button(
                'Pause',
                'planPause',
                pl.id,
                '',
                !['preparing', 'ready', 'executing', 'blocked'].includes(pl.status),
            ) +
            '<p>' +
            esc(pl.reason || preview.executionReason) +
            '</p><details><summary>Plan options</summary>' +
            button('Return selected to plan', 'planReturn', pl.id) +
            button('Delete', 'planDelete', pl.id) +
            '</details></div>';
    }
    if (planDraft) {
        const preview = previewPlan(w, w.player, planDraft);
        html +=
            '<div class="callout command-plan"><b>' +
            esc(planDraft.name) +
            '</b><p>Click map provinces to toggle segments or objectives.</p>' +
            button(
                'Pick front (' + planDraft.front.length + ')',
                'pickFront',
                '',
                planPick === 'front' ? 'active' : '',
            ) +
            button(
                'Pick objectives (' + planDraft.objectives.length + ')',
                'pickObjectives',
                '',
                planPick === 'objectives' ? 'active' : '',
            ) +
            '<p>' +
            esc(preview.reason || 'Ready to save draft') +
            '</p>' +
            button('Save draft', 'savePlan', '', 'primary', !preview.valid) +
            button('Cancel', 'cancelPlan') +
            '</div>';
    }
    return html + (planDraft ? '' : newPlans) + secondary + '</details></section>';
}
function renderLeft() {
    const left = byId('left');
    const replaceInspector = (html: string) => {
        const scroll = left.scrollTop;
        const selectionKey = selectedIds().join(',') + ':' + Boolean(planDraft);
        const secondaryOpen = left.querySelector<HTMLDetailsElement>('.command-secondary')?.open;
        const focus = document.activeElement;
        if (!setMarkup(left, html)) return;
        left.scrollTop =
            left.dataset.province === String(selected) &&
            left.dataset.commandSelection === selectionKey
                ? scroll
                : 0;
        left.dataset.commandSelection = selectionKey;
        const secondary = left.querySelector<HTMLDetailsElement>('.command-secondary');
        if (secondary && secondaryOpen) secondary.open = true;
        left.dataset.province = String(selected);
        if (focus instanceof HTMLElement && !focus.isConnected && focus.dataset.action)
            [...left.querySelectorAll<HTMLElement>('[data-action]')]
                .find(
                    (el) =>
                        el.dataset.action === focus.dataset.action &&
                        el.dataset.value === focus.dataset.value,
                )
                ?.focus({ preventScroll: true });
    };
    if (recruitPicking) {
        replaceInspector(
            '<div class="panel-header"><h2>Choose deployment site</h2></div><div class="panel-body"><p>Click an owned, controlled land province. The order will still require confirmation.</p>' +
                button('Cancel selection', 'recruitCancelPick', '', 'wide') +
                '</div>',
        );
        return;
    }
    const province = p();
    const inspected = u();
    const unit =
        inspected &&
        (inspected.tag === w.player ||
            !fog ||
            visibleProvinceIds(w, w.player).has(inspected.province))
            ? inspected
            : undefined;
    if (!province) {
        replaceInspector('<p class="muted">Select a province.</p>');
        return;
    }
    const own = province.controller === w.player,
        nation = w.nations[province.controller];
    const visible = !fog || visibleProvinceIds(w, w.player).has(province.id);
    const stack = w.units.filter(
        (v) => v.province === province.id && (visible || v.tag === w.player),
    );
    replaceInspector(
        `<div class="panel-header"><div class="eyebrow">PROVINCE <button class="inspector-toggle" data-action="toggleInspector" data-value="" aria-expanded="${inspectorOpen}" aria-label="${inspectorOpen ? 'Collapse' : 'Expand'} province inspector">${inspectorOpen ? '−' : '+'}</button></div><h2>${esc(province.name)}</h2><span class="muted">${nation && nation.tag !== w.player ? '<button class="country-inspector" data-action="provinceDiplomacy" data-value="' + esc(nation.tag) + '">' + nationFlag(nation.tag) + ' ' + esc(nation.name) + '</button>' : (nation ? nationFlag(nation.tag) : '') + ' ' + esc(nation?.name ?? 'International waters')} · ${esc(province.terrain)}</span></div><div class="panel-body inspector-body">${contextualCommand()}<div class="metrics"><div><small>Industry</small><b>${fmt(provinceIndustrialCapacity(province))}</b></div><div><small>Victory</small><b>${province.vp}</b></div><div><small>Supply</small><b>${fmt(province.supply)}%</b></div></div><div class="line"><span>Population</span><b title="${fmt(populationAt(w, province))}">${formatManpower(populationAt(w, province))}</b></div><div class="line"><span>Infrastructure</span><b>${fmt(province.infrastructure)}%</b></div>${bar(province.infrastructure)}<div class="line"><span>Port / Airbase / Fort</span><b>${province.port} / ${province.airbase} / ${province.fort}</b></div><div class="line"><span>Owner</span><b>${esc(w.nations[province.owner]?.name ?? '—')}</b></div>${visible ? provinceIndustry(province) : ''}<div class="province-actions">${own ? button('Invest in province', 'tab', 'industry', 'wide') : button('Diplomatic view', 'provinceDiplomacy', province.controller, 'wide')}${own ? button('Build in province', 'tab', 'construction', 'wide') + button('Recruit here', 'recruitHere', province.id, 'wide') : ''}</div><h3>Formations <span class="muted">${stack.length}</span></h3>${stack.map((v) => `<button class="unit-row ${v.id === unitId || selection.has(v.id) ? 'active' : ''}" data-action="unit" data-value="${v.id}"><span class="unit-icon ${v.kind}">${v.kind === 'land' ? '×' : v.kind === 'hq' ? 'HQ' : v.kind === 'air' ? '✈' : '≈'}</span><span><b>${esc(v.name)}</b><small>${v.tag} · ${v.kind} · ${fmt(v.organization)}% org</small></span></button>`).join('') || '<p class="muted">No formations stationed here.</p>'}${unit ? `<h3>Selected formation</h3><div class="line"><b>${esc(unit.name)}</b></div><div class="line"><span>Strength</span><b>${fmt(unit.strength)}%</b></div>${bar(unit.strength)}<div class="line"><span>Personnel</span><b>${fmt(personnel(unit))} / ${fmt(establishment(unit.brigades))}</b></div>${unitEquipment(unit)}<div class="line"><span>Organization</span><b>${fmt(unit.organization)}%</b></div>${bar(unit.organization, 'blue')}<div class="line"><span>Supplies / Fuel</span><b>${fmt(unit.supply)} / ${fmt(unit.fuel)}</b></div><div class="line"><span>Brigades</span><b>${unit.brigades.length}</b></div><p class="muted">${unit.brigades.map(esc).join(' · ')}</p><p class="muted">${unit.order.length ? 'En route: ' + esc(w.provinces.find((p) => p.id === unit.order.at(-1))?.name) + ' (' + unit.order.length + ' steps)' : 'Standing by'}</p>${unit.tag === w.player ? button('Manage formation', 'tab', 'army', 'wide') : ''}` : ''}</div>`,
    );
}
const range = (key: string, value: number, action: string) =>
    `<label class="range"><span>${esc(key)} <b>${fmt(value)}</b></span><input type="range" min="0" max="100" step="1" value="${value}" data-input="${action}" data-key="${key}"></label>`;
function renderRight() {
    // Map-only mode has no management projection. Preserve the renderer and inspector.
    if (panel === 'overview' && !countryPicker) {
        const right = byId('right');
        const previous = right.dataset.view;
        if (previous && previous !== panel) {
            scrollByView.set(previous, right.scrollTop);
            disclosureByView.set(
                previous,
                new Map(
                    [...right.querySelectorAll<HTMLDetailsElement>('details')].map((e, i) => [
                        disclosureKey(e, i),
                        e.open,
                    ]),
                ),
            );
        }
        if (previous !== panel) {
            right.replaceChildren();
            renderedMarkup.delete(right);
        }
        right.dataset.view = panel;
        const workspace = right.parentElement!;
        workspace.classList.remove('management-open', 'country-picking');
        workspace.classList.toggle('inspector-closed', !inspectorOpen);
        byId('left').inert = false;
        workspace.querySelector<HTMLElement>('.map-area')!.inert = false;
        return;
    }
    const a = n(),
        st = ensureStrategy(w),
        ops = ensureOperations(w);
    let html = '';
    const heading = panel === 'countryPicker' ? 'Choose country' : viewTitle(panel);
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
        case 'briefing':
            html = nationalBriefing(w, a);
            break;
        case 'preferences':
            html = `<div class="industry-card"><h3>Campaign preferences</h3><label class="field-label"><span>Auto-pause when a new war involves your nation</span><input type="checkbox" data-input="autoPauseWar" ${preferences.autoPauseWar ? 'checked' : ''}></label><label class="field-label">Management text size<select data-input="uiTextSize">${[14, 16, 18].map((v) => `<option value="${v}" ${v === preferences.textSize ? 'selected' : ''}>${v}px</option>`).join('')}</select></label><label class="field-label">Interface sound feedback<input type="checkbox" data-input="soundFeedback" ${preferences.soundFeedback ? 'checked' : ''}></label><p class="muted">Ctrl/Cmd+K: global search · Esc: return to map · Space: pause · 1–5: speed</p></div>`;
            break;
        case 'search':
            html = `<label class="field-label">Find a province, nation, formation, technology, equipment or material<input id="provinceSearch" data-input="search" value="${esc(search)}" placeholder="Search the campaign…"></label><div id="searchResults">${searchResults()}</div>`;
            break;
        case 'resources':
            html = resourceLedger(w, a) + button('Manage trades', 'tab', 'diplomacy', 'wide');
            break;
        case 'industry':
            html = industryPanel(w, a, p());
            break;
        case 'countryPicker':
            html =
                '<p>Choose a land province’s controller (which may differ from its legal owner). Ineligible countries are dimmed. Search by name or tag; right-click orders are disabled.</p><label class="field-label">Country<input id="countryQuery" data-input="countryQuery" value="' +
                esc(countryPicker?.query ?? '') +
                '" placeholder="Name or tag"></label><div id="countryResults">' +
                countryResults() +
                '</div>' +
                button('Cancel', 'cancelCountry', '', 'wide');
            break;
        case 'production':
            html = productionPanel(a, w, {
                navigation:
                    '<div class="row-actions">' +
                    button('Recruit formations', 'tab', 'recruitment') +
                    button('Convert establishments', 'tab', 'industry') +
                    '</div>',
                stockpile: true,
            });
            break;
        case 'recruitment':
            if (recruitDraft.province === null)
                recruitDraft.province = recruitSite(w, a, recruitDraft, p())?.id ?? -1;
            html = recruitmentPanel(w, a, recruitDraft, p());
            break;
        case 'construction':
            html = constructionPanel(w, a, p());
            break;
        case 'technology':
            html = researchPanel(w, a, panel, selectedTech, comparedModel);
            break;
        case 'politics':
            html =
                '<div class="metrics"><div><small>Unity</small><b>' +
                fmt(a.unity) +
                '%</b></div><div><small>Dissent</small><b>' +
                fmt(a.dissent) +
                '%</b></div><div><small>Officers</small><b>' +
                fmt(a.officers) +
                '</b></div></div>' +
                section('National laws') +
                '<p class="muted">Compare the modeled effects of each law before adoption. Recruitment and industry update through the simulation.</p>' +
                lawChoices(a) +
                section('Government') +
                button(
                    a.ai ? 'Disable automation' : 'Enable automation',
                    'automation',
                    '',
                    'wide',
                ) +
                section('Leadership allocation') +
                '<div class="row-actions">' +
                Object.keys(LEADERSHIP_PRESETS)
                    .map((key) => button(key, 'leadershipPreset', key))
                    .join('') +
                '</div>' +
                '<div class="industry-card"><h3>Current leadership allocation</h3>' +
                Object.entries(a.leadershipBudget)
                    .map(
                        ([k, v]) =>
                            '<div class="line"><span>' +
                            esc(k) +
                            '</span><b>' +
                            fmt(v) +
                            '%</b></div>',
                    )
                    .join('') +
                '<p class="muted">Presets allocate the same leadership pool. Set research spending in Technologies.</p></div>';
            break;
        case 'diplomacy':
            html = `<div class="atlas-split diplomatic-dossier"><section class="dossier-sheet">${countryButton('target', targetTag)}${
                target
                    ? `<div class="callout"><h2>${nationFlag(target.tag)} ${esc(target.name)}</h2><p>${esc(target.faction || 'Non-aligned')} · ${atWar(w, a.tag, target.tag) ? 'At war' : 'At peace'}</p></div><div class="line"><span>Relations</span><b>${fmt(a.relations[target.tag] ?? 0)}</b></div><div class="line"><span>Neutrality</span><b>${fmt(target.neutrality)}%</b></div><div class="line"><span>National unity</span><b>${fmt(target.unity)}%</b></div><div class="row-actions">${button('Locate capital', 'targetCapital')}${button('Influence', 'influence')}</div>${atWar(w, a.tag, target.tag) ? button('Make peace', 'peace', '', 'wide') : button('Declare war', 'war', '', 'danger-btn wide')}<p class="muted">War declarations and influence use simplified campaign rules.</p></section><section>${section('Trade agreement')}${countryButton('trade', targetTag)}<div class="industry-card"><p>${a.laws['embargo:' + target.tag] === 'true' ? 'Your embargo is active.' : target.laws['embargo:' + a.tag] === 'true' ? 'Partner embargo is active.' : tradeBlocked ? 'Trade blocked by war or trade law.' : 'Trade subject to route, relations, stock and funds.'}</p>${button(a.laws['embargo:' + target.tag] === 'true' ? 'Lift embargo' : 'Impose embargo', 'tradeEmbargo', target.tag, a.laws['embargo:' + target.tag] === 'true' ? '' : 'danger-btn')}</div><div class="line"><span>Diplomatic points</span><b>${(st.diplomaticPoints[a.tag] ?? 0).toFixed(1)}</b></div><label class="field-label">Direction<select data-input="tradeDirection"><option value="import" ${tradeDirection === 'import' ? 'selected' : ''}>Import from partner</option><option value="export" ${tradeDirection === 'export' ? 'selected' : ''}>Export to partner</option></select></label><label class="field-label">Resource<select data-input="tradeResource">${resources
                          .filter((r) => r !== 'energy' && r !== 'money' && r !== 'manpower')
                          .map(
                              (r) =>
                                  '<option ' +
                                  (r === tradeResource ? 'selected' : '') +
                                  '>' +
                                  r +
                                  '</option>',
                          )
                          .join(
                              '',
                          )}</select></label><div class="two-fields"><label class="field-label">Units/day<input type="number" min="0.1" max="1000" step="0.1" value="${formatInput(tradeAmount, 1)}" data-input="tradeAmount"></label><label class="field-label">Price/unit<input type="number" min="0.01" step="0.01" value="${formatInput(tradePrice, 2)}" data-input="tradePrice"></label></div>${tradeBlocked ? '<button class="wide" disabled title="Trade blocked by war, embargo or trade law">Create trade</button>' : button('Create trade', 'trade', '', 'primary wide')}${st.trades
                          .filter((t) => t.from === a.tag || t.to === a.tag)
                          .map(
                              (t) =>
                                  `<div class="industry-card"><div class="line"><span>${esc(t.from)} → ${esc(t.to)} · ${esc(t.resource)}</span>${button('Cancel trade', 'cancelTrade', [t.from, t.to, t.resource].join(':'), 'danger-btn')}</div><small>Delivered ${(t.delivered ?? 0).toFixed(2)} / ${t.amount} units/day · Lost ${(t.lost ?? 0).toFixed(2)} · Paid ${(t.paid ?? 0).toFixed(2)} funds · ${esc(t.mode ?? 'Route pending')} · ${esc(t.reason ?? '')}</small></div>`,
                          )
                          .join('')}`
                    : ''
            }</section></div>${section('Global conflicts')}${w.wars.map((k) => `<div class="line"><span>${esc(k.replace(':', ' vs '))}</span><span class="danger">WAR</span></div>`).join('') || '<p class="muted">No active wars.</p>'}`;
            break;
        case 'intelligence':
            html = `<div class="metrics"><div><small>Domestic</small><b>${(a.spies[a.tag] ?? 0).toFixed(1)}</b></div><div><small>Foreign</small><b>${Object.keys(a.spies).length - Number(a.spies[a.tag] !== undefined)}</b></div></div>${button('Leadership policy', 'tab', 'politics')}${section('Assign mission')}${countryButton('spy', targetTag)}<label class="field-label">Mission<select data-input="spyMission">${['counterintelligence', 'military', 'disrupt', 'support', 'none'].map((v) => '<option ' + (v === spyMission ? 'selected' : '') + '>' + v + '</option>').join('')}</select></label>${button('Assign mission', 'spyAssign', '', 'wide')}${st.intelligence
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
            html =
                '<div class="metrics"><div><small>Land formations</small><b>' +
                units.filter((u) => u.kind === 'land').length +
                '</b></div><div><small>Air wings</small><b>' +
                units.filter((u) => u.kind === 'air').length +
                '</b></div><div><small>Naval formations</small><b>' +
                units.filter((u) => u.kind === 'naval').length +
                '</b></div></div><div class="atlas-oob"><section>' +
                section('Order of battle') +
                button('Recruit formations', 'tab', 'recruitment', 'primary') +
                forceHierarchy(w, a, units, unitId, selection) +
                '</section><section id="formation-inspector" tabindex="-1" aria-label="Formation inspector">' +
                button(
                    units.some((unit) => unit.id === unitId)
                        ? 'Return to selected formation'
                        : 'Return to formation list',
                    'returnFormationList',
                    '',
                    'narrow-return',
                ) +
                section('Formation inspector') +
                formationManagement() +
                '</section></div>' +
                '<details id="force-logistics"><summary>Supply and convoy routes</summary>' +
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
                }` +
                '<details id="logistics-inventory"><summary>Equipment inventory and maintenance</summary>' +
                equipmentLedger(w, a) +
                '</details>' +
                ' </details>';
            break;
        case 'government': {
            const g = ensureGovernment(w).nations[a.tag];
            html =
                `<div class="callout dossier-heading"><div class="eyebrow">${nationFlag(a.tag)} National government</div><h2>${esc(PARTIES.find((p) => p.id === g.rulingParty)?.name)}</h2><p>${esc(g.regime)} · Political capital: ${fmt(g.politicalCapital)}</p><p>${g.nextElectionDay === null ? 'No scheduled election' : 'Next election: ' + new Date(Date.UTC(1936, 0, 1) + g.nextElectionDay * 86400000).toISOString().slice(0, 10)}</p></div>` +
                '<div class="atlas-split government-dossier"><section class="dossier-sheet">' +
                section('Party support') +
                PARTIES.map(
                    (p) =>
                        `<div class="line"><span>${esc(p.name)}</span><b>${fmt(g.parties[p.id].popularity)}%</b></div>${bar(g.parties[p.id].popularity)}<div class="line"><span>Organization ${fmt(g.parties[p.id].organization)}%</span>${button('Organize (5)', 'partyOrganize', p.id)}</div>`,
                ).join('') +
                button('Hold due election', 'election', '', 'wide') +
                '</section><section class="dossier-sheet">' +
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
                '</section></div>' +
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
                `${countryButton('target', targetTag)}` +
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
                        [...b.attackers, ...b.defenders].some((id) =>
                            units.some((u) => u.id === id),
                        ),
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
    const management = !isMapView(panel) && !countryPicker;
    const previousView = byId('right').dataset.view;
    if (previousView)
        disclosureByView.set(
            previousView,
            new Map(
                [...byId('right').querySelectorAll<HTMLDetailsElement>('details')].map((e, i) => [
                    disclosureKey(e, i),
                    e.open,
                ]),
            ),
        );
    if (previousView && previousView !== panel)
        scrollByView.set(previousView, byId('right').scrollTop);
    const workspace = byId('right').parentElement!;
    workspace.classList.toggle('management-open', management);
    workspace.classList.toggle('country-picking', Boolean(countryPicker));
    workspace.classList.toggle('inspector-closed', !inspectorOpen);
    byId('left').inert = management || Boolean(countryPicker);
    workspace.querySelector<HTMLElement>('.map-area')!.inert = management;
    byId('right').dataset.view = panel;
    const changed = setMarkup(
        byId('right'),
        `<div class="panel-header management-header"><div class="management-title"><div><div class="eyebrow">${esc(a.name)} · ${esc(a.faction || 'Non-aligned')}</div><h2>${heading}</h2></div>${management ? button('Return to map', 'tab', 'overview') : ''}</div><nav id="screen-nav" class="screen-nav" aria-label="Area navigation">${countryPicker ? '' : secondaryNav(panel)}</nav></div><div class="panel-body">${html}</div>`,
        !sameView || ['resources', 'production', 'industry'].includes(panel),
    );
    if (!changed) return;
    for (const detail of byId('right').querySelectorAll<HTMLDetailsElement>(
        'details[data-material]',
    )) {
        if (openMaterials.includes(detail.dataset.material)) detail.open = true;
    }
    const body = byId('right').querySelector<HTMLElement>('.panel-body');
    if (body) bindIndustryPanel(body, panel, w);
    const remembered = disclosureByView.get(panel);
    if (remembered)
        [...byId('right').querySelectorAll<HTMLDetailsElement>('details')].forEach((e, i) => {
            const saved = remembered.get(disclosureKey(e, i));
            if (
                saved !== undefined &&
                !e.classList.contains('industry-forecast') &&
                !e.classList.contains('production-line-settings')
            )
                e.open = saved;
        });
    if (panel !== 'recruitment') restoreDraft();
    if (['production', 'industry'].includes(panel) && body)
        syncIndustryAllocationInputs(body, w, a);
    if (sameView) {
        byId('right').querySelector('.tech-scroll')?.scrollTo(graphScroll[0], graphScroll[1]);
        for (const d of byId('right').querySelectorAll<HTMLDetailsElement>(
            '[data-research-id] details',
        ))
            if (
                openProjects.includes(
                    d.closest<HTMLElement>('[data-research-id]')?.dataset.researchId,
                )
            )
                d.open = true;
    } else byId('right').scrollTop = scrollByView.get(panel) ?? 0;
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
                (h, i) =>
                    `${8 + (i * 304) / Math.max(1, history.length - 1)},${104 - (96 * h[key]) / max}`,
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
        `${countryButton('casualty', selectedNation.tag)}<label class="field-label">Group by<select data-input="casualtyView">${[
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
            ((industry.inventory[m.id] ?? 0) > 0 ||
                (v.kind === 'naval' && m.sector === 'shipbuilding')),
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
    const op = missionOf(v),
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
            ...resources
                .filter((r) => matches(r))
                .map((r) => button(r + ' · Resource', 'searchMaterial', r, 'list-row')),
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
        selectedIds();
        map.redraw();
        if (!countryPicker && !document.activeElement?.closest('#left')) renderLeft();
        if (
            !countryPicker &&
            !formDirty &&
            !document.activeElement?.closest('#right') &&
            (isMapView(panel) || w.hour % 24 < actual)
        )
            renderRight();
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
            } finally {
                el.value = '';
            }
        };
}
function focusProvince(id: number) {
    const province = w.provinces.find((p) => p.id === id);
    if (!province) return;
    selected = id;
    map.selected = id;
    map.focus(id, Math.max(map.zoom, 3));
    renderLeft();
    if (['industry', 'production'].includes(panel)) renderRight();
}
function focusUnit(id: number) {
    const v = w.units.find((u) => u.id === id);
    if (!v) return;
    selected = v.province;
    map.selected = selected;
    map.focus(selected, Math.max(map.zoom, 3));
    renderLeft();
    renderRight();
}
async function action(key: string, val: string) {
    if (
        recruitPicking &&
        ![
            'zoom',
            'worldView',
            'capital',
            'mode',
            'pause',
            'speed',
            'pauseMenu',
            'closeModal',
            'settings',
            'credits',
            'recruitCancelPick',
        ].includes(key)
    ) {
        recruitPicking = false;
        renderModes();
        renderLeft();
    }
    switch (key) {
        case 'pauseMenu':
            pauseMenu();
            return;
        case 'closeModal':
            closeModal();
            return;
        case 'settings':
            modal('Settings', settingsMarkup());
            return;
        case 'credits':
            credits();
            return;
        case 'confirmMenu':
            modal(
                'Return to main menu?',
                '<p>Unsaved campaign progress will be lost.</p>' +
                    button('Return to main menu', 'leaveCampaign', '', 'danger-btn') +
                    button('Cancel', 'closeModal'),
            );
            return;
        case 'leaveCampaign':
            menu();
            return;
        case 'confirmRestart':
            modal(
                'Restart campaign?',
                '<p>The current campaign will be replaced by a fresh scenario. Unsaved progress will be lost.</p>' +
                    button('Restart', 'restartCampaign', '', 'danger-btn') +
                    button('Cancel', 'closeModal'),
            );
            return;
        case 'restartCampaign':
            await begin(newWorld(data, w.player, w.scenario));
            return;
        case 'confirmLoad':
            modal(
                'Load saved campaign?',
                '<p>Unsaved progress will be replaced only if the save is valid.</p>' +
                    button('Load', 'continue', '', 'primary') +
                    button('Cancel', 'closeModal'),
            );
            return;
        case 'confirmImport':
            modal(
                'Import campaign?',
                '<p>Unsaved progress will be replaced only if the selected save is valid.</p>' +
                    button('Choose file', 'import', '', 'primary') +
                    button('Cancel', 'closeModal'),
            );
            return;
    }

    if (key === 'pickCountry') {
        if (
            isRunning &&
            (val === 'target' ||
                val === 'trade' ||
                val === 'spy' ||
                val === 'research' ||
                val === 'casualty')
        )
            openCountryPicker(val);
        return;
    }
    if (key === 'chooseCountry') {
        finishCountryPicker(val);
        return;
    }
    if (key === 'cancelCountry') {
        finishCountryPicker();
        return;
    }

    if (key === 'customOpen') {
        customWorld = newWorld(data, menuNation, menuScenario);
        customDraft = createCustomSetup(customWorld.player);
        customQuery = '';
        root.innerHTML = customPage(customWorld, customDraft, customQuery);
        return;
    }
    if (key.startsWith('custom') && customWorld && customDraft) {
        const d = customDraft,
            cw = customWorld;
        const formation = document.querySelector<HTMLSelectElement>('#customFormation')?.value;
        const province = document.querySelector<HTMLSelectElement>('#customProvince')?.value;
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
                const tag = val;
                if (tag && tag !== cw.player && cw.nations[tag] && !d.relations.includes(tag))
                    d.relations.push(tag);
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
        root.innerHTML = customPage(cw, d, customQuery);
        const formationControl = document.querySelector<HTMLSelectElement>('#customFormation');
        const provinceControl = document.querySelector<HTMLSelectElement>('#customProvince');
        if (formationControl && formation) formationControl.value = formation;
        if (provinceControl && province) provinceControl.value = province;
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
    const industryMessage = handleIndustryAction(w, key, val) ?? handleResearchAction(w, key, val);
    if (industryMessage !== undefined) {
        if (industryMessage === 'Industrial order updated.') {
            const drafts = draftByView.get(panel);
            if (key.startsWith('industryCapacity') || key === 'industryUpdateLine')
                drafts?.delete('line-capacity-' + val);
            if (key === 'industryTransferLine') {
                const source = document.querySelector<HTMLSelectElement>('#transfer-source-' + val);
                drafts?.delete('line-capacity-' + val);
                if (source) drafts?.delete('line-capacity-' + source.value);
            }
            if (key === 'industryApplyPlan' || key === 'industryApplySingle')
                for (const draft of drafts?.keys() ?? [])
                    if (draft.startsWith('line-capacity-')) drafts?.delete(draft);
        }
        toast(industryMessage);
        render();
        return;
    }
    switch (key) {
        case 'menu':
            pauseMenu();
            return;
        case 'partyOrganize':
            toast(
                organizeParty(w, w.player, val) ? 'Party organization increased.' : 'Unavailable.',
            );
            break;
        case 'election':
            toast(holdElection(w, w.player) ? 'Election completed.' : 'No election due.');
            break;
        case 'occupation':
            toast(
                setOccupationPolicy(w, w.player, val)
                    ? 'Occupation policy adopted.'
                    : 'Unavailable.',
            );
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
            const [ownerId, stance] = val.split(':');
            const owner = w.units.find(
                (u) => u.id === Number(ownerId) && u.tag === w.player && u.kind === 'hq',
            );
            if (!owner) break;
            const members = w.units.filter(
                (u) => u.tag === w.player && belongsToGroup(w, u, owner.id),
            );
            const chosen = members.filter((u) => selection.has(u.id));
            planDraft = {
                name: (stance === 'attack' ? 'Offensive' : 'Defensive') + ' · ' + owner.name,
                ownerId: owner.id,
                unitIds: (chosen.length ? chosen : members).map((u) => u.id),
                front: [],
                objectives: [],
                stance: stance === 'attack' ? 'attack' : 'defend',
            };
            planPick = 'front';
            panel = 'overview';
            break;
        }
        case 'pickFront':
            planPick = 'front';
            break;
        case 'pickObjectives':
            planPick = 'objectives';
            break;
        case 'cancelPlan':
            planDraft = null;
            planPick = null;
            break;
        case 'savePlan': {
            if (!planDraft) break;
            const preview = previewPlan(w, w.player, planDraft);
            if (!preview.valid) {
                toast(preview.reason);
                break;
            }
            if (createPlan(w, w.player, planDraft)) {
                planDraft = null;
                planPick = null;
                toast('Plan saved. Prepare and execute explicitly.');
            }
            break;
        }
        case 'planPrepare':
            toast(
                preparePlan(w, w.player, Number(val))
                    ? 'Preparation ordered.'
                    : 'Plan cannot prepare. Check front and readiness.',
            );
            break;
        case 'planExecute':
            toast(
                executePlan(w, w.player, Number(val))
                    ? 'Plan executing.'
                    : 'Plan cannot execute. Check readiness and hostility.',
            );
            break;
        case 'planPause':
            toast(pausePlan(w, w.player, Number(val)) ? 'Plan paused.' : 'Plan cannot pause.');
            break;
        case 'planReturn': {
            let returned = 0;
            for (const id of selectedIds())
                if (returnToPlan(w, w.player, Number(val), id)) returned++;
            toast(returned + ' formations returned to plan authority.');
            break;
        }
        case 'planDelete':
            if (confirm('Delete this operational plan and release its orders?'))
                removePlan(w, w.player, Number(val));
            break;
        case 'assignSelected': {
            const target = Number(
                document.querySelector<HTMLSelectElement>('#command-group')?.value,
            );
            let assigned = 0;
            for (const id of selectedIds())
                if (
                    w.units.find((u) => u.id === id)?.kind === 'land' &&
                    assignHQ(w, id, target < 0 ? null : target)
                )
                    assigned++;
            toast(assigned + ' formations assigned.');
            break;
        }
        case 'fog':
            fog = !fog;
            map.fog = fog;
            selectFormation(-1);
            map.unit = -1;
            map.drawOverlay();
            break;
        case 'searchMaterial':
            panel = val === 'manpower' ? 'ledger' : 'resources';
            render();
            for (const detail of byId('right').querySelectorAll<HTMLDetailsElement>(
                'details[data-material]',
            )) {
                if (detail.dataset.material === val) {
                    detail.open = true;
                    detail.scrollIntoView({ block: 'center' });
                    detail.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
                }
            }
            return;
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
            panel = 'technology';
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
            if (countryPicker) finishCountryPicker();
            recruitPicking = false;
            panel = val;
            renderTop();
            renderRight();
            renderModes();
            if (val === 'search') document.getElementById('provinceSearch')?.focus();
            return;
        case 'mode':
            mapMode = val as MapMode;
            map.setMode(mapMode);
            if (!isMapView(panel) && !countryPicker) {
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
            if (countryPicker) {
                map.focus(n().capital, Math.max(map.zoom, 3));
                return;
            }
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
        case 'toggleUnit':
            selectFormation(Number(val), true);
            map.drawOverlay();
            renderLeft();
            if (panel === 'army') renderRight();
            return;
        case 'unit':
            selectFormation(Number(val));
            map.unit = unitId;
            map.drawOverlay();
            renderLeft();
            if (['army', 'industry', 'production'].includes(panel)) renderRight();
            return;
        case 'inspectFormation':
            if (w.units.some((v) => v.id === Number(val) && v.tag === w.player)) {
                selectFormation(Number(val));
                selected = w.units.find((v) => v.id === unitId)!.province;
                map.selected = selected;
                map.unit = unitId;
                map.drawOverlay();
                renderLeft();
                renderRight();
                if (window.matchMedia('(max-width: 720px)').matches) {
                    const inspector = document.getElementById('formation-inspector');
                    inspector?.focus({ preventScroll: true });
                    inspector?.scrollIntoView({ block: 'start' });
                }
            }
            return;
        case 'returnFormationList': {
            const row =
                document.querySelector<HTMLElement>(
                    '#right [data-action=inspectFormation][data-value="' + unitId + '"]',
                ) ??
                document.querySelector<HTMLElement>('#right [data-action=inspectFormation]') ??
                document.querySelector<HTMLElement>(
                    '#right [data-action=tab][data-value=recruitment]',
                );
            row?.focus({ preventScroll: true });
            row?.scrollIntoView({ block: 'nearest' });
            return;
        }
        case 'jumpProductionLines': {
            const first =
                Array.from(
                    document.querySelectorAll<HTMLElement>(
                        '#right [data-line-id] button:not(:disabled)',
                    ),
                ).find((button) => button.getClientRects().length > 0) ??
                document.getElementById('industry-line-filter');
            first?.focus({ preventScroll: true });
            first?.scrollIntoView({ block: 'center' });
            return;
        }
        case 'locateUnit':
            {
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
            toast(
                moveMode ? 'Click destination province to issue order.' : 'Order mode cancelled.',
            );
            return;
        case 'halt':
            toast(
                haltUnits(w, w.player, selectedIds())
                    ? 'Selected formations halted.'
                    : 'Cannot halt selection.',
            );
            map.drawOverlay();
            break;
        case 'mission':
            if (selectedIds().length) {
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
                !missionOf(v) &&
                !carrierReserved(w, v.id) &&
                confirm('Disband ' + v.name + ' and return surviving personnel?')
            ) {
                if (disbandUnit(w, v.id)) {
                    selectFormation(-1);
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
        case 'adoptLaw': {
            const [law, value] = val.split(':');
            const entry = Object.entries(nationalLaws).find(([key]) => key === law);
            if (!entry?.[1].includes(value)) return;
            if (law === 'mobilization' && value === 'mobilized') mobilize(w, w.player);
            else {
                n().laws[law] = value;
                if (law === 'mobilization') ensureStrategy(w).mobilized[w.player] = false;
            }
            toast('National law adopted: ' + value + '.');
            break;
        }
        case 'recruitDomain': {
            if (val !== 'land' && val !== 'air' && val !== 'naval') return;
            const template = BUILD_ITEMS.find((b) => b.kind === val);
            if (!template) return;
            recruitDraft = {
                ...recruitDraft,
                domain: val,
                item: template.id,
                reserve: false,
                province: null,
                hq: null,
            };
            renderRight();
            return;
        }
        case 'recruitTemplate': {
            const template = BUILD_ITEMS.find((b) => b.id === val && b.kind);
            if (!template) return;
            recruitDraft = {
                ...recruitDraft,
                item: val,
                reserve:
                    template.kind === 'land' &&
                    n().laws.mobilization !== 'mobilized' &&
                    recruitDraft.reserve,
                hq: template.kind === 'land' || template.kind === 'hq' ? recruitDraft.hq : null,
            };
            renderRight();
            return;
        }
        case 'recruitHere':
            recruitDraft.province = Number(val);
            panel = 'recruitment';
            render();
            return;
        case 'recruitCancelPick':
            recruitPicking = false;
            panel = 'recruitment';
            render();
            return;
        case 'recruitPickSite':
            recruitPicking = true;
            moveMode = false;
            missionMode = '';
            panel = 'overview';
            render();
            toast('Select a deployment province on the map. Esc cancels.');
            return;
        case 'confirmRecruit': {
            const site = w.provinces.find((p) => p.id === recruitDraft.province);
            const preview = formationPreview(w, n(), recruitDraft, site);
            if (!site || !preview || preview.reason) {
                toast(preview?.reason ?? 'Choose an eligible formation and site.');
                renderRight();
                return;
            }
            const ok = queueFormationBatch(
                w,
                w.player,
                recruitDraft.item,
                site.id,
                recruitDraft.reserve,
                Number(recruitDraft.count),
                Number(recruitDraft.priority),
                recruitDraft.hq,
            );
            toast(
                ok
                    ? 'Formation order queued. Personnel reserved.'
                    : 'Order no longer available. Review its requirements.',
            );
            if (ok) recruitDraft.count = '1';
            break;
        }
        case 'build': {
            const [itemId, provinceId] = val.split(':');
            const site = w.provinces.find((p) => p.id === Number(provinceId));
            const item = BUILD_ITEMS.find((b) => b.id === itemId && b.building);
            toast(
                site && item && queueProduction(w, w.player, itemId, site.id)
                    ? 'Construction queued.'
                    : 'Cannot build this project here.',
            );
            break;
        }
        case 'deployFormationEarly':
            if (
                confirm(
                    'Deploy before completing training? This formation will enter service with reduced experience, organization and potentially missing equipment.',
                )
            )
                toast(
                    deployFormationEarly(w, w.player, Number(val))
                        ? 'Formation deployed early.'
                        : 'Early deployment requirements are no longer met.',
                );
            break;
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
                diplomacyAction(w, w.player, targetTag, 'peace')
                    ? 'Peace concluded.'
                    : 'No active war.',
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
        case 'leadershipPreset': {
            const preset = LEADERSHIP_PRESETS[val];
            if (preset) {
                if (setLeadershipBudget(n(), preset)) renderRight();
            }
            return;
        }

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
    if (
        key.startsWith('plan') ||
        [
            'newPlan',
            'pickFront',
            'pickObjectives',
            'savePlan',
            'cancelPlan',
            'assignSelected',
        ].includes(key)
    )
        map.drawOverlay();
}
root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (el && !el.matches(':disabled')) {
        if (e.isTrusted) playInterfaceFeedback(el.dataset.action ?? '');
        const actionKey = el.dataset.action!;
        const key =
            e.shiftKey && ['unit', 'inspectFormation'].includes(actionKey)
                ? 'toggleUnit'
                : e.shiftKey && ['industryCapacityUp', 'industryCapacityDown'].includes(actionKey)
                  ? actionKey + '5'
                  : actionKey;
        void action(key, el.dataset.value ?? '').catch((e) => {
            console.error(e);
            toast(String(e));
        });
    }
});
root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.allocationInput) return;
    if (el.id === 'chooseMap') {
        data = el.value === 'local-hoi3' && localData ? localData : fallbackData;
        if (data.capitals[menuNation] === undefined) menuNation = Object.keys(data.capitals)[0];
        menu();
        return;
    }
    if (el.id === 'menuNationQuery') {
        menuNationQuery = el.value;
        byId('menuNationResults').innerHTML = menuNationResults();
        return;
    }
    if (el.id === 'customCountryQuery' && customWorld && customDraft) {
        customQuery = el.value;
        byId('customCountryResults').innerHTML = customCountryResults(
            customWorld,
            customDraft,
            customQuery,
        );
        return;
    }
    if (el.dataset.input === 'soundFeedback') {
        preferences.soundFeedback = el.checked;
        applyPreferences();
        if (el.checked && e.isTrusted) playInterfaceFeedback('settings');
        return;
    }
    if (el.dataset.input === 'autoPauseWar') {
        preferences.autoPauseWar = el.checked;
        applyPreferences();
        return;
    }
    if (el.dataset.input === 'uiTextSize') {
        if ([14, 16, 18].includes(Number(el.value))) preferences.textSize = Number(el.value);
        applyPreferences();
        return;
    }
    if (!isRunning) return;
    if (el.dataset.input === 'fogSetting') {
        fog = el.checked;
        map.fog = fog;
        map.drawOverlay();
        renderLeft();
        return;
    }
    if (el.dataset.input === 'countryQuery' && countryPicker) {
        countryPicker.query = el.value;
        byId('countryResults').innerHTML = countryResults();
        return;
    }
    if (panel === 'recruitment' && el.id.startsWith('recruit-')) {
        if (el.id === 'recruit-count') recruitDraft.count = el.value;
        if (el.id === 'recruit-priority') recruitDraft.priority = el.value;
        if (el.id === 'recruit-reserve') recruitDraft.reserve = el.value === 'reserve';
        if (el.id === 'recruit-province')
            recruitDraft.province = el.value === '' ? -1 : Number(el.value);
        if (el.id === 'recruit-hq') recruitDraft.hq = el.value === '' ? null : Number(el.value);
        byId('recruit-impact').innerHTML = recruitmentImpact(w, n(), recruitDraft, p());
        return;
    }
    rememberDraft(el);
    if (el.closest('#right') && !el.dataset.input && !draftKey(el)) formDirty = true;
    const k = el.dataset.key;
    switch (el.dataset.input) {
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
        case 'search':
            search = el.value;
            byId('searchResults').innerHTML = searchResults();
            break;
    }
});
window.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) {
        e.stopImmediatePropagation();
        return;
    }
    if (recruitPicking && e.key === 'Escape') {
        e.preventDefault();
        recruitPicking = false;
        void action('tab', 'recruitment');
        return;
    }
    if (countryPicker && e.key === 'Escape') {
        e.preventDefault();
        finishCountryPicker();
        return;
    }
    if (isRunning && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (countryPicker) finishCountryPicker();
        void action('tab', 'search').then(() => byId('provinceSearch').focus());
        return;
    }
    if (isRunning && e.key === 'Escape' && panel !== 'overview') {
        e.preventDefault();
        void action('tab', 'overview');
        return;
    }
    if (isRunning && e.key === 'Escape' && panel === 'overview') {
        e.preventDefault();
        if (moveMode || missionMode || planDraft) {
            moveMode = false;
            missionMode = '';
            planDraft = null;
            planPick = null;
            render();
            map.drawOverlay();
        } else pauseMenu();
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
