import type { ModelDiagnostics } from './unit-model-layer';
import type { MapLod } from './map-lod';

interface Sample {
    zoom: number;
    lod: MapLod;
    moving: boolean;
    frameMs: number;
    cpuMs: number;
    triangles: number;
    drawCalls: number;
    resolution: number;
    borderBuilds: number;
    provincePaths: number;
    pixiRenders: number;
    models?: ModelDiagnostics;
}

/** F3 panel: frame intervals during motion, actual Three.js submission counters.
 * CPU duration is not GPU execution time. Idle rendering is intentionally stopped. */
export class MapDiagnostics {
    private readonly element = document.createElement('pre');
    private samples: number[] = [];
    private lastUpdate = 0;
    private last?: Sample;
    constructor(host: HTMLElement) {
        this.element.className = 'map-diagnostics';
        this.element.hidden = true;
        this.element.setAttribute('aria-label', 'Map rendering diagnostics');
        Object.assign(this.element.style, {
            position: 'absolute',
            top: '48px',
            right: '10px',
            zIndex: '5',
            padding: '12px',
            margin: '0',
            background: 'rgba(15,27,34,.94)',
            color: '#dbe9df',
            border: '1px solid #53676b',
            borderRadius: '4px',
            font: '12px/1.5 monospace',
            pointerEvents: 'none',
            whiteSpace: 'pre',
        });
        host.appendChild(this.element);
    }
    toggle() {
        this.element.hidden = !this.element.hidden;
        this.samples = [];
        this.lastUpdate = 0;
        if (this.last) this.update(this.last);
    }
    update(sample: Sample) {
        this.last = sample;
        if (this.element.hidden) return;
        if (sample.moving) {
            this.samples.push(sample.frameMs);
            if (this.samples.length > 60) this.samples.shift();
        }
        const now = performance.now();
        if (sample.moving && now - this.lastUpdate < 200) return;
        this.lastUpdate = now;
        const average = this.samples.length
            ? this.samples.reduce((a, b) => a + b, 0) / this.samples.length
            : 0;
        this.element.textContent = [
            'MAP RENDERING  [F3]',
            'Zoom      ' + sample.zoom.toFixed(2) + '×  ' + sample.lod.toUpperCase(),
            sample.moving && average > 0
                ? 'Motion    ' +
                  (1000 / average).toFixed(1) +
                  ' FPS / ' +
                  average.toFixed(1) +
                  ' ms'
                : 'Motion    idle (on demand)',
            'CPU/frame ' + sample.cpuMs.toFixed(2) + ' ms (submission)',
            'Triangles ' + sample.triangles.toLocaleString('en-US'),
            'Draw calls ' + sample.drawCalls + ' (Three total)',
            'Terrain DPR ' + sample.resolution.toFixed(2),
            'Province paths ' + sample.provincePaths,
            'Border rebuilds ' + sample.borderBuilds,
            'Pixi renders ' + sample.pixiRenders,
            ...(sample.models
                ? [
                      'Models LOD ' +
                          sample.models.lod +
                          ' · stacks ' +
                          sample.models.stacks +
                          ' / drawn ' +
                          sample.models.submitted,
                      'Model instances ' +
                          sample.models.instances +
                          ' · batches ' +
                          sample.models.drawCalls,
                      'Model tris (budget) ' + sample.models.triangles.toLocaleString('en-US'),
                      'Cache ' +
                          sample.models.cached +
                          '/' +
                          sample.models.cacheLoads +
                          ' · errors ' +
                          sample.models.errors,
                      'Fallbacks ' +
                          sample.models.fallbacks +
                          ' · overflow ' +
                          sample.models.overflow,
                  ]
                : []),
        ].join('\n');
    }
    destroy() {
        this.element.remove();
    }
}
