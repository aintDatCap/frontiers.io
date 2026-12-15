import type { Unit } from '../types';
import type { EquipmentModel } from '../economy/industry-types';
export const catalog = {
    infantry: 'land',
    militia: 'land',
    garrison: 'land',
    mountain: 'land',
    paratrooper: 'land',
    marine: 'land',
    engineer: 'land',
    cavalry: 'land',
    motorized: 'land',
    mechanized: 'land',
    light_armor: 'land',
    medium_armor: 'land',
    heavy_armor: 'land',
    artillery: 'land',
    anti_tank: 'land',
    anti_air: 'land',
    rocket_artillery: 'land',
    tank_destroyer: 'land',
    fighter: 'air',
    cas: 'air',
    tactical_bomber: 'air',
    strategic_bomber: 'air',
    naval_bomber: 'air',
    transport_plane: 'air',
    destroyer: 'naval',
    light_cruiser: 'naval',
    heavy_cruiser: 'naval',
    battleship: 'naval',
    carrier: 'naval',
    submarine: 'naval',
    transport_ship: 'naval',
    hq: 'hq',
} as const;
export type Archetype = keyof typeof catalog;
export type ModelLod = 1 | 2;
export const palettes = {
    generic: 0xffffff,
    GER: 0xbfc6bf,
    SOV: 0xc2cb9e,
    USA: 0xd9d3a7,
    ENG: 0xc3bb99,
    FRA: 0xb5c6b7,
    ITA: 0xe1d1b3,
    JAP: 0xdac6a0,
} as const;
export type Palette = keyof typeof palettes;
export const tankPresets = ['generic', 'german', 'soviet', 'american'] as const;
export type TankPreset = (typeof tankPresets)[number];
export const limits = {
    operative: 8,
    tactical: 20,
    hysteresis: 0.25,
    stacks: 64,
    triangles: 100000,
    batches: 40,
} as const;
export function unitLod(zoom: number, previous: 0 | ModelLod = 0): 0 | ModelLod {
    if (zoom < limits.operative) return 0;
    if (zoom >= limits.tactical || (previous === 2 && zoom >= limits.tactical - limits.hysteresis))
        return 2;
    return 1;
}
const aliases: Record<string, Archetype> = {
    armor: 'medium_armor',
    bomber: 'tactical_bomber',
    cruiser: 'light_cruiser',
};
const priority: Archetype[] = [
    'heavy_armor',
    'medium_armor',
    'light_armor',
    'tank_destroyer',
    'mechanized',
    'motorized',
    'cavalry',
    'infantry',
    'mountain',
    'marine',
    'paratrooper',
    'garrison',
    'militia',
    'engineer',
    'rocket_artillery',
    'artillery',
    'anti_tank',
    'anti_air',
];
export function archetypeFor(
    unit: Pick<Unit, 'kind' | 'brigades' | 'equipment'>,
    equippedModels?: Readonly<Record<string, EquipmentModel>>,
): Archetype {
    // Only explicit equipped heavy-cruiser families override the generic cruiser brigade.
    // Generic 1936 and alloy-saving models retain the brigade silhouette and national preset.
    if (
        unit.kind === 'naval' &&
        unit.brigades.includes('cruiser') &&
        Object.entries(unit.equipment ?? {}).some(
            ([id, count]) =>
                count > 0 &&
                (equippedModels?.[id]?.family === 'heavy_cruiser' || id === 'heavy_cruiser_1936'),
        )
    )
        return 'heavy_cruiser';
    const found = unit.brigades
        .map((id) =>
            id === 'transport'
                ? unit.kind === 'air'
                    ? 'transport_plane'
                    : unit.kind === 'naval'
                      ? 'transport_ship'
                      : undefined
                : (aliases[id] ?? (Object.hasOwn(catalog, id) ? (id as Archetype) : undefined)),
        )
        .filter((id): id is Archetype => !!id && catalog[id] === unit.kind);
    return (
        (unit.kind === 'land' ? priority.find((id) => found.includes(id)) : found[0]) ??
        ({ land: 'infantry', air: 'fighter', naval: 'destroyer', hq: 'hq' } as const)[unit.kind]
    );
}
export function paletteFor(tag: string): Palette {
    return Object.hasOwn(palettes, tag) ? (tag as Palette) : 'generic';
}
export function presetFor(tag: string): TankPreset {
    return (
        ({ GER: 'german', SOV: 'soviet', USA: 'american' } as const)[
            tag as 'GER' | 'SOV' | 'USA'
        ] ?? 'generic'
    );
}
export function modelKey(id: Archetype, lod: ModelLod, preset: TankPreset = 'generic') {
    return id + (id === 'medium_armor' && preset !== 'generic' ? '-' + preset : '') + '-lod' + lod;
}
export function representative(list: readonly Unit[], selected: number, player: string) {
    return [...list]
        .filter((u) => u.strength > 0)
        .sort(
            (a, b) =>
                Number(b.id === selected) - Number(a.id === selected) ||
                Number(b.tag === player) - Number(a.tag === player) ||
                { land: 0, naval: 1, air: 2, hq: 3 }[a.kind] -
                    { land: 0, naval: 1, air: 2, hq: 3 }[b.kind] ||
                a.id - b.id,
        )[0];
}

export function visibleFormation(
    u: Pick<Unit, 'strength' | 'tag' | 'province'>,
    player: string,
    visible?: ReadonlySet<number>,
) {
    return u.strength > 0 && (!visible || visible.has(u.province) || u.tag === player);
}
