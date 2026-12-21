import { GameInputDevice } from 'inputs';
import { Pob } from './assets';
import { DEFAULT_CONTROLS, JNB_MAX_PLAYERS, NUM } from './constants';

export class Player {
    action_left = false;
    action_up = false;
    action_right = false;
    enabled = false;
    dead_flag = false;
    bumps = 0;
    bumped: number[] = [0, 0, 0, 0];
    // Movement State
    x = 0;
    y = 0;
    x_add = 0;
    y_add = 0;
    direction = 0;
    jump_ready = 0;
    jump_abort = 0;
    in_water = 0;
    // Animation State
    anim = 0;
    frame = 0;
    frame_tick = 0;
    image = 0;
}

export class GameObject {
    used = 0;
    type = 0;
    x = 0;
    y = 0;
    x_add = 0;
    y_add = 0;
    x_acc = 0;
    y_acc = 0;
    anim = 0;
    frame = 0;
    ticks = 0;
    image = 0;
}

type GameContext = {
    state: 'initial' | 'running' | 'paused' | 'stopped';
    info: {
        joy_enabled: boolean;
        mouse_enabled: boolean;
        no_sound: boolean;
        music_no_sound: boolean;
        no_gore: boolean;
        error_str: string;
        draw_page: number;
        view_page: number;
        page_info: {
            num_pobs: number;
            pobs: Pob[];
        };
        pob_backbuf: number[];
    };
    player: Player[];
    ai: (0 | 1)[];
    objects: GameObject[];
    controls: GameInputDevice[];
};

const getDefaultContext: () => GameContext = () => ({
    state: 'initial',
    info: {
        joy_enabled: false,
        mouse_enabled: false,
        no_sound: false,
        music_no_sound: false,
        no_gore: false,
        error_str: '',
        draw_page: 0,
        view_page: 0,
        page_info: { num_pobs: 0, pobs: [] },
        pob_backbuf: [],
    },
    player: Array.from({ length: JNB_MAX_PLAYERS }, () => new Player()),
    ai: Array.from({ length: JNB_MAX_PLAYERS }, () => 0 as const),
    objects: Array.from({ length: NUM.OBJECTS }, () => new GameObject()),
    controls: DEFAULT_CONTROLS,
});

const context = getDefaultContext();

export const resetContext = () => {
    const newContext = getDefaultContext();
    context.state = newContext.state;
    context.info = newContext.info;
    context.player = newContext.player;
    context.ai = newContext.ai;
    context.objects = newContext.objects;
    // Note: controls are NOT reset here — they are set from gameOptions each time main() is called
};

export default context;
