import type { JSX } from 'preact';
import type { VisualProfile } from '../../sdl/renderer-interface';
import { useAudioSettings, useVisualOptions } from '../hooks/preferences';
import { useI18n } from '../i18n';

export function GraphicsAndAudioPanel({ compact = false }: { compact?: boolean }) {
    const { t } = useI18n();
    const [visual, updateVisual] = useVisualOptions();
    const [audio, updateAudio] = useAudioSettings();

    const textClass = compact ? 'text-xs' : 'text-md md:text-sm';

    return (
        <div className="flex flex-col gap-2 pt-2">
            <div className="flex flex-col gap-1">
                <label htmlFor="webgl-profile-select" className={`${textClass} font-bold`}>
                    {t.graphicsProfile}
                </label>
                <select
                    id="webgl-profile-select"
                    className="text-sm md:text-xs border-2 border-inset bg-white p-1"
                    value={visual.profile}
                    onChange={(e: JSX.TargetedEvent<HTMLSelectElement>) =>
                        updateVisual({ profile: e.currentTarget.value as VisualProfile })
                    }
                >
                    <option value="modern-hd">{t.profileModernHd}</option>
                    <option value="retro-pixel">{t.profileRetroPixel}</option>
                    <option value="crt">{t.profileCrt}</option>
                </select>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
                <input
                    type="checkbox"
                    className="w-4 h-4"
                    checked={visual.hdPack}
                    onChange={(e: JSX.TargetedEvent<HTMLInputElement>) =>
                        updateVisual({ hdPack: e.currentTarget.checked })
                    }
                />
                <span className={`${textClass} font-bold`}>{t.hdPackLiquidGlass}</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
                <input
                    type="checkbox"
                    className="w-4 h-4"
                    checked={visual.waterShader}
                    onChange={(e: JSX.TargetedEvent<HTMLInputElement>) =>
                        updateVisual({ waterShader: e.currentTarget.checked })
                    }
                />
                <span className={textClass}>{t.fxWater}</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
                <input
                    type="checkbox"
                    className="w-4 h-4"
                    checked={visual.shadowsAndBloom}
                    onChange={(e: JSX.TargetedEvent<HTMLInputElement>) =>
                        updateVisual({ shadowsAndBloom: e.currentTarget.checked })
                    }
                />
                <span className={textClass}>{t.fxShadowsBloom}</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
                <input
                    type="checkbox"
                    className="w-4 h-4"
                    checked={visual.screenShake}
                    onChange={(e: JSX.TargetedEvent<HTMLInputElement>) =>
                        updateVisual({ screenShake: e.currentTarget.checked })
                    }
                />
                <span className={textClass}>{t.fxScreenShake}</span>
            </label>

            <hr className="border-black/20 my-1" />

            <div className="flex flex-col gap-0.5">
                <label htmlFor="jnb-music-volume" className={`${textClass} flex justify-between`}>
                    <span>{t.musicVolume}</span>
                    <span>{Math.round(audio.musicVolume * 100)}%</span>
                </label>
                <input
                    id="jnb-music-volume"
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(audio.musicVolume * 100)}
                    onInput={(e: JSX.TargetedEvent<HTMLInputElement>) =>
                        updateAudio({ musicVolume: Number(e.currentTarget.value) / 100 })
                    }
                />
            </div>

            <div className="flex flex-col gap-0.5">
                <label htmlFor="jnb-sfx-volume" className={`${textClass} flex justify-between`}>
                    <span>{t.sfxVolume}</span>
                    <span>{Math.round(audio.sfxVolume * 100)}%</span>
                </label>
                <input
                    id="jnb-sfx-volume"
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(audio.sfxVolume * 100)}
                    onInput={(e: JSX.TargetedEvent<HTMLInputElement>) =>
                        updateAudio({ sfxVolume: Number(e.currentTarget.value) / 100 })
                    }
                />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
                <input
                    type="checkbox"
                    className="w-4 h-4"
                    checked={audio.muted}
                    onChange={(e: JSX.TargetedEvent<HTMLInputElement>) =>
                        updateAudio({ muted: e.currentTarget.checked })
                    }
                />
                <span className={textClass}>{t.muteAudio}</span>
            </label>
        </div>
    );
}
