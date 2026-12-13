/** Shared thresholds for camera, terrain, borders and diagnostics. */
export type MapLod = 'strategic' | 'operational' | 'tactical';
export const STRATEGIC_MAX = 4;
export const TACTICAL_MIN = 12;
export const PROVINCE_START = 8;
export const PROVINCE_FULL = 14;

export function smoothstep(low: number, high: number, value: number): number {
    const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
}

export function mapLod(zoom: number): MapLod {
    return zoom < STRATEGIC_MAX ? 'strategic' : zoom < TACTICAL_MIN ? 'operational' : 'tactical';
}

export function provinceOpacity(zoom: number): number {
    return smoothstep(PROVINCE_START, PROVINCE_FULL, zoom);
}

export function terrainResolution(zoom: number, moving: boolean, dpr: number): number {
    const native = Math.max(1, Math.min(2, dpr || 1));
    if (!moving) return native;
    return Math.min(
        native,
        mapLod(zoom) === 'strategic' ? 0.75 : mapLod(zoom) === 'operational' ? 0.85 : 1.0,
    );
}
