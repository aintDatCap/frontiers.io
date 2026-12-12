import type { IndustrySite, IndustryState, Material } from './industry-types';
import type { ManpowerState } from './manpower';
export type Resource = Material | 'energy' | 'fuel' | 'supplies' | 'money' | 'manpower';
export type Terrain =
  'plains' | 'forest' | 'mountain' | 'urban' | 'desert' | 'jungle' | 'marsh' | 'sea';
export interface Province {
  id: number;
  name: string;
  owner: string;
  controller: string;
  terrain: Terrain;
  x: number;
  y: number;
  neighbors: number[];
  ic: number;
  vp: number;
  infrastructure: number;
  port: number;
  airbase: number;
  fort: number;
  resources: Partial<Record<Resource, number>>;
  supply: number;
  population?: number; // 1936 baseline
  coreTag?: string;
  industry?: IndustrySite;
}
export interface ProductionJob {
  id: number;
  item: string;
  progress: number;
  cost: number;
  days: number;
  province: number;
  reservedPersonnel?: number;
  hullProvince?: number;
  hullProgress?: Record<string, number>; // paid incomplete hull work at this job’s dock
  hullModels?: Record<string, string>;
  equipment?: Record<string, number>;
  reserve?: boolean;
}
export interface ResearchJob {
  id: string;
  progress: number;
}
export interface Nation {
  tag: string;
  name: string;
  color: number;
  capital: number;
  faction: string;
  resources: Record<Resource, number>;
  ic: number;
  leadership: number;
  unity: number;
  dissent: number;
  neutrality: number;
  officers: number;
  tech: Record<string, number>;
  research: ResearchJob[];
  production: ProductionJob[];
  laws: Record<string, string>;
  relations: Record<string, number>;
  spies: Record<string, number>;
  budget: {
    consumer: number;
    supply: number;
    production: number;
    reinforcement: number;
    upgrade: number;
  };
  leadershipBudget: { research: number; officers: number; diplomacy: number; espionage: number };
  ai: boolean;
  manpower?: ManpowerState;
  industry?: IndustryState;
}
export interface Unit {
  id: number;
  name: string;
  tag: string;
  province: number;
  kind: 'land' | 'air' | 'naval' | 'hq';
  brigades: string[];
  strength: number;
  reserve?: boolean;
  reinforcementPriority?: number;
  organization: number;
  supply: number;
  fuel: number;
  order: number[];
  progress: number;
  parent: number | null;
  experience: number;
  equipment?: Record<string, number>;
}
export interface World {
  hour: number;
  seed: number;
  player: string;
  provinces: Province[];
  nations: Record<string, Nation>;
  units: Unit[];
  wars: string[];
  log: string[];
  nextUnitId: number;
  scenario: string;
  mapSource?: string;
}
export const warKey = (a: string, b: string) => [a, b].sort().join(':');
export const atWar = (w: World, a: string, b: string) => w.wars.includes(warKey(a, b));
export const dateOf = (w: World) => new Date(Date.UTC(1936, 0, 1) + w.hour * 3600000);
export const note = (w: World, message: string) => {
  w.log.push(dateOf(w).toISOString().slice(0, 10) + ' · ' + message);
  w.log = w.log.slice(-250);
};
export const rng = (w: World) => {
  w.seed = (Math.imul(w.seed, 1664525) + 1013904223) >>> 0;
  return w.seed / 4294967296;
};

export const leadershipShare = (n: Nation, key: keyof Nation['leadershipBudget']) => {
  const total = Object.values(n.leadershipBudget).reduce((a, b) => a + Math.max(0, b), 0);
  return total > 0 ? Math.max(0, n.leadershipBudget[key]) / total : 0;
};
