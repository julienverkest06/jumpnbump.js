import { beforeEach, describe, expect, test } from 'bun:test';
import { cheats, check_cheats, reset_cheats } from '../../src/cheats';
import { last_keys } from '../../src/sdl/interrpt';

function typeCheat(word: string) {
    last_keys.fill('');
    for (const ch of word) {
        for (let i = last_keys.length - 1; i > 0; i--) {
            last_keys[i] = last_keys[i - 1];
        }
        last_keys[0] = ch;
    }
}

describe('Secret cheat codes (src/cheats.ts)', () => {
    beforeEach(() => {
        reset_cheats();
        last_keys.fill('');
    });

    test('toggles pogostick, bunniesinspace, jetpack and lordoftheflies', () => {
        typeCheat('pogostick');
        check_cheats();
        expect(cheats.pogostick).toBe(true);

        typeCheat('pogostick');
        check_cheats();
        expect(cheats.pogostick).toBe(false);

        typeCheat('bunniesinspace');
        check_cheats();
        expect(cheats.bunnies_in_space).toBe(true);

        typeCheat('jetpack');
        check_cheats();
        expect(cheats.jetpack).toBe(true);

        typeCheat('lordoftheflies');
        check_cheats();
        expect(cheats.lord_of_the_flies).toBe(true);
    });

    test('reset_cheats disables all active cheats', () => {
        typeCheat('jetpack');
        check_cheats();
        typeCheat('lordoftheflies');
        check_cheats();
        expect(cheats.jetpack).toBe(true);
        expect(cheats.lord_of_the_flies).toBe(true);

        reset_cheats();
        expect(cheats.pogostick).toBe(false);
        expect(cheats.bunnies_in_space).toBe(false);
        expect(cheats.jetpack).toBe(false);
        expect(cheats.lord_of_the_flies).toBe(false);
        expect(cheats.blood_is_thicker_than_water).toBe(false);
    });
});
