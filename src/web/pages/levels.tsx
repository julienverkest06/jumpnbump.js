import type { JSX } from 'preact';
import { useEffect, useMemo } from 'preact/hooks';
import { Card } from '../components/card';
import { Layout } from '../layout';
import { useLocation, useRoute } from 'preact-iso';
import levelData from '../levels.json';
import debounce from 'debounce';
import { PageMeta, usePageMeta } from '../hooks/page-meta';
import { SITE_URL, withBase } from '../site-config';

const levelsPageMeta: PageMeta = {
    title: "Jump 'n Bump Custom Levels - Download Fan-Made Levels",
    description:
        "Browse and download over 200 custom fan-made levels for Jump 'n Bump. Search by level name or author and enhance your gameplay experience.",
    keywords: [
        "Jump 'n Bump",
        'custom levels',
        'game levels',
        'fan-made levels',
        'level download',
        'retro game levels',
        'multiplayer game levels',
    ],
    ogImage: `${SITE_URL}/levels-og.jpg`,
    ogDescription:
        "Discover and download over 200 custom fan-made levels for the classic multiplayer game Jump 'n Bump. Browse by page or search by creator.",
    ogTitle: "Jump 'n Bump Level Library - Fan-Made Custom Levels",
    ogType: 'website',
    ogUrl: `${SITE_URL}/levels`,
    canonical: `${SITE_URL}/levels`,
    structuredData: {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'CollectionPage',
                name: "Jump 'n Bump Custom Levels",
                description: "Browse and download over 200 custom fan-made levels for the classic game Jump 'n Bump",
                numberOfItems: 256,
                url: `${SITE_URL}/levels`,
                author: {
                    '@type': 'Person',
                    name: 'Jamie Sinclair',
                },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
                    { '@type': 'ListItem', position: 2, name: 'Levels', item: `${SITE_URL}/levels` },
                ],
            },
        ],
    },
};

const matchesNameOrAuthor = (level: { name: string; author: string }, queryStr: string) => {
    const normalized = queryStr.toLowerCase().trim();
    return level.name.toLowerCase().includes(normalized) || level.author.toLowerCase().includes(normalized);
};

export default function Levels() {
    const allLevels = levelData;
    const levelsPerPage = 10;
    const { route } = useLocation();
    const {
        query,
        params: { page },
    } = useRoute();
    const searchQuery = query.search || '';

    const filteredLevels = useMemo(() => {
        if (searchQuery.length > 2) {
            return allLevels.filter((level) => matchesNameOrAuthor(level, searchQuery));
        }
        return allLevels;
    }, [allLevels, searchQuery]);

    const numberOfPages = Math.ceil(filteredLevels.length / levelsPerPage) || 1;
    const rawPage = page ? parseInt(page, 10) : 1;
    const parsedPage = Number.isInteger(rawPage) ? rawPage : 1;
    const currentPage = Math.min(Math.max(parsedPage, 1), numberOfPages);

    const levelsToShow = useMemo(
        () => filteredLevels.slice((currentPage - 1) * levelsPerPage, currentPage * levelsPerPage),
        [filteredLevels, currentPage, levelsPerPage]
    );

    const pageTitle =
        currentPage > 1 && !searchQuery
            ? `Jump 'n Bump Levels - Page ${currentPage} of ${numberOfPages}`
            : levelsPageMeta.title;

    const onPageSelect = (e: JSX.TargetedEvent<HTMLSelectElement>) => {
        const selectedPage = Number(e.currentTarget.value);
        if (Number.isInteger(selectedPage) && selectedPage > 0 && selectedPage <= numberOfPages) {
            route(withBase(`/levels/${selectedPage}`));
        }
    };

    usePageMeta({
        ...levelsPageMeta,
        title: pageTitle,
        ...(searchQuery || currentPage > 1 ? { robots: 'noindex, nofollow' } : {}),
    });

    useEffect(() => {
        if (parsedPage < 1) {
            route(withBase(`/levels/1${searchQuery ? `?search=${searchQuery}` : ''}`), true);
        } else if (parsedPage > numberOfPages) {
            route(withBase(`/levels/${numberOfPages}${searchQuery ? `?search=${searchQuery}` : ''}`), true);
        }
    }, [parsedPage, numberOfPages, searchQuery, route]);

    const onSearchQueryInput = (e: JSX.TargetedEvent<HTMLInputElement>) => {
        const newSearchQuery = e.currentTarget.value;
        route(withBase(`/levels/1${newSearchQuery ? `?search=${newSearchQuery}` : ''}`));
    };

    return (
        <Layout title="Levels">
            <Card title="Jump 'n Bump Levels" className="w-full px-4 md:px-3">
                <p className="text-sm md:text-xs pt-3">
                    Here you can download some of the levels that fans of Jump 'n Bump have made. If you want to add
                    your own, or update the information for a level, please{' '}
                    <a
                        href="https://github.com/jamsinclair/jumpnbump.js/issues/new?title=Level%20Submission%20or%20Update&body=Level%20Name%3A%0A%0AAuthor%3A%0A%0ADescription%3A%0A%0AImage%20URL%20(if%20available)%3A%0A%0AAuthor%20URL%20(if%20available)%3A%0A%0ADAT%20file%20URL%3A%0A%0AAdditional%20Notes%3A"
                        className="text-brainchild-secondary font-bold"
                    >
                        open an issue on GitHub
                    </a>
                    .
                </p>
                <div className="pt-3 flex flex-col md:flex-row justify-between md:items-center gap-1">
                    <div>
                        <input
                            type="text"
                            className="text-sm md:text-xs border-2 border-inset min-w-30 p-1 md:py-0"
                            placeholder="Search by name or author"
                            value={searchQuery}
                            onInput={debounce(onSearchQueryInput, 300)}
                        />
                    </div>
                    <div>
                        <label htmlFor="levels-page-select" className="text-sm md:text-xs font-bold mr-1">
                            Show:
                        </label>
                        <select
                            id="levels-page-select"
                            className="text-sm md:text-xs border-2 border-inset min-w-30 p-1 md:py-0 mt-2 md:mt-0"
                            onChange={onPageSelect}
                            value={currentPage}
                        >
                            {Array.from({ length: numberOfPages }, (_, i) => (
                                <option key={i + 1} value={i + 1}>
                                    Page {i + 1} of {numberOfPages}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
                <div className="flex flex-col gap-6 pt-4">
                    {levelsToShow.length === 0 && <div className="text-center text-sm md:text-xs">No levels found</div>}
                    {levelsToShow.map((level) => (
                        <div key={level.datFile} className="flex flex-col md:flex-row gap-4">
                            <div className="w-full md:w-[40%]">
                                <img
                                    src={withBase(`/levels/${level.imageUrl}`)}
                                    alt={level.name}
                                    loading="lazy"
                                    className="w-full max-w-50 h-auto"
                                />
                            </div>
                            <div className="w-full md:w-[60%] flex flex-col gap-1">
                                <h3 className="font-bold text-md md:text-sm italic">{level.name}</h3>
                                <div className="text-sm md:text-xs">
                                    by:{' '}
                                    {level.authorUrl ? (
                                        <a href={level.authorUrl} className="text-brainchild-secondary font-bold">
                                            {level.author}
                                        </a>
                                    ) : (
                                        <span className="font-bold">{level.author}</span>
                                    )}
                                </div>
                                <ul className="list-none text-sm md:text-xs mt-3">
                                    <li>
                                        <span className="font-bold">Size:</span> {level.size}
                                    </li>
                                    <li>
                                        <span className="font-bold">Description:</span> {level.description}
                                    </li>
                                </ul>
                                <a
                                    href={withBase(`/levels/${level.datFile}`)}
                                    className="text-brainchild-secondary text-sm md:text-xs font-bold mt-1"
                                    download={level.datFile}
                                    target="_blank"
                                >
                                    Download
                                </a>
                            </div>
                        </div>
                    ))}
                </div>
                <div className="flex justify-between items-center pt-4">
                    <div className="w-1/3">
                        {currentPage > 1 && (
                            <a
                                href={withBase(`/levels/${currentPage - 1}`)}
                                className="text-brainchild-secondary text-sm md:text-xs font-bold"
                            >
                                Previous Page
                            </a>
                        )}
                    </div>
                    <div className="w-1/3 text-center">
                        <span className="text-sm md:text-xs">
                            Page {currentPage} of {numberOfPages}
                        </span>
                    </div>
                    <div className="w-1/3 text-right">
                        {currentPage < numberOfPages && (
                            <a
                                href={withBase(`/levels/${currentPage + 1}`)}
                                className="text-brainchild-secondary text-sm md:text-xs font-bold"
                            >
                                Next Page
                            </a>
                        )}
                    </div>
                </div>
            </Card>
        </Layout>
    );
}
