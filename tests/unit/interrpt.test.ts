import { beforeEach, describe, expect, test } from 'bun:test';
import { KEY } from '../../src/constants';
import ctx, { resetContext } from '../../src/context';
import { addkey, key_pressed, last_keys } from '../../src/sdl/interrpt';

describe('Interrupt & keyboard helpers (src/sdl/interrpt.ts)', () => {
    beforeEach(() => {
        resetContext();
        last_keys.fill('');
    });

    test('tracks key press/release state via addkey and key_pressed', () => {
        addkey(KEY.PL1_LEFT, true);
        expect(key_pressed(KEY.PL1_LEFT)).toBe(true);

        addkey(KEY.PL1_LEFT, false);
        expect(key_pressed(KEY.PL1_LEFT)).toBe(false);
    });

    test('initializes last_keys ring buffer with 50 entries and ctx.ai with 4 slots', () => {
        expect(last_keys.length).toBe(50);
        expect(ctx.ai.length).toBe(4);
    });
});
