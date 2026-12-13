import { mkdtempSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const stage = mkdtempSync(join(tmpdir(), 'frontiers-atlas-'));
try {
    for (const [command, args] of [
        ['python3', ['art/strategic-atlas/generate-world.py', stage]],
        ['node', ['--import', 'tsx', 'scripts/generate-atlas.ts', stage]],
    ]) {
        const result = spawnSync(command, args, { stdio: 'inherit' });
        if (result.status !== 0)
            throw new Error(command + ' failed: ' + (result.error ?? result.status));
    }
    const destination = process.argv[2] ?? 'public/atlas';
    mkdirSync(destination, { recursive: true });
    for (const name of [
        'height.bin',
        'coast.bin',
        'paint.bin',
        'lookup.bin',
        'patterns.bin',
        'manifest.json',
        'manifest.sha256',
    ])
        copyFileSync(join(stage, name), join(destination, name));
} finally {
    rmSync(stage, { recursive: true, force: true });
}
