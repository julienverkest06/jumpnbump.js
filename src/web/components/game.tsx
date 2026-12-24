import { useEffect, useRef, useState } from 'preact/hooks';
import { Engine } from '../../engine';
import type { GameState, OptionalGameOptions } from '../../engine';
import { gfx_set_hd_pack } from '../../sdl/gfx';
import { GLASS_REMASTER_BASE_URL, loadHdGraphicPack } from '../../sdl/hd-pack';
import { withBase } from '../site-config';

const BASE_LEVEL_URL = withBase('/levels');

export default function Game({
    datFileName,
    gameOptions = {},
    onExit,
}: {
    datFileName: string;
    gameOptions?: OptionalGameOptions;
    onExit: () => void;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [_engine, setEngine] = useState<Engine | null>(null);
    const [datFile, setDatFile] = useState<ArrayBuffer | null>(null);
    const [gameState, setGameState] = useState<GameState>('initial');

    useEffect(() => {
        if (gameOptions.dat) {
            gfx_set_hd_pack(null);
            setDatFile(gameOptions.dat);
            return;
        }

        let cancelled = false;
        const isOriginalLevel = datFileName === 'jumpbump.dat';
        const hdPackPromise = isOriginalLevel ? loadHdGraphicPack(GLASS_REMASTER_BASE_URL) : Promise.resolve(null);

        Promise.all([fetch(`${BASE_LEVEL_URL}/${datFileName}`).then((res) => res.arrayBuffer()), hdPackPromise]).then(
            ([dat, hdPack]) => {
                if (cancelled) return;
                gfx_set_hd_pack(hdPack);
                setDatFile(dat);
            }
        );

        return () => {
            cancelled = true;
        };
    }, [datFileName, gameOptions]);

    useEffect(() => {
        if (!canvasRef.current || !datFile) {
            return;
        }

        let disposed = false;
        const engine = new Engine(canvasRef.current);
        setEngine(engine);
        engine.init({ ...gameOptions, dat: datFile });
        engine.onStateChange((state) => {
            if (!disposed) setGameState(state);
        });
        engine.onExit(() => {
            if (disposed) return;
            setEngine(null);
            setDatFile(null);
            onExit();
        });
        engine.run();

        return () => {
            disposed = true;
            engine.stop();
        };
    }, [datFile, setEngine, setDatFile]);

    return (
        <div className="h-screen w-screen bg-black">
            {gameState === 'initial' && (
                <div className="flex flex-col items-center justify-center h-full w-full">
                    <div className="text-white text-center text-2xl font-bold mt-2">Loading...</div>
                </div>
            )}
            <canvas
                id="canvas"
                className={`game-canvas ${gameState === 'initial' ? 'game-canvas-loading' : ''}`}
                ref={canvasRef}
            ></canvas>
        </div>
    );
}
