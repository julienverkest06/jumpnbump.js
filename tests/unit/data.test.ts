import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BAN, PALETTE_256_SIZE, SCREEN_HEIGHT, SCREEN_WIDTH } from '../../src/constants';
import { dat_filelen, dat_open, preread_datafile, read_data, read_gob, read_level, read_pcx } from '../../src/data';

const JUMPBUMP_DAT_PATH = join(import.meta.dir, '../../public/jumpbump.dat');

function loadJumpbumpDat(): ArrayBuffer {
    const buf = readFileSync(JUMPBUMP_DAT_PATH);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe('DAT binary archive parser (src/data.ts)', () => {
    test('reads index and required assets from public/jumpbump.dat', () => {
        preread_datafile(loadJumpbumpDat());

        const requiredFiles = [
            'levelmap.txt',
            'level.pcx',
            'mask.pcx',
            'menu.pcx',
            'menumask.pcx',
            'rabbit.gob',
            'objects.gob',
            'font.gob',
            'numbers.gob',
            'jump.mod',
            'bump.mod',
            'scores.mod',
            'death.smp',
            'fly.smp',
            'jump.smp',
            'spring.smp',
            'splash.smp',
        ];

        for (const name of requiredFiles) {
            expect(dat_open(name)).toBeGreaterThan(0);
            expect(dat_filelen(name)).toBeGreaterThan(0);
        }
    });

    test('decodes levelmap.txt into a 17x22 grid with solid bottom safety row', () => {
        preread_datafile(loadJumpbumpDat());
        const map = read_level();

        expect(map.length).toBe(17);
        for (let row = 0; row < 17; row++) {
            expect(map[row].length).toBe(22);
            for (let col = 0; col < 22; col++) {
                expect(map[row][col]).toBeGreaterThanOrEqual(BAN.VOID);
                expect(map[row][col]).toBeLessThanOrEqual(BAN.SPRING);
            }
        }
        // Row 16 is always solid safety floor
        expect(map[16].every((tile) => tile === BAN.SOLID)).toBe(true);
    });

    test('decodes PCX images to 400x256 indexed pixels and 6-bit VGA palette', () => {
        preread_datafile(loadJumpbumpDat());
        const palette = new Uint8ClampedArray(PALETTE_256_SIZE);
        const levelPixels = read_pcx('level.pcx', palette);
        const maskPixels = read_pcx('mask.pcx', null);
        const menuMaskPixels = read_pcx('menumask.pcx', null);

        expect(levelPixels.length).toBe(SCREEN_WIDTH * SCREEN_HEIGHT);
        expect(maskPixels.length).toBe(SCREEN_WIDTH * SCREEN_HEIGHT);
        expect(menuMaskPixels.length).toBe(SCREEN_WIDTH * SCREEN_HEIGHT);

        // VGA palette components are 6-bit (0..63)
        let maxComponent = 0;
        for (let i = 0; i < PALETTE_256_SIZE; i++) {
            if (palette[i] > maxComponent) maxComponent = palette[i];
        }
        expect(maxComponent).toBeGreaterThan(0);
        expect(maxComponent).toBeLessThanOrEqual(63);
    });

    test('decodes all four GOB sprite banks with valid dimensions', () => {
        preread_datafile(loadJumpbumpDat());

        const banks = [
            { file: 'rabbit.gob', name: 'rabbit', minSprites: 72 },
            { file: 'objects.gob', name: 'objects', minSprites: 70 },
            { file: 'font.gob', name: 'font', minSprites: 70 },
            { file: 'numbers.gob', name: 'numbers', minSprites: 10 },
        ] as const;

        for (const bank of banks) {
            const gob = read_gob(bank.file);
            expect(gob.name).toBe(bank.name);
            expect(gob.num_images).toBeGreaterThanOrEqual(bank.minSprites);
            for (let i = 0; i < gob.num_images; i++) {
                expect(gob.width[i]).toBeGreaterThan(0);
                expect(gob.height[i]).toBeGreaterThan(0);
                expect(gob.data[i].length).toBe(gob.width[i] * gob.height[i]);
            }
        }
    });

    test('reads raw MOD and SMP audio slices', () => {
        preread_datafile(loadJumpbumpDat());
        const jumpMod = read_data('jump.mod');
        const deathSmp = read_data('death.smp');

        expect(jumpMod.byteLength).toBe(dat_filelen('jump.mod'));
        expect(deathSmp.byteLength).toBe(dat_filelen('death.smp'));
    });
});
