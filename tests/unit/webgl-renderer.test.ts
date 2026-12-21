import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDatArchive } from '../../src/engine/dat-loader';
import { packGobAtlas } from '../../src/sdl/gob-atlas';
import { DEFAULT_VISUAL_OPTIONS } from '../../src/sdl/renderer-interface';
import { createGameRenderer, WebGLRenderer } from '../../src/sdl/webgl-renderer';

function loadGobsFromDat(datPath: string) {
    const archive = parseDatArchive(readFileSync(datPath));
    return [
        archive.readGob('rabbit.gob'),
        archive.readGob('objects.gob'),
        archive.readGob('font.gob'),
        archive.readGob('numbers.gob'),
    ];
}

describe('WebGL2 GOB Atlas & Renderer (Phase 5)', () => {
    test('packs all 4 GOB banks from jumpbump.dat into a 512x512 R8 atlas without overlap', () => {
        const gobs = loadGobsFromDat(join(import.meta.dir, '../../public/jumpbump.dat'));
        const atlas = packGobAtlas(gobs);

        expect(atlas.width).toBe(512);
        expect(atlas.height).toBe(512);
        expect(atlas.pixels.byteLength).toBe(512 * 512);
        expect(atlas.rects.has('rabbit_0')).toBe(true);
        expect(atlas.rects.has('objects_0')).toBe(true);
        expect(atlas.rects.has('font_0')).toBe(true);
        expect(atlas.rects.has('numbers_0')).toBe(true);
    });

    test('dynamically grows atlas for oversized community pack soutpark.dat (243x68 sprite)', () => {
        const gobs = loadGobsFromDat(join(import.meta.dir, '../../public/levels/soutpark.dat'));
        const atlas = packGobAtlas(gobs);

        expect(atlas.width).toBeGreaterThanOrEqual(512);
        expect(atlas.width & (atlas.width - 1)).toBe(0); // power of 2
        expect(atlas.pixels.byteLength).toBe(atlas.width * atlas.height);
        expect(atlas.rects.size).toBeGreaterThan(200);
    });

    test('createGameRenderer falls back cleanly to Canvas2D when WebGL2 is unavailable', () => {
        const calls: string[] = [];
        const mockCanvas = {
            width: 0,
            height: 0,
            getContext(type: string) {
                calls.push(type);
                if (type === 'webgl2') return null;
                if (type === '2d') {
                    return { putImageData() {} };
                }
                return null;
            },
        } as unknown as HTMLCanvasElement;

        const renderer = createGameRenderer(mockCanvas, DEFAULT_VISUAL_OPTIONS);
        expect(calls).toEqual(['webgl2', '2d']);
        expect(renderer.getBackendName()).toBe('canvas2d');
        renderer.dispose();
    });

    test('WebGLRenderer guards 0x0 resize (.game-canvas-loading) and updates visual options', () => {
        const webgl = new WebGLRenderer(400, 256);
        expect(webgl.getBackendName()).toBe('webgl2');
        expect(webgl.getVisualOptions().profile).toBe('modern-hd');

        webgl.setVisualOptions({ profile: 'crt', waterShader: false });
        expect(webgl.getVisualOptions().profile).toBe('crt');
        expect(webgl.getVisualOptions().waterShader).toBe(false);

        // Safe to call before init / with 0x0 dimensions
        expect(() => webgl.resize(0, 0, 2)).not.toThrow();
        expect(() => webgl.dispose()).not.toThrow();
    });
});
