import { JNB_MAX_PLAYERS } from '../constants';
import { computeBotAction } from './bots';
import { parseDatArchive } from './dat-loader';
import { GameWorld, type BotDifficulty, type PlayerActionInput, type WorldObservation } from './world';

export type AgentPolicy = (obs: WorldObservation, playerId: number) => PlayerActionInput;

export type HeadlessMatchConfig = {
    ticks: number;
    playerCount?: number;
    difficulties?: Partial<Record<number, BotDifficulty>>;
    policies?: Partial<Record<number, AgentPolicy>>;
};

export type HeadlessMatchResult = {
    ticksExecuted: number;
    durationMs: number;
    ticksPerSecond: number;
    scores: number[];
    finalObservation: WorldObservation;
};

/**
 * Runs a completely DOM-free, headless Jump 'n Bump simulation directly under Bun.
 * Suitable for bot benchmarking, deterministic regression testing, and RL agent training.
 */
export function runHeadlessMatch(
    datBuffer: ArrayBuffer | Uint8Array,
    config: HeadlessMatchConfig
): HeadlessMatchResult {
    const archive = parseDatArchive(datBuffer);
    const map = archive.readLevelMap();
    const world = new GameWorld(map);
    const count = Math.min(Math.max(config.playerCount ?? 4, 2), JNB_MAX_PLAYERS);

    // Spawn each enabled player on distinct valid columns
    const spawnColumns = [3, 8, 13, 18];
    for (let i = 0; i < count; i++) {
        const col = spawnColumns[i] ?? i * 4 + 2;
        let row = 13;
        for (let r = 1; r < 16; r++) {
            if (world.getTile(r, col) === 0 && world.getTile(r + 1, col) === 1) {
                row = r;
                break;
            }
        }
        world.spawnPlayer(i, col, row);
    }

    const start = performance.now();
    let obs = world.getObservation();

    for (let t = 0; t < config.ticks; t++) {
        const actions: Partial<Record<number, PlayerActionInput>> = {};
        for (let i = 0; i < count; i++) {
            // Auto-respawn dead bunnies after a short pause for continuous benchmarking
            if (world.players[i].dead_flag && t % 30 === 0) {
                const col = spawnColumns[(i + t) % spawnColumns.length] ?? 5;
                world.players[i].dead_flag = false;
                world.players[i].x = col << 20;
                world.players[i].y = 2 << 20;
                world.players[i].x_add = 0;
                world.players[i].y_add = 0;
            }

            const customPolicy = config.policies?.[i];
            if (customPolicy) {
                actions[i] = customPolicy(obs, i);
            } else {
                const diff = config.difficulties?.[i] ?? 'classic';
                actions[i] = computeBotAction(world, i, diff);
            }
        }
        obs = world.step(actions);
    }

    const durationMs = Math.max(0.01, performance.now() - start);
    return {
        ticksExecuted: config.ticks,
        durationMs,
        ticksPerSecond: Math.round((config.ticks / durationMs) * 1000),
        scores: world.players.slice(0, count).map((p) => p.bumps),
        finalObservation: obs,
    };
}
