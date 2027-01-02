// --- 香港文具小店地圖主程式 (Stationery Map Main Logic) ---
const SHOPS_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1q1OCwmfDULPzFwB-X6hobEqiz7QTJkyO/gviz/tq?tqx=out:json';
const EVENTS_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1Nch0RpHdftPL4GGANMvLUaL9uFKjzBIoKInhef3wXDk/gviz/tq?tqx=out:json&sheet=event&gid=0';
const STATIC_SHOPS_URL = './data/shops.json';
const STATIC_EVENTS_URL = './data/events.json';
const REPORT_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLScK4UVCy45GkB5FXCCbxondR-MQN4dsReOnAU5dJt9Dsj72rw/viewform';

const STORAGE_WISHLIST_KEY = 'stationery_map_wishlist';
const STORAGE_VISITED_KEY = 'stationery_map_visited';

// 精選香港文具散步路線 (Curated Stationery Walking Trails)
const CURATED_TRAILS = [
    {
        id: 'sham-shui-po',
        area_zh: '九龍 · 深水埗 / 太子',
        area_en: 'Sham Shui Po & Prince Edward',
        title_zh: '深水埗鋼筆與老街文具線',
        title_en: 'Sham Shui Po Pens & Indie Trail',
        desc_zh: '由大南街鋼筆專賣出發，串連樓上文具選物店與老字號街坊文具。',
        desc_en: 'Start at Tai Nan Street fountain pen specialists, winding through indie upstairs shops and neighborhood classics.',
        slugs: ['muze-pens', 'siugreat-stationery', 'many-stationery', 'tigerstationery', 'chi-shing-stationery']
    },
    {
        id: 'kwun-tong',
        area_zh: '九龍東 · 觀塘 / 九龍灣',
        area_en: 'Kwun Tong & Kowloon Bay',
        title_zh: '觀塘工廈文具尋寶線',
        title_en: 'Kwun Tong Industrial Gems Trail',
        desc_zh: '深入觀塘商場與工廈，一次走訪手帳選物店、風格文房具與預約制紙膠帶小店。',
        desc_en: 'Explore Kwun Tong malls and industrial studios for journals, stamps, and appointment-only washi tape gems.',
        slugs: ['papeteri-stationery-kwun-tong', 'mouthyukyuk', 'paperhood', 'circle-tape']
    },
    {
        id: 'cwb-tin-hau',
        area_zh: '港島 · 銅鑼灣 / 天后',
        area_en: 'Causeway Bay & Tin Hau',
        title_zh: '銅鑼灣＋天后文具漫步',
        title_en: 'Causeway Bay & Tin Hau Stroll',
        desc_zh: '輕鬆步行十餘分鐘，由鬧市樓上文房具走到天后地舖御書房。',
        desc_en: 'An easy walk linking cozy Causeway Bay stationery boutiques with Tin Hau street-level favorites.',
        slugs: ['the-tree-stationery', 'journalize', 'papeteri-stationery-tin-hau']
    },
    {
        id: 'central-sheung-wan',
        area_zh: '港島 · 中環 / 上環',
        area_en: 'Central & Sheung Wan',
        title_zh: '中上環懷舊筆店與選物線',
        title_en: 'Central & Sheung Wan Heritage Trail',
        desc_zh: '從中環街市風格文創出發，細味老派鋼筆行、本地經典文具店與日系選物。',
        desc_en: 'From Central Market indie design to heritage pen dealers and Japanese curated stationery.',
        slugs: ['neomu-neomu', 'yat-fat-stationers', 'sincere-stationery', 'kwong-lan-pen-company', 'gift-idea']
    },
    {
        id: 'san-po-kong-mk',
        area_zh: '九龍 · 新蒲崗 / 旺角',
        area_en: 'San Po Kong & Mong Kok',
        title_zh: '新蒲崗＋旺角手帳選物線',
        title_en: 'San Po Kong & Mong Kok Curated Trail',
        desc_zh: '一次收集新蒲崗工廈人氣文房具與旺角上海街／花園商業大廈特色小店。',
        desc_en: 'Combine popular San Po Kong loft stationery studios with Mong Kok indie shops.',
        slugs: ['maru-maru', 'silver-stationery-shop', 'funcolor', 'shiratama-hk']
    },
    {
        id: 'west-kowloon-nt',
        area_zh: '九龍西 · 荔枝角 / 葵興 / 荃灣',
        area_en: 'Lai Chi Kok, Kwai Hing & Tsuen Wan',
        title_zh: '荃灣線工廈文具探索線',
        title_en: 'Tsuen Wan Line Studio Hopping',
        desc_zh: '沿港鐵荃灣線發掘荔枝角、葵興與荃灣的隱世工廈文具房與風格選物店。',
        desc_en: 'Hop along the Tsuen Wan MTR line to discover hidden industrial stationery studios.',
        slugs: ['palette-library', 'nineone-hipster', 'yatbunzi', 'paperjoy-store', 'nocturnal']
    }
];

let myMap = null;
let markersLayer = null;
let eventsLayer = null;
let trailPolyline = null;
let userMarker = null;
let locateBtnEl = null;

let allMarkers = [];
let eventMarkers = [];
let shareManifest = {};
let highlightedShopKey = '';
let rawShops = [];
let currentShops = [];
let shopsLoadState = 'idle'; // 'idle' | 'loading' | 'loaded' | 'error'
let eventsLoadState = 'idle';

// Phase 2 & 3 state
let searchQuery = '';
let activePocket = 'all'; // 'all' | 'wishlist' | 'visited' | 'unvisited'
let userCoords = null; // { lat, lng }
let sharedListSet = null; // Set of slugs/keys when viewing a friend's shared list
let sharedListMode = ''; // 'wishlist' | 'visited' | ''
let pendingScrollHighlight = false;
let activeTrailId = '';
let showEventsOnMap = true;
let lastSurpriseKey = '';

const wishlistSet = readStoredSet(STORAGE_WISHLIST_KEY);
const visitedSet = readStoredSet(STORAGE_VISITED_KEY);

// Canonical key -> localized label / count caches
let globalRegionDistrictsMap = {};
let globalRegionLabels = {};
let globalDistrictLabels = {};
let globalCategoryLabels = {};
let globalDistrictCounts = {};
let globalCategoryCounts = {};

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
        return await fetch(url, controller ? { ...options, signal: controller.signal } : options);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

function readStoredSet(storageKey) {
    try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
    } catch (err) {
        return new Set();
    }
}

function saveStoredSet(storageKey, set) {
    try {
        localStorage.setItem(storageKey, JSON.stringify(Array.from(set)));
    } catch (err) {
        // Ignore storage errors in restricted browsing modes
    }
}

function getLang() {
    return window.currentLang || 'zh';
}

function tr(key, fallback = '') {
    if (typeof window.t === 'function') return window.t(key, fallback);
    if (typeof translations !== 'undefined') {
        const dict = translations[getLang()] || translations.zh || {};
        return dict[key] ?? fallback;
    }
    return fallback;
}

function trFmt(key, vars = {}, fallback = '') {
    let text = tr(key, fallback);
    for (const [k, v] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
    return text;
}

function trackEvent(name, params = {}) {
    if (typeof gtag === 'function') {
        gtag('event', name, params);
    }
}

function getShopKey(shop) {
    return `${(shop.Name || '').trim()}|${(shop.Address || '').trim()}`;
}

function getShopId(shop) {
    return shop._slug || shop._key || getShopKey(shop);
}

function isInSet(set, shop) {
    if (!shop) return false;
    return (shop._slug && set.has(shop._slug)) || (shop._key && set.has(shop._key));
}

function isWishlisted(shop) {
    return isInSet(wishlistSet, shop);
}

function isVisited(shop) {
    return isInSet(visitedSet, shop);
}

function toggleSetMembership(set, storageKey, shop) {
    const id = getShopId(shop);
    const existed = isInSet(set, shop);
    if (existed) {
        if (shop._slug) set.delete(shop._slug);
        if (shop._key) set.delete(shop._key);
    } else {
        set.add(id);
    }
    saveStoredSet(storageKey, set);
    return !existed;
}

function safeText(t) {
    return (t ?? '').toString();
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sanitizeUrl(url) {
    const trimmed = String(url ?? '').trim();
    if (!trimmed) return '';
    if (/^(https?:\/\/|\.\/|\/(?!\/))/i.test(trimmed)) {
        return trimmed;
    }
    if (/^[a-z0-9_.-]+(?:\/[^\s]*)?$/i.test(trimmed) && !/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
        return trimmed;
    }
    return '';
}

function splitDistrictPair(raw) {
    const text = safeText(raw).trim();
    if (!text) return ['', ''];
    const parts = text.split(/[,，]\s*/).map(p => p.trim()).filter(Boolean);
    return [parts[0] || '', parts[1] || ''];
}

function getShopDisplayName(shop) {
    const lang = getLang();
    return (lang === 'en' && shop['Name(English)']) ? shop['Name(English)'] : shop['Name'];
}

function getShopAddress(shop) {
    const lang = getLang();
    return (lang === 'en' && shop['Address_en']) ? shop['Address_en'] : shop['Address'];
}

function getShopCategoryLabel(shop) {
    const lang = getLang();
    return (lang === 'en' && shop['Category_en']) ? shop['Category_en'] : shop['Category'];
}

function getShopRemark(shop) {
    const lang = getLang();
    return (lang === 'en' && shop['Remark_en']) ? shop['Remark_en'] : shop['Remark'];
}

function getShopShareUrl(shop) {
    const baseUrl = window.location.origin + window.location.pathname;
    if (shop._slug) {
        return new URL(`share/${shop._slug}.html`, baseUrl).href;
    }
    return new URL(`?shop=${encodeURIComponent(shop._key || getShopKey(shop))}`, baseUrl).href;
}

// --- Haversine distance helpers ---
function calculateDistanceKm(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(km) {
    if (!Number.isFinite(km)) return '';
    if (km < 1) {
        const meters = Math.max(10, Math.round((km * 1000) / 10) * 10);
        return `${meters} m`;
    }
    return `${km.toFixed(1)} km`;
}

function recomputeShopDistances() {
    if (!userCoords) return;
    rawShops.forEach(shop => {
        const lat = parseFloat(shop.Lat);
        const lng = parseFloat(shop.Lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
            shop._distanceKm = calculateDistanceKm(userCoords.lat, userCoords.lng, lat, lng);
        } else {
            shop._distanceKm = Infinity;
        }
    });
}

function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            resolve();
        } catch (err) {
            reject(err);
        } finally {
            ta.remove();
        }
    });
}

function showToast(message) {
    let toast = document.getElementById('share-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'share-toast';
        toast.className = 'share-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
        toast.classList.remove('visible');
    }, 2600);
}
const showShareToast = showToast;

function fallbackCopyShareLink(shareUrl, toastMsg) {
    copyTextToClipboard(shareUrl)
        .then(() => showToast(toastMsg || tr('shareCopied', '已複製分享連結！')))
        .catch(() => window.prompt(tr('shareCopyLink', '複製連結'), shareUrl));
}

function shareShop(shop) {
    const shareUrl = getShopShareUrl(shop);
    const zhName = shop['Name'] || '';
    const enName = shop['Name(English)'] || '';
    const displayName = (getLang() === 'en' && enName)
        ? enName
        : (enName && enName !== zhName ? `${zhName} ${enName}` : zhName);
    const address = getShopAddress(shop) || '';
    const category = getShopCategoryLabel(shop) || '';

    const shareTitle = `${displayName}｜${getLang() === 'en' ? 'HK Indie Stationery Map' : '香港文具小店地圖'}`;
    const shareText = [displayName, category, address].filter(Boolean).join(' · ');

    trackEvent('shop_share', { shop_name: zhName || enName, shop_slug: shop._slug || '' });

    if (typeof navigator.share === 'function') {
        navigator.share({ title: shareTitle, text: shareText, url: shareUrl }).catch((err) => {
            if (err && err.name === 'AbortError') return;
            fallbackCopyShareLink(shareUrl);
        });
        return;
    }

    fallbackCopyShareLink(shareUrl);
}

function copyShopAddress(shop) {
    const addr = getShopAddress(shop);
    if (!addr) return;
    trackEvent('copy_address', { shop_name: shop.Name || '' });
    copyTextToClipboard(addr)
        .then(() => showToast(tr('addressCopiedToast', '已複製地址！')))
        .catch(() => window.prompt(tr('copyAddressBtn', '複製地址'), addr));
}

function shareMyList() {
    let mode = '';
    let ids = [];

    if (activePocket === 'visited') {
        mode = 'visited';
        ids = rawShops.filter(isVisited).map(getShopId);
    } else if (activePocket === 'wishlist') {
        mode = 'wishlist';
        ids = rawShops.filter(isWishlisted).map(getShopId);
    } else {
        const wishIds = rawShops.filter(isWishlisted).map(getShopId);
        const visIds = rawShops.filter(isVisited).map(getShopId);
        if (wishIds.length > 0) {
            mode = 'wishlist';
            ids = wishIds;
        } else if (visIds.length > 0) {
            mode = 'visited';
            ids = visIds;
        }
    }

    if (ids.length === 0) {
        showToast(tr('shareMyListEmpty', '先收藏「想去」或標記「去過了」再分享吧！'));
        return;
    }

    const baseUrl = window.location.origin + window.location.pathname;
    const url = new URL(baseUrl);
    url.searchParams.set('list', ids.join(','));
    if (mode) url.searchParams.set('mode', mode);
    const shareUrl = url.href;

    trackEvent('share_my_list', { mode, count: ids.length });

    const title = getLang() === 'en'
        ? `My HK Stationery List (${ids.length} stores)`
        : `我的香港文具小店清單（${ids.length} 間）`;

    if (typeof navigator.share === 'function') {
        navigator.share({ title, url: shareUrl }).catch((err) => {
            if (err && err.name === 'AbortError') return;
            fallbackCopyShareLink(shareUrl, tr('shareMyListCopied', '已複製我的清單連結！'));
        });
        return;
    }

    fallbackCopyShareLink(shareUrl, tr('shareMyListCopied', '已複製我的清單連結！'));
}

// 1. 全域只 Declare 一次圖片路徑 (統一管理，以後改圖/加類別淨係改呢度)
const GLOBAL_CATEGORY_PINS = {
    '文具選物店': './images/pin_1.png',
    '民生文具店': './images/pin_2.png',
    '風格文具店': './images/pin_3.png',
    '筆店': './images/pin_4.png',
    '文具博物館': './images/pin_5.png',
    'default': './images/pin_1.png'
};

// 2. 共用圖釘錨點設定（圖片左下角為鉛筆尖釘）
const commonIconOptions = {
    iconSize: [50, 50],
    iconAnchor: [0, 50],
    popupAnchor: [0, -50]
};

// 3. 安全生成地圖用嘅 L.icon 字典（避免冇載入 Leaflet 嘅頁面報錯）
const categoryIcons = {};
if (typeof L !== 'undefined') {
    for (const [catName, imgPath] of Object.entries(GLOBAL_CATEGORY_PINS)) {
        categoryIcons[catName] = L.icon({ iconUrl: imgPath, ...commonIconOptions });
    }
}

function createIcon(type = 'web', strokeColor = 'rgb(69, 28, 3)', filled = false, size = 18) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('ui-icon');
    svg.style.transition = 'stroke 0.2s ease, fill 0.2s ease';

    svg.setAttribute('fill', filled ? strokeColor : 'none');
    svg.setAttribute('stroke', strokeColor);
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    if (type === 'share') {
        const coords = [
            [18, 5, 3],
            [6, 12, 3],
            [18, 19, 3]
        ];
        coords.forEach(([cx, cy, r]) => {
            const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            c.setAttribute('cx', cx);
            c.setAttribute('cy', cy);
            c.setAttribute('r', r);
            svg.appendChild(c);
        });
        [
            [8.59, 13.51, 15.42, 17.49],
            [15.41, 6.51, 8.59, 10.49]
        ].forEach(([x1, y1, x2, y2]) => {
            const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            l.setAttribute('x1', x1);
            l.setAttribute('y1', y1);
            l.setAttribute('x2', x2);
            l.setAttribute('y2', y2);
            svg.appendChild(l);
        });
        return svg;
    }

    if (type === 'copy') {
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', '9');
        rect.setAttribute('y', '9');
        rect.setAttribute('width', '13');
        rect.setAttribute('height', '13');
        rect.setAttribute('rx', '2');
        rect.setAttribute('ry', '2');
        svg.appendChild(rect);
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');
        svg.appendChild(p);
        return svg;
    }

    if (type === 'pin') {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z');
        svg.appendChild(p);
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('cx', '12');
        c.setAttribute('cy', '10');
        c.setAttribute('r', '3');
        svg.appendChild(c);
        return svg;
    }

    if (type === 'check') {
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', '12');
        circle.setAttribute('cy', '12');
        circle.setAttribute('r', '9');
        svg.appendChild(circle);
        const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        poly.setAttribute('points', '9 12 11 14 15 10');
        if (filled) poly.setAttribute('stroke', '#ffffff');
        svg.appendChild(poly);
        return svg;
    }

    if (type === 'calendar') {
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', '3');
        rect.setAttribute('y', '4');
        rect.setAttribute('width', '18');
        rect.setAttribute('height', '18');
        rect.setAttribute('rx', '2');
        rect.setAttribute('ry', '2');
        svg.appendChild(rect);
        [
            [16, 2, 16, 6],
            [8, 2, 8, 6],
            [3, 10, 21, 10]
        ].forEach(([x1, y1, x2, y2]) => {
            const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            l.setAttribute('x1', x1);
            l.setAttribute('y1', y1);
            l.setAttribute('x2', x2);
            l.setAttribute('y2', y2);
            svg.appendChild(l);
        });
        return svg;
    }

    if (type === 'download') {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4');
        svg.appendChild(p);
        const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        poly.setAttribute('points', '7 10 12 15 17 10');
        svg.appendChild(poly);
        const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l.setAttribute('x1', '12');
        l.setAttribute('y1', '15');
        l.setAttribute('x2', '12');
        l.setAttribute('y2', '3');
        svg.appendChild(l);
        return svg;
    }

    if (type === 'book') {
        const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p1.setAttribute('d', 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20');
        svg.appendChild(p1);
        const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p2.setAttribute('d', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z');
        svg.appendChild(p2);
        return svg;
    }

    if (type === 'ticket') {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z');
        svg.appendChild(p);
        [
            [13, 5, 13, 7],
            [13, 17, 13, 19],
            [13, 11, 13, 13]
        ].forEach(([x1, y1, x2, y2]) => {
            const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            l.setAttribute('x1', x1);
            l.setAttribute('y1', y1);
            l.setAttribute('x2', x2);
            l.setAttribute('y2', y2);
            svg.appendChild(l);
        });
        return svg;
    }

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    if (type === 'heart') {
        path.setAttribute('d', 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z');
    } else if (type === 'ig') {
        path.setAttribute('d', 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm5 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm6.5-.75a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5z');
    } else if (type === 'blog') {
        path.setAttribute('d', 'M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z');
    } else {
        path.setAttribute('d', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 0s-4 3-4 10 4 10 4 10 4-3 4-10-4-10-4-10zm-9 10h18');
    }

    svg.appendChild(path);
    return svg;
}

function updateUserLocationMarker(lat, lng, panMap = false) {
    if (!myMap || typeof L === 'undefined') return;
    if (userMarker) {
        myMap.removeLayer(userMarker);
    }

    userMarker = L.circleMarker([lat, lng], {
        radius: 8,
        fillColor: '#e67e22',
        color: '#fff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9
    }).addTo(myMap);

    const locText = escapeHtml(tr('youAreHere', '你喺呢度！'));
    userMarker.bindPopup(`<div class="user-location-popup">${locText}</div>`);
    if (panMap) {
        myMap.setView([lat, lng], Math.max(myMap.getZoom(), 15));
        userMarker.openPopup();
    }
}

function requestUserLocation({ sortByDistance = false, panMap = false } = {}) {
    if (!navigator.geolocation) {
        showToast(tr('locateError', '無法獲取位置，請檢查瀏覽器權限設定。'));
        if (sortByDistance && sortNameEl && sortNameEl.value === 'nearest') {
            sortNameEl.value = 'asc';
        }
        return;
    }

    showToast(tr('locatingToast', '正在定位以計算距離…'));

    navigator.geolocation.getCurrentPosition(
        (pos) => {
            userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            recomputeShopDistances();
            updateUserLocationMarker(userCoords.lat, userCoords.lng, panMap);

            if (sortByDistance && sortNameEl) {
                sortNameEl.value = 'nearest';
            }
            updateNearbyButtonState();

            const nearbyCount = rawShops.filter(s => Number.isFinite(s._distanceKm) && s._distanceKm <= 2).length;
            if (nearbyCount > 0) {
                showToast(trFmt('nearbyFoundToast', { count: nearbyCount }, `附近 2 公里內有 ${nearbyCount} 間文具小店！`));
            } else {
                showToast(tr('nearbyNoneToast', '已定位！已為你計算各小店距離。'));
            }

            trackEvent('locate_user', { nearby_2km_count: nearbyCount, sort_by_distance: sortByDistance });
            applyAndRender();
        },
        () => {
            showToast(tr('locateError', '無法獲取位置，請檢查瀏覽器權限設定。'));
            if (sortByDistance && !userCoords && sortNameEl && sortNameEl.value === 'nearest') {
                sortNameEl.value = 'asc';
                updateNearbyButtonState();
            }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
}

function initMap() {
    if (typeof L === 'undefined') return;
    const mapContainer = document.getElementById('leaflet-map');
    if (!mapContainer) return;

    myMap = L.map('leaflet-map').setView([22.3193, 114.1694], 11);
    myMap.zoomControl.setPosition('topright');

    L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors, Tiles style by HOT',
        detectRetina: true
    }).addTo(myMap);

    markersLayer = L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 30,
        spiderfyOnMaxZoom: true,
        disableClusteringAtZoom: 16
    }).addTo(myMap);

    eventsLayer = L.layerGroup().addTo(myMap);

    const zoomControl = document.querySelector('.leaflet-control-zoom');
    if (zoomControl) {
        const locateBtn = document.createElement('a');
        locateBtn.href = '#';
        locateBtn.className = 'leaflet-locate-btn';
        locateBtn.title = tr('locateBtnTitle', '顯示我的位置');
        locateBtn.setAttribute('aria-label', locateBtn.title);
        locateBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"></polygon></svg>`;

        locateBtn.addEventListener('click', (e) => {
            e.preventDefault();
            requestUserLocation({ sortByDistance: false, panMap: true });
        });

        zoomControl.appendChild(locateBtn);
        locateBtnEl = locateBtn;
    }

    if (userCoords) {
        updateUserLocationMarker(userCoords.lat, userCoords.lng, false);
    }

    myMap.on('popupopen', (e) => {
        const el = e.popup?.getElement?.();
        const img = el?.querySelector?.('.popup-logo');
        if (img && !img.complete) {
            img.addEventListener('load', () => e.popup.update(), { once: true });
        }
    });
}

function buildPopupHtml(s) {
    const navText = escapeHtml(tr('navBtn', 'Google Maps 導航'));
    const shareLabel = escapeHtml(tr('shareBtn', '分享小店'));
    const copyLabel = escapeHtml(tr('copyAddressBtn', '複製地址'));
    const reportLabel = escapeHtml(tr('reportOutdatedLink', '資訊有誤或已搬遷？回報更新'));

    const wishActive = isWishlisted(s);
    const visActive = isVisited(s);
    const wishLabel = escapeHtml(tr(wishActive ? 'wishlistRemove' : 'wishlistAdd'));
    const visLabel = escapeHtml(tr(visActive ? 'visitedRemove' : 'visitedAdd'));

    const shopName = escapeHtml(getShopDisplayName(s));
    const address = escapeHtml(getShopAddress(s));
    const category = escapeHtml(getShopCategoryLabel(s));
    const remarkText = escapeHtml(getShopRemark(s));

    const logoUrl = sanitizeUrl(s.Logo);
    const logoHtml = logoUrl
        ? `<img class="popup-logo" src="${escapeHtml(logoUrl)}" alt="${shopName} logo" loading="lazy" onerror="this.style.display='none'">`
        : '';

    const distText = (userCoords && Number.isFinite(s._distanceKm))
        ? `<span class="popup-distance">${createIcon('pin', '#1f5c2d', false, 12).outerHTML} ${escapeHtml(formatDistance(s._distanceKm))}</span>`
        : '';

    const mapUrl = sanitizeUrl(s.MapSite);
    const webUrl = sanitizeUrl(s.Website);
    const igUrl = sanitizeUrl(s.IG);
    const blogUrl = sanitizeUrl(s.Blog);

    const webIconHtml = createIcon('web', '#1e88e5').outerHTML;
    const igIconHtml = createIcon('ig', '#e4405f').outerHTML;
    const blogIconHtml = createIcon('blog', '#e67e22').outerHTML;
    const shareIconHtml = createIcon('share', '#6e380b').outerHTML;
    const copyIconHtml = createIcon('copy', '#6e380b').outerHTML;
    const heartIconHtml = createIcon('heart', wishActive ? '#e03e52' : '#6e380b', wishActive).outerHTML;
    const checkIconHtml = createIcon('check', visActive ? '#2e7d32' : '#6e380b', visActive).outerHTML;

    const navBtn = mapUrl
        ? `<a href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer" class="popup-nav-btn" data-track="map_nav" data-shop-name="${shopName}">${navText}</a>`
        : '';
    const webBtn = webUrl
        ? `<a href="${escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer" class="popup-icon-btn" title="Website" aria-label="Website" data-track="website" data-shop-name="${shopName}">${webIconHtml}</a>`
        : '';
    const igBtn = igUrl
        ? `<a href="${escapeHtml(igUrl)}" target="_blank" rel="noopener noreferrer" class="popup-icon-btn" title="Instagram" aria-label="Instagram" data-track="instagram" data-shop-name="${shopName}">${igIconHtml}</a>`
        : '';
    const blogBtn = blogUrl
        ? `<a href="${escapeHtml(blogUrl)}" target="_blank" rel="noopener noreferrer" class="popup-icon-btn" title="Blog / Article" aria-label="Blog / Article" data-track="blog" data-shop-name="${shopName}">${blogIconHtml}</a>`
        : '';
    const copyBtn = address
        ? `<button type="button" class="popup-icon-btn map-copy-addr-btn" data-shop-key="${escapeHtml(s._key)}" title="${copyLabel}" aria-label="${copyLabel}">${copyIconHtml}</button>`
        : '';
    const shareBtn = `<button type="button" class="map-share-btn" data-shop-key="${escapeHtml(s._key)}" title="${shareLabel}" aria-label="${shareLabel}">${shareIconHtml}</button>`;

    const pocketButtons = `
        <div class="popup-pocket-row">
            <button type="button" class="popup-pocket-btn map-wishlist-btn ${wishActive ? 'is-wishlisted' : ''}" data-shop-key="${escapeHtml(s._key)}" aria-pressed="${wishActive ? 'true' : 'false'}" title="${wishLabel}">
                ${heartIconHtml}
                <span>${escapeHtml(tr('chipWishlist', '想去'))}</span>
            </button>
            <button type="button" class="popup-pocket-btn map-visited-btn ${visActive ? 'is-visited' : ''}" data-shop-key="${escapeHtml(s._key)}" aria-pressed="${visActive ? 'true' : 'false'}" title="${visLabel}">
                ${checkIconHtml}
                <span>${escapeHtml(tr('chipVisited', '去過了'))}</span>
            </button>
        </div>
    `;

    return `
        <div class="shop-popup">
            ${logoHtml}
            <h3 class="popup-title">${shopName}</h3>
            <div class="popup-meta-row">
                ${category ? `<span class="popup-category">${category}</span>` : ''}
                ${distText}
            </div>
            ${address ? `<p class="popup-address">${address}</p>` : ''}
            ${remarkText ? `<p class="popup-remark">* ${remarkText}</p>` : ''}
            ${pocketButtons}
            <div class="popup-actions">
                ${navBtn}
                ${webBtn}
                ${igBtn}
                ${blogBtn}
                ${copyBtn}
                ${shareBtn}
            </div>
            <div class="popup-report-row">
                <a href="${escapeHtml(REPORT_FORM_URL)}" target="_blank" rel="noopener noreferrer" class="popup-report-link" data-track="report_outdated" data-shop-name="${shopName}">${reportLabel}</a>
            </div>
        </div>
    `;
}

function updateMap(shops) {
    if (typeof L === 'undefined' || !document.getElementById('leaflet-map')) return;
    if (!myMap) initMap();
    if (!markersLayer) return;

    markersLayer.clearLayers();
    allMarkers = [];

    shops.forEach(s => {
        const lat = parseFloat(s.Lat);
        const lng = parseFloat(s.Lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        const rawCategory = (s['Category'] || '').trim();
        const selectedIcon = categoryIcons[rawCategory] || categoryIcons['default'];
        const marker = L.marker([lat, lng], { icon: selectedIcon });

        marker.bindPopup(() => buildPopupHtml(s), {
            autoPanPaddingTopLeft: L.point(16, 100),
            autoPanPaddingBottomRight: L.point(16, 20)
        });
        marker.shopData = s;
        markersLayer.addLayer(marker);
        allMarkers.push(marker);
    });
}

function fitMapToCurrentMarkers() {
    if (!myMap || allMarkers.length === 0) return;
    if (allMarkers.length === 1) {
        const target = allMarkers[0];
        markersLayer.zoomToShowLayer(target, () => {
            myMap.setView(target.getLatLng(), Math.max(myMap.getZoom(), 16));
            target.openPopup();
        });
        return;
    }
    const group = L.featureGroup(allMarkers);
    myMap.fitBounds(group.getBounds().pad(0.18), { maxZoom: 15 });
}

// --- Sticky offset calculation ---
function updateStickyOffsets() {
    const header = document.querySelector('header');
    const tabs = document.querySelector('.tabs');
    const headerH = header ? header.offsetHeight : 0;
    const tabsH = tabs ? tabs.offsetHeight : 0;
    document.documentElement.style.setProperty('--header-h', headerH + 'px');
    document.documentElement.style.setProperty('--controls-top', (headerH + tabsH) + 'px');
}

// --- Google Visualization Table helpers (header-aware with index fallback) ---
function parseGvizResponse(text) {
    const jsonText = text
        .trim()
        .replace(/^\/\*O_o\*\/\s*/g, '')
        .replace(/^google\.visualization\.Query\.setResponse\(/, '')
        .replace(/\);?$/, '');
    return JSON.parse(jsonText);
}

function normalizeHeader(h) {
    return safeText(h).trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildColumnMap(table, headerAliases, fallbackIndices) {
    const cols = table?.cols || [];
    const rows = table?.rows || [];
    const labelToIndex = {};
    let hasColLabels = false;

    cols.forEach((col, idx) => {
        const label = normalizeHeader(col?.label);
        if (label) {
            hasColLabels = true;
            labelToIndex[label] = idx;
        }
    });

    let skipFirstRow = false;
    if (!hasColLabels && rows.length > 0) {
        const firstRowCells = rows[0]?.c || [];
        const firstRowMap = {};
        firstRowCells.forEach((cell, idx) => {
            const val = normalizeHeader(cell?.v);
            if (val) firstRowMap[val] = idx;
        });
        const knownHits = Object.values(headerAliases).flat().filter(alias => alias in firstRowMap);
        if (knownHits.length >= 2) {
            Object.assign(labelToIndex, firstRowMap);
            skipFirstRow = true;
        }
    }

    const colMap = {};
    for (const [field, aliases] of Object.entries(headerAliases)) {
        let foundIdx = fallbackIndices[field];
        for (const alias of aliases) {
            if (alias in labelToIndex) {
                foundIdx = labelToIndex[alias];
                break;
            }
        }
        colMap[field] = foundIdx;
    }

    return { colMap, skipFirstRow };
}

function readCellStr(row, idx) {
    if (idx === undefined || idx === null || !row?.c || !row.c[idx]) return '';
    const v = row.c[idx].v;
    return v === null || v === undefined ? '' : String(v).trim();
}

// --- DOM References ---
const sortNameEl = document.getElementById('sort-name');
const filterRegionEl = document.getElementById('filter-region');
const filterDistrictEl = document.getElementById('filter-district');
const filterCategoryEl = document.getElementById('filter-category');
const cardsEl = document.getElementById('cards');
const customDropdownEl = document.getElementById('custom-map-dropdown');
const shopSearchInput = document.getElementById('shop-search-input');
const shopSearchClear = document.getElementById('shop-search-clear');
const mapSearchInput = document.getElementById('map-search-input');
const mapSearchClear = document.getElementById('map-search-clear');
const nearbySortBtn = document.getElementById('nearby-sort-btn');
const resetFiltersBtn = document.getElementById('reset-filters-btn');
const resultsCountText = document.getElementById('results-count-text');
const sharedListBanner = document.getElementById('shared-list-banner');
const sharedListText = document.getElementById('shared-list-text');
const exitSharedListBtn = document.getElementById('exit-shared-list-btn');

// --- Tab switching & Map <-> List bidirectional jump ---
function switchTab(tab) {
    const tabBtns = document.querySelectorAll('.tab-btn[data-tab]');
    const views = {
        map: document.getElementById('view-map'),
        list: document.getElementById('view-list'),
        event: document.getElementById('view-event'),
        add: document.getElementById('view-add')
    };
    if (!views[tab]) return;

    tabBtns.forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    Object.entries(views).forEach(([name, view]) => {
        if (view) view.classList.toggle('active', name === tab);
    });

    if (tab === 'map' && myMap) {
        setTimeout(() => myMap.invalidateSize(), 100);
    }

    if (tab === 'list' && pendingScrollHighlight && highlightedShopKey) {
        pendingScrollHighlight = false;
        setTimeout(() => {
            const targetCard = cardsEl?.querySelector('.card-highlight');
            if (targetCard) {
                targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 80);
    }
}

function focusShopOnMap(shop) {
    if (!shop) return;
    highlightedShopKey = shop._key;

    // Ensure the shop is visible on the map
    if (!currentShops.some(s => s._key === shop._key)) {
        resetAllFilters({ silent: true });
    }

    switchTab('map');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    trackEvent('view_on_map', { shop_name: shop.Name || '' });

    setTimeout(() => {
        if (myMap) myMap.invalidateSize();
        const targetMarker = allMarkers.find(m => m.shopData && m.shopData._key === shop._key);
        if (targetMarker && myMap && markersLayer) {
            markersLayer.zoomToShowLayer(targetMarker, () => {
                myMap.setView(targetMarker.getLatLng(), Math.max(myMap.getZoom(), 16), { animate: false });
                targetMarker.openPopup();
            });
        }
    }, 140);
}

// --- Pocket UI (Wishlist / Visited counts & progress) ---
function updatePocketUI() {
    const total = rawShops.length;
    const wishCount = rawShops.filter(isWishlisted).length;
    const visCount = rawShops.filter(isVisited).length;
    const unvisCount = Math.max(0, total - visCount);
    const pct = total > 0 ? Math.round((visCount / total) * 100) : 0;

    const elAll = document.getElementById('chip-count-all');
    const elWish = document.getElementById('chip-count-wishlist');
    const elVis = document.getElementById('chip-count-visited');
    const elUnvis = document.getElementById('chip-count-unvisited');
    if (elAll) elAll.textContent = String(total);
    if (elWish) elWish.textContent = String(wishCount);
    if (elVis) elVis.textContent = String(visCount);
    if (elUnvis) elUnvis.textContent = String(unvisCount);

    const progressText = document.getElementById('visited-progress-text');
    const progressFill = document.getElementById('visited-progress-fill');
    if (progressText) {
        progressText.textContent = trFmt('progressLabel', { visited: visCount, total, pct }, `去過了 ${visCount} / ${total} 間（${pct}%）`);
    }
    if (progressFill) {
        progressFill.style.width = `${pct}%`;
    }

    document.querySelectorAll('.pocket-chip').forEach(chip => {
        const isActive = chip.dataset.pocket === activePocket;
        chip.classList.toggle('active', isActive);
        chip.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
}

function updateSharedListBanner() {
    if (!sharedListBanner || !sharedListText) return;
    if (!sharedListSet || sharedListSet.size === 0) {
        sharedListBanner.hidden = true;
        return;
    }

    const matchedCount = rawShops.filter(s => isInSet(sharedListSet, s)).length;
    const key = sharedListMode === 'wishlist'
        ? 'sharedListBannerWishlist'
        : sharedListMode === 'visited'
            ? 'sharedListBannerVisited'
            : 'sharedListBannerGeneric';

    sharedListText.textContent = trFmt(key, { count: matchedCount }, `正在查看朋友分享的文具小店清單（${matchedCount} 間小店）`);
    sharedListBanner.hidden = false;
}

function updateNearbyButtonState() {
    if (!nearbySortBtn) return;
    const isNearest = Boolean(userCoords && sortNameEl && sortNameEl.value === 'nearest');
    nearbySortBtn.classList.toggle('active', isNearest);
    nearbySortBtn.setAttribute('aria-pressed', isNearest ? 'true' : 'false');
}

function hasActiveFilters() {
    return Boolean(
        searchQuery.trim() ||
        (filterCategoryEl && filterCategoryEl.value) ||
        (filterRegionEl && filterRegionEl.value) ||
        (filterDistrictEl && filterDistrictEl.value) ||
        activePocket !== 'all' ||
        activeTrailId ||
        (sharedListSet && sharedListSet.size > 0)
    );
}

function updateResultsSummary() {
    if (resultsCountText) {
        if (shopsLoadState === 'loaded') {
            resultsCountText.textContent = trFmt(
                'resultsCount',
                { shown: currentShops.length, total: rawShops.length },
                `顯示 ${currentShops.length} / ${rawShops.length} 間小店`
            );
        } else {
            resultsCountText.textContent = '';
        }
    }
    if (resetFiltersBtn) {
        resetFiltersBtn.hidden = !hasActiveFilters();
    }
}

function setSearchQuery(value, sourceEl = null) {
    searchQuery = value || '';
    const trimmed = searchQuery.trim();

    if (shopSearchInput && shopSearchInput !== sourceEl) {
        shopSearchInput.value = searchQuery;
    }
    if (mapSearchInput && mapSearchInput !== sourceEl) {
        mapSearchInput.value = searchQuery;
    }
    if (shopSearchClear) shopSearchClear.hidden = !trimmed;
    if (mapSearchClear) mapSearchClear.hidden = !trimmed;

    if (shopsLoadState === 'loaded') {
        applyAndRender();
    }
}

function clearSharedListMode() {
    sharedListSet = null;
    sharedListMode = '';
    updateSharedListBanner();
    try {
        const url = new URL(window.location.href);
        url.searchParams.delete('list');
        url.searchParams.delete('mode');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch (err) {
        // Ignore history API restrictions
    }
}

function resetAllFilters({ silent = false } = {}) {
    searchQuery = '';
    if (shopSearchInput) shopSearchInput.value = '';
    if (mapSearchInput) mapSearchInput.value = '';
    if (shopSearchClear) shopSearchClear.hidden = true;
    if (mapSearchClear) mapSearchClear.hidden = true;

    activePocket = 'all';
    if (sharedListSet) clearSharedListMode();
    if (activeTrailId) clearActiveTrail({ silent: true });

    if (filterCategoryEl) filterCategoryEl.value = '';
    if (filterRegionEl) filterRegionEl.value = '';
    populateDistrictDropdown('', '');
    syncCustomMapDropdown();
    updatePocketUI();

    if (!silent) {
        trackEvent('filter_reset');
        applyAndRender();
    }
}

function handleToggleWishlist(shop, { fromMapPopup = false } = {}) {
    const added = toggleSetMembership(wishlistSet, STORAGE_WISHLIST_KEY, shop);
    showToast(tr(added ? 'wishlistAddedToast' : 'wishlistRemovedToast'));
    trackEvent('toggle_wishlist', { shop_name: shop.Name || '', added });
    updatePocketUI();

    if (fromMapPopup && activePocket === 'all') {
        // Keep popup open by refreshing its content in-place and updating cards
        const marker = allMarkers.find(m => m.shopData && m.shopData._key === shop._key);
        if (marker && marker.isPopupOpen()) {
            marker.setPopupContent(buildPopupHtml(shop));
        }
        renderCards(currentShops);
        updateResultsSummary();
    } else {
        applyAndRender();
    }
}

function handleToggleVisited(shop, { fromMapPopup = false } = {}) {
    const added = toggleSetMembership(visitedSet, STORAGE_VISITED_KEY, shop);
    showToast(tr(added ? 'visitedAddedToast' : 'visitedRemovedToast'));
    trackEvent('toggle_visited', { shop_name: shop.Name || '', added });
    updatePocketUI();

    if (fromMapPopup && activePocket === 'all') {
        const marker = allMarkers.find(m => m.shopData && m.shopData._key === shop._key);
        if (marker && marker.isPopupOpen()) {
            marker.setPopupContent(buildPopupHtml(shop));
        }
        renderCards(currentShops);
        updateResultsSummary();
    } else {
        applyAndRender();
    }
}

function getLocalizedLabel(map, key) {
    const entry = map[key];
    if (!entry) return key;
    return (getLang() === 'en' && entry.en) ? entry.en : (entry.zh || entry.en || key);
}

function populateDistrictDropdown(selectedRegion, preserveValue = '') {
    if (!filterDistrictEl) return;
    const lang = getLang();
    const locale = lang === 'en' ? 'en' : 'zh-Hant';
    const allDistrictText = tr('optionAllDistrict', '全部地區');

    filterDistrictEl.innerHTML = '';
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = allDistrictText;
    filterDistrictEl.appendChild(defaultOpt);

    const districtKeys = selectedRegion
        ? Array.from(globalRegionDistrictsMap[selectedRegion] || [])
        : Array.from(new Set(Object.values(globalRegionDistrictsMap).flatMap(set => Array.from(set))));

    districtKeys
        .filter(Boolean)
        .sort((a, b) => getLocalizedLabel(globalDistrictLabels, a).localeCompare(getLocalizedLabel(globalDistrictLabels, b), locale, { sensitivity: 'base', numeric: true }))
        .forEach(dKey => {
            const opt = document.createElement('option');
            opt.value = dKey;
            const label = getLocalizedLabel(globalDistrictLabels, dKey);
            const count = globalDistrictCounts[dKey] || 0;
            opt.textContent = `${label} (${count})`;
            filterDistrictEl.appendChild(opt);
        });

    if (preserveValue && districtKeys.includes(preserveValue)) {
        filterDistrictEl.value = preserveValue;
    } else {
        filterDistrictEl.value = '';
    }
}

function syncCustomMapDropdown() {
    if (!customDropdownEl || !filterCategoryEl) return;
    const dropdownText = customDropdownEl.querySelector('.dropdown-text');
    const dropdownIcon = customDropdownEl.querySelector('.dropdown-icon');
    const selectedCatKey = filterCategoryEl.value || '';

    if (!selectedCatKey) {
        if (dropdownIcon) dropdownIcon.style.display = 'none';
        if (dropdownText) {
            dropdownText.textContent = `${tr('optionAllCategory', '全部類別')} (${rawShops.length})`;
        }
    } else {
        const label = getLocalizedLabel(globalCategoryLabels, selectedCatKey);
        const imgSrc = GLOBAL_CATEGORY_PINS[selectedCatKey] || GLOBAL_CATEGORY_PINS['default'];
        if (dropdownIcon) {
            dropdownIcon.src = imgSrc;
            dropdownIcon.alt = label;
            dropdownIcon.style.display = 'block';
        }
        if (dropdownText) {
            dropdownText.textContent = label;
        }
    }

    customDropdownEl.querySelectorAll('.dropdown-item').forEach(item => {
        const isSelected = item.dataset.value === selectedCatKey;
        item.classList.toggle('is-selected', isSelected);
        item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    });
}

function updateDropdowns() {
    if (!filterRegionEl || !filterDistrictEl || !filterCategoryEl) return;

    const currentRegion = filterRegionEl.value;
    const currentDistrict = filterDistrictEl.value;
    const currentCat = filterCategoryEl.value;

    const regionCounts = {};
    globalDistrictCounts = {};
    globalCategoryCounts = {};
    globalRegionDistrictsMap = {};
    globalRegionLabels = {};
    globalDistrictLabels = {};
    globalCategoryLabels = {};

    const regionsSet = new Set();
    const categoriesSet = new Set();
    const totalShops = rawShops.length;

    rawShops.forEach(s => {
        if (s._catKey) {
            categoriesSet.add(s._catKey);
            globalCategoryCounts[s._catKey] = (globalCategoryCounts[s._catKey] || 0) + 1;
            if (!globalCategoryLabels[s._catKey]) {
                globalCategoryLabels[s._catKey] = { zh: s.Category || s._catKey, en: s.Category_en || '' };
            } else if (!globalCategoryLabels[s._catKey].en && s.Category_en) {
                globalCategoryLabels[s._catKey].en = s.Category_en;
            }
        }

        if (s._regionKey) {
            regionsSet.add(s._regionKey);
            regionCounts[s._regionKey] = (regionCounts[s._regionKey] || 0) + 1;
            if (!globalRegionLabels[s._regionKey]) {
                globalRegionLabels[s._regionKey] = { zh: s._regionZh || s._regionKey, en: s._regionEn || '' };
            } else if (!globalRegionLabels[s._regionKey].en && s._regionEn) {
                globalRegionLabels[s._regionKey].en = s._regionEn;
            }

            if (!globalRegionDistrictsMap[s._regionKey]) {
                globalRegionDistrictsMap[s._regionKey] = new Set();
            }
            if (s._districtKey) {
                globalRegionDistrictsMap[s._regionKey].add(s._districtKey);
                globalDistrictCounts[s._districtKey] = (globalDistrictCounts[s._districtKey] || 0) + 1;
                if (!globalDistrictLabels[s._districtKey]) {
                    globalDistrictLabels[s._districtKey] = { zh: s._districtZh || s._districtKey, en: s._districtEn || '' };
                } else if (!globalDistrictLabels[s._districtKey].en && s._districtEn) {
                    globalDistrictLabels[s._districtKey].en = s._districtEn;
                }
            }
        }
    });

    const lang = getLang();
    const locale = lang === 'en' ? 'en' : 'zh-Hant';
    const allRegionText = `${tr('optionAllRegion', '全部區域')} (${totalShops})`;
    const allCatText = `${tr('optionAllCategory', '全部類別')} (${totalShops})`;

    // Region dropdown
    filterRegionEl.innerHTML = '';
    const allRegionOpt = document.createElement('option');
    allRegionOpt.value = '';
    allRegionOpt.textContent = allRegionText;
    filterRegionEl.appendChild(allRegionOpt);

    const regions = Array.from(regionsSet).sort((a, b) =>
        getLocalizedLabel(globalRegionLabels, a).localeCompare(getLocalizedLabel(globalRegionLabels, b), locale, { sensitivity: 'base', numeric: true })
    );
    regions.forEach(rKey => {
        const opt = document.createElement('option');
        opt.value = rKey;
        opt.textContent = `${getLocalizedLabel(globalRegionLabels, rKey)} (${regionCounts[rKey]})`;
        filterRegionEl.appendChild(opt);
    });
    filterRegionEl.value = regions.includes(currentRegion) ? currentRegion : '';

    // District dropdown (always with shop counts)
    populateDistrictDropdown(filterRegionEl.value, currentDistrict);

    // Category dropdown (sorted by count descending, then name)
    filterCategoryEl.innerHTML = '';
    const allCatOpt = document.createElement('option');
    allCatOpt.value = '';
    allCatOpt.textContent = allCatText;
    filterCategoryEl.appendChild(allCatOpt);

    const categories = Array.from(categoriesSet).sort((a, b) => {
        if (globalCategoryCounts[b] !== globalCategoryCounts[a]) {
            return globalCategoryCounts[b] - globalCategoryCounts[a];
        }
        return getLocalizedLabel(globalCategoryLabels, a).localeCompare(getLocalizedLabel(globalCategoryLabels, b), locale, { sensitivity: 'base' });
    });

    categories.forEach(cKey => {
        const opt = document.createElement('option');
        opt.value = cKey;
        opt.textContent = `${getLocalizedLabel(globalCategoryLabels, cKey)} (${globalCategoryCounts[cKey]})`;
        filterCategoryEl.appendChild(opt);
    });
    filterCategoryEl.value = categories.includes(currentCat) ? currentCat : '';

    // Custom map category dropdown
    const customList = customDropdownEl ? customDropdownEl.querySelector('.dropdown-list') : null;
    if (customList) {
        customList.innerHTML = '';

        const allItem = document.createElement('div');
        allItem.className = 'dropdown-item';
        allItem.dataset.value = '';
        allItem.setAttribute('role', 'option');
        allItem.tabIndex = 0;
        const allSpan = document.createElement('span');
        allSpan.style.flex = '1';
        allSpan.textContent = allCatText;
        allItem.appendChild(allSpan);
        customList.appendChild(allItem);

        categories.forEach(cKey => {
            const label = getLocalizedLabel(globalCategoryLabels, cKey);
            const imgSrc = GLOBAL_CATEGORY_PINS[cKey] || GLOBAL_CATEGORY_PINS['default'];

            const item = document.createElement('div');
            item.className = 'dropdown-item';
            item.dataset.value = cKey;
            item.setAttribute('role', 'option');
            item.tabIndex = 0;

            const img = document.createElement('img');
            img.src = imgSrc;
            img.alt = '';
            img.setAttribute('aria-hidden', 'true');

            const textSpan = document.createElement('span');
            textSpan.style.flex = '1';
            textSpan.textContent = label;

            const countSpan = document.createElement('span');
            countSpan.className = 'dropdown-count';
            countSpan.textContent = `(${globalCategoryCounts[cKey]})`;

            item.appendChild(img);
            item.appendChild(textSpan);
            item.appendChild(countSpan);
            customList.appendChild(item);
        });
    }

    syncCustomMapDropdown();
    updatePocketUI();
}

function renderStatusBox(container, { type, message, actionLabel, onAction }) {
    if (!container) return;
    container.innerHTML = '';
    const box = document.createElement('div');
    box.className = `status-box status-${type}`;

    const p = document.createElement('p');
    p.textContent = message;
    box.appendChild(p);

    if (typeof onAction === 'function') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'retry-btn';
        btn.textContent = actionLabel || tr('retryBtn', '重新載入');
        btn.addEventListener('click', onAction);
        box.appendChild(btn);
    }

    container.appendChild(box);
}

function renderCards(shops) {
    if (!cardsEl) return;
    cardsEl.innerHTML = '';

    if (shopsLoadState === 'loading') {
        renderStatusBox(cardsEl, { type: 'loading', message: tr('loadingShops', '正在載入文具小店資料…') });
        return;
    }
    if (shopsLoadState === 'error') {
        renderStatusBox(cardsEl, {
            type: 'error',
            message: tr('loadFailed', '載入資料失敗，請檢查網絡後重試。'),
            actionLabel: tr('retryBtn', '重新載入'),
            onAction: loadShops
        });
        return;
    }
    if (shops.length === 0) {
        renderStatusBox(cardsEl, {
            type: 'empty',
            message: tr('noShops', '目前沒有符合條件的文具小店。'),
            actionLabel: hasActiveFilters() ? tr('resetFiltersBtn', '重設篩選') : '',
            onAction: hasActiveFilters() ? () => resetAllFilters() : null
        });
        return;
    }

    const lang = getLang();
    const shareLabel = tr('shareBtn', '分享小店');
    const viewOnMapLabel = tr('viewOnMapBtn', '在地圖查看');
    const copyAddressLabel = tr('copyAddressBtn', '複製地址');

    shops.forEach((s, idx) => {
        const wishActive = isWishlisted(s);
        const visActive = isVisited(s);

        const card = document.createElement('div');
        card.className = 'card';
        card.dataset.index = idx;
        card.dataset.shopKey = s._key || '';
        if (highlightedShopKey && s._key === highlightedShopKey) {
            card.classList.add('card-highlight');
        }
        if (visActive) {
            card.classList.add('card-visited');
        }

        const logo = document.createElement('div');
        logo.className = 'logo-wrap';
        const setBookFallback = () => {
            logo.innerHTML = '';
            logo.appendChild(createIcon('book', '#a6622b', false, 28));
            logo.setAttribute('aria-label', 'No logo');
        };
        const logoUrl = sanitizeUrl(s.Logo);
        if (logoUrl) {
            const img = document.createElement('img');
            img.src = logoUrl;
            img.alt = `${safeText(s['Name'])} logo`;
            img.loading = 'lazy';
            img.addEventListener('error', setBookFallback);
            logo.appendChild(img);
        } else {
            setBookFallback();
        }

        const body = document.createElement('div');
        body.className = 'card-body';

        // Header row: store title + wishlist & visited buttons
        const headRow = document.createElement('div');
        headRow.className = 'card-head-row';

        const h3 = document.createElement('h3');
        h3.textContent = safeText(getShopDisplayName(s));
        headRow.appendChild(h3);

        const pocketBtns = document.createElement('div');
        pocketBtns.className = 'card-pocket-btns';

        const btnWish = document.createElement('button');
        btnWish.type = 'button';
        btnWish.className = `pocket-icon-btn ${wishActive ? 'is-wishlisted' : ''}`;
        const wishTitle = tr(wishActive ? 'wishlistRemove' : 'wishlistAdd');
        btnWish.title = wishTitle;
        btnWish.setAttribute('aria-label', wishTitle);
        btnWish.setAttribute('aria-pressed', wishActive ? 'true' : 'false');
        btnWish.appendChild(createIcon('heart', wishActive ? '#e03e52' : '#8c7662', wishActive));
        btnWish.addEventListener('click', (e) => {
            e.stopPropagation();
            handleToggleWishlist(s);
        });

        const btnVis = document.createElement('button');
        btnVis.type = 'button';
        btnVis.className = `pocket-icon-btn ${visActive ? 'is-visited' : ''}`;
        const visTitle = tr(visActive ? 'visitedRemove' : 'visitedAdd');
        btnVis.title = visTitle;
        btnVis.setAttribute('aria-label', visTitle);
        btnVis.setAttribute('aria-pressed', visActive ? 'true' : 'false');
        btnVis.appendChild(createIcon('check', visActive ? '#2e7d32' : '#8c7662', visActive));
        btnVis.addEventListener('click', (e) => {
            e.stopPropagation();
            handleToggleVisited(s);
        });

        pocketBtns.appendChild(btnWish);
        pocketBtns.appendChild(btnVis);
        headRow.appendChild(pocketBtns);

        const secondaryName = lang === 'en' ? safeText(s['Name']) : safeText(s['Name(English)']);
        const en = document.createElement('div');
        en.className = 'en-name';
        en.textContent = secondaryName !== h3.textContent ? secondaryName : '';

        const activeAddress = safeText(getShopAddress(s));
        const addr = document.createElement('div');
        addr.className = 'address';
        addr.textContent = activeAddress;

        // Meta row: category pill + optional distance badge
        const metaRow = document.createElement('div');
        metaRow.className = 'card-meta-row';

        const catText = safeText(getShopCategoryLabel(s));
        if (catText) {
            const cat = document.createElement('span');
            cat.className = 'category';
            cat.textContent = catText;
            metaRow.appendChild(cat);
        }

        if (userCoords && Number.isFinite(s._distanceKm)) {
            const distBadge = document.createElement('span');
            distBadge.className = 'distance-badge';
            distBadge.appendChild(createIcon('pin', '#1f5c2d', false, 12));
            distBadge.appendChild(document.createTextNode(` ${formatDistance(s._distanceKm)}`));
            metaRow.appendChild(distBadge);
        }

        const links = document.createElement('div');
        links.className = 'links';

        // Bidirectional jump: View on Map button
        const hasCoords = Number.isFinite(parseFloat(s.Lat)) && Number.isFinite(parseFloat(s.Lng));
        if (hasCoords) {
            const btnMap = document.createElement('button');
            btnMap.type = 'button';
            btnMap.className = 'view-map-btn';
            btnMap.title = viewOnMapLabel;
            btnMap.setAttribute('aria-label', viewOnMapLabel);
            btnMap.appendChild(createIcon('pin', '#6e380b'));
            btnMap.addEventListener('click', (e) => {
                e.stopPropagation();
                focusShopOnMap(s);
            });
            links.appendChild(btnMap);
        }

        // Copy Address button
        if (activeAddress) {
            const btnCopy = document.createElement('button');
            btnCopy.type = 'button';
            btnCopy.className = 'copy-addr-btn';
            btnCopy.title = copyAddressLabel;
            btnCopy.setAttribute('aria-label', copyAddressLabel);
            btnCopy.appendChild(createIcon('copy', '#6e380b'));
            btnCopy.addEventListener('click', (e) => {
                e.stopPropagation();
                copyShopAddress(s);
            });
            links.appendChild(btnCopy);
        }

        const webUrl = sanitizeUrl(s['Website']);
        if (webUrl) {
            const aWeb = document.createElement('a');
            aWeb.href = webUrl;
            aWeb.target = '_blank';
            aWeb.rel = 'noopener noreferrer';
            aWeb.title = 'Website';
            aWeb.setAttribute('aria-label', 'Website');
            aWeb.appendChild(createIcon('web', '#1e88e5'));
            aWeb.addEventListener('click', () => trackEvent('shop_link_click', { link_type: 'website', shop_name: s.Name }));
            links.appendChild(aWeb);
        }

        const igUrl = sanitizeUrl(s['IG']);
        if (igUrl) {
            const aIg = document.createElement('a');
            aIg.href = igUrl;
            aIg.target = '_blank';
            aIg.rel = 'noopener noreferrer';
            aIg.title = 'Instagram';
            aIg.setAttribute('aria-label', 'Instagram');
            aIg.appendChild(createIcon('ig', '#e4405f'));
            aIg.addEventListener('click', () => trackEvent('shop_link_click', { link_type: 'instagram', shop_name: s.Name }));
            links.appendChild(aIg);
        }

        const blogUrl = sanitizeUrl(s['Blog']);
        if (blogUrl) {
            const aBlog = document.createElement('a');
            aBlog.href = blogUrl;
            aBlog.target = '_blank';
            aBlog.rel = 'noopener noreferrer';
            aBlog.title = 'Blog / Article';
            aBlog.setAttribute('aria-label', 'Blog / Article');
            aBlog.appendChild(createIcon('blog', '#e67e22'));
            aBlog.addEventListener('click', () => trackEvent('shop_link_click', { link_type: 'blog', shop_name: s.Name }));
            links.appendChild(aBlog);
        }

        const btnShare = document.createElement('button');
        btnShare.type = 'button';
        btnShare.className = 'share-btn';
        btnShare.title = shareLabel;
        btnShare.setAttribute('aria-label', shareLabel);
        btnShare.appendChild(createIcon('share', '#6e380b'));
        btnShare.addEventListener('click', (e) => {
            e.stopPropagation();
            shareShop(s);
        });
        links.appendChild(btnShare);

        body.appendChild(headRow);
        if (en.textContent) body.appendChild(en);
        if (activeAddress) body.appendChild(addr);
        if (metaRow.children.length > 0) body.appendChild(metaRow);
        body.appendChild(links);

        const activeRemark = getShopRemark(s);
        if (activeRemark) {
            const note = document.createElement('div');
            note.className = 'notice';
            note.textContent = safeText(activeRemark);
            body.appendChild(note);
        }

        card.appendChild(logo);
        card.appendChild(body);

        const mapUrl = sanitizeUrl(s['MapSite']);
        if (mapUrl) {
            card.addEventListener('click', (e) => {
                if (e.target.closest('.links a, .links button, .card-pocket-btns button')) return;
                trackEvent('shop_map_nav', { source: 'card', shop_name: s.Name });
                window.open(mapUrl, '_blank', 'noopener,noreferrer');
            });
        } else {
            card.style.cursor = 'default';
        }

        cardsEl.appendChild(card);
    });
}

// --- Curated Stationery Trails & Surprise Me Gacha ---
function getActiveTrail() {
    if (!activeTrailId) return null;
    return CURATED_TRAILS.find(t => t.id === activeTrailId) || null;
}

function getTrailShops(trail) {
    if (!trail) return [];
    const bySlug = new Map(rawShops.filter(s => s._slug).map(s => [s._slug, s]));
    return trail.slugs.map(slug => bySlug.get(slug)).filter(Boolean);
}

function buildTrailGoogleMapsUrl(shops) {
    const coords = shops
        .map(s => [parseFloat(s.Lat), parseFloat(s.Lng)])
        .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
    if (coords.length === 0) return '#';
    if (coords.length === 1) {
        return `https://www.google.com/maps/search/?api=1&query=${coords[0][0]},${coords[0][1]}`;
    }
    const fmt = ([lat, lng]) => `${lat},${lng}`;
    const origin = fmt(coords[0]);
    const destination = fmt(coords[coords.length - 1]);
    const waypoints = coords.slice(1, -1).map(fmt).join('|');
    const url = new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api', '1');
    url.searchParams.set('travelmode', 'walking');
    url.searchParams.set('origin', origin);
    url.searchParams.set('destination', destination);
    if (waypoints) url.searchParams.set('waypoints', waypoints);
    return url.href;
}

function drawActiveTrailLine() {
    if (trailPolyline && myMap) {
        myMap.removeLayer(trailPolyline);
        trailPolyline = null;
    }
    const trail = getActiveTrail();
    if (!trail || !myMap || typeof L === 'undefined') return;

    const stops = getTrailShops(trail)
        .map(s => [parseFloat(s.Lat), parseFloat(s.Lng)])
        .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));

    if (stops.length >= 2) {
        trailPolyline = L.polyline(stops, {
            color: '#a6622b',
            weight: 3.5,
            opacity: 0.78,
            dashArray: '7, 8'
        }).addTo(myMap);
    }
}

function renderTrailsDrawer() {
    const grid = document.getElementById('trails-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const isEn = getLang() === 'en';
    CURATED_TRAILS.forEach(trail => {
        const matchedShops = getTrailShops(trail);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `trail-card ${trail.id === activeTrailId ? 'is-active' : ''}`;
        card.dataset.trailId = trail.id;

        const top = document.createElement('div');
        top.className = 'trail-card-top';

        const area = document.createElement('span');
        area.className = 'trail-area-badge';
        area.textContent = isEn ? trail.area_en : trail.area_zh;

        const count = document.createElement('span');
        count.className = 'trail-count-badge';
        count.textContent = trFmt('trailStopsCount', { count: matchedShops.length }, `${matchedShops.length} 間小店`);

        top.appendChild(area);
        top.appendChild(count);

        const title = document.createElement('div');
        title.className = 'trail-card-title';
        title.textContent = isEn ? trail.title_en : trail.title_zh;

        const desc = document.createElement('div');
        desc.className = 'trail-card-desc';
        desc.textContent = isEn ? trail.desc_en : trail.desc_zh;

        card.appendChild(top);
        card.appendChild(title);
        card.appendChild(desc);

        card.addEventListener('click', () => activateTrail(trail.id));
        grid.appendChild(card);
    });
}

function renderActiveTrailBar() {
    const bar = document.getElementById('active-trail-bar');
    if (!bar) return;

    const trail = getActiveTrail();
    if (!trail) {
        bar.hidden = true;
        return;
    }

    const isEn = getLang() === 'en';
    const stops = getTrailShops(trail);
    const titleEl = document.getElementById('active-trail-title');
    const descEl = document.getElementById('active-trail-desc');
    const gmapsEl = document.getElementById('active-trail-gmaps');
    const stopsEl = document.getElementById('active-trail-stops');

    if (titleEl) {
        titleEl.textContent = `${tr('trailActivePrefix', '散步路線：')}${isEn ? trail.title_en : trail.title_zh}`;
    }
    if (descEl) {
        descEl.textContent = isEn ? trail.desc_en : trail.desc_zh;
    }
    if (gmapsEl) {
        gmapsEl.href = buildTrailGoogleMapsUrl(stops);
    }
    if (stopsEl) {
        stopsEl.innerHTML = '';
        stops.forEach((shop, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'trail-stop-chip';
            btn.textContent = `${idx + 1}. ${getShopDisplayName(shop)}`;
            btn.addEventListener('click', () => focusShopOnMap(shop));
            stopsEl.appendChild(btn);
        });
    }

    bar.hidden = false;
}

function activateTrail(trailId) {
    const trail = CURATED_TRAILS.find(t => t.id === trailId);
    if (!trail) return;

    activeTrailId = trail.id;
    const drawer = document.getElementById('trails-drawer');
    const toggleBtn = document.getElementById('trails-toggle-btn');
    if (drawer) drawer.hidden = true;
    if (toggleBtn) {
        toggleBtn.setAttribute('aria-expanded', 'false');
        toggleBtn.classList.add('active');
    }

    renderTrailsDrawer();
    renderActiveTrailBar();
    applyAndRender();
    trackEvent('activate_trail', { trail_id: trail.id });

    setTimeout(() => {
        if (myMap) myMap.invalidateSize();
        drawActiveTrailLine();
        fitMapToCurrentMarkers();
    }, 120);
}

function clearActiveTrail({ silent = false } = {}) {
    activeTrailId = '';
    if (trailPolyline && myMap) {
        myMap.removeLayer(trailPolyline);
        trailPolyline = null;
    }
    const toggleBtn = document.getElementById('trails-toggle-btn');
    if (toggleBtn) toggleBtn.classList.remove('active');

    renderTrailsDrawer();
    renderActiveTrailBar();
    if (!silent) {
        applyAndRender();
        if (myMap) setTimeout(() => myMap.invalidateSize(), 100);
    }
}

function triggerSurpriseMe() {
    let pool = currentShops.filter(s => Number.isFinite(parseFloat(s.Lat)) && Number.isFinite(parseFloat(s.Lng)));
    if (pool.length === 0) {
        pool = rawShops.filter(s => Number.isFinite(parseFloat(s.Lat)) && Number.isFinite(parseFloat(s.Lng)));
    }
    if (pool.length === 0) {
        showToast(tr('surpriseEmptyToast', '目前篩選結果沒有小店可以抽選。'));
        return;
    }

    // Prefer unvisited stores if available so repeat users discover new spots
    const unvisitedPool = pool.filter(s => !isVisited(s));
    let candidates = unvisitedPool.length > 0 ? unvisitedPool : pool;
    if (candidates.length > 1 && lastSurpriseKey) {
        candidates = candidates.filter(s => s._key !== lastSurpriseKey);
    }

    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    lastSurpriseKey = picked._key;
    trackEvent('surprise_me', { shop_name: picked.Name || '' });

    focusShopOnMap(picked);
    showToast(trFmt('surprisePickedToast', { name: getShopDisplayName(picked) }, `今天不如去逛「${getShopDisplayName(picked)}」吧！`));
}

function applyAndRender() {
    if (!sortNameEl || !filterRegionEl || !filterDistrictEl || !filterCategoryEl) return;

    const sortDir = sortNameEl.value;
    const region = filterRegionEl.value;
    const district = filterDistrictEl.value;
    const category = filterCategoryEl.value;
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const activeTrail = getActiveTrail();
    const trailSlugOrder = activeTrail ? new Map(activeTrail.slugs.map((slug, idx) => [slug, idx])) : null;

    const filtered = rawShops.filter(s => {
        if (trailSlugOrder && (!s._slug || !trailSlugOrder.has(s._slug))) return false;
        if (sharedListSet && sharedListSet.size > 0 && !isInSet(sharedListSet, s)) return false;

        if (activePocket === 'wishlist' && !isWishlisted(s)) return false;
        if (activePocket === 'visited' && !isVisited(s)) return false;
        if (activePocket === 'unvisited' && isVisited(s)) return false;

        if (region && s._regionKey !== region) return false;
        if (district && s._districtKey !== district) return false;
        if (category && s._catKey !== category) return false;

        if (tokens.length > 0) {
            for (const token of tokens) {
                if (!s._searchBlob.includes(token)) return false;
            }
        }
        return true;
    });

    const sorted = filtered.sort((A, B) => {
        if (trailSlugOrder) {
            return (trailSlugOrder.get(A._slug) ?? 999) - (trailSlugOrder.get(B._slug) ?? 999);
        }
        if (sortDir === 'nearest' && userCoords) {
            const distA = Number.isFinite(A._distanceKm) ? A._distanceKm : Infinity;
            const distB = Number.isFinite(B._distanceKm) ? B._distanceKm : Infinity;
            if (distA !== distB) return distA - distB;
        }
        const a = (A['Name(English)'] && A['Name(English)'].trim() !== '') ? A['Name(English)'] : (A['Name'] ?? '');
        const b = (B['Name(English)'] && B['Name(English)'].trim() !== '') ? B['Name(English)'] : (B['Name'] ?? '');
        const base = a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });
        return sortDir === 'desc' ? -base : base;
    });

    currentShops = sorted;
    updateNearbyButtonState();
    updateResultsSummary();
    renderCards(currentShops);
    updateMap(currentShops);
    drawActiveTrailLine();
}

function handleInitialDeepLink() {
    const params = new URLSearchParams(window.location.search);

    // 1. Check for trail deep link (?trail=sham-shui-po)
    const trailParam = (params.get('trail') || '').trim();
    if (trailParam && CURATED_TRAILS.some(t => t.id === trailParam)) {
        activateTrail(trailParam);
        return;
    }

    // 2. Check for shared pocket list (?list=slug1,slug2&mode=wishlist|visited)
    const listParam = (params.get('list') || '').trim();
    if (listParam) {
        const ids = listParam.split(',').map(s => s.trim()).filter(Boolean);
        if (ids.length > 0) {
            sharedListSet = new Set(ids);
            sharedListMode = (params.get('mode') || '').trim().toLowerCase();
            updateSharedListBanner();
            applyAndRender();
            setTimeout(fitMapToCurrentMarkers, 150);
            return;
        }
    }

    // 3. Check for single shop deep link (?shop=slug)
    const shopParam = (params.get('shop') || '').trim();
    if (!shopParam) return;

    const targetShop = rawShops.find(s =>
        (s._slug && s._slug === shopParam) ||
        s._key === shopParam ||
        s.Name === shopParam ||
        s['Name(English)'] === shopParam
    );
    if (!targetShop) return;

    highlightedShopKey = targetShop._key;
    pendingScrollHighlight = true;
    renderCards(currentShops);

    const targetMarker = allMarkers.find(m => m.shopData && m.shopData._key === targetShop._key);
    if (targetMarker && myMap && markersLayer) {
        markersLayer.zoomToShowLayer(targetMarker, () => {
            myMap.setView(targetMarker.getLatLng(), Math.max(myMap.getZoom(), 16), { animate: false });
            targetMarker.openPopup();
        });
    }
}

function hydrateShop(raw) {
    const shop = {
        'Name': safeText(raw['Name']).trim(),
        'Name(English)': safeText(raw['Name(English)']).trim(),
        'Logo': safeText(raw['Logo']).trim(),
        'Address': safeText(raw['Address']).trim(),
        'Address_en': safeText(raw['Address_en']).trim(),
        'District': safeText(raw['District']).trim(),
        'District_en': safeText(raw['District_en']).trim(),
        'Website': safeText(raw['Website']).trim(),
        'IG': safeText(raw['IG']).trim(),
        'Category': safeText(raw['Category']).trim(),
        'Category_en': safeText(raw['Category_en']).trim(),
        'Remark': safeText(raw['Remark']).trim(),
        'Remark_en': safeText(raw['Remark_en']).trim(),
        'MapSite': safeText(raw['MapSite']).trim(),
        'Lat': safeText(raw['Lat']).trim(),
        'Lng': safeText(raw['Lng']).trim(),
        'Blog': safeText(raw['Blog']).trim()
    };

    const [rZh, dZh] = splitDistrictPair(shop.District);
    const [rEn, dEn] = splitDistrictPair(shop.District_en);
    shop._regionZh = rZh;
    shop._districtZh = dZh;
    shop._regionEn = rEn;
    shop._districtEn = dEn;
    shop._regionKey = rZh || rEn;
    shop._districtKey = dZh || dEn;
    shop._catKey = shop.Category || shop.Category_en;
    shop._key = getShopKey(shop);
    shop._slug = shareManifest[shop._key] || '';
    shop._distanceKm = Infinity;
    shop._searchBlob = [
        shop.Name,
        shop['Name(English)'],
        shop.Address,
        shop.Address_en,
        shop.District,
        shop.District_en,
        shop.Category,
        shop.Category_en,
        shop.Remark,
        shop.Remark_en
    ].join(' ').toLowerCase();
    return shop;
}

async function fetchLiveShopsFromSheet() {
    const res = await fetchWithTimeout(SHOPS_SHEET_URL, {}, 8000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = parseGvizResponse(await res.text());
    const table = data.table || {};
    const rows = table.rows || [];

    const { colMap, skipFirstRow } = buildColumnMap(
        table,
        {
            Name: ['name', '店名', '名稱'],
            NameEn: ['name(english)', 'name_en', 'english name'],
            Logo: ['logo'],
            Address: ['address', '地址'],
            AddressEn: ['address_en', 'address (en)', 'address(english)'],
            District: ['district', '地區'],
            DistrictEn: ['district_en', 'district (en)', 'district(english)'],
            Website: ['website', '網站'],
            IG: ['ig', 'instagram'],
            Category: ['category', '類別'],
            CategoryEn: ['category_en', 'category (en)', 'category(english)'],
            Remark: ['remark', '備註'],
            RemarkEn: ['remark_en', 'remark (en)', 'remark(english)'],
            MapSite: ['mapsite', 'map site', 'google maps', 'google map'],
            Lat: ['lat', 'latitude'],
            Lng: ['lng', 'lon', 'longitude'],
            Blog: ['blog', 'article', '文章']
        },
        {
            Name: 2,
            NameEn: 3,
            Logo: 4,
            Address: 5,
            AddressEn: 6,
            District: 7,
            DistrictEn: 8,
            Website: 9,
            IG: 10,
            Category: 11,
            CategoryEn: 12,
            Remark: 13,
            RemarkEn: 14,
            MapSite: 16,
            Lat: 17,
            Lng: 18,
            Blog: 19
        }
    );

    const dataRows = skipFirstRow ? rows.slice(1) : rows;
    return dataRows.map(row => ({
        'Name': readCellStr(row, colMap.Name),
        'Name(English)': readCellStr(row, colMap.NameEn),
        'Logo': readCellStr(row, colMap.Logo),
        'Address': readCellStr(row, colMap.Address),
        'Address_en': readCellStr(row, colMap.AddressEn),
        'District': readCellStr(row, colMap.District),
        'District_en': readCellStr(row, colMap.DistrictEn),
        'Website': readCellStr(row, colMap.Website),
        'IG': readCellStr(row, colMap.IG),
        'Category': readCellStr(row, colMap.Category),
        'Category_en': readCellStr(row, colMap.CategoryEn),
        'Remark': readCellStr(row, colMap.Remark),
        'Remark_en': readCellStr(row, colMap.RemarkEn),
        'MapSite': readCellStr(row, colMap.MapSite),
        'Lat': readCellStr(row, colMap.Lat),
        'Lng': readCellStr(row, colMap.Lng),
        'Blog': readCellStr(row, colMap.Blog)
    }));
}

async function loadShops() {
    if (!cardsEl && !document.getElementById('leaflet-map')) return;
    shopsLoadState = 'loading';
    renderCards([]);

    try {
        const manifestRes = await fetch('./share/manifest.json', { cache: 'no-cache' }).catch(() => null);
        if (manifestRes && manifestRes.ok) {
            shareManifest = await manifestRes.json().catch(() => ({}));
        }

        let shopRecords = null;
        let usedCache = false;
        try {
            shopRecords = await fetchLiveShopsFromSheet();
        } catch (liveErr) {
            console.warn('Live Google Sheet unavailable, falling back to static cache:', liveErr);
            const cacheRes = await fetch(STATIC_SHOPS_URL);
            if (!cacheRes.ok) throw liveErr;
            const cachedPayload = await cacheRes.json();
            shopRecords = Array.isArray(cachedPayload?.shops) ? cachedPayload.shops : [];
            usedCache = true;
        }

        rawShops = shopRecords
            .map(hydrateShop)
            .filter(shop => shop.Name && shop.Name !== 'Name');

        if (userCoords) recomputeShopDistances();
        shopsLoadState = 'loaded';
        updateDropdowns();
        renderTrailsDrawer();
        applyAndRender();
        handleInitialDeepLink();

        if (usedCache) {
            showToast(tr('offlineFallbackToast', '網絡不穩，目前顯示已快取的離線資料'));
        }
    } catch (err) {
        console.error('Fail to load shop data:', err);
        shopsLoadState = 'error';
        renderCards([]);
    }
}

// --- Events date parsing (cross-browser safe for Safari / Chrome / Firefox) ---
function parseLocalDate(val) {
    if (!val) return null;
    if (val instanceof Date) {
        return isNaN(val.getTime()) ? null : new Date(val.getFullYear(), val.getMonth(), val.getDate());
    }

    const s = String(val).trim();
    if (!s) return null;

    const gvizMatch = s.match(/^Date\(\s*(\d{4})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})/);
    if (gvizMatch) {
        return new Date(parseInt(gvizMatch[1], 10), parseInt(gvizMatch[2], 10), parseInt(gvizMatch[3], 10));
    }

    const ymdMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (ymdMatch) {
        return new Date(parseInt(ymdMatch[1], 10), parseInt(ymdMatch[2], 10) - 1, parseInt(ymdMatch[3], 10));
    }

    const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmyMatch) {
        const first = parseInt(dmyMatch[1], 10);
        const second = parseInt(dmyMatch[2], 10);
        const year = parseInt(dmyMatch[3], 10);
        if (second > 12) {
            return new Date(year, first - 1, second);
        }
        return new Date(year, second - 1, first);
    }

    const fallback = new Date(s);
    if (!isNaN(fallback.getTime())) {
        return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
    }
    return null;
}

function formatIsoDate(dateObj) {
    if (!dateObj) return '';
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function parseGvizDateCell(cell) {
    if (!cell) return { display: '', dateObj: null };

    if (typeof cell.v === 'string' && cell.v.startsWith('Date(')) {
        const dateObj = parseLocalDate(cell.v);
        return {
            display: dateObj ? formatIsoDate(dateObj) : (cell.f || cell.v),
            dateObj
        };
    }

    const rawStr = safeText(cell.f || cell.v).trim();
    const dateObj = parseLocalDate(rawStr);
    return {
        display: dateObj ? formatIsoDate(dateObj) : rawStr,
        dateObj
    };
}

// --- Calendar Export (Google Calendar + .ics) & Event Map Layer ---
function formatCompactDate(dateObj, addDays = 0) {
    if (!dateObj) return '';
    const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + addDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}${m}${day}`;
}

function buildGoogleCalendarUrl(event) {
    const startObj = event.startDateObj || parseLocalDate(event.dateStart);
    const endObj = event.endDateObj || parseLocalDate(event.dateEnd) || startObj;
    if (!startObj) return '';

    const dates = `${formatCompactDate(startObj, 0)}/${formatCompactDate(endObj, 1)}`;
    const location = [event.venue, event.address].filter(Boolean).join(', ');
    const detailsParts = [];
    if (event.host) detailsParts.push(`${tr('organizerPrefix', '主辦：')}${event.host}`);
    if (event.remark) detailsParts.push(event.remark);
    if (event.site) detailsParts.push(event.site);

    const url = new URL('https://calendar.google.com/calendar/render');
    url.searchParams.set('action', 'TEMPLATE');
    url.searchParams.set('text', event.name || tr('unnamedEvent', '未命名活動'));
    url.searchParams.set('dates', dates);
    if (location) url.searchParams.set('location', location);
    if (detailsParts.length > 0) url.searchParams.set('details', detailsParts.join('\n'));
    return url.href;
}

function escapeIcsText(str) {
    return safeText(str)
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r?\n/g, '\\n');
}

function downloadEventIcs(event) {
    const startObj = event.startDateObj || parseLocalDate(event.dateStart);
    const endObj = event.endDateObj || parseLocalDate(event.dateEnd) || startObj;
    if (!startObj) return;

    const dtStart = formatCompactDate(startObj, 0);
    const dtEnd = formatCompactDate(endObj, 1);
    const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const uid = `stationery-event-${dtStart}-${Math.random().toString(36).slice(2, 8)}@sarcherc.github.io`;
    const location = [event.venue, event.address].filter(Boolean).join(', ');
    const descLines = [];
    if (event.host) descLines.push(`${tr('organizerPrefix', '主辦：')}${event.host}`);
    if (event.remark) descLines.push(event.remark);
    if (event.site) descLines.push(event.site);

    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//HK Indie Stationery Map//Events//ZH',
        'CALSCALE:GREGORIAN',
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${dtStart}`,
        `DTEND;VALUE=DATE:${dtEnd}`,
        `SUMMARY:${escapeIcsText(event.name || tr('unnamedEvent', '未命名活動'))}`
    ];
    if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
    if (descLines.length > 0) lines.push(`DESCRIPTION:${escapeIcsText(descLines.join('\n'))}`);
    const siteUrl = sanitizeUrl(event.site);
    if (siteUrl) lines.push(`URL:${siteUrl}`);
    lines.push('END:VEVENT', 'END:VCALENDAR');

    const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    const safeFileName = safeText(event.name || 'stationery-event')
        .replace(/[\\/:*?"<>|]+/g, '-')
        .slice(0, 50);
    a.download = `${safeFileName || 'stationery-event'}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);

    trackEvent('event_ics_download', { event_name: event.name || '' });
    showToast(tr('icsDownloadedToast', '已下載日曆檔案（.ics）！'));
}

function buildEventPopupHtml(ev, idx) {
    const title = escapeHtml(ev.name || tr('unnamedEvent', '未命名活動'));
    const dateRange = escapeHtml(
        ev.dateEnd && ev.dateEnd !== ev.dateStart
            ? `${safeText(ev.dateStart)} – ${safeText(ev.dateEnd)}`
            : safeText(ev.dateStart)
    );
    const venue = escapeHtml(ev.venue || '');
    const address = escapeHtml(ev.address || '');
    const remark = escapeHtml(ev.remark || '');
    const gcalUrl = buildGoogleCalendarUrl(ev);
    const mapUrl = sanitizeUrl(ev.mapSite);
    const siteUrl = sanitizeUrl(ev.site);

    const calIconHtml = createIcon('calendar', 'currentColor', false, 13).outerHTML;
    const dlIconHtml = createIcon('download', 'currentColor', false, 13).outerHTML;
    const ticketIconHtml = createIcon('ticket', 'currentColor', false, 13).outerHTML;

    const navBtn = mapUrl
        ? `<a href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer" class="popup-nav-btn">${escapeHtml(tr('navBtn', 'Google Maps 導航'))}</a>`
        : '';
    const gcalBtn = gcalUrl
        ? `<a href="${escapeHtml(gcalUrl)}" target="_blank" rel="noopener noreferrer" class="event-cal-pill">${calIconHtml}<span>${escapeHtml(tr('addToGoogleCalBtn', 'Google 日曆'))}</span></a>`
        : '';
    const icsBtn = `<button type="button" class="event-cal-pill map-event-ics-btn" data-event-idx="${idx}">${dlIconHtml}<span>${escapeHtml(tr('downloadIcsBtn', '下載 .ics'))}</span></button>`;
    const siteBtn = siteUrl
        ? `<a href="${escapeHtml(siteUrl)}" target="_blank" rel="noopener noreferrer" class="popup-icon-btn" title="Official Website" aria-label="Official Website">${createIcon('web', '#1e88e5').outerHTML}</a>`
        : '';

    return `
        <div class="shop-popup">
            <h3 class="popup-title">${title}</h3>
            <div class="popup-meta-row">
                <span class="popup-event-badge">${ticketIconHtml}<span>${escapeHtml(tr('eventMapPopupBadge', '文創活動'))}</span></span>
            </div>
            <p class="popup-event-date">${calIconHtml}<span>${dateRange} ${escapeHtml(ev.weekDay || '')}</span></p>
            ${venue ? `<p class="popup-address"><strong>${venue}</strong></p>` : ''}
            ${address ? `<p class="popup-address">${address}</p>` : ''}
            ${remark ? `<p class="popup-remark">* ${remark}</p>` : ''}
            <div class="event-cal-row">${gcalBtn}${icsBtn}</div>
            <div class="popup-actions">${navBtn}${siteBtn}</div>
        </div>
    `;
}

function updateEventsOnMap(visibleEvents) {
    const toggleBtn = document.getElementById('toggle-events-map-btn');
    const toggleLabel = document.getElementById('toggle-events-map-label');
    const geoEvents = (visibleEvents || []).filter(ev =>
        Number.isFinite(parseFloat(ev.lat)) && Number.isFinite(parseFloat(ev.lng))
    );

    window._geoEvents = geoEvents;

    if (toggleBtn) {
        if (geoEvents.length > 0) {
            toggleBtn.hidden = false;
            const labelText = trFmt('showEventsOnMapBtn', { count: geoEvents.length }, `顯示近期活動 (${geoEvents.length})`);
            if (toggleLabel) {
                toggleLabel.textContent = labelText;
            } else {
                toggleBtn.textContent = labelText;
            }
            toggleBtn.classList.toggle('active', showEventsOnMap);
            toggleBtn.setAttribute('aria-pressed', showEventsOnMap ? 'true' : 'false');
        } else {
            toggleBtn.hidden = true;
        }
    }

    if (typeof L === 'undefined' || !document.getElementById('leaflet-map')) return;
    if (!myMap) initMap();
    if (!eventsLayer) return;

    eventsLayer.clearLayers();
    eventMarkers = [];

    if (!showEventsOnMap || geoEvents.length === 0) return;

    const pinSvg = createIcon('ticket', '#ffffff', false, 16).outerHTML;
    const eventPinIcon = L.divIcon({
        className: 'event-map-pin',
        html: `<div class="event-pin-bubble" aria-hidden="true">${pinSvg}</div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -34]
    });

    geoEvents.forEach((ev, idx) => {
        const lat = parseFloat(ev.lat);
        const lng = parseFloat(ev.lng);
        const marker = L.marker([lat, lng], { icon: eventPinIcon });
        marker.bindPopup(() => buildEventPopupHtml(ev, idx));
        marker.eventData = ev;
        eventsLayer.addLayer(marker);
        eventMarkers.push(marker);
    });
}

function focusEventOnMap(ev) {
    if (!ev) return;
    const lat = parseFloat(ev.lat);
    const lng = parseFloat(ev.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    if (!showEventsOnMap) {
        showEventsOnMap = true;
        updateEventsOnMap(window._visibleEvents || []);
    }

    switchTab('map');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    setTimeout(() => {
        if (myMap) myMap.invalidateSize();
        const target = eventMarkers.find(m => m.eventData === ev || m.eventData?.name === ev.name);
        if (target && myMap) {
            myMap.setView(target.getLatLng(), Math.max(myMap.getZoom(), 15), { animate: true });
            target.openPopup();
        }
    }, 140);
}

function renderEvents(events) {
    window.rawEvents = events;
    const viewEventCards = document.getElementById('event-cards');
    if (!viewEventCards) return;

    viewEventCards.innerHTML = '';

    if (eventsLoadState === 'loading') {
        renderStatusBox(viewEventCards, { type: 'loading', message: tr('loadingEvents', '正在載入活動資料…') });
        return;
    }
    if (eventsLoadState === 'error') {
        renderStatusBox(viewEventCards, {
            type: 'error',
            message: tr('loadFailed', '載入資料失敗，請檢查網絡後重試。'),
            actionLabel: tr('retryBtn', '重新載入'),
            onAction: loadEvents
        });
        return;
    }

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const MS_PER_DAY = 86400000;

    const visibleEvents = events.filter(ev => {
        const startObj = ev.startDateObj || parseLocalDate(ev.dateStart);
        const endObj = ev.endDateObj || parseLocalDate(ev.dateEnd) || startObj;
        if (!endObj) return false;
        return endObj >= today;
    });

    visibleEvents.sort((a, b) => {
        const dateA = a.startDateObj || parseLocalDate(a.dateStart) || new Date(8640000000000000);
        const dateB = b.startDateObj || parseLocalDate(b.dateStart) || new Date(8640000000000000);
        return dateA - dateB;
    });

    window._visibleEvents = visibleEvents;
    updateEventsOnMap(visibleEvents);

    if (visibleEvents.length === 0) {
        renderStatusBox(viewEventCards, { type: 'empty', message: tr('noEvents', '目前沒有即將舉行或進行中的活動。') });
        viewEventCards.classList.add('active');
        return;
    }

    const organizerPrefix = tr('organizerPrefix', '主辦：');
    const unnamedEvent = tr('unnamedEvent', '未命名活動');

    visibleEvents.forEach((event, idx) => {
        const card = document.createElement('div');
        card.className = 'card';
        card.dataset.index = idx;

        const logoWrap = document.createElement('div');
        logoWrap.className = 'logo-wrap';
        logoWrap.appendChild(createIcon('calendar', '#a6622b', false, 28));
        logoWrap.setAttribute('aria-hidden', 'true');

        const body = document.createElement('div');
        body.className = 'card-body';

        const titleRow = document.createElement('div');
        titleRow.className = 'event-title-row';

        const title = document.createElement('h3');
        title.className = 'event-title';
        title.textContent = safeText(event.name || unnamedEvent);
        titleRow.appendChild(title);

        const startDateObj = event.startDateObj || parseLocalDate(event.dateStart);
        const endDateObj = event.endDateObj || parseLocalDate(event.dateEnd);
        const effectiveStart = startDateObj || endDateObj;
        const effectiveEnd = endDateObj || startDateObj;

        if (effectiveStart && effectiveEnd) {
            if (today >= effectiveStart && today <= effectiveEnd) {
                const todayBadge = document.createElement('span');
                todayBadge.textContent = 'TODAY';
                todayBadge.className = 'today-badge today-badge-flash';
                titleRow.appendChild(todayBadge);

                const daysLeft = Math.round((effectiveEnd - today) / MS_PER_DAY);
                const subBadge = document.createElement('span');
                subBadge.className = 'event-countdown-badge';
                subBadge.textContent = daysLeft === 0
                    ? tr('eventEndsToday', '今日最後')
                    : trFmt('eventDaysLeft', { days: daysLeft }, `剩餘 ${daysLeft} 天`);
                titleRow.appendChild(subBadge);
            } else if (effectiveStart > today) {
                const daysUntil = Math.round((effectiveStart - today) / MS_PER_DAY);
                if (daysUntil <= 30) {
                    const upBadge = document.createElement('span');
                    upBadge.className = 'event-countdown-badge';
                    upBadge.textContent = daysUntil === 1
                        ? tr('eventStartsTomorrow', '明日開始')
                        : trFmt('eventStartsInDays', { days: daysUntil }, `${daysUntil} 天後開始`);
                    titleRow.appendChild(upBadge);
                }
            }
        }

        const dateLine = document.createElement('div');
        dateLine.className = 'date-line';
        const dateRange = (event.dateEnd && event.dateEnd !== event.dateStart)
            ? `${safeText(event.dateStart)} – ${safeText(event.dateEnd)}`
            : safeText(event.dateStart);
        dateLine.textContent = dateRange;
        if (event.weekDay) {
            const wd = document.createElement('span');
            wd.className = 'weekday';
            wd.textContent = ` ${safeText(event.weekDay)}`;
            dateLine.appendChild(wd);
        }

        body.appendChild(titleRow);
        body.appendChild(dateLine);

        if (event.venue) {
            const venue = document.createElement('div');
            venue.className = 'address';
            venue.textContent = safeText(event.venue);
            body.appendChild(venue);
        }

        if (event.address) {
            const address = document.createElement('div');
            address.className = 'address';
            address.textContent = safeText(event.address);
            body.appendChild(address);
        }

        if (event.host) {
            const host = document.createElement('div');
            host.className = 'address';
            host.textContent = `${organizerPrefix}${safeText(event.host)}`;
            body.appendChild(host);
        }

        if (event.remark) {
            const remark = document.createElement('div');
            remark.className = 'notice';
            remark.textContent = safeText(event.remark);
            body.appendChild(remark);
        }

        // Calendar export row (Google Calendar + .ics)
        const gcalUrl = buildGoogleCalendarUrl(event);
        if (gcalUrl) {
            const calRow = document.createElement('div');
            calRow.className = 'event-cal-row';

            const aGcal = document.createElement('a');
            aGcal.className = 'event-cal-pill';
            aGcal.href = gcalUrl;
            aGcal.target = '_blank';
            aGcal.rel = 'noopener noreferrer';
            aGcal.appendChild(createIcon('calendar', 'currentColor', false, 13));
            aGcal.appendChild(document.createTextNode(tr('addToGoogleCalBtn', 'Google 日曆')));
            aGcal.addEventListener('click', (e) => {
                e.stopPropagation();
                trackEvent('event_gcal_click', { event_name: event.name || '' });
            });
            calRow.appendChild(aGcal);

            const btnIcs = document.createElement('button');
            btnIcs.type = 'button';
            btnIcs.className = 'event-cal-pill';
            btnIcs.appendChild(createIcon('download', 'currentColor', false, 13));
            btnIcs.appendChild(document.createTextNode(tr('downloadIcsBtn', '下載 .ics')));
            btnIcs.addEventListener('click', (e) => {
                e.stopPropagation();
                downloadEventIcs(event);
            });
            calRow.appendChild(btnIcs);

            body.appendChild(calRow);
        }

        // Action links (View on Map if coords exist, Official Website)
        const links = document.createElement('div');
        links.className = 'links';

        const hasEventCoords = Number.isFinite(parseFloat(event.lat)) && Number.isFinite(parseFloat(event.lng));
        if (hasEventCoords) {
            const btnMap = document.createElement('button');
            btnMap.type = 'button';
            btnMap.className = 'view-map-btn';
            btnMap.title = tr('viewOnMapBtn', '在地圖查看');
            btnMap.setAttribute('aria-label', btnMap.title);
            btnMap.appendChild(createIcon('pin', '#6e380b'));
            btnMap.addEventListener('click', (e) => {
                e.stopPropagation();
                focusEventOnMap(event);
            });
            links.appendChild(btnMap);
        }

        const siteUrl = sanitizeUrl(event.site);
        if (siteUrl) {
            const aSite = document.createElement('a');
            aSite.href = siteUrl;
            aSite.target = '_blank';
            aSite.rel = 'noopener noreferrer';
            aSite.title = 'Official Website';
            aSite.setAttribute('aria-label', 'Official Website');
            aSite.appendChild(createIcon('web', '#1e88e5'));
            links.appendChild(aSite);
        }

        if (links.children.length > 0) {
            body.appendChild(links);
        }

        card.appendChild(logoWrap);
        card.appendChild(body);

        const mapUrl = sanitizeUrl(event.mapSite);
        if (mapUrl) {
            card.addEventListener('click', (e) => {
                if (e.target.closest('.links a, .links button, .event-cal-row a, .event-cal-row button')) return;
                window.open(mapUrl, '_blank', 'noopener,noreferrer');
            });
            card.style.cursor = 'pointer';
        } else {
            card.style.cursor = 'default';
        }

        viewEventCards.appendChild(card);
    });

    viewEventCards.classList.add('active');
}

async function fetchLiveEventsFromSheet() {
    const res = await fetchWithTimeout(EVENTS_SHEET_URL, {}, 8000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = parseGvizResponse(await res.text());
    const table = data.table || {};
    const rows = table.rows || [];

    const { colMap, skipFirstRow } = buildColumnMap(
        table,
        {
            name: ['name', 'event', '活動名稱', '名稱'],
            dateStart: ['datestart', 'date_start', 'start date', '開始日期'],
            dateEnd: ['dateend', 'date_end', 'end date', '結束日期'],
            weekDay: ['weekday', '星期'],
            venue: ['venue', '場地'],
            address: ['address', '地址'],
            mapSite: ['mapsite', 'map site', 'google map', 'google maps'],
            host: ['host', 'organizer', '主辦'],
            site: ['site', 'website', 'link', '網站'],
            remark: ['remark', '備註'],
            type: ['type', '類別'],
            lat: ['lat', 'latitude'],
            lng: ['lng', 'lon', 'longitude']
        },
        {
            name: 0,
            dateStart: 1,
            dateEnd: 2,
            weekDay: 3,
            venue: 4,
            address: 5,
            mapSite: 6,
            host: 7,
            site: 8,
            remark: 9,
            type: 10,
            lat: 11,
            lng: 12
        }
    );

    const dataRows = skipFirstRow ? rows.slice(1) : rows;
    return dataRows
        .map(row => {
            const startCell = parseGvizDateCell(row?.c?.[colMap.dateStart]);
            const endCell = parseGvizDateCell(row?.c?.[colMap.dateEnd]);
            return {
                name: readCellStr(row, colMap.name),
                dateStart: startCell.display,
                dateEnd: endCell.display,
                date_end: endCell.display,
                startDateObj: startCell.dateObj,
                endDateObj: endCell.dateObj,
                weekDay: readCellStr(row, colMap.weekDay),
                venue: readCellStr(row, colMap.venue),
                address: readCellStr(row, colMap.address),
                mapSite: readCellStr(row, colMap.mapSite),
                host: readCellStr(row, colMap.host),
                site: readCellStr(row, colMap.site),
                remark: readCellStr(row, colMap.remark),
                type: readCellStr(row, colMap.type),
                lat: readCellStr(row, colMap.lat),
                lng: readCellStr(row, colMap.lng)
            };
        })
        .filter(ev => ev.name && ev.name !== '--');
}

async function loadEvents() {
    const viewEventCards = document.getElementById('event-cards');
    if (!viewEventCards) return;

    eventsLoadState = 'loading';
    renderEvents([]);

    try {
        let parsed = null;
        try {
            parsed = await fetchLiveEventsFromSheet();
        } catch (liveErr) {
            console.warn('Live events sheet unavailable, falling back to static cache:', liveErr);
            const cacheRes = await fetch(STATIC_EVENTS_URL);
            if (!cacheRes.ok) throw liveErr;
            const cachedPayload = await cacheRes.json();
            const rawList = Array.isArray(cachedPayload?.events) ? cachedPayload.events : [];
            parsed = rawList
                .map(ev => ({
                    ...ev,
                    startDateObj: parseLocalDate(ev.dateStart),
                    endDateObj: parseLocalDate(ev.dateEnd || ev.date_end)
                }))
                .filter(ev => ev.name && ev.name !== '--');
        }

        eventsLoadState = 'loaded';
        renderEvents(parsed);
    } catch (err) {
        console.error('Load events error:', err);
        eventsLoadState = 'error';
        renderEvents([]);
    }
}

// --- Wire up UI events ---
function updateFilterToggleText() {
    const filterToggleBtn = document.getElementById('filter-toggle-btn');
    const controlsPanel = document.getElementById('list-controls-panel');
    if (!filterToggleBtn || !controlsPanel) return;

    const isExpanded = controlsPanel.classList.contains('expanded');
    filterToggleBtn.textContent = tr(isExpanded ? 'filterToggleBtnClose' : 'filterToggleBtn');
    filterToggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
}

function initIndexPage() {
    const hasMapOrList = Boolean(document.getElementById('leaflet-map') || cardsEl);
    if (!hasMapOrList) return;

    updateStickyOffsets();
    window.addEventListener('resize', updateStickyOffsets);

    // Delegated click handler for popup interactive buttons and GA tracking
    document.addEventListener('click', (e) => {
        const shareBtn = e.target.closest('.map-share-btn');
        if (shareBtn) {
            e.preventDefault();
            e.stopPropagation();
            const key = shareBtn.getAttribute('data-shop-key');
            const shop = rawShops.find(s => s._key === key);
            if (shop) shareShop(shop);
            return;
        }

        const copyBtn = e.target.closest('.map-copy-addr-btn');
        if (copyBtn) {
            e.preventDefault();
            e.stopPropagation();
            const key = copyBtn.getAttribute('data-shop-key');
            const shop = rawShops.find(s => s._key === key);
            if (shop) copyShopAddress(shop);
            return;
        }

        const wishBtn = e.target.closest('.map-wishlist-btn');
        if (wishBtn) {
            e.preventDefault();
            e.stopPropagation();
            const key = wishBtn.getAttribute('data-shop-key');
            const shop = rawShops.find(s => s._key === key);
            if (shop) handleToggleWishlist(shop, { fromMapPopup: true });
            return;
        }

        const visBtn = e.target.closest('.map-visited-btn');
        if (visBtn) {
            e.preventDefault();
            e.stopPropagation();
            const key = visBtn.getAttribute('data-shop-key');
            const shop = rawShops.find(s => s._key === key);
            if (shop) handleToggleVisited(shop, { fromMapPopup: true });
            return;
        }

        const eventIcsBtn = e.target.closest('.map-event-ics-btn');
        if (eventIcsBtn) {
            e.preventDefault();
            e.stopPropagation();
            const idx = parseInt(eventIcsBtn.getAttribute('data-event-idx'), 10);
            const ev = (window._geoEvents || [])[idx];
            if (ev) downloadEventIcs(ev);
            return;
        }

        const trackedLink = e.target.closest('[data-track]');
        if (trackedLink) {
            const trackType = trackedLink.getAttribute('data-track');
            const shopName = trackedLink.getAttribute('data-shop-name') || '';
            if (trackType === 'map_nav') {
                trackEvent('shop_map_nav', { source: 'map_popup', shop_name: shopName });
            } else {
                trackEvent('shop_link_click', { link_type: trackType, shop_name: shopName });
            }
        }
    });

    // Main tabs
    document.querySelectorAll('.tab-btn[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Form sub-tabs
    const formBtns = document.querySelectorAll('.form-btn[data-form]');
    const viewFormShop = document.getElementById('view-form-shop');
    const viewFormEvent = document.getElementById('view-form-event');

    formBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const form = btn.dataset.form;
            formBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            if (form === 'shop') {
                viewFormShop?.classList.add('active');
                viewFormEvent?.classList.remove('active');
            } else if (form === 'event') {
                viewFormEvent?.classList.add('active');
                viewFormShop?.classList.remove('active');
            }
        });
    });

    // Phase 3: Curated Trails drawer, Surprise Me Gacha, and Event Map Layer toggle
    const trailsToggleBtn = document.getElementById('trails-toggle-btn');
    const trailsDrawer = document.getElementById('trails-drawer');
    const trailsCloseBtn = document.getElementById('trails-close-btn');
    const activeTrailExit = document.getElementById('active-trail-exit');
    const surpriseMeBtn = document.getElementById('surprise-me-btn');
    const toggleEventsMapBtn = document.getElementById('toggle-events-map-btn');

    if (trailsToggleBtn && trailsDrawer) {
        trailsToggleBtn.addEventListener('click', () => {
            const willOpen = trailsDrawer.hidden;
            trailsDrawer.hidden = !willOpen;
            trailsToggleBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            if (willOpen) renderTrailsDrawer();
            if (myMap) setTimeout(() => myMap.invalidateSize(), 100);
        });
    }
    if (trailsCloseBtn && trailsDrawer && trailsToggleBtn) {
        trailsCloseBtn.addEventListener('click', () => {
            trailsDrawer.hidden = true;
            trailsToggleBtn.setAttribute('aria-expanded', 'false');
            if (myMap) setTimeout(() => myMap.invalidateSize(), 100);
        });
    }
    if (activeTrailExit) {
        activeTrailExit.addEventListener('click', () => clearActiveTrail());
    }
    if (surpriseMeBtn) {
        surpriseMeBtn.addEventListener('click', triggerSurpriseMe);
    }
    if (toggleEventsMapBtn) {
        toggleEventsMapBtn.addEventListener('click', () => {
            showEventsOnMap = !showEventsOnMap;
            updateEventsOnMap(window._visibleEvents || []);
        });
    }

    // Search inputs (synced between Map & Store Directory)
    if (shopSearchInput) {
        shopSearchInput.addEventListener('input', (e) => setSearchQuery(e.target.value, shopSearchInput));
    }
    if (shopSearchClear) {
        shopSearchClear.addEventListener('click', () => {
            setSearchQuery('');
            shopSearchInput?.focus();
        });
    }
    if (mapSearchInput) {
        mapSearchInput.addEventListener('input', (e) => setSearchQuery(e.target.value, mapSearchInput));
        mapSearchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                fitMapToCurrentMarkers();
            } else if (e.key === 'Escape') {
                setSearchQuery('');
            }
        });
    }
    if (mapSearchClear) {
        mapSearchClear.addEventListener('click', () => {
            setSearchQuery('');
            mapSearchInput?.focus();
        });
    }

    // Pocket filter chips
    document.querySelectorAll('.pocket-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            activePocket = chip.dataset.pocket || 'all';
            updatePocketUI();
            trackEvent('pocket_filter', { mode: activePocket });
            applyAndRender();
        });
    });

    // Share My List button
    const shareMyListBtn = document.getElementById('share-my-list-btn');
    if (shareMyListBtn) {
        shareMyListBtn.addEventListener('click', shareMyList);
    }

    // Exit Shared List banner button
    if (exitSharedListBtn) {
        exitSharedListBtn.addEventListener('click', () => {
            clearSharedListMode();
            applyAndRender();
        });
    }

    // Nearby Sort quick button
    if (nearbySortBtn) {
        nearbySortBtn.addEventListener('click', () => {
            if (userCoords && sortNameEl && sortNameEl.value === 'nearest') {
                sortNameEl.value = 'asc';
                applyAndRender();
                return;
            }
            if (userCoords && sortNameEl) {
                sortNameEl.value = 'nearest';
                applyAndRender();
                return;
            }
            requestUserLocation({ sortByDistance: true, panMap: false });
        });
    }

    // Reset Filters button
    if (resetFiltersBtn) {
        resetFiltersBtn.addEventListener('click', () => resetAllFilters());
    }

    // Mobile filter collapse/expand
    const filterToggleBtn = document.getElementById('filter-toggle-btn');
    const controlsPanel = document.getElementById('list-controls-panel');
    if (filterToggleBtn && controlsPanel) {
        filterToggleBtn.addEventListener('click', () => {
            controlsPanel.classList.toggle('expanded');
            updateFilterToggleText();
        });
        updateFilterToggleText();
    }

    // Filter & sort listeners
    if (sortNameEl) {
        sortNameEl.addEventListener('change', () => {
            if (sortNameEl.value === 'nearest' && !userCoords) {
                requestUserLocation({ sortByDistance: true, panMap: false });
                return;
            }
            trackEvent('filter_change', { filter_type: 'sort', value: sortNameEl.value });
            applyAndRender();
        });
    }

    if (filterCategoryEl) {
        filterCategoryEl.addEventListener('change', () => {
            syncCustomMapDropdown();
            trackEvent('filter_change', { filter_type: 'category', value: filterCategoryEl.value || 'all' });
            applyAndRender();
        });
    }

    if (filterRegionEl) {
        filterRegionEl.addEventListener('change', () => {
            populateDistrictDropdown(filterRegionEl.value, '');
            trackEvent('filter_change', { filter_type: 'region', value: filterRegionEl.value || 'all' });
            applyAndRender();
        });
    }

    if (filterDistrictEl) {
        filterDistrictEl.addEventListener('change', () => {
            trackEvent('filter_change', { filter_type: 'district', value: filterDistrictEl.value || 'all' });
            applyAndRender();
        });
    }

    // Custom map dropdown (synced with filterCategoryEl + keyboard accessible)
    if (customDropdownEl) {
        const dropdownSelected = customDropdownEl.querySelector('.dropdown-selected');
        const dropdownList = customDropdownEl.querySelector('.dropdown-list');

        const setDropdownOpen = (isOpen) => {
            customDropdownEl.classList.toggle('open', isOpen);
            if (dropdownSelected) {
                dropdownSelected.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            }
        };

        const selectDropdownItem = (item) => {
            if (!item) return;
            const val = item.dataset.value || '';
            if (filterCategoryEl) {
                filterCategoryEl.value = val;
            }
            syncCustomMapDropdown();
            setDropdownOpen(false);
            trackEvent('filter_change', { filter_type: 'map_category', value: val || 'all' });
            applyAndRender();
        };

        if (dropdownSelected) {
            dropdownSelected.addEventListener('click', (e) => {
                e.stopPropagation();
                setDropdownOpen(!customDropdownEl.classList.contains('open'));
            });
            dropdownSelected.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setDropdownOpen(!customDropdownEl.classList.contains('open'));
                } else if (e.key === 'Escape') {
                    setDropdownOpen(false);
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setDropdownOpen(true);
                    dropdownList?.querySelector('.dropdown-item')?.focus();
                }
            });
        }

        document.addEventListener('click', () => setDropdownOpen(false));
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') setDropdownOpen(false);
        });

        if (dropdownList) {
            dropdownList.addEventListener('click', (e) => {
                const item = e.target.closest('.dropdown-item');
                if (item) {
                    e.stopPropagation();
                    selectDropdownItem(item);
                }
            });
            dropdownList.addEventListener('keydown', (e) => {
                const item = e.target.closest('.dropdown-item');
                if (!item) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectDropdownItem(item);
                    dropdownSelected?.focus();
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    item.nextElementSibling?.focus();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    (item.previousElementSibling || dropdownSelected)?.focus();
                } else if (e.key === 'Escape') {
                    setDropdownOpen(false);
                    dropdownSelected?.focus();
                }
            });
        }
    }

    // Re-render dynamic UI when language switches
    if (typeof window.onLanguageChange === 'function') {
        window.onLanguageChange(() => {
            updateFilterToggleText();
            if (locateBtnEl) {
                const title = tr('locateBtnTitle', '顯示我的位置');
                locateBtnEl.title = title;
                locateBtnEl.setAttribute('aria-label', title);
            }
            if (userMarker) {
                userMarker.setPopupContent(`<div class="user-location-popup">${escapeHtml(tr('youAreHere', '你喺呢度！'))}</div>`);
            }
            updateSharedListBanner();
            renderTrailsDrawer();
            renderActiveTrailBar();
            if (shopsLoadState === 'loaded') {
                updateDropdowns();
                applyAndRender();
            } else {
                updatePocketUI();
                renderCards([]);
            }
            if (eventsLoadState === 'loaded' && window.rawEvents) {
                renderEvents(window.rawEvents);
            } else {
                renderEvents([]);
            }
        });
    }

    loadShops();
    loadEvents();

    // Register PWA Service Worker for offline support
    if (
        'serviceWorker' in navigator &&
        (window.location.protocol === 'https:' ||
            window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1')
    ) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js').catch(() => {
                // Ignore SW registration failure in restricted environments
            });
        });
    }
}

document.addEventListener('DOMContentLoaded', initIndexPage);
