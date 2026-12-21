import { mock } from 'bun:test';

mock.module('@webtrack/mod/dist/mod-processor.js?url', () => ({
    default: '/assets/mod-processor.js',
}));

mock.module('@webtrack/mod/dist/hxcmod_player.wasm?url', () => ({
    default: '/assets/hxcmod_player.wasm',
}));
