import { reserveEquipmentShipment } from './strategy';
import { TECHS } from './economy';
import { governmentModifiers } from './government';
import { addResource, allocateWork, industry } from './industrial-core';
import {
  MATERIALS,
  SECTORS,
  type EquipmentModel,
  type Recipe,
  type Sector,
} from './industry-types';
import { atWar, leadershipShare, note, type Nation, type World } from './types';

export const DISCIPLINES = [
  'physics',
  'engineering',
  'chemistry',
  'electronics',
  'medicine',
  'military',
] as const;
export type Discipline = (typeof DISCIPLINES)[number];
export type ResearchChannel = 'public' | 'industrial';
export type Phase = 'theory' | 'applied' | 'prototype' | 'industrialization';
const PHASES: Phase[] = ['theory', 'applied', 'prototype', 'industrialization'];
type Technology = {
  id: string;
  name: string;
  days: number;
  cost: number;
  requires?: Record<string, number>;
};
export const RESEARCH_TECHS: Technology[] = [
  {
    id: 'extraction',
    name: 'Extraction engineering',
    days: 100,
    cost: 1,
    requires: { industry: 1 },
  },
  {
    id: 'energy_efficiency',
    name: 'Energy efficiency',
    days: 100,
    cost: 1,
    requires: { industry: 1 },
  },
  { id: 'recycling', name: 'Industrial recycling', days: 95, cost: 1, requires: { industry: 1 } },
  {
    id: 'material_efficiency',
    name: 'Alloy-saving metallurgy',
    days: 115,
    cost: 1,
    requires: { industry: 1 },
  },
  {
    id: 'standardization',
    name: 'Precision and standardization',
    days: 110,
    cost: 1,
    requires: { industry: 1 },
  },
  {
    id: 'synthetic_rubber',
    name: 'Synthetic rubber',
    days: 125,
    cost: 1,
    requires: { refining: 1 },
  },
  { id: 'synthetic_fuel', name: 'Synthetic fuel', days: 130, cost: 1, requires: { refining: 1 } },
  {
    id: 'mixed_airframe',
    name: 'Mixed-material airframes',
    days: 115,
    cost: 1,
    requires: { air: 1 },
  },
  {
    id: 'electrical_substitution',
    name: 'Electrical conductor substitution',
    days: 95,
    cost: 1,
    requires: { industry: 1 },
  },
];
// TECHS is accessed only at call time, allowing economy.ts to import this module.
export function researchCatalog(): Technology[] {
  return [...TECHS, ...RESEARCH_TECHS.filter((t) => !TECHS.some((old) => old.id === t.id))];
}
const tech = (id: string) => researchCatalog().find((t) => t.id === id);
const bound = (x: number, max = 1) => Math.min(max, Math.max(0, Number.isFinite(x) ? x : 0));
const finite = (x: unknown, max = Number.MAX_SAFE_INTEGER): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;
const owns = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const prerequisite = (n: Nation, t: { requires?: Record<string, number> }) =>
  Object.entries(t.requires ?? {}).every(([id, value]) => (n.tech[id] ?? 0) >= value);
const discipline = (id: string): Discipline => {
  if (id.includes('doctrine') || id === 'officer_training') return 'military';
  if (id === 'medicine') return 'medicine';
  if (
    ['refining', 'synthetic_fuel', 'synthetic_rubber', 'material_efficiency', 'recycling'].includes(
      id,
    )
  )
    return 'chemistry';
  if (id === 'electrical_substitution') return 'electronics';
  if (id === 'education' || id === 'energy_efficiency') return 'physics';
  return 'engineering';
};
const sectorFor = (id: string): Sector | null => {
  if (['air', 'mixed_airframe'].includes(id)) return 'aircraft';
  if (id === 'naval') return 'shipbuilding';
  if (['armor', 'mechanization'].includes(id)) return 'vehicle';
  if (['infantry', 'artillery', 'anti_tank'].includes(id)) return 'armament';
  if (
    RESEARCH_TECHS.some((t) => t.id === id) ||
    ['industry', 'construction', 'supply', 'refining'].includes(id)
  )
    return 'civilian';
  return null;
};
export const EXPERIENCE_KINDS = [
  'production',
  'testing',
  'repair',
  'field',
  'operational',
] as const;
export type ExperienceKind = (typeof EXPERIENCE_KINDS)[number];
export type PracticalExperience = Record<ExperienceKind, number>;
const emptyExperience = (): PracticalExperience => ({
  production: 0,
  testing: 0,
  repair: 0,
  field: 0,
  operational: 0,
});
export interface PublicInstitute {
  id: string;
  name: string;
  kind: 'university' | 'scientific_institute' | 'military_academy';
  disciplines: Discipline[];
  funding: number;
}
export interface StateProgram {
  projectId: number;
  technology: string;
  participants: string[];
  status: 'active' | 'completed' | 'cancelled';
}
interface ActivitySnapshot {
  province: number;
  progress: number;
  mission?: string;
  remaining?: number;
}
export interface Organization {
  id: Sector;
  name: string;
  sector: Sector;
  ownership: 'private' | 'state';
  practical: number;
  funding: number;
  experience?: Record<'production' | 'testing' | 'repair' | 'field' | 'operational', number>;
}
interface ProjectBase {
  id: number;
  channel: ResearchChannel;
  organization: Sector | null;
  publicInstitute?: string;
  phase: Phase;
  progress: number;
  priority: number;
  paused: boolean;
  funding: number;
  lastWork: number;
  bottleneck: string;
}
export interface DesignOptions {
  firepower: number;
  protection: number;
  mobility: number;
  reliability: number;
  range: number;
  substitution: 'none' | 'mixed_airframe' | 'electrical_substitution' | 'material_efficiency';
}
export const DEFAULT_DESIGN: DesignOptions = {
  firepower: 0,
  protection: 0,
  mobility: 0,
  reliability: 0,
  range: 0,
  substitution: 'none',
};
export type ResearchProject = ProjectBase &
  (
    | { kind: 'science'; discipline: Discipline; target: number }
    | { kind: 'technology'; technology: string; target: number }
    | {
        kind: 'design';
        base: string;
        model: EquipmentModel;
        commissioned: boolean;
        difficulty: number;
      }
  );
export interface ResearchOffer {
  model: EquipmentModel;
  base: string;
  organization: Sector;
  status: 'pending' | 'adopted' | 'declined';
  fee: number;
}
export interface ResearchState {
  nextId: number;
  publicFunding: number;
  industrialFunding: number;
  publicAutomation: boolean;
  disciplineWeights: Record<Discipline, number>;
  knowledge: Record<Discipline, number>;
  organizations: Organization[];
  publicInstitutes: PublicInstitute[];
  programs: StateProgram[];
  activity: Record<number, ActivitySnapshot>;
  recoveredBaseline: Record<string, number>;
  fieldBaseline: Record<string, number>;
  projects: ResearchProject[];
  offers: ResearchOffer[];
  licenses: Record<string, { seller: string; source: string; price: number }>;
  capacity: number;
  spent: number;
  lastDay: number;
}
declare module './types' {
  interface Nation {
    researchSystem?: ResearchState;
  }
}
function defaultInstitutes(n: Nation): PublicInstitute[] {
  return [
    {
      id: 'university',
      name: n.name + ' National University',
      kind: 'university',
      disciplines: ['physics', 'engineering', 'medicine'],
      funding: 1,
    },
    {
      id: 'science',
      name: n.name + ' Institute of Applied Sciences',
      kind: 'scientific_institute',
      disciplines: ['engineering', 'chemistry', 'electronics'],
      funding: 1,
    },
    {
      id: 'military',
      name: n.name + ' Military Academy',
      kind: 'military_academy',
      disciplines: ['military'],
      funding: 1,
    },
  ];
}
function fieldTotals(n: Nation): Record<string, number> {
  const i = n.industry;
  return i
    ? Object.fromEntries(
        Object.keys(i.models).map((id) => [
          id,
          (i.losses[id] ?? 0) + (i.damaged[id] ?? 0) + (i.recovered[id] ?? 0),
        ]),
      )
    : {};
}
export function researchState(n: Nation): ResearchState {
  const s: ResearchState = (n.researchSystem ??= {
    nextId: 1,
    publicFunding: 1,
    industrialFunding: 1,
    publicAutomation: false,
    disciplineWeights: {
      physics: 1,
      engineering: 1,
      chemistry: 1,
      electronics: 1,
      medicine: 1,
      military: 1,
    },
    knowledge: {
      physics: 0,
      engineering: 0,
      chemistry: 0,
      electronics: 0,
      medicine: 0,
      military: 0,
    },
    organizations: SECTORS.map((sector) => ({
      id: sector,
      sector,
      name: n.tag + ' ' + sector + ' institute',
      ownership: 'private',
      practical: 0,
      funding: 1,
    })),
    publicInstitutes: defaultInstitutes(n),
    programs: [],
    activity: {},
    recoveredBaseline: { ...n.industry?.recovered },
    fieldBaseline: fieldTotals(n),
    projects: [],
    offers: [],
    licenses: {},
    capacity: 0,
    spent: 0,
    lastDay: -1,
  });
  s.publicInstitutes ??= defaultInstitutes(n);
  s.programs ??= [];
  s.activity ??= {};
  s.recoveredBaseline ??= { ...n.industry?.recovered };
  s.fieldBaseline ??= fieldTotals(n);
  for (const o of s.organizations)
    o.experience ??= { ...emptyExperience(), production: o.practical };
  for (const p of s.projects)
    if (p.channel === 'public' && !p.publicInstitute)
      p.publicInstitute = s.publicInstitutes.find((i) => i.disciplines.includes(domain(p)))?.id;
  return s;
}
export function initializeResearch(w: World): void {
  for (const n of Object.values(w.nations)) {
    const s = researchState(n);
    for (const job of [...n.research])
      if (!s.projects.some((p) => p.kind === 'technology' && p.technology === job.id))
        startTechnology(n, job.id, 'public', job.progress);
  }
}
export function setResearchFunding(
  w: World,
  tag: string,
  channel: ResearchChannel,
  funding: number,
): boolean {
  const n = w.nations[tag];
  if (!n || !finite(funding, 1) || !['public', 'industrial'].includes(channel)) return false;
  const s = researchState(n);
  if (channel === 'public') s.publicFunding = funding;
  else s.industrialFunding = funding;
  return true;
}
export function setResearchAutomation(w: World, tag: string, enabled: boolean): boolean {
  const n = w.nations[tag];
  if (!n || typeof enabled !== 'boolean') return false;
  researchState(n).publicAutomation = enabled;
  return true;
}
export function setDisciplineWeight(w: World, tag: string, d: Discipline, weight: number): boolean {
  const n = w.nations[tag];
  if (!n || !DISCIPLINES.includes(d) || !finite(weight, 10)) return false;
  researchState(n).disciplineWeights[d] = weight;
  return true;
}
export function setOrganizationFunding(
  w: World,
  tag: string,
  sector: Sector,
  funding: number,
): boolean {
  const n = w.nations[tag];
  if (!n || !finite(funding, 1)) return false;
  const org = researchState(n).organizations.find((o) => o.id === sector);
  if (!org) return false;
  org.funding = funding;
  return true;
}
export function setPublicInstituteFunding(
  w: World,
  tag: string,
  id: string,
  funding: number,
): boolean {
  const n = w.nations[tag];
  if (!n || !finite(funding, 1)) return false;
  const institute = researchState(n).publicInstitutes.find((i) => i.id === id);
  if (!institute) return false;
  institute.funding = funding;
  return true;
}
export function assignPublicInstitute(
  w: World,
  tag: string,
  projectId: number,
  id: string,
): boolean {
  const n = w.nations[tag];
  if (!n) return false;
  const s = researchState(n);
  const p = s.projects.find((p) => p.id === projectId && p.channel === 'public');
  const i = s.publicInstitutes.find((i) => i.id === id);
  if (
    !p ||
    !i ||
    !i.disciplines.includes(domain(p)) ||
    s.programs.some((x) => x.projectId === projectId && x.status === 'active')
  )
    return false;
  p.publicInstitute = id;
  return true;
}
function validParticipants(s: ResearchState, d: Discipline, participants: string[]): boolean {
  return (
    Array.isArray(participants) &&
    participants.length >= 2 &&
    participants.length <= s.publicInstitutes.length + s.organizations.length &&
    new Set(participants).size === participants.length &&
    participants.every(
      (id) =>
        s.publicInstitutes.some((i) => i.id === id) || s.organizations.some((o) => o.id === id),
    ) &&
    participants.some((id) =>
      s.publicInstitutes.some((i) => i.id === id && i.disciplines.includes(d)),
    )
  );
}
/** A state program directs one existing or newly queued technology project, never a second unlock. */
export function startStateProgram(
  w: World,
  tag: string,
  technology: string,
  participants: string[],
): number | null {
  const n = w.nations[tag];
  if (!n || !tech(technology)) return null;
  const s = researchState(n);
  if (!validParticipants(s, discipline(technology), participants)) return null;
  let p = s.projects.find((p) => p.kind === 'technology' && p.technology === technology);
  if (p && s.programs.some((x) => x.projectId === p!.id && x.status === 'active')) return null;
  const old = s.programs.length >= 100 ? s.programs.findIndex((x) => x.status !== 'active') : -1;
  if (s.programs.length >= 100 && old < 0) return null;
  if (!p) {
    if (!startTechnology(n, technology, 'public')) return null;
    p = s.projects.find((p) => p.kind === 'technology' && p.technology === technology)!;
  }
  if (old >= 0) s.programs.splice(old, 1);
  if (p.channel === 'public')
    p.publicInstitute = participants.find((id) =>
      s.publicInstitutes.some((i) => i.id === id && i.disciplines.includes(domain(p!))),
    );
  p.priority = Math.max(p.priority, 3);
  s.programs.push({
    projectId: p.id,
    technology,
    participants: [...participants],
    status: 'active',
  });
  return p.id;
}
function base(s: ResearchState, channel: ResearchChannel, org: Sector | null): ProjectBase {
  return {
    id: s.nextId++,
    channel,
    organization: org,
    phase: 'theory',
    progress: 0,
    priority: 1,
    paused: false,
    funding: 1,
    lastWork: 0,
    bottleneck: '',
  };
}
function startTechnology(n: Nation, id: string, channel: ResearchChannel, migrated = 0): boolean {
  const t = tech(id),
    s = researchState(n);
  if (
    !t ||
    !prerequisite(n, t) ||
    (n.tech[id] ?? 0) >= 100 ||
    s.projects.length >= 100 ||
    s.projects.some((p) => p.kind === 'technology' && p.technology === id)
  )
    return false;
  const p: ResearchProject = {
    ...base(s, channel, channel === 'industrial' ? sectorFor(id) : null),
    kind: 'technology',
    technology: id,
    target: (n.tech[id] ?? 0) + 1,
  };
  // Legacy progress was measured in research days. Convert it to theory credit;
  // never infer that a physical prototype was paid for by a legacy save.
  const duration = t.days * (1 + 0.15 * (p.target - 1));
  p.progress = bound(migrated / duration) * phaseRequirements(p).work * 0.99;
  if (channel === 'public')
    p.publicInstitute = s.publicInstitutes.find((i) => i.disciplines.includes(domain(p)))?.id;
  s.projects.push(p);
  if (channel === 'public' && !n.research.some((j) => j.id === id))
    n.research.push({ id, progress: migrated });
  return true;
}
export function queueScientificProject(w: World, tag: string, id: string): boolean {
  const n = w.nations[tag];
  if (!n) return false;
  const d = DISCIPLINES.find((v) => v === id);
  if (!d) return startTechnology(n, id, 'public');
  const s = researchState(n);
  if (
    s.knowledge[d] >= 20 ||
    s.projects.length >= 100 ||
    s.projects.some((p) => p.kind === 'science' && p.discipline === d)
  )
    return false;
  s.projects.push({
    ...base(s, 'public', null),
    publicInstitute: s.publicInstitutes.find((i) => i.disciplines.includes(d))?.id,
    kind: 'science',
    discipline: d,
    target: s.knowledge[d] + 1,
  });
  return true;
}
export function queueIndustrialResearch(w: World, tag: string, id: string): boolean {
  const n = w.nations[tag];
  return !!n && sectorFor(id) !== null && startTechnology(n, id, 'industrial');
}
export function configureResearchProject(
  w: World,
  tag: string,
  id: number,
  priority: number,
  funding: number,
  paused: boolean,
): boolean {
  const n = w.nations[tag];
  if (!n || !finite(priority, 10) || !finite(funding, 1) || typeof paused !== 'boolean')
    return false;
  const p = researchState(n).projects.find((item) => item.id === id);
  if (!p) return false;
  Object.assign(p, { priority, funding, paused });
  return true;
}
export function cancelResearchProject(w: World, tag: string, id: number): boolean {
  const n = w.nations[tag];
  if (!n) return false;
  const s = researchState(n),
    p = s.projects.find((item) => item.id === id);
  if (!p) return false;
  s.projects = s.projects.filter((item) => item.id !== id);
  const program = s.programs.find((x) => x.projectId === id && x.status === 'active');
  if (program) program.status = 'cancelled';
  if (p.kind === 'technology') n.research = n.research.filter((j) => j.id !== p.technology);
  return true;
}
function designValid(o: DesignOptions): boolean {
  return (
    !!o &&
    [o.firepower, o.protection, o.mobility, o.reliability, o.range].every((v) => finite(v, 1)) &&
    ['none', 'mixed_airframe', 'electrical_substitution', 'material_efficiency'].includes(
      o.substitution,
    )
  );
}
export function previewDesign(
  n: Nation,
  modelId: string,
  options: DesignOptions,
): { model: EquipmentModel; difficulty: number } | null {
  // A variant is derived from a catalog design, not recursively stacked bonuses.
  if (modelId.includes('-design-') || modelId.includes('-license-')) return null;
  const original = industry(n).models[modelId];
  if (!original || !designValid(options) || !prerequisite(n, original)) return null;
  const { firepower, protection, mobility, reliability, range, substitution } = options;
  const sum = firepower + protection + mobility + reliability + range;
  const competence =
    n.tech[
      original.sector === 'aircraft'
        ? 'air'
        : original.sector === 'shipbuilding'
          ? 'naval'
          : original.sector === 'vehicle'
            ? 'armor'
            : 'infantry'
    ] ?? 0;
  if (sum > Math.min(3, 1.5 + 0.25 * competence) || (sum === 0 && substitution === 'none'))
    return null;
  const recipe = { ...original.recipe };
  const stats = { ...original.stats };
  stats.attack *= 1 + firepower * 0.2;
  stats.defense *= 1 + protection * 0.2;
  stats.speed *= (1 + mobility * 0.2) / (1 + protection * 0.1);
  stats.range *= 1 + range * 0.2;
  stats.reliability *= (1 + reliability * 0.15) / (1 + (firepower + mobility) * 0.08);
  for (const key of MATERIALS) if (recipe[key]) recipe[key] *= 1 + sum * 0.08;
  let extra = 0;
  if (substitution !== 'none') {
    if ((n.tech[substitution] ?? 0) < 1) return null;
    if (substitution === 'mixed_airframe') {
      if (original.sector !== 'aircraft' || !(recipe.aluminum && recipe.aluminum > 0)) return null;
      const saved = recipe.aluminum * 0.4;
      recipe.aluminum -= saved;
      recipe.metal = (recipe.metal ?? 0) + saved * 0.5;
      recipe.energy = (recipe.energy ?? 0) + saved * 0.3;
      stats.speed *= 0.93;
      extra = 0.15;
    } else if (substitution === 'electrical_substitution') {
      if (
        !['aircraft', 'vehicle', 'shipbuilding'].includes(original.sector) ||
        !(recipe.copper && recipe.copper > 0)
      )
        return null;
      const saved = recipe.copper * 0.3;
      recipe.copper -= saved;
      recipe.aluminum = (recipe.aluminum ?? 0) + saved * 1.2;
      stats.reliability *= 0.98;
      extra = 0.1;
    } else {
      if (!(recipe.rares && recipe.rares > 0)) return null;
      const saved = recipe.rares * 0.35;
      recipe.rares -= saved;
      recipe.energy = (recipe.energy ?? 0) + saved;
      extra = 0.18;
    }
  }
  return {
    model: {
      ...original,
      recipe,
      stats,
      work: original.work * (1 + 0.15 * sum + extra),
      requires: { ...original.requires, ...(substitution !== 'none' ? { [substitution]: 1 } : {}) },
      provenance: 'Domestic development: ' + original.id,
    },
    difficulty: 1 + sum * 0.4 + extra * 2,
  };
}
export function commissionDesign(
  w: World,
  tag: string,
  modelId: string,
  options: DesignOptions,
  commissioned = true,
): number | null {
  const n = w.nations[tag];
  if (!n) return null;
  const s = researchState(n),
    result = previewDesign(n, modelId, options);
  if (
    !result ||
    s.projects.length >= 100 ||
    s.offers.length >= 100 ||
    s.projects.some((p) => p.kind === 'design' && p.base === modelId)
  )
    return null;
  const b = base(s, 'industrial', result.model.sector);
  result.model.id = tag + '-design-' + b.id;
  result.model.name += ' ' + b.id;
  s.projects.push({
    ...b,
    kind: 'design',
    base: modelId,
    model: result.model,
    commissioned,
    difficulty: result.difficulty,
    priority: commissioned ? 3 : 1,
  });
  return b.id;
}
export function phaseRequirements(p: ResearchProject): {
  work: number;
  sector: Sector | null;
  recipe: Recipe;
} {
  const t = p.kind === 'technology' ? tech(p.technology) : undefined;
  const scale =
    p.kind === 'science'
      ? 45 * (1 + p.target * 0.12)
      : p.kind === 'design'
        ? 75 * p.difficulty
        : (t?.days ?? 100) * (1 + (p.target - 1) * 0.15);
  const sector =
    p.kind === 'design' ? p.model.sector : p.kind === 'technology' ? sectorFor(p.technology) : null;
  const recipe: Recipe = { money: 0.12 * (t?.cost ?? 1) };
  if (p.phase === 'theory') return { work: scale * 0.4, sector: null, recipe };
  if (p.phase === 'applied') {
    if (sector) recipe.energy = 0.05;
    return { work: scale * 0.25, sector: null, recipe };
  }
  if (p.kind === 'design') {
    for (const key of MATERIALS)
      if (p.model.recipe[key]) recipe[key] = (p.model.recipe[key] ?? 0) * 0.15;
    recipe.energy = 0.15 + (p.model.recipe.energy ?? 0) * 0.15;
  } else if (sector) {
    recipe.energy = 0.15;
    recipe.metal = 0.12;
    if (sector === 'aircraft') recipe.aluminum = 0.15;
    if (sector === 'vehicle') recipe.rubber = 0.05;
    if (sector === 'shipbuilding') recipe.rares = 0.05;
    if (p.kind === 'technology' && p.technology === 'synthetic_fuel') recipe.coal = 0.15;
    if (p.kind === 'technology' && p.technology === 'synthetic_rubber') recipe.oil = 0.1;
  }
  recipe.money = 0.2;
  return { work: scale * (p.phase === 'prototype' ? 0.2 : 0.15), sector, recipe };
}
function domain(p: ResearchProject): Discipline {
  return p.kind === 'science'
    ? p.discipline
    : p.kind === 'technology'
      ? discipline(p.technology)
      : 'engineering';
}
function finalPhase(p: ResearchProject): Phase {
  return p.kind === 'science'
    ? 'theory'
    : p.kind === 'technology' && sectorFor(p.technology) === null
      ? 'applied'
      : 'industrialization';
}
function finishPhase(w: World, n: Nation, s: ResearchState, p: ResearchProject): boolean {
  if (p.phase === 'theory')
    s.knowledge[domain(p)] = bound(s.knowledge[domain(p)] + (p.kind === 'science' ? 1 : 0.2), 20);
  if (p.phase !== finalPhase(p)) {
    p.phase = PHASES[PHASES.indexOf(p.phase) + 1];
    p.progress = 0;
    return false;
  }
  if (p.kind === 'technology') {
    n.tech[p.technology] = Math.max(n.tech[p.technology] ?? 0, p.target);
    n.research = n.research.filter((job) => job.id !== p.technology);
    note(w, n.tag + ': completed ' + p.technology);
  } else if (p.kind === 'design') {
    if (s.offers.length >= 100)
      s.offers = s.offers.filter((o) => o.status === 'pending').slice(-99);
    s.offers.push({
      model: p.model,
      base: p.base,
      organization: p.model.sector,
      status: 'pending',
      fee: p.commissioned ? 0 : p.model.work * 0.5,
    });
    note(w, n.tag + ': design available: ' + p.model.name);
  }
  return true;
}
function autoResearch(n: Nation, s: ResearchState): void {
  const i = industry(n);
  if (s.publicFunding > 0 && (n.ai || s.publicAutomation)) {
    if (!s.projects.some((p) => p.channel === 'public')) {
      const t = researchCatalog()
        .filter(
          (t) =>
            prerequisite(n, t) &&
            (n.tech[t.id] ?? 0) < 100 &&
            !s.projects.some((p) => p.kind === 'technology' && p.technology === t.id),
        )
        .sort((a, b) => (n.tech[a.id] ?? 0) - (n.tech[b.id] ?? 0))[0];
      if (t) startTechnology(n, t.id, 'public');
    }
  }
  if (s.industrialFunding === 0) return;
  for (const o of s.organizations) {
    if (i.effective[o.sector] <= 0 || !o.funding || s.projects.some((p) => p.organization === o.id))
      continue;
    const score = (id: string) => {
      const scarcity =
        id === 'mixed_airframe'
          ? i.scarcity.aluminum
          : id === 'electrical_substitution'
            ? i.scarcity.copper
            : id === 'material_efficiency'
              ? i.scarcity.rares
              : id === 'synthetic_rubber'
                ? i.scarcity.rubber
                : id === 'synthetic_fuel'
                  ? i.scarcity.oil
                  : 0;
      return bound(scarcity) * 2 - (n.tech[id] ?? 0) * 1.5;
    };
    const t = researchCatalog()
      .filter(
        (t) =>
          sectorFor(t.id) === o.sector &&
          prerequisite(n, t) &&
          (n.tech[t.id] ?? 0) < 100 &&
          !s.projects.some((p) => p.kind === 'technology' && p.technology === t.id),
      )
      .sort((a, b) => score(b.id) - score(a.id))[0];
    if (t) startTechnology(n, t.id, 'industrial');
  }
}
export function dailyResearch(w: World, n: Nation): void {
  const s = researchState(n),
    i = industry(n),
    day = Math.floor(w.hour / 24);
  if (s.lastDay === day) return;
  s.lastDay = day;
  for (const job of n.research) {
    if (!s.projects.some((p) => p.kind === 'technology' && p.technology === job.id))
      startTechnology(n, job.id, 'public', job.progress);
  }
  autoResearch(n, s);
  // One researcher pool shared by both channels; no legacy research points minted.
  const education = bound(n.tech.education ?? 0, 20);
  const staff = Math.sqrt(bound(i.skilled, Number.MAX_SAFE_INTEGER) / 1000);
  s.capacity =
    Math.min(
      24,
      staff * (0.25 + 0.025 * education),
      bound(n.leadership, 1000) * leadershipShare(n, 'research') + staff * 0.1,
    ) *
    (0.5 + 0.5 * bound(n.unity / 100));
  s.capacity = bound(
    s.capacity * governmentModifiers(w, n.tag).research * (1 - 0.005 * bound(n.dissent, 100)),
    24,
  );
  const publicCapacity = s.capacity * 0.55 * s.publicFunding;
  const industrialCapacity = s.capacity * 0.45 * s.industrialFunding;
  s.spent = 0;
  const complete: number[] = [];
  const testing = Object.fromEntries(SECTORS.map((sector) => [sector, 0])) as Record<
    Sector,
    number
  >;
  for (const p of s.projects) {
    p.lastWork = 0;
    p.bottleneck = p.paused ? 'paused' : '';
  }
  for (const channel of ['public', 'industrial'] as const) {
    const active = s.projects.filter(
      (p) => p.channel === channel && !p.paused && p.priority > 0 && p.funding > 0,
    );
    const weight = (p: ResearchProject) =>
      p.priority * (channel === 'public' ? s.disciplineWeights[domain(p)] : 1);
    const total = active.reduce((sum, p) => sum + weight(p), 0);
    for (const p of active) {
      const org = s.organizations.find((o) => o.id === p.organization);
      const req = phaseRequirements(p);
      const capacity = channel === 'public' ? publicCapacity : industrialCapacity;
      const appliedOrg =
        org ??
        (p.kind === 'technology'
          ? s.organizations.find((o) => o.id === sectorFor(p.technology))
          : undefined);
      const militaryPractice =
        domain(p) === 'military' && p.kind === 'technology'
          ? s.organizations.reduce(
              (sum, o) => sum + (o.experience?.field ?? 0) + (o.experience?.operational ?? 0),
              0,
            ) / SECTORS.length
          : 0;
      const practical = bound(Math.max(appliedOrg?.practical ?? 0, militaryPractice), 20);
      const efficiency = 0.75 + 0.0125 * s.knowledge[domain(p)] + 0.0125 * practical;
      const institute = s.publicInstitutes.find((i) => i.id === p.publicInstitute);
      const program = s.programs.find((x) => x.projectId === p.id && x.status === 'active');
      const cooperation = program
        ? Math.min(
            ...program.participants.map(
              (id) =>
                s.publicInstitutes.find((i) => i.id === id)?.funding ??
                s.organizations.find((o) => o.id === id)?.funding ??
                0,
            ),
          )
        : 1;
      const funding = program
        ? Math.min(
            cooperation,
            org?.funding ?? 1,
            institute?.funding ?? 1,
            channel === 'industrial' ? s.publicFunding : 1,
          )
        : (org?.funding ?? 1) * (institute?.funding ?? 1);
      const share = total > 0 ? ((capacity * weight(p)) / total) * p.funding * funding : 0;
      // Concentrating scientists in one lab has diminishing returns, not a calendar lock.
      const requested = Math.min((req.work - p.progress) / efficiency, share / (1 + share / 8));
      if (requested <= 0) {
        p.bottleneck = 'funding or skilled workforce';
        continue;
      }
      let feasible = requested;
      let constraint = '';
      if (req.sector) {
        const available = Math.max(0, i.effective[req.sector] - i.used[req.sector]);
        if (available < feasible) {
          feasible = available;
          constraint = req.sector + ' capacity';
        }
      }
      for (const key of [...MATERIALS, 'energy', 'money', 'fuel', 'supplies'] as const) {
        const rate = req.recipe[key] ?? 0;
        if (rate > 0 && n.resources[key] / rate < feasible) {
          feasible = n.resources[key] / rate;
          constraint = key;
        }
      }
      const work = allocateWork(
        n,
        req.sector,
        requested,
        req.recipe,
        'research:' + channel + ':' + p.id,
      );
      s.spent += work * (req.recipe.money ?? 0);
      p.lastWork = work;
      if (p.phase === 'prototype' && req.sector) testing[req.sector] += work;
      p.progress = Math.min(req.work, p.progress + work * efficiency);
      if (work + 1e-8 < requested) p.bottleneck = constraint || 'materials, funds or capacity';
      if (p.progress >= req.work - 1e-8 && finishPhase(w, n, s, p)) complete.push(p.id);
    }
  }
  s.projects = s.projects.filter((p) => !complete.includes(p.id));
  for (const program of s.programs)
    if (program.status === 'active' && complete.includes(program.projectId))
      program.status = 'completed';
  const activity = Object.fromEntries(SECTORS.map((sector) => [sector, 0])) as Record<
    Sector,
    number
  >;
  const nextActivity: Record<number, ActivitySnapshot> = {};
  const operations = (
    w as World & {
      operations?: {
        missions: Record<number, { mission: string; target: number; remaining: number }>;
      };
    }
  ).operations;
  for (const u of w.units) {
    if (u.tag !== n.tag || u.strength <= 0) continue;
    const op = operations?.missions[u.id];
    const current: ActivitySnapshot = {
      province: u.province,
      progress: u.progress,
      ...(op ? { mission: op.mission + ':' + op.target, remaining: op.remaining } : {}),
    };
    const previous = s.activity[u.id];
    nextActivity[u.id] = current;
    // An order alone earns nothing: observe actual movement or a processed mission tick.
    if (
      !previous ||
      !(
        current.province !== previous.province ||
        (u.order.length > 0 && current.progress > previous.progress) ||
        (current.mission !== undefined &&
          current.mission === previous.mission &&
          (current.remaining ?? 0) < (previous.remaining ?? 0))
      )
    )
      continue;
    for (const [id, count] of Object.entries(u.equipment ?? {})) {
      const model = i.models[id];
      if (model) activity[model.sector] += bound(count, 1000000);
    }
  }
  s.activity = nextActivity;
  const field = fieldTotals(n);
  const repair = { ...i.recovered };
  const delta = (now: Record<string, number>, before: Record<string, number>, sector: Sector) =>
    Object.entries(now).reduce(
      (sum, [id, count]) =>
        sum + (i.models[id]?.sector === sector ? Math.max(0, count - (before[id] ?? 0)) : 0),
      0,
    );
  for (const o of s.organizations) {
    const volume = i.lines.reduce(
      (sum, line) =>
        sum + (i.models[line.model]?.sector === o.sector ? bound(line.output, 1000000) : 0),
      0,
    );
    const earned: PracticalExperience = {
      production: volume,
      testing: testing[o.sector],
      repair: delta(repair, s.recoveredBaseline, o.sector),
      field: delta(field, s.fieldBaseline, o.sector),
      operational: activity[o.sector],
    };
    const experience = o.experience!;
    for (const k of EXPERIENCE_KINDS)
      experience[k] = bound(
        experience[k] * 0.9995 + Math.min(0.1, Math.log1p(earned[k]) * 0.01),
        20,
      );
    o.practical = bound(
      EXPERIENCE_KINDS.reduce((sum, k) => sum + experience[k], 0),
      20,
    );
    o.ownership = ['planned_economy', 'total_economic_mobilization', 'full', 'war'].includes(
      n.laws.economy,
    )
      ? 'state'
      : 'private';
  }
  s.recoveredBaseline = repair;
  s.fieldBaseline = field;
  for (const p of s.projects)
    if (p.kind === 'technology' && p.channel === 'public') {
      const duration = (tech(p.technology)?.days ?? 100) * (1 + 0.15 * (p.target - 1));
      const progress =
        (duration * (PHASES.indexOf(p.phase) + p.progress / phaseRequirements(p).work)) /
        (PHASES.indexOf(finalPhase(p)) + 1);
      const old = n.research.find((j) => j.id === p.technology);
      if (old) old.progress = progress;
      else n.research.push({ id: p.technology, progress });
    }
  // An autonomous design is initiated only on a stable cadence, not every tick.
  if (day % 30 === 0 && s.industrialFunding > 0 && s.offers.length < 20) {
    const candidates = Object.values(i.models).filter(
      (m) =>
        !m.id.includes('-design-') &&
        i.effective[m.sector] > 0 &&
        prerequisite(n, m) &&
        !s.offers.some((o) => o.base === m.id) &&
        !s.projects.some((p) => p.kind === 'design' && p.base === m.id),
    );
    const m = candidates[0];
    if (m) {
      const alternative =
        m.sector === 'aircraft' &&
        (n.tech.mixed_airframe ?? 0) > 0 &&
        (m.recipe.aluminum ?? 0) > 0 &&
        i.scarcity.aluminum > 0.3
          ? 'mixed_airframe'
          : 'none';
      commissionDesign(
        w,
        n.tag,
        m.id,
        { ...DEFAULT_DESIGN, reliability: 0.25, substitution: alternative },
        false,
      );
    }
  }
  if (n.ai)
    for (const offer of s.offers)
      if (offer.status === 'pending') adoptResearchOffer(w, n.tag, offer.model.id, true);
}
function pay(n: Nation, amount: number, label: string): boolean {
  if (!finite(amount) || n.resources.money - (industry(n).reserve.money ?? 0) < amount)
    return false;
  if (amount === 0) return true;
  const work = allocateWork(n, null, 1, { money: amount }, label);
  if (work >= 1 - 1e-9) return true;
  if (work > 0) addResource(n, 'money', work * amount, label + ':refund');
  return false;
}
export function adoptResearchOffer(w: World, tag: string, id: string, accept: boolean): boolean {
  const n = w.nations[tag];
  if (!n || typeof accept !== 'boolean') return false;
  const offer = researchState(n).offers.find((o) => o.model.id === id && o.status === 'pending');
  if (!offer) return false;
  if (!accept) {
    offer.status = 'declined';
    return true;
  }
  if (
    owns(industry(n).models, id) ||
    !prerequisite(n, offer.model) ||
    !pay(n, offer.fee, 'research:adoption')
  )
    return false;
  industry(n).models[id] = structuredClone(offer.model);
  offer.status = 'adopted';
  return true;
}
function partner(w: World, buyer: string, seller: string): boolean {
  const a = w.nations[buyer],
    b = w.nations[seller];
  if (!a || !b || buyer === seller || atWar(w, buyer, seller)) return false;
  if (a.laws['embargo:' + seller] === 'true' || b.laws['embargo:' + buyer] === 'true') return false;
  if ([a, b].some((n) => ['closed', 'embargo', 'autarky'].includes(n.laws.trade))) return false;
  const relations = Math.min(a.relations[seller] ?? 0, b.relations[buyer] ?? 0);
  const allied = !!a.faction && !['none', 'neutral'].includes(a.faction) && a.faction === b.faction;
  return (
    relations >= -25 &&
    (allied ||
      relations >= 25 ||
      ![a, b].some((n) => ['restricted', 'limited'].includes(n.laws.trade)))
  );
}
export function licenseResearchModel(
  w: World,
  buyer: string,
  seller: string,
  modelId: string,
): boolean {
  if (!partner(w, buyer, seller)) return false;
  const n = w.nations[buyer],
    other = w.nations[seller],
    source = industry(other).models[modelId];
  if (!source || !prerequisite(n, source) || industry(n).effective[source.sector] <= 0)
    return false;
  const id = buyer + '-license-' + seller + '-' + modelId,
    s = researchState(n);
  if (owns(s.licenses, id) || owns(industry(n).models, id)) return false;
  const price = Math.max(10, source.work * 5);
  if (!pay(n, price, 'research:license')) return false;
  addResource(other, 'money', price, 'research:license-income');
  industry(n).models[id] = {
    ...structuredClone(source),
    id,
    provenance: 'License from ' + seller + ': ' + modelId,
  };
  s.licenses[id] = { seller, source: modelId, price };
  return true;
}
export function procureResearchEquipment(
  w: World,
  buyer: string,
  seller: string,
  modelId: string,
  count: number,
): boolean {
  if (!partner(w, buyer, seller) || !Number.isSafeInteger(count) || count <= 0) return false;
  const n = w.nations[buyer],
    other = w.nations[seller],
    src = industry(other),
    dst = industry(n);
  const licensedId = Object.entries(researchState(n).licenses).find(
    ([, l]) => l.seller === seller && l.source === modelId,
  )?.[0];
  const localId = owns(dst.models, modelId) ? modelId : licensedId;
  const model = src.models[modelId],
    own = localId ? dst.models[localId] : undefined;
  // Procurement is inventory transfer, not an implicit manufacturing license.
  if (
    !model ||
    !own ||
    !localId ||
    JSON.stringify(own.recipe) !== JSON.stringify(model.recipe) ||
    JSON.stringify(own.stats) !== JSON.stringify(model.stats) ||
    (src.inventory[modelId] ?? 0) < count
  )
    return false;
  const price = count * Math.max(1, model.work);
  if (
    n.resources.money - (dst.reserve.money ?? 0) < price ||
    !reserveEquipmentShipment(w, seller, buyer, count * model.work * 0.05)
  )
    return false;
  if (!pay(n, price, 'research:procurement')) return false;
  addResource(other, 'money', price, 'research:procurement-income');
  src.inventory[modelId] -= count;
  dst.inventory[localId] = (dst.inventory[localId] ?? 0) + count;
  return true;
}
export function validateResearch(n: Nation): boolean {
  const s = n.researchSystem;
  if (s === undefined) return true;
  try {
    if (
      !s ||
      !Number.isSafeInteger(s.nextId) ||
      s.nextId < 1 ||
      !finite(s.publicFunding, 1) ||
      !finite(s.industrialFunding, 1) ||
      typeof s.publicAutomation !== 'boolean' ||
      !finite(s.capacity, 24) ||
      !finite(s.spent) ||
      !Number.isSafeInteger(s.lastDay) ||
      s.lastDay < -1 ||
      !DISCIPLINES.every((d) => finite(s.knowledge[d], 20) && finite(s.disciplineWeights[d], 10)) ||
      !Array.isArray(s.organizations) ||
      s.organizations.length !== SECTORS.length ||
      new Set(s.organizations.map((o) => o.id)).size !== SECTORS.length ||
      !s.organizations.every(
        (o) =>
          SECTORS.includes(o.id) &&
          o.sector === o.id &&
          typeof o.name === 'string' &&
          ['private', 'state'].includes(o.ownership) &&
          finite(o.practical, 20) &&
          (o.experience === undefined ||
            EXPERIENCE_KINDS.every((k) => finite(o.experience?.[k], 20))) &&
          finite(o.funding, 1),
      ) ||
      !Array.isArray(s.projects) ||
      s.projects.length > 100 ||
      !Array.isArray(s.offers) ||
      s.offers.length > 100 ||
      !s.licenses ||
      typeof s.licenses !== 'object' ||
      Array.isArray(s.licenses)
    )
      return false;
    if (
      s.publicInstitutes !== undefined &&
      (!Array.isArray(s.publicInstitutes) ||
        s.publicInstitutes.length !== 3 ||
        new Set(s.publicInstitutes.map((i) => i.id)).size !== 3 ||
        !s.publicInstitutes.every(
          (i) =>
            typeof i.id === 'string' &&
            typeof i.name === 'string' &&
            ['university', 'scientific_institute', 'military_academy'].includes(i.kind) &&
            Array.isArray(i.disciplines) &&
            i.disciplines.length > 0 &&
            i.disciplines.every((d) => DISCIPLINES.includes(d)) &&
            finite(i.funding, 1),
        ) ||
        !DISCIPLINES.every((d) => s.publicInstitutes.some((i) => i.disciplines.includes(d))))
    )
      return false;
    for (const baseline of [s.recoveredBaseline, s.fieldBaseline])
      if (
        baseline !== undefined &&
        (!baseline ||
          Array.isArray(baseline) ||
          typeof baseline !== 'object' ||
          !Object.values(baseline).every((x) => finite(x)))
      )
        return false;
    if (
      s.activity !== undefined &&
      (!s.activity ||
        Array.isArray(s.activity) ||
        typeof s.activity !== 'object' ||
        !Object.entries(s.activity).every(
          ([id, a]) =>
            /^\d+$/.test(id) &&
            Number.isSafeInteger(a.province) &&
            finite(a.progress) &&
            (a.mission === undefined
              ? a.remaining === undefined
              : typeof a.mission === 'string' && finite(a.remaining)),
        ))
    )
      return false;
    if (
      s.programs !== undefined &&
      (!Array.isArray(s.programs) ||
        s.programs.length > 100 ||
        new Set(s.programs.map((p) => p.projectId)).size !== s.programs.length ||
        !s.programs.every(
          (p) =>
            Number.isSafeInteger(p.projectId) &&
            p.projectId > 0 &&
            p.projectId < s.nextId &&
            !!tech(p.technology) &&
            !!s.publicInstitutes &&
            validParticipants(s, discipline(p.technology), p.participants) &&
            ['active', 'completed', 'cancelled'].includes(p.status) &&
            (p.status === 'active'
              ? s.projects.some(
                  (x) =>
                    x.id === p.projectId &&
                    x.kind === 'technology' &&
                    x.technology === p.technology,
                )
              : !s.projects.some((x) => x.id === p.projectId)),
        ))
    )
      return false;
    const modelValid = (m: EquipmentModel) =>
      !!m &&
      typeof m.id === 'string' &&
      !!m.id &&
      typeof m.name === 'string' &&
      typeof m.family === 'string' &&
      typeof m.provenance === 'string' &&
      SECTORS.includes(m.sector) &&
      finite(m.work) &&
      m.work > 0 &&
      ['attack', 'defense', 'speed', 'reliability', 'range'].every((k) => owns(m.stats, k)) &&
      Object.values(m.stats).every((x) => finite(x)) &&
      Object.entries(m.recipe).every(
        ([k, x]) => [...MATERIALS, 'energy', 'money', 'fuel', 'supplies'].includes(k) && finite(x),
      ) &&
      Object.entries(m.requires ?? {}).every(([k, x]) => !!tech(k) && finite(x, 100));
    const ids = new Set<number>(),
      techIds = new Set<string>();
    for (const p of s.projects) {
      if (
        !Number.isSafeInteger(p.id) ||
        p.id < 1 ||
        p.id >= s.nextId ||
        ids.has(p.id) ||
        !['public', 'industrial'].includes(p.channel) ||
        !PHASES.includes(p.phase) ||
        (p.organization !== null && !SECTORS.includes(p.organization)) ||
        (p.channel === 'public' && p.organization !== null) ||
        (p.publicInstitute !== undefined &&
          (p.channel !== 'public' ||
            !s.publicInstitutes?.some(
              (i) => i.id === p.publicInstitute && i.disciplines.includes(domain(p)),
            ))) ||
        !finite(p.priority, 10) ||
        !finite(p.funding, 1) ||
        typeof p.paused !== 'boolean' ||
        !finite(p.lastWork, 24) ||
        typeof p.bottleneck !== 'string'
      )
        return false;
      ids.add(p.id);
      if (p.kind === 'technology') {
        if (
          !tech(p.technology) ||
          techIds.has(p.technology) ||
          !Number.isInteger(p.target) ||
          p.target !== (n.tech[p.technology] ?? 0) + 1 ||
          p.target > 100
        )
          return false;
        techIds.add(p.technology);
      } else if (p.kind === 'science') {
        if (!DISCIPLINES.includes(p.discipline) || !finite(p.target, 20) || p.channel !== 'public')
          return false;
      } else if (p.kind === 'design') {
        if (
          !owns(n.industry?.models ?? {}, p.base) ||
          !modelValid(p.model) ||
          !finite(p.difficulty, 4) ||
          p.difficulty < 1 ||
          typeof p.commissioned !== 'boolean' ||
          p.organization !== p.model.sector
        )
          return false;
      } else return false;
      if (
        PHASES.indexOf(p.phase) > PHASES.indexOf(finalPhase(p)) ||
        !finite(p.progress, phaseRequirements(p).work)
      )
        return false;
    }
    const offered = new Set<string>();
    for (const o of s.offers) {
      if (
        !modelValid(o.model) ||
        offered.has(o.model.id) ||
        !owns(n.industry?.models ?? {}, o.base) ||
        o.organization !== o.model.sector ||
        !['pending', 'adopted', 'declined'].includes(o.status) ||
        !finite(o.fee) ||
        (o.status === 'adopted' && !owns(n.industry?.models ?? {}, o.model.id))
      )
        return false;
      offered.add(o.model.id);
    }
    return Object.entries(s.licenses).every(
      ([id, l]) =>
        owns(n.industry?.models ?? {}, id) &&
        typeof l.seller === 'string' &&
        l.seller !== n.tag &&
        typeof l.source === 'string' &&
        finite(l.price),
    );
  } catch {
    return false;
  }
}
