import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { EQUIPMENT_CATALOG, BRIGADE_EQUIPMENT } from '../src/economy/equipment';
import { BUILD_ITEMS } from '../src/economy/economy';
import { MATERIALS, SECTORS } from '../src/economy/industry-types';
import { RESEARCH_DOMAINS } from '../src/economy/research-system';
import { resourceIcon, equipmentIcon, industryIcon, researchIcon, navIcon } from '../src/ui-assets';
import manifest from '../src/ui-art-manifest.json';

test('all runtime catalog illustrations are original 2D assets with no missing families', () => {
    const expected = [
        ...[...MATERIALS, 'energy', 'fuel', 'supplies', 'money', 'manpower'].map(resourceIcon),
        ...Object.values(EQUIPMENT_CATALOG).map((m) => equipmentIcon(m.family)),
        ...Object.keys(BRIGADE_EQUIPMENT).map(equipmentIcon),
        ...BUILD_ITEMS.map((b) => equipmentIcon(b.id)),
        ...SECTORS.map(industryIcon),
        ...RESEARCH_DOMAINS.map(researchIcon),
        ...['map', 'economy', 'production', 'research', 'government', 'diplomacy', 'military'].map(
            navIcon,
        ),
    ];
    for (const html of expected) {
        assert.match(html, /data-art=/, html);
        const src = html.match(/src="([^"]+)"/)?.[1];
        assert.ok(
            manifest.some((a) => a.path === src),
            src,
        );
    }
    const ids = new Set<string>();
    for (const a of manifest) {
        assert.ok(!ids.has(a.path));
        ids.add(a.path);
        assert.match(a.path, /\.svg$/);
        assert.match(a.origin, /2D vector artwork/);
        const source = readFileSync('public' + a.path, 'utf8');
        assert.match(source, /<svg /);
        assert.doesNotMatch(
            source,
            /<image|<script|https?:\/\/(?!www\.w3\.org\/2000\/svg)|\.glb|\.webp/,
        );
        assert.match(source, /viewBox="/);
    }
    const actual = readdirSync('public/assets/ui', { recursive: true, encoding: 'utf8' }).filter(
        (x) => x.endsWith('.svg'),
    );
    assert.equal(actual.length, manifest.length);
    assert.ok(
        !readdirSync('public/assets/ui', { recursive: true, encoding: 'utf8' }).some((x) =>
            x.endsWith('.webp'),
        ),
    );
    for (const family of ['rifle', 'armor', 'truck', 'battleship']) {
        const html = equipmentIcon(family);
        const width = Number(html.match(/width="(\d+)"/)?.[1]),
            height = Number(html.match(/height="(\d+)"/)?.[1]);
        assert.ok(width / height > 1.6 && width >= 100, html);
    }
});
