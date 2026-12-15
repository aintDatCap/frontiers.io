/** Normalized material/work units. metal = ferrous metals; rares = strategic alloys. */
export const MATERIALS = ['coal', 'oil', 'metal', 'aluminum', 'copper', 'rubber', 'rares'] as const;
export type Material = (typeof MATERIALS)[number];
export const SECTORS = ['civilian', 'armament', 'vehicle', 'aircraft', 'shipbuilding'] as const;
export type Sector = (typeof SECTORS)[number];
export type Sectors = Record<Sector, number>;
export type Materials = Record<Material, number>;
export const STOCKS = [...MATERIALS, 'fuel', 'supplies'] as const;
export type Stock = (typeof STOCKS)[number];
export type Input = Stock | 'energy' | 'money';
export const RESERVE_POLICIES = ['minimal', 'standard', 'strategic', 'wartime'] as const;
export type ReservePolicy = (typeof RESERVE_POLICIES)[number];
export const INDUSTRIAL_MANAGEMENT = ['manual', 'assisted', 'automatic'] as const;
export type IndustrialManagement = (typeof INDUSTRIAL_MANAGEMENT)[number];
export type Recipe = Partial<Record<Input, number>>;
export interface Deposit {
    potential: number;
    developed: number;
    quality: number;
}
export interface IndustrySite {
    installed: Sectors;
    deposits: Record<Material, Deposit>;
    hydroPotential: number;
    hydro: number;
    power: number;
    refinery: number;
    syntheticFuel: number;
    syntheticRubber: number;
    storage: number;
    damage: number;
}
export interface ResourceFlow {
    opening: number;
    extraction: number;
    imports: number;
    exports: number;
    produced: number;
    used: number;
    demand: number;
    overflow: number;
    closing: number;
    byUse: Record<string, number>;
}
export type Flows = Record<Input, ResourceFlow>;
export interface EquipmentModel {
    id: string;
    name: string;
    family: string;
    sector: Sector;
    work: number;
    recipe: Recipe;
    stats: { attack: number; defense: number; speed: number; reliability: number; range: number };
    requires?: Record<string, number>;
    provenance: string;
}
export interface ProductionLine {
    id: number;
    model: string;
    /** Exclusive integer commitments to provincial cohorts. */
    assignments: Record<number, number>;
    efficiency: number;
    experience: number;
    retool: number;
    carry: number;
    produced: number;
    paused: boolean;
    locked: boolean;
    output: number;
    bottleneck: string;
}
export interface IndustryProject {
    id: number;
    province: number;
    kind:
        | 'expand'
        | 'retool'
        | 'extract'
        | 'hydro'
        | 'power'
        | 'refinery'
        | 'syntheticFuel'
        | 'syntheticRubber'
        | 'storage'
        | 'repair';
    sector?: Sector;
    from?: Sector;
    material?: Material;
    amount: number;
    progress: number;
    work: number;
}
export interface EquipmentWorkOrder {
    id: number;
    kind: 'recycle' | 'refit';
    model: string;
    amount: number;
    unit?: number;
    progress: number;
}
export interface TradePolicy {
    management: IndustrialManagement;
    dailyBudget: number;
    minReliability: number;
}
export interface IndustryState {
    installed: Sectors;
    docks: Record<number, { effective: number; used: number; committed: number; lineUsed: number }>;
    freeWork: Sectors;
    siteWork: Record<number, Sectors>;
    lineWork: Record<number, { effective: number; used: number; docks: Record<number, number> }>;
    civilianCommitted: number;
    civilianWork: number;
    lastDay: number;
    effective: Sectors;
    used: Sectors;
    flows: Flows;
    storage: number;
    reservePolicy: ReservePolicy;
    grossDemand: Record<Stock, number>;
    scarcity: Materials;
    workforce: number;
    skilled: number;
    civilianDemand: number;
    civilianFulfilled: number;
    lines: ProductionLine[];
    models: Record<string, EquipmentModel>;
    inventory: Record<string, number>;
    damaged: Record<string, number>;
    losses: Record<string, number>;
    recovered: Record<string, number>;
    projects: IndustryProject[];
    maintenance: EquipmentWorkOrder[];
    /** Bounded per-family fair allocation offsets, not inventory. */
    gearAllocation?: Record<string, Record<string, number>>;
    nextId: number;
    management: IndustrialManagement;
    tradePolicy: TradePolicy;
}
