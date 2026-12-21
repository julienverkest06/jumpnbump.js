import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LocationProvider, prerender, Route, Router } from 'preact-iso';
import { runHeadlessMatch } from '../../src/engine/headless';
import { generateRoomCode, LoopbackNetTransport, type RoomMessage } from '../../src/engine/net-transport';
import Editor from '../../src/web/pages/editor';

describe('Phase 7 features (Headless AI, Network Transport & DAT Editor)', () => {
    test('runs 600 ticks of headless 4-bot match directly on jumpbump.dat', () => {
        const dat = readFileSync(join(import.meta.dir, '../../public/jumpbump.dat'));
        const res = runHeadlessMatch(dat, {
            ticks: 600,
            playerCount: 4,
            difficulties: { 0: 'hard', 1: 'classic', 2: 'easy', 3: 'hard' },
        });

        expect(res.ticksExecuted).toBe(600);
        expect(res.ticksPerSecond).toBeGreaterThan(1000);
        expect(res.scores.length).toBe(4);
        expect(res.finalObservation.tick).toBe(600);
    });

    test('LoopbackNetTransport delivers room messages between peers', () => {
        const code = generateRoomCode();
        expect(code.length).toBe(6);

        const host = new LoopbackNetTransport(code);
        const guest = new LoopbackNetTransport(code);
        host.connectPeer(guest);

        const received: RoomMessage[] = [];
        guest.onMessage((msg) => received.push(msg));
        host.send({ type: 'input', tick: 12, playerId: 0, left: true, right: false, jump: true });

        expect(received).toEqual([{ type: 'input', tick: 12, playerId: 0, left: true, right: false, jump: true }]);
        host.close();
        guest.close();
    });

    test('prerenders /editor page cleanly in SSG without window', async () => {
        Object.defineProperty(globalThis, 'location', {
            value: {
                origin: 'https://example.test',
                pathname: '/editor',
                search: '',
                href: 'https://example.test/editor',
            },
            configurable: true,
            writable: true,
        });

        const { html } = await prerender(
            <LocationProvider>
                <Router>
                    <Route path="/editor" component={Editor} />
                    <Route default component={Editor} />
                </Router>
            </LocationProvider>
        );

        expect(html).toContain('ban_map');
        expect(html).toContain('jumpbump.dat');
    });
});
