/// <reference types="vite/client" />

declare var title: string | undefined;
declare var pageMeta: import('./web/hooks/page-meta').PageMeta | undefined;

declare module '@webtrack/mod' {
    export type ModOptions = {
        src: Uint8Array;
        audioWorkletUrl: string;
        wasmUrl: string;
    };
    export class Mod {
        constructor(options: ModOptions);
        play(): Promise<void> | void;
        stop(): Promise<void>;
        setVolume(volume: number): void;
    }
}

declare module '@webtrack/smp' {
    export type SmpOptions = {
        src: ArrayBuffer;
        bitDepth: '8' | '16';
        sampleRate: number;
    };
    export class Smp {
        constructor(options: SmpOptions);
        setLoop(loop: boolean): void;
        setVolume(volume: number): void;
        play(): void;
        stop(): void;
    }
}

declare module '@webtrack/mod/dist/mod-processor.js?url' {
    const url: string;
    export default url;
}

declare module '@webtrack/mod/dist/hxcmod_player.wasm?url' {
    const url: string;
    export default url;
}
