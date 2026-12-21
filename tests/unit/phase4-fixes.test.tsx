import { beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LocationProvider, prerender, Route, Router } from 'preact-iso';
import { cheats, check_cheats, reset_cheats } from '../../src/cheats';
import { BAN, PALETTE_256_SIZE } from '../../src/constants';
import { dat_open, preread_datafile } from '../../src/data';
import { buildDatArchive, parseDatArchive } from '../../src/engine/dat-loader';
import { GameWorld } from '../../src/engine/world';
import { fillpalette, get_active_renderer, register_background, setpalette } from '../../src/sdl/gfx';
import { last_keys } from '../../src/sdl/interrpt';
import { PalettedRenderer } from '../../src/sdl/paletted-renderer';
import { vga6To8 } from '../../src/sdl/renderer-interface';
import Levels from '../../src/web/pages/levels';

class MockImageData {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight: number, height?: number) {
        if (typeof dataOrWidth === 'number') {
            this.width = dataOrWidth;
            this.height = widthOrHeight;
            this.data = new Uint8ClampedArray(this.width * this.height * 4);
        } else {
            this.data = dataOrWidth;
            this.width = widthOrHeight;
            this.height = height ?? dataOrWidth.length / (widthOrHeight * 4);
        }
    }
}

beforeAll(() => {
    if (typeof globalThis.ImageData === 'undefined') {
        Object.defineProperty(globalThis, 'ImageData', {
            value: MockImageData,
            configurable: true,
            writable: true,
        });
    }
});

describe('Phase 4 regression tests', () => {
    test('fillpalette fills all 256 RGB entries cleanly with 6-bit to 8-bit scaling', () => {
        fillpalette(63, 32, 0);
        const pal = get_active_renderer().palette;
        expect(pal.length).toBe(PALETTE_256_SIZE);
        for (let i = 0; i < 256; i++) {
            expect(pal[i * 3]).toBe(255);
            expect(pal[i * 3 + 1]).toBe(vga6To8(32));
            expect(pal[i * 3 + 2]).toBe(0);
        }
    });

    test('register_background converts 6-bit VGA palette to 8-bit', () => {
        const pal6 = new Uint8ClampedArray(PALETTE_256_SIZE);
        pal6[0] = 63;
        pal6[1] = 31;
        pal6[2] = 0;
        register_background(new Uint8ClampedArray(400 * 256), pal6);
        const active = get_active_renderer().palette;
        expect(active[0]).toBe(255);
        expect(active[1]).toBe(vga6To8(31));
        expect(active[2]).toBe(0);
    });

    test('bloodisthickerthanwater only updates palette entries 144..151 (not 152..175)', () => {
        reset_cheats();
        fillpalette(20, 30, 40);
        const before152 = [
            get_active_renderer().palette[152 * 3],
            get_active_renderer().palette[152 * 3 + 1],
            get_active_renderer().palette[152 * 3 + 2],
        ];

        last_keys.fill('');
        for (const ch of 'bloodisthickerthanwater') {
            for (let i = last_keys.length - 1; i > 0; i--) last_keys[i] = last_keys[i - 1];
            last_keys[0] = ch;
        }
        check_cheats();
        expect(cheats.blood_is_thicker_than_water).toBe(true);

        const pal = get_active_renderer().palette;
        // Entry 144 updated to blood red (63, 32, 32)
        expect(pal[144 * 3]).toBe(255);
        // Entry 152 preserved intact (previously overwritten to 0,0,0)
        expect([pal[152 * 3], pal[152 * 3 + 1], pal[152 * 3 + 2]]).toEqual(before152);
    });

    test('dat_open throws an Error when asset is missing', () => {
        const buf = readFileSync(join(import.meta.dir, '../../public/jumpbump.dat'));
        preread_datafile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
        expect(() => dat_open('nonexistent.pcx')).toThrow(Error);
    });

    test('buildDatArchive round-trips through parseDatArchive', () => {
        const packed = buildDatArchive([
            { name: 'hello.txt', data: new TextEncoder().encode('world') },
            { name: 'raw.bin', data: new Uint8Array([1, 2, 3, 4]) },
        ]);
        const archive = parseDatArchive(packed);
        expect(new TextDecoder().decode(archive.readRaw('HELLO.TXT'))).toBe('world');
        expect(Array.from(archive.readRaw('raw.bin'))).toEqual([1, 2, 3, 4]);
    });

    test('unmasked overlay sprites (useMask: false) draw above foreground mask', () => {
        const r = new PalettedRenderer(4, 4);
        const pal = new Uint8ClampedArray(PALETTE_256_SIZE);
        pal[1 * 3] = 10; // dark bg
        pal[2 * 3] = 250; // bright overlay text
        r.setPalette(pal);

        const bg = new Uint8ClampedArray(16).fill(1);
        const mask = new Uint8ClampedArray(16).fill(1); // whole screen masked!
        r.registerBackground(bg);
        r.registerMask(mask);

        r.beginFrame();
        r.drawSprite(1, 1, {
            key: 'text_glyph',
            data: Uint8ClampedArray.from([2]),
            width: 1,
            height: 1,
            alphaColor: 0,
            useMask: false,
        });
        const img = r.render();
        const idx = (1 * 4 + 1) * 4;
        expect(img.data[idx]).toBe(250);
    });

    test('GameWorld simulates deterministic jumping and head-stomp collision', () => {
        const world = new GameWorld();
        world.spawnPlayer(0, 5, 12); // above
        world.spawnPlayer(1, 5, 14); // standing on floor row 15

        // Let player 0 fall onto player 1's head
        for (let t = 0; t < 40; t++) {
            world.step();
        }
        expect(world.players[0].bumps).toBe(1);
        expect(world.players[1].dead_flag).toBe(true);
        expect(world.getTile(15, 5)).toBe(BAN.SOLID);
    });

    test('SSG /levels/1 renders only 10 paginated levels and no .dat.dat double extension', async () => {
        Object.defineProperty(globalThis, 'location', {
            value: {
                origin: 'https://example.test',
                pathname: '/levels/1',
                search: '',
                href: 'https://example.test/levels/1',
            },
            configurable: true,
            writable: true,
        });

        const { html } = await prerender(
            <LocationProvider>
                <Router>
                    <Route path="/levels/:page?" component={Levels} />
                    <Route default component={Levels} />
                </Router>
            </LocationProvider>
        );

        const downloadLinks = html.match(/download="[^"]+"/g) ?? [];
        expect(downloadLinks.length).toBe(10);
        expect(html).not.toContain('.dat.dat');
    });

    test('setpalette clamps count cleanly at palette boundary', () => {
        const small = new Uint8ClampedArray([63, 0, 0]);
        expect(() => setpalette(255, 10, small)).not.toThrow();
        expect(get_active_renderer().palette[255 * 3]).toBe(255);
    });
});
