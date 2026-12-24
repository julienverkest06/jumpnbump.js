import { defineConfig } from 'vite';
import { preact } from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';

function normalizeBase(raw?: string): string {
    if (!raw || raw === '/') return '/';
    const trimmed = raw.replace(/^\/+|\/+$/g, '');
    return `/${trimmed}/`;
}

export default defineConfig({
    base: normalizeBase(process.env.VITE_BASE_PATH),
    build: {
        target: 'es2022',
    },
    plugins: [
        preact({
            prerender: {
                enabled: true,
                renderTarget: '#app',
            },
        }),
        tailwindcss(),
    ],
});
