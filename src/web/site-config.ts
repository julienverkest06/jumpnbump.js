const rawBase = (import.meta.env?.BASE_URL as string | undefined) || '/';

export const BASE_URL = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
export const BASE_PATH = BASE_URL === '/' ? '' : BASE_URL.replace(/\/+$/, '');

export function withBase(path: string): string {
    const clean = path.replace(/^\/+/, '');
    return clean ? `${BASE_URL}${clean}` : BASE_URL;
}

export function stripBase(pathname: string): string {
    if (!BASE_PATH) return pathname || '/';
    if (pathname === BASE_PATH || pathname === `${BASE_PATH}/`) return '/';
    if (pathname.startsWith(`${BASE_PATH}/`)) {
        return pathname.slice(BASE_PATH.length) || '/';
    }
    return pathname || '/';
}

export const SITE_URL = (
    (import.meta.env?.VITE_SITE_URL as string | undefined) || 'https://julienverkest06.github.io/jumpnbump.js'
).replace(/\/+$/, '');

export const REPO_URL =
    (import.meta.env?.VITE_REPO_URL as string | undefined) || 'https://github.com/julienverkest06/jumpnbump.js';
