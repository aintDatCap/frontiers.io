import { BUILD_ITEMS, buildPersonnel, queueProduction } from './economy';
import { equipmentRequirements, queueLine, switchLine, updateLine } from './equipment';
import { cancelIndustryProject, queueIndustryProject } from './industrial-core';
import {
  MATERIALS,
  SECTORS,
  type EquipmentModel,
  type IndustryProject,
  type Sector,
} from './industry-types';
import { personnel, targetPersonnel } from './manpower';
import {
  adoptResearchOffer,
  commissionDesign,
  DEFAULT_DESIGN,
  licenseResearchModel,
  previewDesign,
  procureResearchEquipment,
  researchState,
} from './research-system';
import { ensureStrategy, tradeOffer } from './strategy';
import { atWar, type Nation, type Province, type Unit, type World } from './types';

type Gear = Record<string, number>;
type ProjectRequest = Omit<IndustryProject, 'id' | 'progress' | 'work'>;
const sum = (gear: Gear, key: string, value: number) => {
  gear[key] = (gear[key] ?? 0) + value;
};
const allowed = (n: Nation, m: EquipmentModel) =>
  Object.entries(m.requires ?? {}).every(([id, level]) => (n.tech[id] ?? 0) >= level);
const family = (n: Nation, id: string) => n.industry?.models[id]?.family ?? id;
const byFamily = (n: Nation, gear: Gear): Gear => {
  const result: Gear = {};
  for (const [id, quantity] of Object.entries(gear)) sum(result, family(n, id), quantity);
  return result;
};
function addDemand(
  n: Nation,
  brigades: readonly string[],
  equipment: Gear,
  established: Gear,
  missing: Gear,
): void {
  const held = byFamily(n, equipment);
  for (const [id, quantity] of Object.entries(equipmentRequirements(brigades))) {
    sum(established, id, quantity);
    sum(missing, id, Math.max(0, quantity - (held[id] ?? 0)));
  }
}

export function industrialDemand(n: Nation, units: readonly Unit[], recruit: boolean) {
  const established: Gear = {},
    replacements: Gear = {},
    training: Gear = {},
    planned: Gear = {};
  let people = 0;
  for (const u of units) {
    if (u.strength <= 0) continue;
    addDemand(n, u.brigades, u.equipment ?? {}, established, replacements);
    people += Math.max(0, targetPersonnel(n, u) - personnel(u));
  }
  for (const job of n.production) {
    const item = BUILD_ITEMS.find((b) => b.id === job.item);
    if (item?.brigades) addDemand(n, item.brigades, job.equipment ?? {}, {}, training);
  }
  const infantry = BUILD_ITEMS.find((b) => b.id === 'infantry');
  const reserve = n.laws.mobilization !== 'mobilized';
  const stock = byFamily(n, n.industry?.inventory ?? {});
  const i = n.industry;
  const replacementsCovered = Object.entries(replacements).every(
    ([id, q]) => (stock[id] ?? 0) >= q,
  );
  const essentialsReady =
    !!i &&
    (i.civilianDemand <= 0 || i.civilianFulfilled >= i.civilianDemand * 0.8) &&
    n.resources.supplies >= Math.max(1, i.flows.supplies.used * 2);
  const canRecruit =
    recruit &&
    !!infantry &&
    n.production.length === 0 &&
    replacementsCovered &&
    essentialsReady &&
    n.resources.manpower - people >= buildPersonnel(infantry, reserve);
  if (canRecruit && infantry?.brigades)
    Object.assign(planned, equipmentRequirements(infantry.brigades));
  const targets: Gear = {};
  for (const id of new Set([
    ...Object.keys(established),
    ...Object.keys(training),
    ...Object.keys(planned),
  ])) {
    const model = Object.values(n.industry?.models ?? {}).find((m) => m.family === id);
    const spare = model?.sector === 'shipbuilding' ? 0 : Math.ceil((established[id] ?? 0) * 0.03);
    targets[id] = (replacements[id] ?? 0) + (training[id] ?? 0) + (planned[id] ?? 0) + spare;
  }
  return { replacements, training, planned, stock, targets, canRecruit, reserve };
}
type Demand = ReturnType<typeof industrialDemand>;

function burden(n: Nation, m: EquipmentModel): number {
  const i = n.industry;
  if (!i) return Infinity;
  return (
    m.work *
    (0.25 +
      MATERIALS.reduce((score, key) => {
        const f = i.flows[key];
        const short =
          f.demand > 0 && n.resources[key] < f.demand
            ? Math.max(0, 1 - n.resources[key] / f.demand)
            : 0;
        return score + (m.recipe[key] ?? 0) * (0.1 + 3 * i.scarcity[key] + short);
      }, 0))
  );
}

function modelsFor(n: Nation, id: string): EquipmentModel[] {
  return Object.values(n.industry?.models ?? {})
    .filter((m) => m.family === id && allowed(n, m))
    .sort((a, b) => burden(n, a) - burden(n, b) || a.id.localeCompare(b.id));
}

function planLines(w: World, n: Nation, d: Demand, monthly: boolean): void {
  const i = n.industry;
  if (!i) return;
  for (const sector of SECTORS) {
    if (sector === 'civilian') continue;
    const lines = i.lines.filter((l) => i.models[l.model]?.sector === sector);
    const fixed = lines.filter((l) => l.locked || l.target !== null);
    const cap = Math.max(
      0,
      Math.min(i.effective[sector], i.installed[sector]) -
        fixed.reduce((s, l) => s + l.capacity, 0),
    );
    const fixedOutput: Gear = {};
    for (const l of fixed) {
      const m = i.models[l.model];
      if (!m || l.paused || l.retool > 0 || !allowed(n, m)) continue;
      const contract = l.target === null ? Infinity : Math.max(0, l.target - l.produced);
      const stock =
        l.stockTarget === null ? Infinity : Math.max(0, l.stockTarget - (i.inventory[m.id] ?? 0));
      sum(
        fixedOutput,
        m.family,
        Math.floor(Math.min(contract, stock, (7 * l.capacity * l.efficiency) / m.work)),
      );
    }
    const candidates = Object.keys(d.targets)
      .sort()
      .flatMap((id) => {
        const best = modelsFor(n, id)[0];
        if (!best || best.sector !== sector) return [];
        const supplied = (d.stock[id] ?? 0) + (fixedOutput[id] ?? 0);
        const need = Math.max(0, d.targets[id] - supplied);
        const replacement = Math.max(0, (d.replacements[id] ?? 0) - supplied);
        return [{ id, best, need, weight: Math.min(1e9, best.work * (need + replacement * 2)) }];
      })
      .filter((x) => x.need > 0)
      .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
    const chosen = candidates.slice(0, 8);
    const total = chosen.reduce((s, x) => s + x.weight, 0);
    const managed = lines.filter((l) => !l.locked && l.target === null);
    const used = new Set<number>();
    let remaining = cap;
    for (const c of chosen) {
      if (cap <= 0 || total <= 0) break;
      const capacity = Math.min(
        remaining,
        (cap * c.weight) / total,
        (c.need * c.best.work) / 7 / 0.35,
      );
      const priority =
        (d.replacements[c.id] ?? 0) > (d.stock[c.id] ?? 0)
          ? 90
          : (d.training[c.id] ?? 0) > 0
            ? 75
            : 50;
      if (capacity < 0.0001) continue;
      const existing = managed
        .filter((l) => i.models[l.model]?.family === c.id)
        .sort((a, b) => b.efficiency - a.efficiency || a.id - b.id)[0];
      if (existing) {
        const old = i.models[existing.model];
        if (
          monthly &&
          existing.retool === 0 &&
          old.id !== c.best.id &&
          (!allowed(n, old) || burden(n, c.best) < burden(n, old) * 0.7)
        )
          switchLine(w, n.tag, existing.id, c.best.id);
        const model = i.models[existing.model];
        const target = Math.max(
          0,
          Math.ceil(d.targets[c.id] - (d.stock[c.id] ?? 0) + (i.inventory[model.id] ?? 0)),
        );
        if (
          updateLine(w, n.tag, existing.id, {
            capacity,
            stockTarget: target,
            paused: false,
            priority,
          })
        ) {
          used.add(existing.id);
          remaining = Math.max(0, remaining - capacity);
        }
      } else {
        const target = Math.ceil(c.need + (i.inventory[c.best.id] ?? 0));
        if (queueLine(w, n.tag, c.best.id, capacity, null, target)) {
          const line = i.lines.at(-1);
          if (line) updateLine(w, n.tag, line.id, { priority });
          remaining = Math.max(0, remaining - capacity);
        }
      }
    }
    // Preserve experienced lines rather than deleting them. Completed reserves do not consume capacity.
    for (const l of managed) {
      if (used.has(l.id)) continue;
      const id = i.models[l.model]?.family;
      if (!id) continue;
      const target = Math.max(
        0,
        Math.ceil((d.targets[id] ?? 0) - (d.stock[id] ?? 0) + (i.inventory[l.model] ?? 0)),
      );
      const capacity = Math.min(remaining, l.capacity);
      if (updateLine(w, n.tag, l.id, { capacity, stockTarget: target, paused: true }))
        remaining = Math.max(0, remaining - capacity);
    }
  }
}

function partner(w: World, n: Nation, seller: Nation): boolean {
  return (
    seller !== n &&
    seller.ai &&
    seller.tag !== w.player &&
    !!seller.industry &&
    !atWar(w, n.tag, seller.tag) &&
    (n.relations[seller.tag] ?? 0) >= -25 &&
    (seller.relations[n.tag] ?? 0) >= -25 &&
    n.laws['embargo:' + seller.tag] !== 'true' &&
    seller.laws['embargo:' + n.tag] !== 'true' &&
    ![n, seller].some((x) => ['closed', 'embargo', 'autarky'].includes(x.laws.trade))
  );
}
function partners(w: World, n: Nation): Nation[] {
  return Object.values(w.nations)
    .filter((seller) => partner(w, n, seller))
    .sort((a, b) => a.tag.localeCompare(b.tag));
}

function importEquipment(w: World, n: Nation, d: Demand): void {
  const i = n.industry;
  if (!i) return;
  const urgent = Object.keys(d.targets)
    .map((id) => {
      const m = modelsFor(n, id)[0];
      const need = Math.max(
        0,
        (d.replacements[id] ?? 0) +
          (d.training[id] ?? 0) +
          (d.planned[id] ?? 0) -
          (d.stock[id] ?? 0),
      );
      return { id, m, need };
    })
    .filter(
      (x) =>
        x.m &&
        x.need > 0 &&
        (i.effective[x.m.sector] < 0.01 ||
          i.lines.some(
            (l) => i.models[l.model]?.family === x.id && l.bottleneck.includes('shortage'),
          )),
    )
    .sort((a, b) => b.need * b.m.work - a.need * a.m.work || a.id.localeCompare(b.id));
  const target = urgent[0];
  if (!target) return;
  const funds = Math.max(0, n.resources.money - (i.reserve.money ?? 0));
  for (const seller of partners(w, n)) {
    const source = seller.industry;
    if (!source) continue;
    for (const m of modelsFor(n, target.id)) {
      const stock = source.inventory[m.id] ?? 0;
      const protectedStock = Math.max(
        Math.ceil(stock * 0.75),
        ...source.lines.filter((l) => l.model === m.id).map((l) => l.stockTarget ?? 0),
      );
      const count = Math.floor(
        Math.min(target.need, stock - protectedStock, (funds * 0.1) / Math.max(1, m.work), 1000),
      );
      if (count > 0 && procureResearchEquipment(w, n.tag, seller.tag, m.id, count)) return;
    }
  }
}

// Material trade for AI nations is already handled by strategy.dailyTradeAI.
// A player who explicitly enables industry automation can also request one
// import per week, but existing bilateral contracts are never overwritten here.
function playerImports(w: World, n: Nation): void {
  const i = n.industry;
  if (!i) return;
  const s = ensureStrategy(w);
  const target = ([...MATERIALS, 'fuel', 'supplies'] as const)
    .map((key) => ({
      key,
      need: Math.max(0, Math.max(i.reserve[key] ?? 0, i.flows[key].demand * 3) - n.resources[key]),
    }))
    .filter((x) => x.need > 0.1 && !s.trades.some((t) => t.to === n.tag && t.resource === x.key))
    .sort((a, b) => b.need - a.need || a.key.localeCompare(b.key))[0];
  if (!target) return;
  for (const seller of partners(w, n).slice(0, 6)) {
    const other = seller.industry;
    if (!other) continue;
    const surplus =
      seller.resources[target.key] -
      Math.max(other.reserve[target.key] ?? 0, other.flows[target.key].demand * 3);
    const amount = Math.min(
      target.need,
      surplus,
      Math.max(0, n.resources.money - (i.reserve.money ?? 0)) * 0.1,
    );
    if (amount > 0.1 && tradeOffer(w, seller.tag, n.tag, target.key, amount, 1)) return;
  }
}

function invest(w: World, n: Nation, lands: readonly Province[], d: Demand): void {
  const i = n.industry;
  if (!i || !lands.length || i.projects.length >= 2 || n.resources.money <= (i.reserve.money ?? 0))
    return;
  const sites = [...lands]
    .filter((p) => p.owner === n.tag && p.controller === n.tag && p.terrain !== 'sea')
    .sort((a, b) => b.infrastructure - a.infrastructure || a.id - b.id);
  if (!sites.length) return;
  const pending = (kind: IndustryProject['kind'], sector?: Sector) =>
    i.projects.some((j) => j.kind === kind && (sector === undefined || j.sector === sector));
  const scale = Math.max(0.1, Math.min(5, i.installed.civilian * 0.08));
  const submit = (p: Province, request: Omit<ProjectRequest, 'province'>) =>
    queueIndustryProject(w, n.tag, { ...request, province: p.id });
  for (const p of sites) {
    if (
      !p.industry ||
      p.industry.damage < 0.1 ||
      i.projects.some((j) => j.province === p.id && j.kind === 'repair')
    )
      continue;
    const amount = Math.min(
      100,
      scale,
      SECTORS.reduce((s, k) => s + (p.industry?.installed[k] ?? 0), 0) * p.industry.damage,
    );
    if (amount > 0 && submit(p, { kind: 'repair', amount })) return;
  }
  const energy = i.flows.energy;
  if (energy.demand > energy.used * 1.15 && !pending('hydro') && !pending('power')) {
    for (const p of sites) {
      const site = p.industry;
      const room = site ? site.hydroPotential - site.hydro : 0;
      if (room > 0.01 && submit(p, { kind: 'hydro', amount: Math.min(room, scale) })) return;
    }
    if (
      n.resources.coal > i.flows.coal.demand * 3 &&
      submit(sites[0], { kind: 'power', amount: scale })
    )
      return;
  }
  if (
    i.civilianDemand > i.civilianFulfilled * 1.15 &&
    i.effective.civilian <= i.civilianDemand &&
    !pending('expand', 'civilian') &&
    submit(sites[0], { kind: 'expand', sector: 'civilian', amount: scale })
  )
    return;
  const shortage = [...MATERIALS].sort(
    (a, b) => i.scarcity[b] - i.scarcity[a] || a.localeCompare(b),
  );
  for (const key of shortage) {
    const f = i.flows[key];
    if (i.scarcity[key] < 0.15 && n.resources[key] >= f.demand * 3) continue;
    if (i.projects.some((j) => j.kind === 'extract' && j.material === key)) continue;
    let best: Province | undefined;
    let room = 0;
    for (const p of sites) {
      const deposit = p.industry?.deposits[key];
      const available = deposit ? deposit.potential - deposit.developed : 0;
      if (available > room) {
        best = p;
        room = available;
      }
    }
    if (
      best &&
      room > 0.01 &&
      submit(best, { kind: 'extract', material: key, amount: Math.min(room, scale) })
    )
      return;
    if (
      key === 'rubber' &&
      (n.tech.synthetic_rubber ?? 0) > 0 &&
      !pending('syntheticRubber') &&
      n.resources.coal > i.flows.coal.demand * 3 &&
      n.resources.oil > i.flows.oil.demand * 3 &&
      submit(sites[0], { kind: 'syntheticRubber', amount: scale })
    )
      return;
  }
  if (n.resources.fuel < Math.max(i.reserve.fuel ?? 0, 3 * i.flows.fuel.demand)) {
    if (
      n.resources.oil > i.flows.oil.demand * 3 &&
      !pending('refinery') &&
      submit(sites[0], { kind: 'refinery', amount: scale })
    )
      return;
    if (
      (n.tech.synthetic_fuel ?? 0) > 0 &&
      n.resources.coal > i.flows.coal.demand * 3 &&
      !pending('syntheticFuel') &&
      submit(sites[0], { kind: 'syntheticFuel', amount: scale })
    )
      return;
  }
  const sectorNeed = Object.keys(d.targets).reduce<Partial<Record<Sector, number>>>((out, id) => {
    const m = modelsFor(n, id)[0];
    if (m)
      out[m.sector] =
        (out[m.sector] ?? 0) + Math.max(0, d.targets[id] - (d.stock[id] ?? 0)) * m.work;
    return out;
  }, {});
  const sector = SECTORS.filter(
    (k) =>
      k !== 'civilian' &&
      !pending('expand', k) &&
      (sectorNeed[k] ?? 0) > i.effective[k] * 60 &&
      (k !== 'shipbuilding' || sites.some((p) => p.port > 0)),
  ).sort(
    (a, b) =>
      (sectorNeed[b] ?? 0) / Math.max(0.1, i.effective[b]) -
        (sectorNeed[a] ?? 0) / Math.max(0.1, i.effective[a]) || a.localeCompare(b),
  )[0];
  if (sector) {
    const site = sites.find((p) => sector !== 'shipbuilding' || p.port > 0);
    if (site) submit(site, { kind: 'expand', sector, amount: scale });
  }
}

function researchChoices(w: World, n: Nation, d: Demand): void {
  const i = n.industry;
  if (!i || !n.researchSystem) return;
  const s = researchState(n);
  const needed = (id: string) => (d.targets[id] ?? 0) > (d.stock[id] ?? 0);
  for (const offer of s.offers) {
    if (offer.status !== 'pending' || !needed(offer.model.family)) continue;
    const best = modelsFor(n, offer.model.family)[0];
    if (
      (!best || burden(n, offer.model) < burden(n, best) * 0.85) &&
      adoptResearchOffer(w, n.tag, offer.model.id, true)
    )
      return;
  }
  for (const id of Object.keys(d.targets).sort()) {
    if (!needed(id)) continue;
    const best = modelsFor(n, id)[0];
    if (!best || i.effective[best.sector] <= 0) continue;
    if (!MATERIALS.some((k) => i.scarcity[k] > 0.2 && (best.recipe[k] ?? 0) > 0)) continue;
    for (const seller of partners(w, n).slice(0, 6)) {
      const alternative = Object.values(seller.industry?.models ?? {}).find(
        (m) =>
          m.family === id &&
          !i.models[m.id] &&
          allowed(n, m) &&
          !m.provenance.startsWith('License from') &&
          burden(n, m) < burden(n, best) * 0.7,
      );
      if (alternative && licenseResearchModel(w, n.tag, seller.tag, alternative.id)) return;
    }
    if (
      s.projects.some((p) => p.kind === 'design' && p.model.family === id) ||
      s.offers.some((o) => o.status === 'pending' && o.model.family === id)
    )
      continue;
    for (const substitution of [
      'mixed_airframe',
      'electrical_substitution',
      'material_efficiency',
    ] as const) {
      const options = { ...DEFAULT_DESIGN, substitution };
      const design = previewDesign(n, best.id, options);
      if (
        design &&
        burden(n, design.model) < burden(n, best) * 0.85 &&
        commissionDesign(w, n.tag, best.id, options) !== null
      )
        return;
    }
  }
}

function reserveTargets(n: Nation, formations: number): void {
  const i = n.industry;
  if (!i) return;
  for (const key of MATERIALS) {
    const f = i.flows[key];
    if (f.demand > 0 || f.used > 0)
      i.reserve[key] = Math.min(i.storage * 0.25, Math.max(f.demand * 3, f.used * 7));
  }
  for (const key of ['fuel', 'supplies'] as const) {
    const f = i.flows[key];
    if (f.demand > 0 || f.used > 0 || (key === 'supplies' && formations > 0))
      i.reserve[key] = Math.min(
        i.storage * 0.5,
        Math.max(f.demand * 3, f.used * 7, key === 'supplies' ? formations * 12 : 0),
      );
  }
}

/** Weekly decisions use the completed daily ledger; no resources or work are granted directly. */
export function dailyIndustrialAI(
  w: World,
  n: Nation,
  lands: readonly Province[],
  units: readonly Unit[],
  wartime: boolean,
): void {
  const i = n.industry;
  const player = n.tag === w.player;
  const day = Math.floor(w.hour / 24);
  if (!i || (player ? !i.automation : !n.ai) || day % 7 !== 0) return;
  const monthly = day % 28 === 0;
  if (!player) {
    n.laws.economy = wartime ? 'war' : n.dissent < 15 ? 'full' : 'basic';
    reserveTargets(n, units.length);
    const home = new Set(lands.map((p) => p.id));
    for (const p of [...i.projects])
      if (!home.has(p.province)) cancelIndustryProject(w, n.tag, p.id);
  }
  const d = industrialDemand(n, units, !player);
  planLines(w, n, d, monthly);
  importEquipment(w, n, d);
  if (player) playerImports(w, n);
  if (monthly) {
    invest(w, n, lands, d);
    if (!player || n.researchSystem?.publicAutomation) researchChoices(w, n, d);
  }
  // Major economies diversify recruitment when replacement stocks and local bases
  // permit it. Hulls are built at the dock, never requested as warehouse stock.
  if (!player && monthly && d.canRecruit && units.length >= 8 && n.resources.fuel > 50) {
    const choices = ['fighter', 'armor', 'destroyer'] as const;
    for (const id of choices) {
      const item = BUILD_ITEMS.find((b) => b.id === id)!;
      const sector = id === 'fighter' ? 'aircraft' : id === 'armor' ? 'vehicle' : 'shipbuilding';
      if (i.effective[sector] < 4 || n.resources.manpower < buildPersonnel(item)) continue;
      const same = units.filter((u) => u.brigades.includes(id)).length;
      if (same >= Math.max(1, Math.floor(units.length / 8))) continue;
      if (
        id !== 'destroyer' &&
        !Object.entries(equipmentRequirements(item.brigades!)).every(
          ([family, q]) => (d.stock[family] ?? 0) >= q + (d.replacements[family] ?? 0),
        )
      )
        continue;
      const base = lands
        .filter(
          (p) =>
            p.owner === n.tag &&
            p.controller === n.tag &&
            (id === 'fighter' ? p.airbase > 0 : id === 'destroyer' ? p.port > 0 : true),
        )
        .sort((a, b) => (id === 'destroyer' ? b.port - a.port || a.id - b.id : a.id - b.id))[0];
      if (base && queueProduction(w, n.tag, id, base.id, false)) return;
    }
  }
  // Existing personnel shortages and equipment replacements come before recruitment.
  // Player automation manages industry, not independent unit orders.
  if (
    !player &&
    d.canRecruit &&
    Object.keys(d.planned).length &&
    Object.entries(d.planned).every(
      ([id, q]) => (d.stock[id] ?? 0) >= q + (d.replacements[id] ?? 0) + (d.training[id] ?? 0),
    )
  ) {
    const capital = lands.find((p) => p.id === n.capital) ?? lands[0];
    if (capital) queueProduction(w, n.tag, 'infantry', capital.id, d.reserve);
  }
}
