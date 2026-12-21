import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';

export type Locale = 'fr' | 'en';

export type Translations = {
    navPlay: string;
    navLevels: string;
    navEditor: string;
    navSecrets: string;
    navAbout: string;
    startGame: string;
    changeLevel: string;
    randomLevel: string;
    loadLevelFile: string;
    cardPlay: string;
    cardLevel: string;
    cardOptions: string;
    cardGraphics: string;
    cardControls: string;
    cardGameInfo: string;
    noFlies: string;
    noGore: string;
    noSoundEffects: string;
    noMusicAndSound: string;
    touchControls: string;
    graphicsProfile: string;
    profileModernHd: string;
    profileRetroPixel: string;
    profileCrt: string;
    hdPackLiquidGlass: string;
    fxWater: string;
    fxShadowsBloom: string;
    fxScreenShake: string;
    musicVolume: string;
    sfxVolume: string;
    muteAudio: string;
    rendererBadge: string;
    shortcutsTitle: string;
    shortcutToggleHelp: string;
    shortcutExit: string;
    shortcutFullscreen: string;
    shortcutCycleGraphics: string;
    shortcutToggleMute: string;
};

const DICTIONARIES: Record<Locale, Translations> = {
    fr: {
        navPlay: 'Jouer',
        navLevels: 'Niveaux',
        navEditor: 'Éditeur .dat',
        navSecrets: 'Secrets',
        navAbout: 'À propos',
        startGame: 'Lancer la partie',
        changeLevel: 'Changer de niveau',
        randomLevel: 'Niveau aléatoire',
        loadLevelFile: 'Charger un fichier .dat',
        cardPlay: 'Jouer',
        cardLevel: 'Niveau',
        cardOptions: 'Options',
        cardGraphics: 'Graphismes WebGL2 & Audio',
        cardControls: 'Contrôles',
        cardGameInfo: 'Infos du jeu',
        noFlies: 'Sans mouches',
        noGore: 'Sans sang (No Gore)',
        noSoundEffects: 'Sans bruitages',
        noMusicAndSound: 'Sans musique ni son',
        touchControls: 'Contrôles tactiles (J1)',
        graphicsProfile: 'Profil graphique',
        profileModernHd: 'Moderne HD (WebGL2)',
        profileRetroPixel: 'Rétro Pixel-Perfect (1998)',
        profileCrt: 'CRT Rétro (Scanlines)',
        hdPackLiquidGlass: 'Pack HD Liquid Glass (niveau original)',
        fxWater: 'Eau animée (shader GPU)',
        fxShadowsBloom: 'Ombres portées & Bloom',
        fxScreenShake: 'Tremblement d’impact',
        musicVolume: 'Volume musique',
        sfxVolume: 'Volume bruitages',
        muteAudio: 'Couper le son',
        rendererBadge: 'Moteur de rendu',
        shortcutsTitle: 'Raccourcis clavier',
        shortcutToggleHelp: 'Afficher / masquer cette aide',
        shortcutExit: 'Quitter la manche ou revenir à la sélection de niveau',
        shortcutFullscreen: 'Basculer le plein écran',
        shortcutCycleGraphics: 'Changer le profil graphique WebGL2 (HD / Rétro / CRT)',
        shortcutToggleMute: 'Couper / réactiver le son',
    },
    en: {
        navPlay: 'Play',
        navLevels: 'Levels',
        navEditor: 'DAT Editor',
        navSecrets: 'Secrets',
        navAbout: 'About',
        startGame: 'Start Game',
        changeLevel: 'Change Level',
        randomLevel: 'Random Level',
        loadLevelFile: 'Load Level File',
        cardPlay: 'Play',
        cardLevel: 'Level',
        cardOptions: 'Options',
        cardGraphics: 'WebGL2 Graphics & Audio',
        cardControls: 'Controls',
        cardGameInfo: 'Game Info',
        noFlies: 'No Flies',
        noGore: 'No Gore',
        noSoundEffects: 'No Sound Effects',
        noMusicAndSound: 'No Music and Sound',
        touchControls: 'Touch Controls (P1)',
        graphicsProfile: 'Graphics Profile',
        profileModernHd: 'Modern HD (WebGL2)',
        profileRetroPixel: 'Retro Pixel-Perfect (1998)',
        profileCrt: 'CRT Retro (Scanlines)',
        hdPackLiquidGlass: 'Liquid Glass HD Pack (default level)',
        fxWater: 'Animated Water Shader',
        fxShadowsBloom: 'Drop Shadows & Bloom',
        fxScreenShake: 'Impact Screen-Shake',
        musicVolume: 'Music Volume',
        sfxVolume: 'SFX Volume',
        muteAudio: 'Mute Audio',
        rendererBadge: 'Renderer',
        shortcutsTitle: 'General Shortcuts',
        shortcutToggleHelp: 'Toggles this overlay',
        shortcutExit: 'Exits the current phase or returns to level selection',
        shortcutFullscreen: 'Toggle fullscreen',
        shortcutCycleGraphics: 'Cycle WebGL2 visual profile (HD / Retro / CRT)',
        shortcutToggleMute: 'Toggle mute',
    },
};

const STORAGE_KEY = 'jnb_locale';

type I18nContextValue = {
    locale: Locale;
    setLocale: (next: Locale) => void;
    t: Translations;
};

const I18nContext = createContext<I18nContextValue>({
    locale: 'fr',
    setLocale: () => {},
    t: DICTIONARIES.fr,
});

export function I18nProvider({ children }: { children: ComponentChildren }) {
    // Always initialize deterministically to 'fr' for SSG/hydration parity
    const [locale, setLocaleState] = useState<Locale>('fr');

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored === 'fr' || stored === 'en') {
            setLocaleState(stored);
        }
    }, []);

    const setLocale = (next: Locale) => {
        setLocaleState(next);
        if (typeof window !== 'undefined') {
            window.localStorage.setItem(STORAGE_KEY, next);
            document.documentElement.lang = next;
        }
    };

    return (
        <I18nContext.Provider value={{ locale, setLocale, t: DICTIONARIES[locale] }}>{children}</I18nContext.Provider>
    );
}

export function useI18n() {
    return useContext(I18nContext);
}
