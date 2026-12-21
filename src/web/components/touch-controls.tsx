import { KEY } from '../../constants';
import { addkey } from '../../sdl/interrpt';

function pressKey(code: KEY, pressed: boolean) {
    addkey(code, pressed);
}

/**
 * Optional on-screen touch controls for Player 1 (Dott) on tablets and smartphones.
 */
export function TouchControls() {
    return (
        <div
            className="fixed inset-x-0 bottom-4 px-4 flex justify-between items-end pointer-events-none select-none z-30"
            aria-label="Touch controls"
        >
            <div className="flex gap-3 pointer-events-auto">
                <button
                    type="button"
                    className="w-14 h-14 rounded-full bg-white/25 active:bg-white/60 border-2 border-white text-white text-xl font-bold"
                    aria-label="Left"
                    onPointerDown={() => pressKey(KEY.PL1_LEFT, true)}
                    onPointerUp={() => pressKey(KEY.PL1_LEFT, false)}
                    onPointerLeave={() => pressKey(KEY.PL1_LEFT, false)}
                    onPointerCancel={() => pressKey(KEY.PL1_LEFT, false)}
                >
                    ←
                </button>
                <button
                    type="button"
                    className="w-14 h-14 rounded-full bg-white/25 active:bg-white/60 border-2 border-white text-white text-xl font-bold"
                    aria-label="Right"
                    onPointerDown={() => pressKey(KEY.PL1_RIGHT, true)}
                    onPointerUp={() => pressKey(KEY.PL1_RIGHT, false)}
                    onPointerLeave={() => pressKey(KEY.PL1_RIGHT, false)}
                    onPointerCancel={() => pressKey(KEY.PL1_RIGHT, false)}
                >
                    →
                </button>
            </div>
            <div className="pointer-events-auto mr-12">
                <button
                    type="button"
                    className="w-16 h-16 rounded-full bg-white/25 active:bg-white/60 border-2 border-white text-white text-xl font-bold"
                    aria-label="Jump"
                    onPointerDown={() => pressKey(KEY.PL1_JUMP, true)}
                    onPointerUp={() => pressKey(KEY.PL1_JUMP, false)}
                    onPointerLeave={() => pressKey(KEY.PL1_JUMP, false)}
                    onPointerCancel={() => pressKey(KEY.PL1_JUMP, false)}
                >
                    ↑
                </button>
            </div>
        </div>
    );
}
