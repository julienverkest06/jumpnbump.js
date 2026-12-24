import type { GobName } from '../assets';

export type HdSpriteSheetEntry = {
    image: HTMLImageElement;
    cols: number;
    cellWidth: number;
    cellHeight: number;
    /** Optional inner padding (in HD pixels) around each sprite inside its cell to prevent UV bleed. */
    padding?: number;
    /** Pixel scale relative to native 400x256 logical coordinates (e.g. 4 for 1600x1024). */
    scale: number;
};

export type HdGraphicPack = {
    id: string;
    name: string;
    scale: number;
    levelBg?: HTMLImageElement;
    levelMask?: HTMLImageElement;
    menuBg?: HTMLImageElement;
    menuMask?: HTMLImageElement;
    sprites: Partial<Record<GobName, HdSpriteSheetEntry>>;
};

export type HdPackManifest = {
    id: string;
    name: string;
    scale: number;
    levelBg?: string;
    levelMask?: string;
    menuBg?: string;
    menuMask?: string;
    sprites?: Partial<
        Record<
            GobName,
            {
                src: string;
                cols: number;
                cellWidth: number;
                cellHeight: number;
                padding?: number;
                scale?: number;
            }
        >
    >;
};

const rawBase = (import.meta.env?.BASE_URL as string | undefined) || '/';
const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
export const GLASS_REMASTER_BASE_URL = `${normalizedBase}hd-packs/glass-remaster`;

function loadImage(src: string): Promise<HTMLImageElement | null> {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
        return Promise.resolve(null);
    }
    return new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.addEventListener('load', () => resolve(img));
        img.addEventListener('error', () => resolve(null));
        img.src = src;
    });
}

/**
 * Loads an optional 32-bit RGBA HD Graphic Pack from `baseUrl/manifest.json`.
 * Missing individual layers are gracefully omitted so the WebGL2 renderer can mix
 * HD layers with classic .dat layers seamlessly as each graphic is reworked.
 */
export async function loadHdGraphicPack(baseUrl = GLASS_REMASTER_BASE_URL): Promise<HdGraphicPack | null> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
        return null;
    }

    try {
        const res = await fetch(`${baseUrl}/manifest.json`, { cache: 'no-cache' });
        if (!res.ok) return null;
        const manifest = (await res.json()) as HdPackManifest;

        const [levelBg, levelMask, menuBg, menuMask] = await Promise.all([
            manifest.levelBg ? loadImage(`${baseUrl}/${manifest.levelBg}`) : Promise.resolve(null),
            manifest.levelMask ? loadImage(`${baseUrl}/${manifest.levelMask}`) : Promise.resolve(null),
            manifest.menuBg ? loadImage(`${baseUrl}/${manifest.menuBg}`) : Promise.resolve(null),
            manifest.menuMask ? loadImage(`${baseUrl}/${manifest.menuMask}`) : Promise.resolve(null),
        ]);

        const sprites: Partial<Record<GobName, HdSpriteSheetEntry>> = {};
        if (manifest.sprites) {
            const entries = Object.entries(manifest.sprites) as [
                GobName,
                NonNullable<NonNullable<HdPackManifest['sprites']>[GobName]>,
            ][];
            const loaded = await Promise.all(
                entries.map(async ([gobName, spec]) => {
                    const img = await loadImage(`${baseUrl}/${spec.src}`);
                    return [gobName, spec, img] as const;
                })
            );
            for (const [gobName, spec, img] of loaded) {
                if (img) {
                    sprites[gobName] = {
                        image: img,
                        cols: spec.cols,
                        cellWidth: spec.cellWidth,
                        cellHeight: spec.cellHeight,
                        padding: spec.padding ?? 0,
                        scale: spec.scale ?? manifest.scale,
                    };
                }
            }
        }

        if (!levelBg && !levelMask && !menuBg && !menuMask && Object.keys(sprites).length === 0) {
            return null;
        }

        return {
            id: manifest.id,
            name: manifest.name,
            scale: manifest.scale || 4,
            levelBg: levelBg ?? undefined,
            levelMask: levelMask ?? undefined,
            menuBg: menuBg ?? undefined,
            menuMask: menuMask ?? undefined,
            sprites,
        };
    } catch {
        return null;
    }
}
