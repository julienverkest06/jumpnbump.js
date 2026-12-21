import { Gob, type GobName } from '../assets';
import { toShort } from '../c';
import { BAN, PALETTE_256_SIZE, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';

export type DatEntry = {
    name: string;
    offset: number;
    len: number;
};

export class DatArchive {
    readonly buffer: Uint8Array;
    readonly index: Map<string, DatEntry>;

    constructor(buffer: ArrayBuffer | Uint8Array) {
        this.buffer = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
        this.index = DatArchive.parseIndex(this.buffer);
    }

    private static readUint32LE(buf: Uint8Array, ptr: number): number {
        return (
            ((buf[ptr] ?? 0) |
                ((buf[ptr + 1] ?? 0) << 8) |
                ((buf[ptr + 2] ?? 0) << 16) |
                ((buf[ptr + 3] ?? 0) << 24)) >>>
            0
        );
    }

    private static parseIndex(buf: Uint8Array): Map<string, DatEntry> {
        const index = new Map<string, DatEntry>();
        if (buf.byteLength < 4) {
            throw new Error('Invalid .dat archive: file smaller than 4-byte header');
        }

        const numFiles = DatArchive.readUint32LE(buf, 0);
        const headerSize = 4 + numFiles * 20;
        if (headerSize > buf.byteLength) {
            throw new Error(`Invalid .dat archive: header declares ${numFiles} files exceeding file length`);
        }

        let ptr = 4;
        for (let i = 0; i < numFiles; i++) {
            const rawName = String.fromCharCode(...buf.subarray(ptr, ptr + 12)).replace(/[^\x20-\xFF]/g, '');
            ptr += 12;
            const offset = DatArchive.readUint32LE(buf, ptr);
            ptr += 4;
            const len = DatArchive.readUint32LE(buf, ptr);
            ptr += 4;
            const upperName = rawName.toUpperCase();
            index.set(upperName, { name: upperName, offset, len });
        }
        return index;
    }

    has(filename: string): boolean {
        return this.index.has(filename.toUpperCase());
    }

    getEntry(filename: string): DatEntry {
        const entry = this.index.get(filename.toUpperCase());
        if (!entry) {
            throw new Error(`Could not find "${filename}" in .dat archive`);
        }
        return entry;
    }

    listEntries(): DatEntry[] {
        return Array.from(this.index.values());
    }

    readRaw(filename: string): Uint8Array {
        const { offset, len } = this.getEntry(filename);
        const end = Math.min(offset + len, this.buffer.byteLength);
        if (offset >= this.buffer.byteLength) {
            return new Uint8Array(0);
        }
        return this.buffer.subarray(offset, end);
    }

    readPcx(filename: string, outPalette6Bit: Uint8ClampedArray | null = null): Uint8ClampedArray {
        const { offset } = this.getEntry(filename);
        let handle = offset + 128;
        const totalPixels = SCREEN_WIDTH * SCREEN_HEIGHT;
        const colormap = new Uint8ClampedArray(totalPixels);
        let ofs = 0;

        while (ofs < totalPixels && handle < this.buffer.byteLength) {
            let a = this.buffer[handle++];
            if ((a & 0xc0) === 0xc0) {
                const b = this.buffer[handle++];
                a &= 0x3f;
                for (let i = 0; i < a && ofs < totalPixels; i++) {
                    colormap[ofs++] = b;
                }
            } else {
                colormap[ofs++] = a;
            }
        }

        handle++;
        if (outPalette6Bit && outPalette6Bit.length === PALETTE_256_SIZE) {
            for (let i = 0; i < PALETTE_256_SIZE; i++) {
                outPalette6Bit[i] = (this.buffer[handle++] ?? 0) >> 2;
            }
        }

        return colormap;
    }

    readGob(filename: string): Gob {
        const gobData = this.readRaw(filename);
        const gob = new Gob();
        gob.name = filename.toLowerCase().replace('.gob', '') as GobName;
        gob.num_images = (gobData[0] ?? 0) + ((gobData[1] ?? 0) << 8);

        for (let i = 0; i < gob.num_images; i++) {
            let offset =
                (gobData[i * 4 + 2] ?? 0) +
                ((gobData[i * 4 + 3] ?? 0) << 8) +
                ((gobData[i * 4 + 4] ?? 0) << 16) +
                ((gobData[i * 4 + 5] ?? 0) << 24);

            gob.width[i] = toShort((gobData[offset] ?? 0) + ((gobData[offset + 1] ?? 0) << 8));
            offset += 2;
            gob.height[i] = toShort((gobData[offset] ?? 0) + ((gobData[offset + 1] ?? 0) << 8));
            offset += 2;
            gob.hs_x[i] = toShort((gobData[offset] ?? 0) + ((gobData[offset + 1] ?? 0) << 8));
            offset += 2;
            gob.hs_y[i] = toShort((gobData[offset] ?? 0) + ((gobData[offset + 1] ?? 0) << 8));
            offset += 2;

            const imageSize = gob.width[i] * gob.height[i];
            gob.orig_data[i] = Uint8ClampedArray.from(gobData.subarray(offset, offset + imageSize));
            gob.data[i] = gob.orig_data[i];
        }

        return gob;
    }

    readLevelMap(): number[][] {
        const raw = this.readRaw('levelmap.txt');
        let ptr = 0;
        const map: number[][] = Array.from({ length: 17 }, () => Array.from({ length: 22 }, () => BAN.SOLID));

        for (let row = 0; row < 16; row++) {
            for (let col = 0; col < 22; col++) {
                let tile: number = BAN.SOLID;
                while (ptr < raw.byteLength) {
                    tile = raw[ptr++] - 48; // '0'
                    if (tile >= 0 && tile <= 4) {
                        break;
                    }
                }
                map[row][col] = tile;
            }
        }

        for (let col = 0; col < 22; col++) {
            map[16][col] = BAN.SOLID;
        }

        return map;
    }
}

export function parseDatArchive(buffer: ArrayBuffer | Uint8Array): DatArchive {
    return new DatArchive(buffer);
}

/**
 * Serializes named binary entries into a valid Jump 'n Bump .dat archive.
 * Used by tests and the Phase 7 level editor/exporter.
 */
export function buildDatArchive(files: { name: string; data: Uint8Array }[]): Uint8Array {
    const headerSize = 4 + files.length * 20;
    const totalSize = files.reduce((acc, file) => acc + file.data.byteLength, headerSize);
    const out = new Uint8Array(totalSize);
    const view = new DataView(out.buffer);

    view.setUint32(0, files.length, true);
    let dataOffset = headerSize;

    for (let i = 0; i < files.length; i++) {
        const entryOffset = 4 + i * 20;
        const name = files[i].name.slice(0, 12);
        for (let c = 0; c < 12; c++) {
            out[entryOffset + c] = c < name.length ? name.charCodeAt(c) : 0;
        }
        view.setUint32(entryOffset + 12, dataOffset, true);
        view.setUint32(entryOffset + 16, files[i].data.byteLength, true);
        out.set(files[i].data, dataOffset);
        dataOffset += files[i].data.byteLength;
    }

    return out;
}
