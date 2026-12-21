import { useEffect, useState } from 'preact/hooks';
import { gfx_get_visual_options, gfx_set_visual_options } from '../../sdl/gfx';
import { DEFAULT_VISUAL_OPTIONS, type VisualOptions } from '../../sdl/renderer-interface';
import { dj_get_audio_settings, dj_set_audio_settings, type AudioSettings } from '../../sdl/sound';

const VISUAL_STORAGE_KEY = 'jnb_visual_options_v1';
const AUDIO_STORAGE_KEY = 'jnb_audio_settings_v1';

export function useVisualOptions(): [VisualOptions, (partial: Partial<VisualOptions>) => void] {
    const [options, setOptions] = useState<VisualOptions>(() => ({
        ...DEFAULT_VISUAL_OPTIONS,
        ...gfx_get_visual_options(),
    }));

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const raw = window.localStorage.getItem(VISUAL_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<VisualOptions>;
                const merged = { ...DEFAULT_VISUAL_OPTIONS, ...parsed };
                setOptions(merged);
                gfx_set_visual_options(merged);
            }
        } catch {
            // Ignore malformed localStorage entries
        }

        const onExternalChange = () => {
            setOptions(gfx_get_visual_options());
        };
        window.addEventListener('jnb:visual-options-changed', onExternalChange);
        return () => window.removeEventListener('jnb:visual-options-changed', onExternalChange);
    }, []);

    const update = (partial: Partial<VisualOptions>) => {
        setOptions((prev) => {
            const next = { ...prev, ...partial };
            gfx_set_visual_options(next);
            if (typeof window !== 'undefined') {
                window.localStorage.setItem(VISUAL_STORAGE_KEY, JSON.stringify(next));
            }
            return next;
        });
    };

    return [options, update];
}

export function useAudioSettings(): [AudioSettings, (partial: Partial<AudioSettings>) => void] {
    const [settings, setSettings] = useState<AudioSettings>(() => dj_get_audio_settings());

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<AudioSettings>;
                const merged = { ...dj_get_audio_settings(), ...parsed };
                setSettings(merged);
                dj_set_audio_settings(merged);
            }
        } catch {
            // Ignore malformed localStorage entries
        }
    }, []);

    const update = (partial: Partial<AudioSettings>) => {
        setSettings((prev) => {
            const next = { ...prev, ...partial };
            dj_set_audio_settings(next);
            if (typeof window !== 'undefined') {
                window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(next));
            }
            return next;
        });
    };

    return [settings, update];
}
