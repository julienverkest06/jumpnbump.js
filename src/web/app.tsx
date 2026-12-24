import { hydrate, lazy, prerender as ssr, LocationProvider, ErrorBoundary, Router, Route } from 'preact-iso';
import type { PageMeta } from './hooks/page-meta';
import { I18nProvider } from './i18n';
import { BASE_PATH, SITE_URL, stripBase, withBase } from './site-config';

import './app.css';

const About = lazy(() => import('./pages/about'));
const Editor = lazy(() => import('./pages/editor'));
const Levels = lazy(() => import('./pages/levels'));
const Play = lazy(() => import('./pages/play'));
const Secrets = lazy(() => import('./pages/secrets'));
const NotFound = () => <div>404 - Not Found</div>;

function App() {
    return (
        <I18nProvider>
            <LocationProvider scope={BASE_PATH || undefined}>
                <ErrorBoundary>
                    <Router>
                        <Route path={withBase('/')} component={Play} />
                        <Route path={withBase('/levels/:page?')} component={Levels} />
                        <Route path={withBase('/editor')} component={Editor} />
                        <Route path={withBase('/about')} component={About} />
                        <Route path={withBase('/secrets')} component={Secrets} />
                        <Route default component={NotFound} />
                    </Router>
                </ErrorBoundary>
            </LocationProvider>
        </I18nProvider>
    );
}

if (typeof window !== 'undefined') {
    const appElement = document.getElementById('app');
    if (appElement) {
        hydrate(<App />, appElement);
    }

    if ('serviceWorker' in navigator && import.meta.env.PROD) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register(withBase('/sw.js')).catch(() => {});
        });
    }
}

function getHeadElements(meta: Partial<PageMeta>) {
    const defaultOgImage = `${SITE_URL}/jump-og.jpg`;
    return [
        { type: 'meta', props: { name: 'description', content: meta.description } },
        { type: 'meta', props: { name: 'keywords', content: meta.keywords?.join(', ') } },

        // Open Graph tags
        { type: 'meta', props: { property: 'og:title', content: meta.ogTitle || meta.title } },
        { type: 'meta', props: { property: 'og:description', content: meta.ogDescription } },
        { type: 'meta', props: { property: 'og:type', content: meta.ogType || 'website' } },
        { type: 'meta', props: { property: 'og:url', content: meta.ogUrl } },
        { type: 'meta', props: { property: 'og:image', content: meta.ogImage || defaultOgImage } },

        // Twitter Card tags
        { type: 'meta', props: { name: 'twitter:card', content: 'summary_large_image' } },
        { type: 'meta', props: { name: 'twitter:title', content: meta.ogTitle || meta.title } },
        { type: 'meta', props: { name: 'twitter:description', content: meta.ogDescription } },
        {
            type: 'meta',
            props: { name: 'twitter:image', content: meta.ogImage || defaultOgImage },
        },

        // Canonical URL
        ...(meta.canonical ? [{ type: 'link', props: { rel: 'canonical', href: meta.canonical } }] : []),

        // Optional robots meta
        ...(meta.robots ? [{ type: 'meta', props: { name: 'robots', content: meta.robots } }] : []),

        // Structured data
        ...(meta.structuredData
            ? [
                  {
                      type: 'script',
                      props: {
                          type: 'application/ld+json',
                          textContent: JSON.stringify(meta.structuredData),
                      },
                  },
              ]
            : []),
    ];
}

export async function prerender(data?: { url?: string }) {
    if (BASE_PATH) {
        const routeUrl = data?.url ?? globalThis.location?.pathname ?? '/';
        const scopedPath = routeUrl.startsWith(BASE_PATH) ? routeUrl : withBase(routeUrl);
        globalThis.location.pathname = scopedPath;
    }

    const { html, links } = await ssr(<App />);
    const normalizedLinks = new Set<string>();
    for (const link of links ?? []) {
        if (/\.dat($|[?#])/i.test(link)) continue;
        normalizedLinks.add(stripBase(link));
    }

    return {
        html,
        links: normalizedLinks,
        head: {
            title: globalThis.title,
            elements: getHeadElements(globalThis.pageMeta || {}),
        },
    };
}
