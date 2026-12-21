import { main } from './main';
import type { MainOptions } from './main';
import ctx, { resetContext } from './context';
import { get_active_renderer, gfx_dispose } from './sdl/gfx';
import type { GameRenderer } from './sdl/renderer-interface';

export type OptionalGameOptions = Partial<MainOptions>;

export type GameState = 'initial' | 'running' | 'paused' | 'stopped';

export class Engine {
    canvas: HTMLCanvasElement;
    options: MainOptions | null = null;
    private exitCallback: (exitCode: number) => void = () => {};
    private stateChangeCallback: (state: GameState) => void = () => {};

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
    }

    get renderer(): GameRenderer {
        return get_active_renderer();
    }

    init(options: MainOptions) {
        this.options = options;
        resetContext();
    }

    async run() {
        if (!this.options) {
            throw new Error('Engine must be initialized with options before running');
        }
        this.changeState('running');
        return main(this.canvas, this.options).then((num) => this.exitCallback(num));
    }

    togglePause() {
        const isPaused = ctx.state === 'paused';
        this.changeState(isPaused ? 'running' : 'paused');
    }

    resume() {
        this.changeState('running');
    }

    pause() {
        this.changeState('paused');
    }

    stop() {
        this.changeState('stopped');
        gfx_dispose();
    }

    getState(): GameState {
        return ctx.state;
    }

    changeState(state: GameState) {
        ctx.state = state;
        this.stateChangeCallback(state);
    }

    onStateChange(callback: (state: GameState) => void) {
        this.stateChangeCallback = callback;
    }

    onExit(callback: (exitCode: number) => void) {
        this.exitCallback = callback;
    }
}
