import { BAN, JNB_MAX_PLAYERS, NUM } from '../constants';
import { GameObject, Player } from '../context';

export type BotDifficulty = 'easy' | 'classic' | 'hard';

export type PlayerActionInput = {
    left: boolean;
    right: boolean;
    jump: boolean;
};

export type WorldObservation = {
    tick: number;
    players: {
        id: number;
        enabled: boolean;
        dead: boolean;
        x: number;
        y: number;
        vx: number;
        vy: number;
        bumps: number;
        inWater: boolean;
    }[];
    map: number[][];
};

/**
 * Encapsulated, DOM-free Jump 'n Bump game world state.
 * Enables isolated unit tests, multiple simultaneous simulations, and headless AI/RL execution under Bun.
 */
export class GameWorld {
    tick = 0;
    players: Player[];
    objects: GameObject[];
    aiEnabled: boolean[];
    aiDifficulty: BotDifficulty = 'classic';
    banMap: number[][];
    pogostick = false;
    bunniesInSpace = false;
    jetpack = false;

    constructor(banMap?: number[][]) {
        this.players = Array.from({ length: JNB_MAX_PLAYERS }, () => new Player());
        this.objects = Array.from({ length: NUM.OBJECTS }, () => new GameObject());
        this.aiEnabled = Array.from({ length: JNB_MAX_PLAYERS }, () => false);
        this.banMap =
            banMap ??
            Array.from({ length: 17 }, (_, row) =>
                Array.from({ length: 22 }, () => (row >= 15 ? BAN.SOLID : BAN.VOID))
            );
    }

    reset(banMap?: number[][]) {
        this.tick = 0;
        this.players = Array.from({ length: JNB_MAX_PLAYERS }, () => new Player());
        this.objects = Array.from({ length: NUM.OBJECTS }, () => new GameObject());
        this.aiEnabled = Array.from({ length: JNB_MAX_PLAYERS }, () => false);
        if (banMap) {
            this.banMap = banMap.map((row) => [...row]);
        }
    }

    getTile(tileY: number, tileX: number): number {
        if (tileX < 0 || tileX >= 22 || tileY < 0 || tileY >= 17) {
            return BAN.VOID;
        }
        return this.banMap[tileY]?.[tileX] ?? BAN.VOID;
    }

    getTileAtPixel(px: number, py: number): number {
        const clampedY = py < 0 ? 0 : py;
        return this.getTile(clampedY >> 4, px >> 4);
    }

    spawnPlayer(playerIndex: number, tileX: number, tileY: number) {
        const p = this.players[playerIndex];
        if (!p) return;
        p.enabled = true;
        p.dead_flag = false;
        p.x = tileX << 20;
        p.y = tileY << 20;
        p.x_add = 0;
        p.y_add = 0;
        p.direction = 0;
        p.jump_ready = 1;
        p.jump_abort = 0;
        p.in_water = 0;
        p.bumps = 0;
        p.bumped = [0, 0, 0, 0];
    }

    /**
     * Advances the encapsulated simulation by one fixed 60 Hz physics tick.
     * Supports deterministic headless stepping for testing and AI/RL agents.
     */
    step(actions: Partial<Record<number, PlayerActionInput>> = {}): WorldObservation {
        this.tick++;

        for (let i = 0; i < JNB_MAX_PLAYERS; i++) {
            const p = this.players[i];
            if (!p.enabled) continue;

            const input = actions[i];
            if (input) {
                p.action_left = input.left;
                p.action_right = input.right;
                p.action_up = input.jump;
            }

            if (p.dead_flag) continue;

            const px = p.x >> 16;
            const py = p.y >> 16;
            const below = this.getTileAtPixel(px + 8, py + 16);
            const onIce = below === BAN.ICE;
            const accel = onIce ? 1024 : 12288;
            const maxSpeed = 98304;

            if (p.action_left && !p.action_right) {
                p.x_add = Math.max(-maxSpeed, p.x_add - accel);
                p.direction = 1;
            } else if (p.action_right && !p.action_left) {
                p.x_add = Math.min(maxSpeed, p.x_add + accel);
                p.direction = 0;
            } else if (!onIce) {
                if (p.x_add > 0) p.x_add = Math.max(0, p.x_add - 16384);
                else if (p.x_add < 0) p.x_add = Math.min(0, p.x_add + 16384);
            }

            // Water check
            const inWater = this.getTileAtPixel(px + 8, py + 8) === BAN.WATER;
            p.in_water = inWater ? 1 : 0;

            // Jump / jetpack / pogostick
            const onGround = below === BAN.SOLID || below === BAN.ICE || below === BAN.SPRING;
            const wantsJump = p.action_up || (this.pogostick && onGround);
            if (this.jetpack && p.action_up) {
                p.y_add = Math.max(-262144, p.y_add - 16384);
            } else if (wantsJump && onGround && p.jump_ready) {
                p.y_add = below === BAN.SPRING ? -420000 : -280000;
                p.jump_ready = 0;
            } else if (wantsJump && inWater) {
                p.y_add = -196608;
            } else if (!p.action_up) {
                p.jump_ready = 1;
                if (p.y_add < -131072) {
                    p.y_add = -131072;
                }
            }

            // Gravity
            const gravity = this.bunniesInSpace ? 4096 : inWater ? 6144 : 12288;
            p.y_add = Math.min(327680, p.y_add + gravity);

            // Integrate X with solid wall collision
            const nextX = Math.max(0, Math.min(336 << 16, p.x + p.x_add));
            const nextPx = nextX >> 16;
            const hitWall =
                this.getTileAtPixel(nextPx, py + 8) === BAN.SOLID ||
                this.getTileAtPixel(nextPx + 15, py + 8) === BAN.SOLID;
            if (!hitWall) {
                p.x = nextX;
            } else {
                p.x_add = 0;
            }

            // Integrate Y with floor/ceiling collision
            const nextY = p.y + p.y_add;
            const nextPy = nextY >> 16;
            const curPx = p.x >> 16;
            if (p.y_add > 0) {
                const footTile = this.getTileAtPixel(curPx + 8, nextPy + 16);
                if (footTile === BAN.SOLID || footTile === BAN.ICE) {
                    p.y = ((((nextPy + 16) >> 4) << 4) - 16) << 16;
                    p.y_add = 0;
                } else if (footTile === BAN.SPRING) {
                    p.y = ((((nextPy + 16) >> 4) << 4) - 16) << 16;
                    p.y_add = -420000;
                } else {
                    p.y = nextY;
                }
            } else {
                const headTile = this.getTileAtPixel(curPx + 8, nextPy);
                if (headTile === BAN.SOLID || headTile === BAN.ICE) {
                    p.y_add = 0;
                } else {
                    p.y = nextY;
                }
            }
        }

        // Player-vs-player head stomp collisions
        for (let a = 0; a < JNB_MAX_PLAYERS; a++) {
            for (let b = a + 1; b < JNB_MAX_PLAYERS; b++) {
                const pa = this.players[a];
                const pb = this.players[b];
                if (!pa.enabled || !pb.enabled || pa.dead_flag || pb.dead_flag) continue;
                if (Math.abs(pa.x - pb.x) < 12 << 16 && Math.abs(pa.y - pb.y) < 12 << 16) {
                    if (Math.abs(pa.y - pb.y) >> 16 > 5) {
                        if (pa.y < pb.y && pa.y_add >= 0) {
                            pb.dead_flag = true;
                            pa.bumps++;
                            pa.bumped[b] = (pa.bumped[b] ?? 0) + 1;
                            pa.y_add = Math.min(-262144, -pa.y_add);
                        } else if (pb.y < pa.y && pb.y_add >= 0) {
                            pa.dead_flag = true;
                            pb.bumps++;
                            pb.bumped[a] = (pb.bumped[a] ?? 0) + 1;
                            pb.y_add = Math.min(-262144, -pb.y_add);
                        }
                    }
                }
            }
        }

        return this.getObservation();
    }

    getObservation(): WorldObservation {
        return {
            tick: this.tick,
            players: this.players.map((p, id) => ({
                id,
                enabled: p.enabled,
                dead: p.dead_flag,
                x: p.x >> 16,
                y: p.y >> 16,
                vx: p.x_add,
                vy: p.y_add,
                bumps: p.bumps,
                inWater: p.in_water === 1,
            })),
            map: this.banMap,
        };
    }
}
