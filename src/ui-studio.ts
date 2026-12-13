import './style.css';
import './atlas-layout.css';
import './ui-studio.css';
import manifest from './ui-art-manifest.json';
import { equipmentIcon, industryIcon, nationFlag, researchIcon, resourceIcon } from './ui-assets';
import { formatCompact } from './ui-format';
import { primaryNav, secondaryNav, viewTitle } from './ui-shell';

const root = document.getElementById('studio');
if (!root) throw new Error('Missing Studio root');

const fixtures = {
    peace: { label: 'Peace', risk: 'Stable', fuel: 12800, output: '18', readiness: 96 },
    war: { label: 'War', risk: '1 warning', fuel: 8400, output: '22', readiness: 81 },
    shortage: { label: 'Shortage', risk: '2 critical', fuel: 120, output: '0', readiness: 42 },
    pending: {
        label: 'Pending settlement',
        risk: 'Pending',
        fuel: 12000,
        output: 'Pending',
        readiness: 90,
    },
};
type Fixture = keyof typeof fixtures;
const views = ['overview', 'production', 'researchProjects', 'army'];
const params = new URLSearchParams(location.search);
const requestedFixture = params.get('fixture');
const fixtureKey: Fixture =
    requestedFixture === 'war' || requestedFixture === 'shortage' || requestedFixture === 'pending'
        ? requestedFixture
        : 'peace';
const fixture = fixtures[fixtureKey];
const pending = fixtureKey === 'pending';
const shortage = fixtureKey === 'shortage';
const requestedView = params.get('view') ?? 'production';
let view = views.includes(requestedView) ? requestedView : 'production';

const stat = (label: string, value: string) =>
    `<div class="strategic-stat"><small>${label}</small><b>${value}</b></div>`;
const line = (label: string, value: string) =>
    `<div class="line"><span>${label}</span><b>${value}</b></div>`;
const button = (label: string, action: string, extra = '') =>
    `<button type="button" data-studio-action="${action}" ${extra}>${label}</button>`;
const unavailable = 'disabled title="Not part of this synthetic specimen"';
const settlement = pending
    ? 'Awaiting first economic settlement'
    : shortage
      ? 'Blocked — fuel shortage'
      : 'Producing';

function production() {
    return `
        <div class="metrics">${stat('Assigned work/day', '32')}${stat('Items/day · last', fixture.output)}${stat('Equipment demand', shortage ? '1.2k' : '240')}</div>
        <div class="strategic-sector-group">
            <div class="strategic-group-header"><h3 class="illustrated-heading">${industryIcon('vehicle')} Vehicle industry</h3>${stat('Assigned work/day', '16')}${stat('Effective capacity', shortage ? '8' : '24')}${stat('Status', settlement)}</div>
            <article class="industry-card strategic-production-row">
                <div class="strategic-line-overview">
                    <div class="strategic-line-identity"><b class="illustrated-heading">${equipmentIcon('armor')} Medium tank</b><small>Meet demand · High priority</small><span class="strategic-line-status ${shortage ? 'danger' : ''}" id="line-status">${settlement}</span></div>
                    <div class="strategic-line-capacity">${stat('Assigned work/day', '<span id="capacity">16</span>')}<div class="strategic-line-actions">${button('− 0.1', 'down', 'aria-label="Decrease assigned work"')}${button('+ 0.1', 'up', 'aria-label="Increase assigned work"')}</div></div>
                    ${stat('Items/day · last', fixture.output)}${stat('Efficiency', pending ? 'Pending' : '76%')}
                    <div class="strategic-line-actions">${button('Pause', 'line-pause', 'aria-pressed="false"')}${button('Lock', 'lock', 'aria-pressed="false"')}</div>
                </div>
                <details class="industry-disclosure production-line-settings"><summary>Details and line settings</summary><div class="industry-disclosure-body">${line('Inputs per work unit', 'Metal: 2 · Fuel: 0.4')}${line('Quantity forecast', pending ? 'Pending settlement' : shortage ? 'No output at current supply' : '12 days at last output')}<label class="field-label">Priority<select><option>Low</option><option>Normal</option><option selected>High</option></select></label>${button('Switch model', 'unavailable', unavailable)}<p class="muted">Model catalog changes are available in the actual game.</p></div></details>
            </article>
            <article class="industry-card strategic-production-row"><div class="strategic-line-overview"><div class="strategic-line-identity"><b class="illustrated-heading">${equipmentIcon('truck')} Motor transport</b><small>Build reserves · Normal priority</small><span class="strategic-line-status">Paused — specimen</span></div>${stat('Assigned work/day', '0')}${stat('Items/day · last', '0')}${stat('Efficiency', '64%')}${button('Resume', 'unavailable', unavailable)}</div></article>
        </div>`;
}

function research() {
    const status = pending ? 'Awaiting settlement' : shortage ? 'Blocked — materials' : 'Active';
    return `
        <div class="metrics">${stat('Active projects', '2')}${stat('Research work/day', pending ? 'Pending' : '8.4')}${stat('Public / private', '50% / 50%')}</div>
        <h3>Project portfolio</h3>
        <article class="industry-card strategic-research-row">
            <div class="strategic-research-overview"><b class="illustrated-heading">${researchIcon('land')} Improved tank design</b>${stat('Phase', 'Prototype')}${stat('Status', `<span id="research-status" class="${shortage ? 'danger' : ''}">${status}</span>`)}${stat('Work/day', pending ? 'Pending' : shortage ? '0' : '3.2')}</div>
            ${line('Work last day (public / private)', pending ? 'Pending' : shortage ? '0 / 0' : '1.6 / 1.6')}
            <progress class="research-progress" aria-label="Phase progress" value="42" max="100"></progress>
            ${line('Progress / phase work', '42 / 100')}${line('Estimated phase days', pending ? 'Pending' : shortage ? 'No recent work' : '19')}
            <details class="research-settings"><summary>Advanced project settings</summary><label class="field-label">Priority (0–10)<input type="number" min="0" max="10" value="5" step="1"></label></details>
            ${button('Pause', 'research-pause', 'aria-pressed="false"')}${button('Cancel research project', 'confirm-cancel', 'class="danger-btn"')}
        </article>
        <article class="industry-card strategic-research-row"><div class="strategic-research-overview"><b class="illustrated-heading">${researchIcon('electronics')} Radio communications</b>${stat('Phase', 'Theory')}${stat('Status', pending ? 'Pending' : 'Active')}${stat('Work/day', pending ? 'Pending' : '5.2')}</div><progress class="research-progress" aria-label="Radio phase progress" value="65" max="100"></progress>${line('Progress / phase work', '65 / 100')}</article>`;
}

function army() {
    return `
        <div class="metrics">${stat('Land formations', '12')}${stat('Air wings', '3')}${stat('Naval formations', '2')}</div>
        <div class="atlas-oob">
            <section><h3>Order of battle</h3><div class="industry-card"><b class="illustrated-heading">${equipmentIcon('hq')} Northern Army HQ</b><details open><summary>2 subordinate formations</summary>
            ${button(equipmentIcon('infantry') + ' 1st Infantry Division', 'infantry', 'class="list-row active" aria-pressed="true"')}
            ${button(equipmentIcon('armor') + ' 2nd Armoured Division', 'armor', 'class="list-row" aria-pressed="false"')}</details></div></section>
            <section><h3>Formation inspector</h3><div class="callout"><h3 id="formation-name">1st Infantry Division</h3>${line('Commander', 'Unassigned · 0')}${line('Posture', fixtureKey === 'war' ? 'Defending' : 'Standing by')}</div><h3>Personnel</h3>${line('Active / target', '<span id="personnel">8,400 / 9,000</span>')}${line('Equipment readiness', fixture.readiness + '%')}<progress aria-label="Equipment readiness" value="${fixture.readiness}" max="100"></progress>${line('Supply status', shortage ? 'Critical — resupply needed' : 'Adequate')}<label class="field-label">Reinforcement priority<select><option>Low</option><option selected>Normal</option><option>High</option></select></label>${button('Locate on map', 'locate', 'class="wide"')}</section>
        </div>`;
}

function hud() {
    return `<h3>Command briefing</h3><div class="callout"><b>${fixture.label} — synthetic situation</b><p>${pending ? 'Economic results will be available after the first settlement.' : shortage ? 'Critical fuel risk. Current stock covers 12 days at projected net flow.' : fixtureKey === 'war' ? 'One active conflict. Monitor replacements and supplies.' : 'No immediate resource warnings.'}</p>${button('Inspect production', 'production', 'class="primary"')}</div><p class="muted">HUD specimen only. Open the actual game to inspect the live map and issue orders.</p>`;
}

function preview() {
    const scale = params.get('text');
    document.documentElement.style.setProperty(
        '--ui-text-size',
        scale === '22' ? '22px' : scale === '18' ? '18px' : scale === '16' ? '16px' : '14px',
    );
    root!.innerHTML = `
        <div class="game studio-preview">
            <header class="topbar">
                <div class="national"><span class="nation-chip" style="--nation:var(--steel-blue)">${nationFlag('FRA')}<small>FRA</small></span><div><strong>France</strong><small>Allies</small></div></div>
                <div class="stocks">${[
                    ['manpower', 'Manpower', '124k'],
                    ['industry', 'Usable industry', '32'],
                    ['money', 'Treasury', '48k'],
                    ['fuel', 'Fuel', formatCompact(fixture.fuel)],
                    ['supplies', 'Resource risk', fixture.risk],
                ]
                    .map(
                        ([key, label, value]) =>
                            `<div class="stock ${shortage && (key === 'fuel' || key === 'supplies') ? 'shortage' : ''}"><small>${resourceIcon(key)} ${label}</small><b>${value}</b></div>`,
                    )
                    .join('')}</div>
                <div class="clock"><div class="date"><b>1 Jan 1936</b><small>00:00 UTC</small></div><div class="speed">${button('▶', 'clock', 'aria-label="Toggle preview playback" aria-pressed="false"')}${[1, 2, 3, 4, 5].map((n) => button(String(n), 'speed-' + n, `aria-label="Preview speed ${n}" aria-pressed="${n === 1}"`)).join('')}</div></div>
            </header>
            <nav class="nav" aria-label="Main command areas">${primaryNav(view)}</nav>
            <main class="workspace management-open"><section class="right sidebar" aria-label="Management">
                <div class="panel-header management-header"><div class="management-title"><div><div class="eyebrow">SYNTHETIC FIXTURE / ${fixture.label}</div><h2>${view === 'overview' ? 'HUD & command briefing' : viewTitle(view)}</h2></div></div><nav class="screen-nav" aria-label="Area navigation">${secondaryNav(view)}</nav></div>
                <div class="panel-body">${view === 'production' ? production() : view === 'researchProjects' ? research() : view === 'army' ? army() : hud()}</div>
            </section></main>
            <footer class="statusbar"><div id="status" role="status">Synthetic preview · no campaign or save data · ${fixture.label}</div></footer>
        </div>
        <dialog class="command-modal" aria-labelledby="cancel-title"><header><h2 id="cancel-title">Cancel project?</h2></header><div class="modal-body"><p>Preview only. No campaign changes will be made.</p><form method="dialog" class="modal-actions"><button value="keep" autofocus>Keep project</button><button class="danger-btn" value="cancel">Cancel project (preview)</button></form></div></dialog>`;
    const targets = new Map([
        ['overview', 'overview'],
        ['production', 'production'],
        ['researchPolicy', 'researchProjects'],
        ['researchProjects', 'researchProjects'],
        ['army', 'army'],
    ]);
    root!.querySelectorAll<HTMLButtonElement>('[data-action="tab"]').forEach((control) => {
        if (!targets.has(control.dataset.value ?? '')) {
            control.disabled = true;
            control.title = 'Not part of this synthetic specimen';
        }
    });
    let capacity = 16;
    const dialog = root!.querySelector('dialog');
    const status = document.getElementById('status');
    const announce = (message: string) => {
        if (status) status.textContent = 'Synthetic preview · ' + message;
    };
    dialog?.addEventListener('close', () =>
        announce(
            dialog.returnValue === 'cancel'
                ? 'Cancellation confirmed (no campaign changes)'
                : 'Project kept',
        ),
    );
    root!.onclick = (event) => {
        if (!(event.target instanceof Element)) return;
        const control = event.target.closest('button');
        if (!control || control.disabled) return;
        const target = targets.get(control.dataset.value ?? '');
        const action = control.dataset.studioAction ?? '';
        if (target || action === 'production') {
            view = target ?? 'production';
            preview();
            if (parent !== window)
                parent.postMessage({ type: 'ui-studio-view', view }, location.origin);
            root!.querySelector<HTMLButtonElement>('.nav button.active')?.focus();
        } else if (action === 'down' || action === 'up') {
            capacity = Math.min(24, Math.max(0, capacity + (action === 'up' ? 0.1 : -0.1)));
            const value = document.getElementById('capacity');
            if (value) value.textContent = String(Math.round(capacity * 10) / 10);
            announce('Assigned work adjusted');
        } else if (
            action === 'line-pause' ||
            action === 'lock' ||
            action === 'research-pause' ||
            action === 'clock'
        ) {
            const active = control.getAttribute('aria-pressed') !== 'true';
            control.setAttribute('aria-pressed', String(active));
            control.textContent =
                action === 'lock'
                    ? active
                        ? 'Unlock'
                        : 'Lock'
                    : action === 'clock'
                      ? active
                          ? 'Ⅱ'
                          : '▶'
                      : active
                        ? 'Resume'
                        : 'Pause';
            if (action === 'line-pause' || action === 'research-pause') {
                const state = document.getElementById(
                    action === 'line-pause' ? 'line-status' : 'research-status',
                );
                if (state)
                    state.textContent = active
                        ? 'Paused'
                        : action === 'line-pause'
                          ? settlement
                          : pending
                            ? 'Awaiting settlement'
                            : shortage
                              ? 'Blocked — materials'
                              : 'Active';
            }
            announce(control.textContent + ' control updated');
        } else if (action.startsWith('speed-')) {
            root!
                .querySelectorAll<HTMLButtonElement>('[data-studio-action^="speed-"]')
                .forEach((b) => b.setAttribute('aria-pressed', String(b === control)));
            announce('Speed ×' + action.slice(6) + ' selected; time remains fixed');
        } else if (action === 'infantry' || action === 'armor') {
            root!.querySelectorAll<HTMLButtonElement>('.list-row').forEach((b) => {
                b.classList.toggle('active', b === control);
                b.setAttribute('aria-pressed', String(b === control));
            });
            const name = document.getElementById('formation-name');
            const personnel = document.getElementById('personnel');
            if (name)
                name.textContent =
                    action === 'infantry' ? '1st Infantry Division' : '2nd Armoured Division';
            if (personnel)
                personnel.textContent = action === 'infantry' ? '8,400 / 9,000' : '3,200 / 3,600';
            announce('Formation selected');
        } else if (action === 'locate') {
            announce('Locate action preview — live map available in the actual game');
        } else if (action === 'confirm-cancel') {
            dialog?.showModal();
        }
    };
}

function atlas() {
    const groups = [...new Set(manifest.map((asset) => asset.kind))];
    return groups
        .map(
            (kind) => `
        <section class="studio-atlas-group"><h3>${kind}</h3><div class="studio-atlas-grid">${manifest
            .filter((asset) => asset.kind === kind)
            .map((asset) => {
                // Use runtime helper sizes for known families, and actual CSS slots for navigation.
                const art =
                    kind === 'chrome'
                        ? `<img class="studio-chrome-art" src="${asset.path}" width="${asset.width}" height="${asset.height}" alt="">`
                        : kind === 'resources'
                          ? resourceIcon(asset.id)
                          : kind === 'equipment'
                            ? equipmentIcon(asset.id)
                            : kind === 'industries'
                              ? industryIcon(asset.id)
                              : kind === 'research'
                                ? researchIcon(asset.id)
                                : `<img class="ui-icon ui-nav" src="${asset.path}" width="32" height="32" alt="" aria-hidden="true">`;
                return `<figure class="studio-art ${kind === 'chrome' ? 'studio-chrome' : ''}"><div class="studio-art-slot ${kind === 'resources' ? 'stock' : kind === 'navigation' ? 'nav' : ''}">${kind === 'resources' ? '<small>' + art + '</small>' : kind === 'navigation' ? '<span>' + art + '</span>' : art}</div><figcaption>${asset.id.replaceAll('_', ' ')}</figcaption></figure>`;
            })
            .join('')}</div></section>`,
        )
        .join('');
}

function studio() {
    root!.innerHTML = `<main class="studio"><header class="studio-heading"><div><p class="eyebrow">FRONTIERS.IO / ART & INTERFACE</p><h1>UI Studio</h1><p>Inspect the shared game interface and original artwork at runtime size. All specimens use synthetic values and never load or modify a campaign.</p></div><a href="./" class="studio-game-link">Open actual game →</a></header>
        <section aria-labelledby="preview-title"><h2 id="preview-title">Interface specimens</h2><form class="studio-controls">
            <label>Fixture<select name="fixture">${Object.entries(fixtures)
                .map(([key, value]) => `<option value="${key}">${value.label}</option>`)
                .join('')}</select></label>
            <label>Specimen<select name="view"><option value="production">Production</option><option value="overview">HUD & briefing</option><option value="researchProjects">Research</option><option value="army">Army</option></select></label>
            <label>Viewport<select name="viewport"><option value="1280x720">1280 × 720</option><option value="1920x1080">1920 × 1080</option><option value="2560x1080">2560 × 1080</option><option value="580x800">580 × 800</option></select></label>
            <label>Text size<select name="text"><option value="14">14 px</option><option value="16">16 px</option><option value="18">18 px</option><option value="22">22 px</option></select></label>
        </form><p class="muted">Native-size preview; scroll the frame well if the selected viewport exceeds your screen.</p>
        <div class="studio-frame-well" tabindex="0" aria-label="Scrollable native-size interface preview"><iframe title="Synthetic game interface specimen" width="1280" height="720"></iframe></div></section>
        <section aria-labelledby="atlas-title"><h2 id="atlas-title">Runtime art atlas</h2><p class="muted">Manifest inventory · ${manifest.length} original illustrations · runtime icon dimensions, not enlarged source artwork.</p>${atlas()}<h3>Flag and missing-art samples</h3><div class="studio-atlas-grid">${['FRA', 'ENG', 'USA', 'ITA', 'SOV', 'GER', 'custom'].map((tag) => `<figure class="studio-art"><div class="studio-art-slot">${nationFlag(tag)}</div><figcaption>${tag === 'custom' ? 'Neutral fallback' : tag}</figcaption></figure>`).join('')}<figure class="studio-art"><div class="studio-art-slot">${equipmentIcon('unknown')}</div><figcaption>Missing artwork</figcaption></figure></div></section>
        </main>`;
    const form = root!.querySelector('form');
    const frame = root!.querySelector('iframe');
    if (!form || !frame) return;
    const update = () => {
        const data = new FormData(form);
        const [width, height] = String(data.get('viewport')).split('x');
        frame.width = width;
        frame.height = height;
        const query = new URLSearchParams({
            preview: '1',
            fixture: String(data.get('fixture')),
            view: String(data.get('view')),
            text: String(data.get('text')),
        });
        frame.src = '?' + query;
    };
    form.addEventListener('change', update);
    window.addEventListener('message', (event) => {
        if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
        if (event.data?.type !== 'ui-studio-view' || !views.includes(event.data.view)) return;
        const select = form.elements.namedItem('view');
        if (select instanceof HTMLSelectElement) select.value = event.data.view;
    });
    update();
}

if (params.has('preview')) preview();
else studio();
