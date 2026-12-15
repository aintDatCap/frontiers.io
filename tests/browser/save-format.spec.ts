import { expect, test } from '@playwright/test';

test('current campaign storage never reads, overwrites or deletes previous versions', async ({
    page,
}) => {
    await page.goto('/');
    await expect(page.locator('[data-action=start]')).toBeVisible({ timeout: 30000 });
    const result = await page.evaluate(async () => {
        const storagePath = '/src/saves.ts';
        const gamePath = '/src/game.ts';
        const { storeSave, readSave, hasSave, deleteSave } = await import(storagePath);
        const { newWorld, save, load } = await import(gamePath);
        // Real isolated browser storage; literal old keys are independent of implementation constants.
        const oldSlot = 'strategic-command-v6';
        const oldFallback = 'frontiers-io-campaign-storage-v6';
        const currentSlot = 'strategic-command-v7';
        const currentFallback = 'frontiers-io-campaign-storage-v7';
        const oldPrimary = {
            updatedAt: 1,
            text: '{"format":"frontiers.io","version":6,"world":{}}',
        };
        const oldLocal = {
            updatedAt: 2,
            text: '{"format":"frontiers.io","version":6,"world":{"old":true}}',
        };
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open('frontiers-io', 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
        });
        async function record(key: string, value?: unknown): Promise<unknown> {
            return new Promise((resolve, reject) => {
                const tx = db.transaction(
                    'campaigns',
                    value === undefined ? 'readonly' : 'readwrite',
                );
                const store = tx.objectStore('campaigns');
                const request = value === undefined ? store.get(key) : store.put(value, key);
                tx.oncomplete = () => resolve(request.result);
                tx.onabort = () => reject(tx.error);
                tx.onerror = () => reject(tx.error);
            });
        }
        const oldUnchanged = async () =>
            JSON.stringify(await record(oldSlot)) === JSON.stringify(oldPrimary) &&
            localStorage.getItem(oldFallback) === JSON.stringify(oldLocal);
        const snapshot = async () => ({ text: await readSave(), exists: await hasSave() });
        try {
            await record(oldSlot, oldPrimary);
            localStorage.setItem(oldFallback, JSON.stringify(oldLocal));
            const initial = await snapshot();
            const p = {
                id: 0,
                name: 'Berlin',
                owner: 'GER',
                controller: 'GER',
                terrain: 'plains',
                x: 0,
                y: 0,
                neighbors: [],
                ic: 100,
                vp: 10,
                infrastructure: 100,
                port: 0,
                airbase: 0,
                fort: 0,
                resources: {},
                supply: 0,
            };
            const w = newWorld(
                { provinces: [p], names: { GER: 'Germany' }, capitals: { GER: 0 } },
                'GER',
            );
            const raw = save(w);
            const roundtrip = save(load(raw)) === raw;
            await storeSave(raw);
            const saved = await snapshot();
            const primary = await record(currentSlot);
            const afterSave = await oldUnchanged();

            // Force the supported storage fallback in this disposable context only.
            const original = Object.getOwnPropertyDescriptor(window, 'indexedDB');
            Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
            let fallbackWrite: string | null;
            let fallbackDelete: string | null;
            let fallbackSaved: { text: string | null; exists: boolean };
            let fallbackDeleted: { text: string | null; exists: boolean };
            const fallbackRaw = save({ ...w, log: [...w.log, 'Fallback test'] });
            try {
                await storeSave(fallbackRaw);
                fallbackWrite = localStorage.getItem(currentFallback);
                fallbackSaved = await snapshot();
                await deleteSave();
                fallbackDelete = localStorage.getItem(currentFallback);
                fallbackDeleted = await snapshot();
            } finally {
                if (original) Object.defineProperty(window, 'indexedDB', original);
                else Reflect.deleteProperty(window, 'indexedDB');
            }
            const afterRecovery = await snapshot();
            const afterFallback = await oldUnchanged();
            await storeSave(raw);
            await deleteSave();
            const deleted = await snapshot();
            const tombstone = await record(currentSlot);
            return {
                initial,
                raw,
                roundtrip,
                saved,
                primary,
                afterSave,
                fallbackRaw,
                fallbackWrite,
                fallbackSaved,
                fallbackDelete,
                fallbackDeleted,
                afterRecovery,
                afterFallback,
                deleted,
                tombstone,
                afterDelete: await oldUnchanged(),
                currentFallbackCleared: localStorage.getItem(currentFallback) === null,
            };
        } finally {
            db.close();
        }
    });
    expect(result.initial).toEqual({ text: null, exists: false });
    expect(JSON.parse(result.raw).version).toBe(7);
    expect(result.roundtrip).toBe(true);
    expect(result.saved).toEqual({ text: result.raw, exists: true });
    expect(result.primary).toMatchObject({ text: result.raw });
    expect(result.fallbackSaved).toEqual({ text: result.fallbackRaw, exists: true });
    expect(JSON.parse(result.fallbackWrite!)).toMatchObject({ text: result.fallbackRaw });
    expect(JSON.parse(result.fallbackDelete!)).toMatchObject({ text: null });
    expect(result.fallbackDeleted).toEqual({ text: null, exists: false });
    expect(result.afterRecovery).toEqual({ text: null, exists: false });
    expect(result.deleted).toEqual({ text: null, exists: false });
    expect(result.tombstone).toMatchObject({ text: null });
    expect(result.afterSave && result.afterFallback && result.afterDelete).toBe(true);
    expect(result.currentFallbackCleared).toBe(true);

    // Rejected file import must not replace the menu with a campaign.
    const rejected = new Promise<string>((resolve) => {
        page.once('dialog', async (dialog) => {
            resolve(dialog.message());
            await dialog.accept();
        });
    });
    await page.locator('#file').setInputFiles({
        name: 'old-v6.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ ...JSON.parse(result.raw), version: 6 })),
    });
    expect(await rejected).toContain('Unsupported save format');
    await expect(page.locator('[data-action=start]')).toBeVisible();
    await expect(page.locator('#nav')).toHaveCount(0);
});
