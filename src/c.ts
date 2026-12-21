export function memset(array: Uint8ClampedArray | Uint8Array | number[], value: number, size: number) {
    for (let i = 0; i < size; i++) {
        array[i] = value;
    }
}

export function rnd(max_value: number): number {
    return Math.floor(Math.random() * max_value);
}

export function assert(assertion: unknown): asserts assertion {
    if (!assertion) {
        throw new Error('Assertion failed');
    }
}

export function toShort(n: number): number {
    const int16 = new Int16Array(1);
    int16[0] = n;
    return int16[0];
}
