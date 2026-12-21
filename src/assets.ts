export type GobName = 'rabbit' | 'font' | 'objects' | 'numbers';

export class Gob {
    name: GobName = 'rabbit';
    num_images = 0;
    width: number[] = [];
    height: number[] = [];
    hs_x: number[] = [];
    hs_y: number[] = [];
    data: Uint8ClampedArray[] = [];
    orig_data: Uint8ClampedArray[] = [];
}

export class Pob {
    x = 0;
    y = 0;
    image = 0;
    pob_data: Gob = new Gob();
}

const gobs = new Map<GobName, Gob>();

export const register_gob = (gob: Gob) => {
    gobs.set(gob.name, gob);
};

export const get_gob = (name: GobName): Gob => {
    const gob = gobs.get(name);
    if (!gob) {
        throw new Error(`Gob "${name}" is not registered`);
    }
    return gob;
};
