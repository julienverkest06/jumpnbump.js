import { beforeEach, describe, expect, test } from 'bun:test';
import { DEFAULT_CONTROLS, KEY } from '../../src/constants';
import ctx, { resetContext } from '../../src/context';
import { update_player_actions } from '../../src/sdl/input';
import { addkey } from '../../src/sdl/interrpt';

function setMockGamepads(gamepads: (Gamepad | null)[]) {
    Object.defineProperty(globalThis, 'navigator', {
        value: { userAgent: '', getGamepads: () => gamepads },
        configurable: true,
        writable: true,
    });
}

describe('Input layer (src/sdl/input.ts)', () => {
    beforeEach(() => {
        resetContext();
        ctx.controls = [...DEFAULT_CONTROLS];
        addkey(KEY.PL1_LEFT, false);
        addkey(KEY.PL1_RIGHT, false);
        addkey(KEY.PL1_JUMP, false);
        setMockGamepads([]);
    });

    test('reads keyboard inputs mapped by KeyboardEvent.code', () => {
        addkey(KEY.PL1_LEFT, true);
        addkey(KEY.PL1_JUMP, true);

        update_player_actions();

        expect(ctx.player[0].action_left).toBe(true);
        expect(ctx.player[0].action_right).toBe(false);
        expect(ctx.player[0].action_up).toBe(true);
    });

    test('reads gamepad button and analog axis with baseline offset', () => {
        const mockGamepad = {
            id: 'TestPad',
            index: 0,
            axes: [-0.8, 0.0],
            buttons: [
                { pressed: true, touched: true, value: 1 },
                { pressed: false, touched: false, value: 0 },
            ],
        } as unknown as Gamepad;

        setMockGamepads([mockGamepad]);
        ctx.controls[0] = {
            type: 'gamepad',
            id: 'TestPad_0',
            mappings: ['axis_0_neg_0', 'axis_0_pos_0', 'button_0'],
        };

        update_player_actions();

        expect(ctx.player[0].action_left).toBe(true);
        expect(ctx.player[0].action_right).toBe(false);
        expect(ctx.player[0].action_up).toBe(true);
    });
});
