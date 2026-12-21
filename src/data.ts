import type { Gob } from './assets';
import { DatArchive, parseDatArchive } from './engine/dat-loader';

let currentArchive: DatArchive | null = null;

function requireArchive(): DatArchive {
    if (!currentArchive) {
        throw new Error('No .dat archive has been loaded');
    }
    return currentArchive;
}

export function preread_datafile(file: ArrayBuffer) {
    currentArchive = parseDatArchive(file);
}

export function dat_open(requested_file_name: string): number {
    return requireArchive().getEntry(requested_file_name).offset;
}

export function dat_filelen(requested_file_name: string): number {
    return requireArchive().getEntry(requested_file_name).len;
}

export function read_pcx(filename: string, pal: Uint8ClampedArray | null): Uint8ClampedArray {
    return requireArchive().readPcx(filename, pal);
}

export function read_data(filename: string): Uint8Array {
    return requireArchive().readRaw(filename);
}

export function read_gob(filename: string): Gob {
    return requireArchive().readGob(filename);
}

export function read_level(): number[][] {
    return requireArchive().readLevelMap();
}
