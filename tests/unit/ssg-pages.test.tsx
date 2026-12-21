import { describe, expect, test } from 'bun:test';
import { LocationProvider, prerender, Route, Router } from 'preact-iso';
import About from '../../src/web/pages/about';
import Secrets from '../../src/web/pages/secrets';
import Play from '../../src/web/pages/play';
import Levels from '../../src/web/pages/levels';

async function prerenderRoute(pathname: string, search = '') {
    Object.defineProperty(globalThis, 'location', {
        value: {
            origin: 'https://example.test',
            pathname,
            search,
            href: `https://example.test${pathname}${search}`,
        },
        configurable: true,
        writable: true,
    });

    return prerender(
        <LocationProvider>
            <Router>
                <Route path="/" component={Play} />
                <Route path="/levels/:page?" component={Levels} />
                <Route path="/about" component={About} />
                <Route path="/secrets" component={Secrets} />
            </Router>
        </LocationProvider>
    );
}

describe('Preact SSG compatibility (src/web/pages/)', () => {
    test('prerenders About, Secrets, Play and Levels routes without window', async () => {
        const about = await prerenderRoute('/about');
        const secrets = await prerenderRoute('/secrets');
        const play = await prerenderRoute('/');
        const levels = await prerenderRoute('/levels/1');

        expect(about.html).toContain('Jump');
        expect(secrets.html).toContain('pogostick');
        expect(play.html).toContain('Graphismes WebGL2');
        expect(levels.html).toContain('Levels');
    });
});
