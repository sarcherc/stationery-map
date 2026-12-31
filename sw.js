// Service Worker for 香港文具小店地圖 (Offline Cache & Fast Reload)
const CACHE_NAME = 'stationery-map-v3';
const PRECACHE_URLS = [
    './',
    './index.html',
    './about.html',
    './manifest.webmanifest',
    './favicon.png',
    './stationery.css?v=20261231c',
    './translations.js?v=20261231c',
    './i18n.js?v=20261231c',
    './stationery.js?v=20261231c',
    './share/manifest.json',
    './data/shops.json',
    './data/events.json',
    './images/logo.png',
    './images/stationery_bg.png',
    './images/pin_1.png',
    './images/pin_2.png',
    './images/pin_3.png',
    './images/pin_4.png',
    './images/pin_5.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(PRECACHE_URLS))
            .catch(() => null)
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) =>
                Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
            )
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    // Cache-first for static images
    if (url.pathname.includes('/images/') || url.pathname.endsWith('/favicon.png')) {
        event.respondWith(
            caches.match(req).then((cached) => {
                if (cached) return cached;
                return fetch(req).then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return res;
                });
            })
        );
        return;
    }

    // Network-first with cache fallback for HTML, JS, CSS, JSON
    event.respondWith(
        fetch(req)
            .then((res) => {
                if (res && res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                }
                return res;
            })
            .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
});
