import type { Sculpt } from './shapes';
import type { Archetype, TankPreset } from './registry';
import { figure } from './figures';
import { tank, truck, gun } from './vehicles';
import { horse } from './cavalry';
export function land(s: Sculpt, id: Archetype, preset: TankPreset) {
    if (['light_armor', 'medium_armor', 'heavy_armor', 'tank_destroyer'].includes(id))
        tank(s, id, preset);
    else if (['motorized', 'mechanized', 'hq'].includes(id)) truck(s, id);
    else if (['artillery', 'anti_tank', 'anti_air', 'rocket_artillery'].includes(id)) gun(s, id);
    else if (id === 'cavalry') horse(s);
    else {
        const count = id === 'infantry' ? 2 : 1;
        for (let i = 0; i < count; i++) figure(s, id, (i - (count - 1) / 2) * 0.58, i * 0.18, i);
    }
}
