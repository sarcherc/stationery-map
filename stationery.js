// --- 香港文具小店地圖主程式 (Stationery Map Main Logic) ---
const SHOPS_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1q1OCwmfDULPzFwB-X6hobEqiz7QTJkyO/gviz/tq?tqx=out:json';
const EVENTS_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1Nch0RpHdftPL4GGANMvLUaL9uFKjzBIoKInhef3wXDk/gviz/tq?tqx=out:json&sheet=event&gid=0';

let myMap = null;
let markersLayer = null;
let userMarker = null;
let locateBtnEl = null;

let allMarkers = [];
let shareManifest = {};
let highlightedShopKey = '';
let rawShops = [];
let currentShops = [];
let shopsLoadState = 'idle'; // 'idle' | 'loading' | 'loaded' | 'error'
let eventsLoadState = 'idle';

// Canonical key -> localized label / count caches
let globalRegionDistrictsMap = {};
let globalRegionLabels = {};
let globalDistrictLabels = {};
let globalCategoryLabels = {};
let globalDistrictCounts = {};
let globalCategoryCounts = {};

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

function trackEvent(name, params = {}) {
    if (typeof gtag === 'function') {
        gtag('event', name, params);
    }
}

function getShopKey(shop) {
    return `${(shop.Name || '').trim()}|${(shop.Address || '').trim()}`;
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
// Keep backwards-compatible alias
const showShareToast = showToast;

function fallbackCopyShareLink(shareUrl) {
    copyTextToClipboard(shareUrl)
        .then(() => showToast(tr('shareCopied', '已複製分享連結！')))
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

function createIcon(type = 'web', strokeColor = 'rgb(69, 28, 3)') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.transition = 'stroke 0.2s ease, fill 0.2s ease';

    svg.setAttribute('fill', 'none');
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

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    if (type === 'ig') {
        path.setAttribute('d', 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm5 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm6.5-.75a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5z');
    } else if (type === 'blog') {
        path.setAttribute('d', 'M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z');
    } else {
        path.setAttribute('d', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 0s-4 3-4 10 4 10 4 10 4-3 4-10-4-10-4-10zm-9 10h18');
    }

    svg.appendChild(path);
    return svg;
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
            myMap.locate({ setView: true, maxZoom: 15 });
        });

        zoomControl.appendChild(locateBtn);
        locateBtnEl = locateBtn;
    }

    myMap.on('locationfound', (e) => {
        if (userMarker) {
            myMap.removeLayer(userMarker);
        }

        userMarker = L.circleMarker(e.latlng, {
            radius: 8,
            fillColor: '#e67e22',
            color: '#fff',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.9
        }).addTo(myMap);

        const locText = escapeHtml(tr('youAreHere', '你喺呢度！'));
        userMarker.bindPopup(`<div class="user-location-popup">${locText}</div>`).openPopup();
    });

    myMap.on('locationerror', () => {
        showToast(tr('locateError', '無法獲取位置，請檢查瀏覽器權限設定。'));
    });
}

function updateMap(shops) {
    if (typeof L === 'undefined' || !document.getElementById('leaflet-map')) return;
    if (!myMap) initMap();
    if (!markersLayer) return;

    markersLayer.clearLayers();
    allMarkers = [];

    const navText = escapeHtml(tr('navBtn', 'Google Maps 導航'));
    const shareLabel = escapeHtml(tr('shareBtn', '分享小店'));
    const webIconHtml = createIcon('web', '#1e88e5').outerHTML;
    const igIconHtml = createIcon('ig', '#e4405f').outerHTML;
    const blogIconHtml = createIcon('blog', '#e67e22').outerHTML;
    const shareIconHtml = createIcon('share', '#6e380b').outerHTML;

    shops.forEach(s => {
        const lat = parseFloat(s.Lat);
        const lng = parseFloat(s.Lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        const shopName = escapeHtml(getShopDisplayName(s));
        const address = escapeHtml(getShopAddress(s));
        const category = escapeHtml(getShopCategoryLabel(s));
        const remarkText = escapeHtml(getShopRemark(s));

        const rawCategory = (s['Category'] || '').trim();
        const selectedIcon = categoryIcons[rawCategory] || categoryIcons['default'];
        const marker = L.marker([lat, lng], { icon: selectedIcon });

        const logoUrl = sanitizeUrl(s.Logo);
        const logoHtml = logoUrl
            ? `<img class="popup-logo" src="${escapeHtml(logoUrl)}" alt="${shopName} logo" loading="lazy" onerror="this.style.display='none'">`
            : '';

        const mapUrl = sanitizeUrl(s.MapSite);
        const webUrl = sanitizeUrl(s.Website);
        const igUrl = sanitizeUrl(s.IG);
        const blogUrl = sanitizeUrl(s.Blog);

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
        const shareBtn = `<button type="button" class="map-share-btn" data-shop-key="${escapeHtml(s._key)}" title="${shareLabel}" aria-label="${shareLabel}">${shareIconHtml}</button>`;

        const popupContent = `
            <div class="shop-popup">
                ${logoHtml}
                <h3 class="popup-title">${shopName}</h3>
                ${category ? `<span class="popup-category">${category}</span>` : ''}
                ${address ? `<p class="popup-address">${address}</p>` : ''}
                ${remarkText ? `<p class="popup-remark">* ${remarkText}</p>` : ''}
                <div class="popup-actions">
                    ${navBtn}
                    ${webBtn}
                    ${igBtn}
                    ${blogBtn}
                    ${shareBtn}
                </div>
            </div>
        `;

        marker.bindPopup(popupContent);
        marker.shopData = s;
        markersLayer.addLayer(marker);
        allMarkers.push(marker);
    });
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
        // Check if row 0 contains known header tokens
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

// --- Filter & Dropdown elements ---
const sortNameEl = document.getElementById('sort-name');
const filterRegionEl = document.getElementById('filter-region');
const filterDistrictEl = document.getElementById('filter-district');
const filterCategoryEl = document.getElementById('filter-category');
const cardsEl = document.getElementById('cards');
const customDropdownEl = document.getElementById('custom-map-dropdown');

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
}

function renderStatusBox(container, { type, message, onRetry }) {
    if (!container) return;
    container.innerHTML = '';
    const box = document.createElement('div');
    box.className = `status-box status-${type}`;

    const p = document.createElement('p');
    p.textContent = message;
    box.appendChild(p);

    if (typeof onRetry === 'function') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'retry-btn';
        btn.textContent = tr('retryBtn', '重新載入');
        btn.addEventListener('click', onRetry);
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
            onRetry: loadShops
        });
        return;
    }
    if (shops.length === 0) {
        renderStatusBox(cardsEl, { type: 'empty', message: tr('noShops', '目前沒有符合條件的文具小店。') });
        return;
    }

    const lang = getLang();
    const shareLabel = tr('shareBtn', '分享小店');

    shops.forEach((s, idx) => {
        const card = document.createElement('div');
        card.className = 'card';
        card.dataset.index = idx;
        card.dataset.shopKey = s._key || '';
        if (highlightedShopKey && s._key === highlightedShopKey) {
            card.classList.add('card-highlight');
        }

        const logo = document.createElement('div');
        logo.className = 'logo-wrap';
        const logoUrl = sanitizeUrl(s.Logo);
        if (logoUrl) {
            const img = document.createElement('img');
            img.src = logoUrl;
            img.alt = `${safeText(s['Name'])} logo`;
            img.loading = 'lazy';
            img.addEventListener('error', () => {
                logo.textContent = '📚';
                logo.setAttribute('aria-label', 'No logo');
            });
            logo.appendChild(img);
        } else {
            logo.textContent = '📚';
            logo.setAttribute('aria-label', 'No logo');
        }

        const body = document.createElement('div');
        const h3 = document.createElement('h3');
        h3.textContent = safeText(getShopDisplayName(s));

        const secondaryName = lang === 'en' ? safeText(s['Name']) : safeText(s['Name(English)']);
        const en = document.createElement('div');
        en.className = 'en-name';
        en.textContent = secondaryName !== h3.textContent ? secondaryName : '';

        const addr = document.createElement('div');
        addr.className = 'address';
        addr.textContent = safeText(getShopAddress(s));

        const cat = document.createElement('span');
        cat.className = 'category';
        cat.textContent = safeText(getShopCategoryLabel(s));

        const links = document.createElement('div');
        links.className = 'links';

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

        body.appendChild(h3);
        if (en.textContent) body.appendChild(en);
        body.appendChild(addr);
        if (cat.textContent) body.appendChild(cat);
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
                if (e.target.closest('.links a, .links button')) return;
                trackEvent('shop_map_nav', { source: 'card', shop_name: s.Name });
                window.open(mapUrl, '_blank', 'noopener,noreferrer');
            });
        } else {
            card.style.cursor = 'default';
        }

        cardsEl.appendChild(card);
    });
}

function applyAndRender() {
    if (!sortNameEl || !filterRegionEl || !filterDistrictEl || !filterCategoryEl) return;

    const sortDir = sortNameEl.value;
    const region = filterRegionEl.value;
    const district = filterDistrictEl.value;
    const category = filterCategoryEl.value;

    const filtered = rawShops.filter(s => {
        if (region && s._regionKey !== region) return false;
        if (district && s._districtKey !== district) return false;
        if (category && s._catKey !== category) return false;
        return true;
    });

    const sorted = filtered.sort((A, B) => {
        const a = (A['Name(English)'] && A['Name(English)'].trim() !== '') ? A['Name(English)'] : (A['Name'] ?? '');
        const b = (B['Name(English)'] && B['Name(English)'].trim() !== '') ? B['Name(English)'] : (B['Name'] ?? '');
        const base = a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });
        return sortDir === 'asc' ? base : -base;
    });

    currentShops = sorted;
    renderCards(currentShops);
    updateMap(currentShops);
}

function handleInitialDeepLink() {
    const params = new URLSearchParams(window.location.search);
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
    renderCards(currentShops);

    const targetMarker = allMarkers.find(m => m.shopData && m.shopData._key === targetShop._key);
    if (targetMarker && myMap && markersLayer) {
        markersLayer.zoomToShowLayer(targetMarker, () => {
            myMap.setView(targetMarker.getLatLng(), Math.max(myMap.getZoom(), 16));
            targetMarker.openPopup();
        });
    }
}

async function loadShops() {
    if (!cardsEl && !document.getElementById('leaflet-map')) return;
    shopsLoadState = 'loading';
    renderCards([]);

    try {
        const [res, manifestRes] = await Promise.all([
            fetch(SHOPS_SHEET_URL),
            fetch('./share/manifest.json', { cache: 'no-cache' }).catch(() => null)
        ]);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (manifestRes && manifestRes.ok) {
            shareManifest = await manifestRes.json().catch(() => ({}));
        }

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
        rawShops = dataRows
            .map(row => {
                const shop = {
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
                return shop;
            })
            .filter(shop => shop.Name && shop.Name !== 'Name');

        shopsLoadState = 'loaded';
        updateDropdowns();
        applyAndRender();
        handleInitialDeepLink();
    } catch (err) {
        console.error('Fail to load Google Sheet data:', err);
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

    // Google Visualization Date(YYYY, M, D) where M is 0-indexed
    const gvizMatch = s.match(/^Date\(\s*(\d{4})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})/);
    if (gvizMatch) {
        return new Date(parseInt(gvizMatch[1], 10), parseInt(gvizMatch[2], 10), parseInt(gvizMatch[3], 10));
    }

    // YYYY-MM-DD or YYYY/MM/DD
    const ymdMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (ymdMatch) {
        return new Date(parseInt(ymdMatch[1], 10), parseInt(ymdMatch[2], 10) - 1, parseInt(ymdMatch[3], 10));
    }

    // DD/MM/YYYY or MM/DD/YYYY (defaulting to HK DD/MM/YYYY when ambiguous)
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

    // Prefer raw Date(y,m,d) so date arithmetic is immune to locale display strings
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
            onRetry: loadEvents
        });
        return;
    }

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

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
        logoWrap.textContent = '📅';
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

        if (effectiveStart && effectiveEnd && today >= effectiveStart && today <= effectiveEnd) {
            const todayBadge = document.createElement('span');
            todayBadge.textContent = 'TODAY';
            todayBadge.className = 'today-badge today-badge-flash';
            titleRow.appendChild(todayBadge);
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

        const siteUrl = sanitizeUrl(event.site);
        if (siteUrl) {
            const links = document.createElement('div');
            links.className = 'links';
            const aSite = document.createElement('a');
            aSite.href = siteUrl;
            aSite.target = '_blank';
            aSite.rel = 'noopener noreferrer';
            aSite.title = 'Official Website';
            aSite.setAttribute('aria-label', 'Official Website');
            aSite.appendChild(createIcon('web', '#1e88e5'));
            links.appendChild(aSite);
            body.appendChild(links);
        }

        card.appendChild(logoWrap);
        card.appendChild(body);

        const mapUrl = sanitizeUrl(event.mapSite);
        if (mapUrl) {
            card.addEventListener('click', (e) => {
                if (e.target.closest('.links a')) return;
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

async function loadEvents() {
    const viewEventCards = document.getElementById('event-cards');
    if (!viewEventCards) return;

    eventsLoadState = 'loading';
    renderEvents([]);

    try {
        const res = await fetch(EVENTS_SHEET_URL);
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
                type: ['type', '類別']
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
                type: 10
            }
        );

        const dataRows = skipFirstRow ? rows.slice(1) : rows;
        const parsed = dataRows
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
                    type: readCellStr(row, colMap.type)
                };
            })
            .filter(ev => ev.name && ev.name !== '--');

        eventsLoadState = 'loaded';
        renderEvents(parsed);
    } catch (err) {
        console.error('Load events error:', err);
        eventsLoadState = 'error';
        renderEvents([]);
    }
}

// --- Wire up UI events only when main page elements exist ---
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

    // Delegated click handler for popup share button and GA tracking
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
    const tabBtns = document.querySelectorAll('.tab-btn[data-tab]');
    const views = {
        map: document.getElementById('view-map'),
        list: document.getElementById('view-list'),
        event: document.getElementById('view-event'),
        add: document.getElementById('view-add')
    };

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            if (!views[tab]) return;

            tabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            Object.values(views).forEach(view => {
                if (view) view.classList.remove('active');
            });
            views[tab].classList.add('active');

            if (tab === 'map' && myMap) {
                setTimeout(() => myMap.invalidateSize(), 100);
            }
        });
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

    // Filter & sort listeners (single clean listener per control)
    if (sortNameEl) {
        sortNameEl.addEventListener('change', () => {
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
            if (shopsLoadState === 'loaded') {
                updateDropdowns();
                applyAndRender();
            } else {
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
}

document.addEventListener('DOMContentLoaded', initIndexPage);
