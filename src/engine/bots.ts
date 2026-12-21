import { BAN, JNB_MAX_PLAYERS } from '../constants';
import type { BotDifficulty, GameWorld, PlayerActionInput } from './world';

/**
 * Computes movement & jump decisions for an AI-controlled bunny.
 * - `easy`: simple chase with lower jump frequency.
 * - `classic`: faithful chase + obstacle jumping + basic fleeing when enemy is above.
 * - `hard`: actively seeks height advantage, uses springs, anticipates ice inertia,
 *   and dodges opponents diving from above.
 */
export function computeBotAction(
    world: GameWorld,
    playerIndex: number,
    difficulty: BotDifficulty = 'classic'
): PlayerActionInput {
    const self = world.players[playerIndex];
    if (!self || !self.enabled || self.dead_flag) {
        return { left: false, right: false, jump: false };
    }

    const curX = self.x >> 16;
    const curY = self.y >> 16;

    // Find nearest living opponent
    let targetIdx = -1;
    let nearestDistSq = Number.POSITIVE_INFINITY;
    for (let j = 0; j < JNB_MAX_PLAYERS; j++) {
        if (j === playerIndex) continue;
        const other = world.players[j];
        if (!other || !other.enabled || other.dead_flag) continue;
        const dx = (other.x >> 16) - curX;
        const dy = (other.y >> 16) - curY;
        const distSq = dx * dx + dy * dy;
        if (distSq < nearestDistSq) {
            nearestDistSq = distSq;
            targetIdx = j;
        }
    }

    if (targetIdx === -1) {
        return { left: false, right: false, jump: false };
    }

    const target = world.players[targetIdx];
    const tarX = target.x >> 16;
    const tarY = target.y >> 16;
    const dx = tarX - curX;
    const dy = curY - tarY; // positive when target is higher than us

    let left = dx < 0;
    let right = dx > 0;
    let jump = false;

    // Threat detection: opponent above and close horizontally
    const threatRadiusX = difficulty === 'hard' ? 40 : 32;
    const threatHeight = difficulty === 'hard' ? 48 : 32;
    const enemyAboveThreat = dy > 0 && dy < threatHeight && Math.abs(dx) < threatRadiusX;

    if (enemyAboveThreat) {
        // Evade laterally away from diving opponent
        left = dx >= 0;
        right = dx < 0;
    } else if (Math.abs(dx) < 6) {
        // Avoid jitter directly under/over target
        left = false;
        right = false;
    }

    // Hard difficulty: brake earlier on ice so we don't slide past our stomp window
    if (difficulty === 'hard') {
        const below = world.getTileAtPixel(curX + 8, curY + 16);
        if (below === BAN.ICE && Math.abs(dx) < 20 && Math.abs(self.x_add) > 40000) {
            left = self.x_add > 0;
            right = self.x_add < 0;
        }
    }

    // Obstacle / spring / height jump logic
    const lookAheadX = curX + (right ? 18 : left ? -6 : 8);
    const tileAhead = world.getTileAtPixel(lookAheadX, curY + 8);
    const tileAbove = world.getTileAtPixel(curX + 8, curY - 8);
    const onGround = world.getTileAtPixel(curX + 8, curY + 16) !== BAN.VOID;

    if (tileAbove !== BAN.VOID && tileAbove !== BAN.WATER) {
        jump = false;
    } else if (tileAhead === BAN.SOLID || tileAhead === BAN.ICE) {
        jump = true;
    } else if (!enemyAboveThreat && tarY <= curY + (difficulty === 'hard' ? 12 : 0)) {
        jump = difficulty !== 'easy' || world.tick % 4 === 0;
    } else if (difficulty === 'hard' && world.getTileAtPixel(curX + 8, curY + 16) === BAN.SPRING) {
        jump = true;
    }

    // Release jump for 1 tick on ground so jump_ready re-arms
    if (onGround && self.jump_ready === 0) {
        jump = false;
    }

    return { left, right, jump };
}
