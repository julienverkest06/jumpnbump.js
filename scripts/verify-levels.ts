import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDatArchive } from '../src/engine/dat-loader';
import levelsData from '../src/web/levels.json';

const REQUIRED_ASSETS = [
    'LEVELMAP.TXT',
    'LEVEL.PCX',
    'MASK.PCX',
    'MENU.PCX',
    'MENUMASK.PCX',
    'RABBIT.GOB',
    'OBJECTS.GOB',
    'FONT.GOB',
    'NUMBERS.GOB',
    'JUMP.MOD',
    'BUMP.MOD',
    'SCORES.MOD',
    'DEATH.SMP',
    'FLY.SMP',
    'JUMP.SMP',
    'SPRING.SMP',
    'SPLASH.SMP',
];

const levelsDir = join(import.meta.dir, '../public/levels');
const catalogDatFiles = new Set<string>();
const catalogImages = new Set<string>();
let errors = 0;
let warnings = 0;

for (const level of levelsData) {
    if (catalogDatFiles.has(level.datFile)) {
        console.error(`[ERROR] Duplicate datFile in levels.json: ${level.datFile}`);
        errors++;
    }
    catalogDatFiles.add(level.datFile);
    catalogImages.add(level.imageUrl);

    const datPath = join(levelsDir, level.datFile);
    const imgPath = join(levelsDir, level.imageUrl);
    if (!existsSync(datPath)) {
        console.error(`[ERROR] Missing .dat file: ${level.datFile}`);
        errors++;
        continue;
    }
    if (!existsSync(imgPath)) {
        console.error(`[ERROR] Missing preview image: ${level.imageUrl}`);
        errors++;
    }

    try {
        const buf = readFileSync(datPath);
        const archive = parseDatArchive(buf);
        for (const asset of REQUIRED_ASSETS) {
            if (!archive.has(asset)) {
                console.error(`[ERROR] ${level.datFile} missing required asset ${asset}`);
                errors++;
                continue;
            }
            const entry = archive.getEntry(asset);
            if (entry.offset + entry.len > buf.byteLength) {
                console.warn(
                    `[WARN] ${level.datFile}: ${asset} truncated (${entry.offset + entry.len} > ${buf.byteLength})`
                );
                warnings++;
            }
        }
    } catch (error) {
        console.error(`[ERROR] Failed to parse ${level.datFile}:`, error);
        errors++;
    }
}

for (const file of readdirSync(levelsDir)) {
    if (file.endsWith('.dat') && !catalogDatFiles.has(file)) {
        console.warn(`[WARN] Orphan .dat file not in levels.json: ${file}`);
        warnings++;
    }
    if ((file.endsWith('.jpg') || file.endsWith('.webp')) && !catalogImages.has(file)) {
        console.warn(`[WARN] Orphan image not in levels.json: ${file}`);
        warnings++;
    }
}

console.log(`Verified ${levelsData.length} levels: ${errors} errors, ${warnings} warnings.`);
if (errors > 0) {
    process.exit(1);
}
