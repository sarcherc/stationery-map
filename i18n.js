// --- 共用多語系處理 (Shared i18n Module for index.html & about.html) ---
(function () {
    function readSavedLang() {
        try {
            return localStorage.getItem('stationery_map_lang') || 'zh';
        } catch (err) {
            return 'zh';
        }
    }

    function saveLang(lang) {
        try {
            localStorage.setItem('stationery_map_lang', lang);
        } catch (err) {
            // Ignore storage errors in restricted browsing modes
        }
    }

    window.currentLang = readSavedLang();
    const listeners = [];

    window.t = function (key, fallback = '') {
        if (typeof translations === 'undefined') return fallback;
        const dict = translations[window.currentLang] || translations.zh || {};
        return dict[key] ?? (translations.zh && translations.zh[key]) ?? fallback;
    };

    window.onLanguageChange = function (fn) {
        if (typeof fn === 'function') listeners.push(fn);
    };

    window.setLanguage = function (lang) {
        const nextLang = lang === 'en' ? 'en' : 'zh';
        window.currentLang = nextLang;
        saveLang(nextLang);
        document.documentElement.lang = nextLang === 'en' ? 'en' : 'zh-Hant';

        if (typeof translations !== 'undefined') {
            document.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.getAttribute('data-i18n');
                const val = window.t(key);
                if (!val) return;
                if (el.tagName && el.tagName.toUpperCase() === 'TITLE') {
                    el.textContent = val;
                    document.title = val;
                } else {
                    el.innerHTML = val;
                }
            });

            document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
                const key = el.getAttribute('data-i18n-placeholder');
                const val = window.t(key);
                if (val) el.setAttribute('placeholder', val);
            });

            document.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
                const key = el.getAttribute('data-i18n-aria-label');
                const val = window.t(key);
                if (val) el.setAttribute('aria-label', val);
            });
        }

        const toggleBtn = document.getElementById('lang-toggle-btn');
        if (toggleBtn) {
            toggleBtn.textContent = nextLang === 'zh' ? 'EN / 繁中' : '繁中 / EN';
            toggleBtn.setAttribute(
                'aria-label',
                nextLang === 'zh' ? 'Switch to English' : '切換至繁體中文'
            );
        }

        listeners.forEach(fn => {
            try {
                fn(nextLang);
            } catch (err) {
                console.error('Language change listener error:', err);
            }
        });
    };

    document.addEventListener('DOMContentLoaded', () => {
        const toggleBtn = document.getElementById('lang-toggle-btn');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
                const next = window.currentLang === 'zh' ? 'en' : 'zh';
                window.setLanguage(next);
                if (typeof gtag === 'function') {
                    gtag('event', 'language_switch', { language: next });
                }
            });
        }
        window.setLanguage(window.currentLang);
    });
})();
