import { useEffect, useRef, useState } from 'preact/hooks';
import { get_active_renderer } from '../../sdl/gfx';
import { Close } from '../icons/close';
import { useI18n } from '../i18n';
import { GraphicsAndAudioPanel } from './graphics-panel';

const controls = [
    { keys: '←, ↑, →', description: 'Dott (J1)' },
    { keys: 'Q/A, Z/W, D', description: 'Jiffy (J2)' },
    { keys: 'J, I, L', description: 'Fizz (J3)' },
    { keys: '4, 8, 6 (Num)', description: 'Mijji (J4)' },
];

const toggleAi = [
    { keys: '1', description: 'IA Dott' },
    { keys: '2', description: 'IA Jiffy' },
    { keys: '3', description: 'IA Fizz' },
    { keys: '4', description: 'IA Mijji' },
];

export function GameInfoOverlay() {
    const { t } = useI18n();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [backend, setBackend] = useState<'webgl2' | 'canvas2d'>('canvas2d');

    const shortcuts = [
        { keys: '? (SHIFT + /)', description: t.shortcutToggleHelp },
        { keys: 'ESC', description: t.shortcutExit },
        { keys: 'SHIFT + F', description: t.shortcutFullscreen },
        { keys: 'SHIFT + G', description: t.shortcutCycleGraphics },
        { keys: 'SHIFT + M', description: t.shortcutToggleMute },
    ];

    const dismissDialog = () => {
        if (dialogRef.current && dialogRef.current.open) {
            dialogRef.current.close();
        }
    };

    const toggleDialog = () => {
        setBackend(get_active_renderer().getBackendName());
        if (dialogRef.current && !dialogRef.current.open) {
            dialogRef.current.showModal();
        } else if (dialogRef.current) {
            dialogRef.current.close();
        }
    };

    useEffect(() => {
        setBackend(get_active_renderer().getBackendName());
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') dismissDialog();
            if (e.key === '?') toggleDialog();
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [dialogRef]);

    return (
        <>
            <dialog
                className="opacity-95 p-4 fixed inset-0 m-auto w-max h-max max-w-[92%] max-h-[90%] overflow-auto border-2 border-black"
                ref={dialogRef}
            >
                <div className="flex items-center justify-between pr-8 mb-2">
                    <h2 className="text-sm md:text-xs uppercase font-semibold">{t.cardGraphics}</h2>
                    <span className="text-[11px] font-bold px-2 py-0.5 border border-black bg-brainchild-primary uppercase">
                        {t.rendererBadge}: {backend === 'webgl2' ? 'WebGL2' : 'Canvas 2D'}
                    </span>
                </div>
                <GraphicsAndAudioPanel compact />

                <h2 className="text-sm md:text-xs uppercase font-semibold px-2 my-3">{t.shortcutsTitle}</h2>
                <table className="w-full border-collapse text-sm md:text-xs">
                    <tbody>
                        {shortcuts.map(({ keys, description }) => (
                            <tr key={keys} className="border-t border-black">
                                <td className="p-2 w-[65%]">{description}</td>
                                <td className="p-2 w-[35%] font-bold">{keys}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <h2 className="text-sm md:text-xs uppercase font-semibold px-2 my-2">{t.cardControls}</h2>
                <table className="w-full border-collapse text-sm md:text-xs">
                    <tbody>
                        {controls.map(({ keys, description }) => (
                            <tr key={keys} className="border-t border-black">
                                <td className="p-2 w-[65%]">{description}</td>
                                <td className="p-2 w-[35%] font-bold">{keys}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <h2 className="text-sm md:text-xs uppercase font-semibold px-2 my-2">AI (1-4)</h2>
                <table className="w-full border-collapse text-sm md:text-xs">
                    <tbody>
                        {toggleAi.map(({ keys, description }) => (
                            <tr key={keys} className="border-t border-black">
                                <td className="p-2 w-[65%]">{description}</td>
                                <td className="p-2 w-[35%] font-bold">{keys}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <button
                    type="button"
                    className="absolute top-0 right-0 p-2 cursor-pointer bg-transparent border-none outline-1 outline-black -outline-offset-1 text-black transition-all duration-200 ease-in-out hover:outline-offset-[-3px] hover:outline-[3px] active:outline-offset-[-3px] active:outline-[3px] active:bg-black active:text-white focus:outline-[3px] focus:outline-offset-[-3px]"
                    onClick={dismissDialog}
                    aria-label="Close Controls & Shortcuts Overlay"
                >
                    <Close className="w-6 h-6" />
                </button>
            </dialog>
            <button
                type="button"
                className="fixed bottom-4 right-4 z-40 cursor-pointer p-2 bg-black/60 text-[1.2rem] w-8 h-8 text-center leading-none m-0 outline-1 outline-white -outline-offset-1 text-white transition-all duration-200 ease-in-out hover:outline-offset-[-3px] hover:outline-[3px] active:outline-offset-[-3px] active:outline-[3px] active:bg-white active:text-black"
                aria-label="Toggle Controls, Graphics & Shortcuts Overlay"
                onClick={toggleDialog}
            >
                ?
            </button>
        </>
    );
}
