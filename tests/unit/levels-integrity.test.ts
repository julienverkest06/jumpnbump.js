import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import levelsData from '../../src/web/levels.json';

const LEVELS_DIR = join(import.meta.dir, '../../public/levels');

describe('Level catalog integrity (src/web/levels.json)', () => {
    test('contains 256 unique datFile entries with existing .dat and image files', () => {
        expect(levelsData.length).toBe(256);

        const seenDatFiles = new Set<string>();
        const missingAssets: string[] = [];

        for (const level of levelsData) {
            expect(seenDatFiles.has(level.datFile)).toBe(false);
            seenDatFiles.add(level.datFile);

            if (!existsSync(join(LEVELS_DIR, level.datFile))) {
                missingAssets.push(level.datFile);
            }
            if (!existsSync(join(LEVELS_DIR, level.imageUrl))) {
                missingAssets.push(level.imageUrl);
            }
        }

        expect(missingAssets).toEqual([]);
    });
});
