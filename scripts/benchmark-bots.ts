import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runHeadlessMatch } from '../src/engine/headless';

const datBuf = readFileSync(join(import.meta.dir, '../public/jumpbump.dat'));
const result = runHeadlessMatch(datBuf, {
    ticks: 3600, // 60 seconds of simulated 60 Hz gameplay
    playerCount: 4,
    difficulties: { 0: 'hard', 1: 'classic', 2: 'classic', 3: 'easy' },
});

console.log(
    `Headless benchmark: ${result.ticksExecuted} ticks in ${result.durationMs.toFixed(2)}ms (${result.ticksPerSecond.toLocaleString()} ticks/s)`
);
console.log(`Scores [Dott(hard), Jiffy(classic), Fizz(classic), Mijji(easy)]:`, result.scores);
