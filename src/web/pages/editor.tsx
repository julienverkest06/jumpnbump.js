import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { BAN } from '../../constants';
import { buildDatArchive, parseDatArchive, type DatArchive } from '../../engine/dat-loader';
import { Card } from '../components/card';
import { usePageMeta, type PageMeta } from '../hooks/page-meta';
import { Layout } from '../layout';
import { SITE_URL, withBase } from '../site-config';

const editorMeta: PageMeta = {
    title: "Éditeur & Inspecteur de niveaux .dat — Jump 'n Bump JS",
    description:
        "Inspectez les archives binaires .dat de Jump 'n Bump, modifiez la grille de collision 16x22 (sol, eau, glace, ressorts) et exportez votre niveau personnalisé.",
    keywords: ["Jump 'n Bump", 'level editor', 'dat inspector', 'ban_map', 'custom level'],
    ogDescription: "Éditeur et inspecteur de niveaux .dat pour Jump 'n Bump JS.",
    ogUrl: `${SITE_URL}/editor`,
    canonical: `${SITE_URL}/editor`,
};

const TILE_PALETTE = [
    { value: BAN.VOID, label: 'Vide (0)', color: 'bg-sky-100 text-black' },
    { value: BAN.SOLID, label: 'Solide (1)', color: 'bg-amber-800 text-white' },
    { value: BAN.WATER, label: 'Eau (2)', color: 'bg-blue-500 text-white' },
    { value: BAN.ICE, label: 'Glace (3)', color: 'bg-cyan-300 text-black' },
    { value: BAN.SPRING, label: 'Ressort (4)', color: 'bg-emerald-600 text-white' },
] as const;

function createDefaultGrid(): number[][] {
    return Array.from({ length: 16 }, (_r, row) =>
        Array.from({ length: 22 }, (_c, col) => (row === 15 || col === 0 || col === 21 ? BAN.SOLID : BAN.VOID))
    );
}

function serializeLevelMap(grid: number[][]): Uint8Array {
    const lines = grid.slice(0, 16).map((row) => row.slice(0, 22).join(''));
    return new TextEncoder().encode(`${lines.join('\r\n')}\r\n`);
}

export default function Editor() {
    usePageMeta(editorMeta);

    const [archive, setArchive] = useState<DatArchive | null>(null);
    const [fileName, setFileName] = useState('custom-level.dat');
    const [grid, setGrid] = useState<number[][]>(() => createDefaultGrid());
    const [brush, setBrush] = useState<number>(BAN.SOLID);
    const [status, setStatus] = useState<string>('');

    const loadBuffer = (name: string, buffer: ArrayBuffer) => {
        try {
            const parsed = parseDatArchive(buffer);
            setArchive(parsed);
            setFileName(name);
            setGrid(parsed.readLevelMap().slice(0, 16));
            setStatus(`Archive "${name}" chargée (${parsed.listEntries().length} fichiers internes).`);
        } catch (error) {
            setStatus(`Erreur de lecture .dat : ${error instanceof Error ? error.message : String(error)}`);
        }
    };

    const onLoadOriginal = async () => {
        try {
            const res = await fetch(withBase('/jumpbump.dat'));
            const buf = await res.arrayBuffer();
            loadBuffer('jumpbump-edited.dat', buf);
        } catch {
            setStatus('Impossible de charger jumpbump.dat.');
        }
    };

    const onUploadDat = (e: JSX.TargetedEvent<HTMLInputElement>) => {
        const file = e.currentTarget.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.addEventListener('load', (ev) => {
            const result = ev.target?.result;
            if (result instanceof ArrayBuffer) {
                loadBuffer(file.name, result);
            }
        });
        reader.readAsArrayBuffer(file);
    };

    const paintCell = (rowIdx: number, colIdx: number) => {
        setGrid((prev) => prev.map((row, r) => (r === rowIdx ? row.map((v, c) => (c === colIdx ? brush : v)) : row)));
    };

    const onExportDat = () => {
        if (!archive) {
            setStatus('Chargez d’abord jumpbump.dat ou un fichier .dat existant comme base graphique/audio.');
            return;
        }
        const entries = archive.listEntries().map((entry) => ({
            name: entry.name,
            data: entry.name === 'LEVELMAP.TXT' ? serializeLevelMap(grid) : archive.readRaw(entry.name),
        }));
        const bytes = buildDatArchive(entries);
        const blob = new Blob(
            [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
            {
                type: 'application/octet-stream',
            }
        );
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName.endsWith('.dat') ? fileName : `${fileName}.dat`;
        link.click();
        URL.revokeObjectURL(url);
        setStatus(`Exporté : ${link.download} (${Math.round(bytes.byteLength / 1024)} Ko).`);
    };

    const tileBg = (val: number) => TILE_PALETTE.find((t) => t.value === val)?.color ?? 'bg-white';

    return (
        <Layout title="Éditeur .dat">
            <div className="flex flex-col gap-3 w-full">
                <Card title="Inspecteur & Éditeur de grille ban_map (16 × 22)" className="w-full px-3 pb-3">
                    <p className="text-sm md:text-xs pt-2">
                        Chargez le niveau original ou n’importe quel fichier <code>.dat</code>, peignez les tuiles de
                        collision (<code>Solide</code>, <code>Eau</code>, <code>Glace</code>, <code>Ressort</code>) puis
                        exportez une archive <code>.dat</code> prête à jouer !
                    </p>

                    <div className="flex flex-wrap gap-2 pt-3">
                        <button
                            type="button"
                            onClick={onLoadOriginal}
                            className="bg-brainchild-tertiary hover:bg-brainchild-tertiary-hover border-1 border-black px-3 py-1 text-xs font-bold uppercase cursor-pointer"
                        >
                            Charger jumpbump.dat
                        </button>
                        <label
                            htmlFor="editor-dat-upload"
                            className="bg-brainchild-primary hover:bg-brainchild-primary-hover border-1 border-black px-3 py-1 text-xs font-bold uppercase cursor-pointer"
                        >
                            Ouvrir un .dat local
                        </label>
                        <input
                            id="editor-dat-upload"
                            type="file"
                            accept=".dat"
                            className="sr-only"
                            onChange={onUploadDat}
                        />
                        <button
                            type="button"
                            onClick={onExportDat}
                            className="bg-brainchild-secondary text-white border-1 border-black px-3 py-1 text-xs font-bold uppercase cursor-pointer"
                        >
                            Exporter le .dat modifié
                        </button>
                    </div>

                    {status && <p className="text-xs font-bold pt-2 text-brainchild-secondary">{status}</p>}

                    <div className="flex flex-wrap gap-1.5 pt-3">
                        {TILE_PALETTE.map((item) => (
                            <button
                                key={item.value}
                                type="button"
                                onClick={() => setBrush(item.value)}
                                className={`px-2 py-1 text-xs font-bold border-2 cursor-pointer ${item.color} ${
                                    brush === item.value ? 'border-black scale-105' : 'border-transparent opacity-80'
                                }`}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>

                    <div className="pt-3 overflow-x-auto">
                        <div className="inline-grid grid-cols-[repeat(22,18px)] gap-px bg-black border-2 border-black">
                            {grid.map((row, r) =>
                                row.map((cell, c) => (
                                    <button
                                        key={`${r}-${c}`}
                                        type="button"
                                        onClick={() => paintCell(r, c)}
                                        aria-label={`Tuile ${c},${r} valeur ${cell}`}
                                        className={`w-[18px] h-[18px] text-[10px] leading-none font-bold cursor-pointer ${tileBg(cell)}`}
                                    >
                                        {cell === 0 ? '' : cell}
                                    </button>
                                ))
                            )}
                        </div>
                    </div>
                </Card>

                {archive && (
                    <Card
                        title={`Contenu de l'archive (${archive.listEntries().length} entrées)`}
                        className="w-full px-3 pb-3"
                    >
                        <ul className="grid grid-cols-2 md:grid-cols-3 gap-1 pt-2 text-xs list-none p-0 m-0">
                            {archive.listEntries().map((entry) => (
                                <li key={entry.name} className="border border-black/30 bg-white/70 px-2 py-1">
                                    <span className="font-bold">{entry.name}</span>{' '}
                                    <span className="text-black/70">({entry.len} o)</span>
                                </li>
                            ))}
                        </ul>
                    </Card>
                )}
            </div>
        </Layout>
    );
}
