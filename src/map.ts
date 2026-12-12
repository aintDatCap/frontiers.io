import { Application, Container, Graphics, Sprite, Texture, Text } from 'pixi.js';
import type { World, Province, Unit } from './types';
import type { MapRaster } from './game';
import { ensureStrategy } from './strategy';
import { ensurePlans, visibleProvinceIds } from './plans';
import { battleDetails } from './military';

export type MapMode =
  | 'political'
  | 'terrain'
  | 'supply'
  | 'industry'
  | 'diplomacy'
  | 'infrastructure'
  | 'victory'
  | 'weather';
const W = 1440,
  H = 600;
const terrain: Record<string, number> = {
  sea: 0x274556,
  plains: 0x87916c,
  forest: 0x4b6a51,
  mountain: 0x918b7c,
  urban: 0xb6aaa0,
  desert: 0xc2ac76,
  jungle: 0x326b53,
  marsh: 0x65746a,
};
const shade = (n: number, v: number) =>
  (Math.round(((n >>> 16) & 255) * v) << 16) |
  (Math.round(((n >>> 8) & 255) * v) << 8) |
  Math.round((n & 255) * v);
export class WarMap {
  app = new Application();
  scene = new Container();
  overlay = new Graphics();
  labels = new Container();
  unitsLayer = new Graphics();
  base!: Sprite;
  texture!: Texture;
  canvas = document.createElement('canvas');
  ctx!: CanvasRenderingContext2D;
  zoom = 1;
  ox = 0;
  oy = 0;
  mode: MapMode = 'political';
  world: World;
  selected = -1;
  unit = -1;
  fog = true;
  onSelect: (p: Province, u?: Unit) => void = () => {};
  onOrder: (p: Province) => void = () => {};
  onHover: (p?: Province) => void = () => {};
  private drag: { x: number; y: number; ox: number; oy: number; moved: boolean } | null = null;
  private ps: Map<number, Province>;
  private raster: MapRaster;
  private pixels!: Int32Array;
  private image!: ImageData;
  constructor(w: World, raster?: MapRaster) {
    this.world = w;
    this.ps = new Map(w.provinces.map((p) => [p.id, p]));
    this.raster = raster ?? { width: 180, height: 75, ids: w.provinces.map((p) => p.id) };
  }
  async init(host: HTMLElement) {
    await this.app.init({
      resizeTo: host,
      background: 0x172b3a,
      antialias: true,
      resolution: Math.min(devicePixelRatio, 2),
      autoDensity: true,
      preference: 'webgl',
    });
    host.appendChild(this.app.canvas);
    this.canvas.width = Math.min(2880, Math.max(1440, this.raster.width));
    this.canvas.height = Math.round((this.canvas.width * H) / W);
    this.ctx = this.canvas.getContext('2d')!;
    this.image = this.ctx.createImageData(this.canvas.width, this.canvas.height);
    this.pixels = new Int32Array(this.canvas.width * this.canvas.height);
    for (let y = 0; y < this.canvas.height; y++) {
      const sy = Math.min(
        this.raster.height - 1,
        Math.floor((y / this.canvas.height) * this.raster.height),
      );
      for (let x = 0; x < this.canvas.width; x++) {
        const sx = Math.min(
          this.raster.width - 1,
          Math.floor((x / this.canvas.width) * this.raster.width),
        );
        this.pixels[y * this.canvas.width + x] = this.raster.ids[sy * this.raster.width + sx] ?? -1;
      }
    }
    this.texture = Texture.from(this.canvas);
    this.base = new Sprite(this.texture);
    this.base.width = W;
    this.base.height = H;
    this.scene.addChild(this.base, this.labels, this.overlay, this.unitsLayer);
    this.app.stage.addChild(this.scene);
    this.redraw();
    this.focus(this.world.nations[this.world.player].capital, 3.8);
    const el = this.app.canvas;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.button === 0) {
        el.setPointerCapture(e.pointerId);
        this.drag = { x: e.offsetX, y: e.offsetY, ox: this.ox, oy: this.oy, moved: false };
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (this.drag) {
        const d = this.drag,
          dx = e.offsetX - d.x,
          dy = e.offsetY - d.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
        if (d.moved) {
          this.ox = d.ox + dx;
          this.oy = d.oy + dy;
          this.transform();
        }
      }
      this.onHover(this.pick(e.offsetX, e.offsetY));
    });
    el.addEventListener('pointerleave', () => this.onHover());
    el.addEventListener('pointercancel', () => (this.drag = null));
    el.addEventListener('pointerup', (e) => {
      const p = this.pick(e.offsetX, e.offsetY);
      if (e.button === 2 && p) {
        this.onOrder(p);
        return;
      }
      const moved = this.drag?.moved;
      this.drag = null;
      if (!moved && p) {
        const visible = !this.fog || visibleProvinceIds(this.world, this.world.player).has(p.id);
        const stack = this.world.units.filter(
          (u) => u.province === p.id && (visible || u.tag === this.world.player),
        );
        const own =
          stack.find((u) => u.tag === this.world.player && u.kind !== 'hq') ??
          stack.find((u) => u.tag === this.world.player);
        this.onSelect(p, own ?? stack[0]);
      }
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const old = this.zoom;
        this.zoom = Math.min(15, Math.max(0.25, this.zoom * Math.exp(-e.deltaY * 0.0015)));
        this.ox = e.offsetX - ((e.offsetX - this.ox) * this.zoom) / old;
        this.oy = e.offsetY - ((e.offsetY - this.oy) * this.zoom) / old;
        this.transform();
        this.drawOverlay();
      },
      { passive: false },
    );
  }
  xy(p: Province) {
    return [(p.x + 180) * 4, (84 - p.y) * 4] as const;
  }
  pick(x: number, y: number) {
    const col = Math.floor(((x - this.ox) / this.zoom / W) * this.raster.width),
      row = Math.floor(((y - this.oy) / this.zoom / H) * this.raster.height);
    if (col < 0 || col >= this.raster.width || row < 0 || row >= this.raster.height) return;
    return this.ps.get(this.raster.ids[row * this.raster.width + col]);
  }
  focus(id: number, z = this.zoom) {
    const p = this.ps.get(id);
    if (!p) return;
    const [x, y] = this.xy(p);
    this.zoom = z;
    this.ox = this.app.screen.width / 2 - x * z;
    this.oy = this.app.screen.height / 2 - y * z;
    this.transform();
    this.drawOverlay();
  }
  transform() {
    this.scene.position.set(this.ox, this.oy);
    this.scene.scale.set(this.zoom);
  }
  setMode(mode: MapMode) {
    this.mode = mode;
    this.redraw();
  }
  color(p: Province) {
    if (p.terrain === 'sea' && this.mode !== 'weather') return terrain.sea;
    switch (this.mode) {
      case 'terrain':
        return terrain[p.terrain];
      case 'supply':
        return (
          (Math.round(160 * (1 - p.supply / 100)) << 16) |
          (Math.round(75 + (125 * p.supply) / 100) << 8) |
          65
        );
      case 'industry':
        return p.ic ? 0xd9ae5b : 0x555e61;
      case 'infrastructure':
        return 0x20332c + Math.round(p.infrastructure * 1.6) * 0x10100;
      case 'victory':
        return p.vp ? 0xd1ae5c : 0x565e68;
      case 'weather':
        return { clear: 0x7d916e, rain: 0x66879b, snow: 0xd9e1e4, storm: 0x594e83 }[
          ensureStrategy(this.world).weather[p.id] ?? 'clear'
        ];
      case 'diplomacy': {
        const n = this.world.nations[this.world.player],
          other = this.world.nations[p.controller];
        return p.controller === n.tag
          ? 0x65a085
          : this.world.wars.includes([n.tag, p.controller].sort().join(':'))
            ? 0xc15a50
            : n.faction && n.faction === other?.faction
              ? 0x699ec4
              : 0x777e81;
      }
      default:
        return this.world.nations[p.controller]?.color ?? 0x777777;
    }
  }
  redraw() {
    const palette = new Map<number, number>(),
      border = new Map<number, number>(),
      nationBorder = new Map<number, number>(),
      controllers = new Map<number, string>();
    for (const p of this.world.provinces) {
      const base = this.color(p);
      palette.set(p.id, base);
      border.set(p.id, shade(base, 0.87));
      nationBorder.set(p.id, shade(base, 0.6));
      controllers.set(p.id, p.controller);
    }
    const width = this.canvas.width,
      height = this.canvas.height,
      buf = this.image.data,
      ids = this.pixels;
    const maxId = Math.max(...this.ps.keys(), 0),
      useDense = maxId < 1000000;
    const lut = useDense ? new Int32Array(maxId + 1).fill(terrain.sea) : null,
      bLut = useDense ? new Int32Array(maxId + 1).fill(terrain.sea) : null,
      nLut = useDense ? new Int32Array(maxId + 1).fill(terrain.sea) : null;
    const cLut = useDense ? new Int32Array(maxId + 1) : null,
      tags = new Map<string, number>();
    if (lut && bLut && nLut && cLut)
      for (const p of this.world.provinces) {
        if (p.id < 0) continue;
        lut[p.id] = palette.get(p.id)!;
        bLut[p.id] = border.get(p.id)!;
        nLut[p.id] = nationBorder.get(p.id)!;
        if (!tags.has(p.controller)) tags.set(p.controller, tags.size + 1);
        cLut[p.id] = tags.get(p.controller)!;
      }
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x,
          id = ids[i],
          r = x + 1 < width ? ids[i + 1] : id,
          b = y + 1 < height ? ids[i + width] : id;
        let c = terrain.sea;
        if (id >= 0) {
          const edge = r !== id || b !== id,
            national =
              edge &&
              (cLut
                ? cLut[id] !== cLut[r] || cLut[id] !== cLut[b]
                : controllers.get(id) !== controllers.get(r) ||
                  controllers.get(id) !== controllers.get(b));
          c =
            (national ? nLut?.[id] : edge ? bLut?.[id] : lut?.[id]) ??
            (national ? nationBorder : edge ? border : palette).get(id) ??
            terrain.sea;
        }
        const k = i * 4;
        buf[k] = (c >>> 16) & 255;
        buf[k + 1] = (c >>> 8) & 255;
        buf[k + 2] = c & 255;
        buf[k + 3] = 255;
      }
    this.ctx.putImageData(this.image, 0, 0);
    this.texture.source.update();
    this.drawOverlay();
  }
  private label(text: string, x: number, y: number, size: number, color = 0xffeac1) {
    const t = new Text({
      text,
      style: {
        fontFamily: 'system-ui',
        fontSize: size,
        fill: color,
        stroke: { color: 0x18272c, width: 1.6 / Math.sqrt(this.zoom) },
      },
    });
    t.position.set(x, y);
    this.labels.addChild(t);
  }
  drawOverlay() {
    this.overlay.clear();
    this.unitsLayer.clear();
    for (const child of this.labels.removeChildren()) child.destroy();
    const size = 1 / Math.sqrt(this.zoom);
    const viewport = (p: Province) => {
      const [x, y] = this.xy(p);
      return (
        x * this.zoom + this.ox > -40 &&
        x * this.zoom + this.ox < this.app.screen.width + 40 &&
        y * this.zoom + this.oy > -40 &&
        y * this.zoom + this.oy < this.app.screen.height + 40
      );
    };
    if (this.zoom < 2.8) {
      for (const nation of Object.values(this.world.nations)) {
        const p = this.ps.get(nation.capital);
        if (p && p.controller === nation.tag && viewport(p)) {
          const [x, y] = this.xy(p);
          this.label(nation.tag, x - 6 * size, y - 8 * size, 9 * size, 0xeee1c4);
        }
      }
    }
    for (const p of this.world.provinces) {
      if (!p.vp || !viewport(p)) continue;
      const [x, y] = this.xy(p);
      this.overlay.circle(x, y, 1.3 * size).fill(0xffe7ac);
      if (this.zoom > 2.8) this.label(p.name, x + 2, y + 2, 7 * size);
    }
    const visible = this.fog ? visibleProvinceIds(this.world, this.world.player) : null;
    const groups = new Map<number, Unit[]>();
    for (const u of this.world.units) {
      if (u.strength <= 0 || (visible && !visible.has(u.province) && u.tag !== this.world.player))
        continue;
      const p = this.ps.get(u.province);
      if (!p || !viewport(p) || (this.zoom < 0.9 && u.id !== this.unit)) continue;
      const list = groups.get(u.province) ?? [];
      list.push(u);
      groups.set(u.province, list);
    }
    const g = this.unitsLayer;
    for (const [id, list] of groups) {
      const p = this.ps.get(id);
      if (!p) continue;
      const u =
        list.find((u) => u.id === this.unit) ??
        list.find((u) => u.tag === this.world.player && u.kind !== 'hq') ??
        list[0];
      const [x, y0] = this.xy(p),
        y = y0 - 2,
        k = 7 * size;
      const color = this.world.nations[u.tag]?.color ?? 0x999999;
      g.rect(x - k * 0.8, y - k * 0.5, k * 1.6, k)
        .fill(color)
        .stroke({
          color: u.id === this.unit ? 0xffdc86 : 0x1e2c32,
          width: u.id === this.unit ? 1.2 : 0.55,
        });
      if (u.kind === 'land') {
        g.moveTo(x - k * 0.6, y - k * 0.35)
          .lineTo(x + k * 0.6, y + k * 0.35)
          .moveTo(x + k * 0.6, y - k * 0.35)
          .lineTo(x - k * 0.6, y + k * 0.35)
          .stroke({ color: 0x18272c, width: 0.6 });
      } else if (u.kind === 'hq') {
        g.rect(x - k * 0.4, y - k * 0.25, k * 0.8, k * 0.5).stroke({ color: 0x18272c, width: 0.6 });
      } else {
        g.circle(x, y, k * 0.25).stroke({ color: 0x18272c, width: 0.7 });
      }
      if (list.length > 1 && this.zoom > 2)
        this.label(String(list.length), x + k * 0.6, y - k * 0.8, 6 * size, 0xffffff);
    }
    const plans = ensurePlans(this.world);
    if (plans.visible)
      for (const plan of plans.plans)
        if (plan.visible)
          for (const item of plan.items) {
            const col =
              typeof item.color === 'number' ? item.color : parseInt(item.color.slice(1), 16);
            if (item.kind === 'arrow') {
              const a = this.ps.get(item.from),
                b = this.ps.get(item.to);
              if (!a || !b) continue;
              const [x, y] = this.xy(a),
                [X, Y] = this.xy(b);
              const angle = Math.atan2(Y - y, X - x),
                k = 7 * size;
              this.overlay
                .moveTo(x, y)
                .lineTo(X, Y)
                .stroke({ color: col, width: 2 * size });
              this.overlay
                .moveTo(X - k * Math.cos(angle - 0.45), Y - k * Math.sin(angle - 0.45))
                .lineTo(X, Y)
                .lineTo(X - k * Math.cos(angle + 0.45), Y - k * Math.sin(angle + 0.45))
                .stroke({ color: col, width: 2 * size });
            } else {
              const p = this.ps.get(item.province);
              if (!p) continue;
              const [x, y] = this.xy(p);
              this.overlay.circle(x, y, 4 * size).stroke({ color: col, width: 2 * size });
              if (viewport(p)) this.label(item.text, x + 4 * size, y, 8 * size, col);
            }
          }
    const p = this.ps.get(this.selected);
    if (p) {
      const [x, y] = this.xy(p);
      this.overlay.circle(x, y, Math.max(2, 5 * size)).stroke({ color: 0xffd68c, width: 1.2 });
    }
    const u = this.world.units.find((u) => u.id === this.unit);
    if (u) {
      const p = this.ps.get(u.province);
      if (p) {
        const [x, y] = this.xy(p);
        this.overlay.moveTo(x, y);
        let prev = p;
        for (const id of u.order) {
          const q = this.ps.get(id);
          if (q && Math.abs(q.x - prev.x) < 180) {
            const [a, b] = this.xy(q);
            this.overlay.lineTo(a, b);
            prev = q;
          }
        }
        this.overlay.stroke({ color: 0xf6d783, width: 0.9 });
      }
    }
  }
}
