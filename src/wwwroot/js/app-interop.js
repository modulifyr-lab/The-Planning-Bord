window.appInterop = {
    // -----------------------------------------------------------------------
    // Theme Management
    // -----------------------------------------------------------------------
    theme: {
        /**
         * Apply light/dark/system mode.
         * The 'dark' CSS class on <html> controls Tailwind's dark: variants
         * and our CSS variable overrides in .dark { ... }.
         */
        apply: (theme) => {
            const root = document.documentElement;
            const isDark = theme === 'dark' ||
                (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

            if (isDark) {
                root.classList.add('dark');
            } else {
                root.classList.remove('dark');
            }

            // Persist only explicit choices; system = remove so we fall back to
            // the matchMedia check on next load.
            if (theme === 'system') {
                localStorage.removeItem('theme_preference');
            } else {
                localStorage.setItem('theme_preference', theme);
            }
        },

        /**
         * Apply an accent colour theme by setting data-theme on <html>.
         * CSS rules in styles.css are keyed as :root[data-theme='ocean'] etc.
         * For 'default' we remove the attribute entirely so the base :root
         * variables take effect — no CSS rule is needed for default.
         */
        applyAccent: (accentTheme) => {
            const root = document.documentElement;
            const validAccents = ['ocean', 'forest', 'sunset', 'midnight', 'rose'];

            if (accentTheme && validAccents.includes(accentTheme)) {
                root.setAttribute('data-theme', accentTheme);
                localStorage.setItem('theme_accent', accentTheme);
            } else {
                // 'default' or unknown — remove attribute, reset to base palette
                root.removeAttribute('data-theme');
                localStorage.setItem('theme_accent', 'default');
            }
        },

        getPreference: () => {
            return localStorage.getItem('theme_preference') || 'system';
        },

        getAccentPreference: () => {
            return localStorage.getItem('theme_accent') || 'default';
        },

        /**
         * Called once by ThemeService.InitializeAsync() after Blazor boots.
         * By this point the inline <head> script has already applied the theme,
         * so this mainly sets up the system-theme change listener.
         */
        init: (dotNetHelper) => {
            // Re-apply in case Blazor re-mounted (hot reload, etc.)
            const pref   = window.appInterop.theme.getPreference();
            const accent = window.appInterop.theme.getAccentPreference();
            window.appInterop.theme.apply(pref);
            window.appInterop.theme.applyAccent(accent);

            // Listen for OS-level dark/light toggle
            window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
                if (window.appInterop.theme.getPreference() === 'system') {
                    window.appInterop.theme.apply('system');
                    try {
                        dotNetHelper.invokeMethodAsync('OnSystemThemeChanged', e.matches);
                    } catch (_) {}
                }
            });
        }
    },

    // -----------------------------------------------------------------------
    // Network Monitoring
    // -----------------------------------------------------------------------
    network: {
        checkConnection: async () => {
            if (!navigator.onLine) return false;
            try {
                // Bust cache so we actually hit the network
                const response = await fetch('css/app.css?_=' + Date.now(), {
                    method: 'HEAD',
                    cache: 'no-store'
                });
                return response.ok;
            } catch (e) {
                return false;
            }
        },
        init: (dotNetHelper) => {
            const updateStatus = async () => {
                const isConnected = await window.appInterop.network.checkConnection();
                try {
                    dotNetHelper.invokeMethodAsync('OnConnectionStatusChanged', isConnected);
                } catch (_) {}
            };

            window.addEventListener('online',  updateStatus);
            window.addEventListener('offline', () => {
                try { dotNetHelper.invokeMethodAsync('OnConnectionStatusChanged', false); } catch (_) {}
            });

            // Poll every 30 s as a safety net
            setInterval(updateStatus, 30000);
            updateStatus();
        }
    },

    // -----------------------------------------------------------------------
    // Settings (LocalStorage wrapper)
    // -----------------------------------------------------------------------
    settings: {
        get:  (key)        => { try { return localStorage.getItem(key); }         catch (_) { return null; } },
        set:  (key, value) => { try { localStorage.setItem(key, value); }          catch (_) {} },
        remove: (key)      => { try { localStorage.removeItem(key); }              catch (_) {} }
    },

    // -----------------------------------------------------------------------
    // Keyboard shortcuts
    // -----------------------------------------------------------------------
    shortcuts: {
        init: (dotNetHelper) => {
            document.addEventListener('keydown', (e) => {
                // Ctrl/Cmd+K → focus search
                if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                    e.preventDefault();
                    const searchInput = document.querySelector('input[placeholder*="Search"]');
                    if (searchInput) searchInput.focus();
                    return;
                }

                // Alt+letter shortcuts (skip when typing in an input)
                if (e.altKey && !e.ctrlKey && !e.metaKey) {
                    const tag = e.target.tagName;
                    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;

                    const routes = { p: '/projects', d: '/', i: '/inventory', e: '/employees', c: '/clients', s: '/services' };
                    const route = routes[e.key.toLowerCase()];
                    if (route) { e.preventDefault(); window.location.href = route; }
                }
            });
        }
    }
};

// ---------------------------------------------------------------------------
// File download / export
// ---------------------------------------------------------------------------
window.saveAsFile = (fileName, base64Content, mimeType) => {
    try {
        const bytes = Uint8Array.from(atob(base64Content), c => c.charCodeAt(0));
        const blob  = new Blob([bytes], { type: mimeType || 'application/octet-stream' });
        const link  = Object.assign(document.createElement('a'), {
            href:     URL.createObjectURL(blob),
            download: fileName
        });
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
        return true;
    } catch (e) {
        console.error('saveAsFile error:', e);
        return false;
    }
};

// ---------------------------------------------------------------------------
// Toast helper (used by Blazor JS interop)
// ---------------------------------------------------------------------------
window.notify = (message) => {
    if (window.showToast) { window.showToast(message); }
    else                  { console.info('[notify]', message); }
};

// ---------------------------------------------------------------------------
// Convenience globals
// ---------------------------------------------------------------------------
window.getSetting   = (key)        => window.appInterop.settings.get(key);
window.setSetting   = (key, value) => window.appInterop.settings.set(key, value);
window.saveSetting  = (key, value) => window.appInterop.settings.set(key, value);
window.getUserAgent = ()           => navigator.userAgent || '';
window.getSystemTheme = ()         => window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

/**
 * Stable device identifier stored in localStorage.
 * Not cryptographically secure — just for license device-tracking.
 */
window.getMachineId = () => {
    const KEY = 'tpb_machine_id';
    let id = localStorage.getItem(KEY);
    if (!id) {
        id = (window.crypto?.randomUUID?.())
            ?? ('mid-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
        localStorage.setItem(KEY, id);
    }
    return id;
};

// ---------------------------------------------------------------------------
// App reset (preserves device identity and theme preferences)
// ---------------------------------------------------------------------------
window.resetApp = () => {
    const preserve = ['theme_preference', 'theme_accent', 'tpb_machine_id'];
    const saved    = Object.fromEntries(preserve.map(k => [k, localStorage.getItem(k)]).filter(([, v]) => v));
    localStorage.clear();
    sessionStorage.clear();
    Object.entries(saved).forEach(([k, v]) => localStorage.setItem(k, v));
};

// ---------------------------------------------------------------------------
// Context menu
// ---------------------------------------------------------------------------
window.contextMenu = {
    init: (_dotNetHelper) => {
        document.addEventListener('contextmenu', e => e.preventDefault());
    },
    show: (x, y, menuId) => {
        const menu = document.getElementById(menuId || 'context-menu');
        if (menu) {
            menu.style.cssText += `;left:${x}px;top:${y}px`;
            menu.classList.remove('hidden');
        }
    },
    hide: (menuId) => {
        const menu = document.getElementById(menuId || 'context-menu');
        if (menu) menu.classList.add('hidden');
    }
};
document.addEventListener('click', () => window.contextMenu.hide());

// ---------------------------------------------------------------------------
// Offline QR-code generator (self-contained, no CDN)
// ---------------------------------------------------------------------------
window.generateQrCode = (text) => {
    try {
        const canvas   = document.createElement('canvas');
        const cellSize = 8;
        const margin   = 4;
        const modules  = _qrGetModules(text);
        const n        = modules.length;
        const size     = (n + margin * 2) * cellSize;
        canvas.width   = canvas.height = size;
        const ctx      = canvas.getContext('2d');
        ctx.fillStyle  = '#FFFFFF'; ctx.fillRect(0, 0, size, size);
        ctx.fillStyle  = '#000000';
        for (let r = 0; r < n; r++)
            for (let c = 0; c < n; c++)
                if (modules[r][c])
                    ctx.fillRect((c + margin) * cellSize, (r + margin) * cellSize, cellSize, cellSize);
        return canvas.toDataURL('image/png');
    } catch (e) {
        console.error('QR error:', e);
        return null;
    }
};

function _qrGetModules(text) {
    const data = [...text].map(c => c.charCodeAt(0));
    let version = 1;
    const caps  = [17, 32, 53, 78, 106];
    for (let v = 0; v < caps.length; v++) { if (data.length <= caps[v]) { version = v + 1; break; } }
    const sz     = version * 4 + 17;
    const matrix = Array.from({length: sz}, () => new Array(sz).fill(null));
    const finder = (r, c) => {
        const p = [[1,1,1,1,1,1,1],[1,0,0,0,0,0,1],[1,0,1,1,1,0,1],[1,0,1,1,1,0,1],[1,0,1,1,1,0,1],[1,0,0,0,0,0,1],[1,1,1,1,1,1,1]];
        for (let dr = 0; dr < 7; dr++) for (let dc = 0; dc < 7; dc++)
            if (r+dr < sz && c+dc < sz) matrix[r+dr][c+dc] = p[dr][dc] === 1;
        for (let i = -1; i <= 7; i++) {
            if (r+i >= 0 && r+i < sz && c+7 < sz && matrix[r+i][c+7] === null) matrix[r+i][c+7] = false;
            if (r+7 < sz && c+i >= 0 && c+i < sz && matrix[r+7][c+i] === null) matrix[r+7][c+i] = false;
        }
    };
    finder(0,0); finder(0,sz-7); finder(sz-7,0);
    for (let i = 8; i < sz-8; i++) {
        if (matrix[6][i] === null) matrix[6][i] = i % 2 === 0;
        if (matrix[i][6] === null) matrix[i][6] = i % 2 === 0;
    }
    matrix[sz-8][8] = true;
    const bits = [];
    bits.push(0,1,0,0);
    for (let i = 7; i >= 0; i--) bits.push((data.length >> i) & 1);
    for (const b of data) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
    while (bits.length % 8) bits.push(0);
    const total = caps[version-1] * 8;
    const pads  = [0xEC, 0x11]; let pi = 0;
    while (bits.length < total) { const pb = pads[pi++ % 2]; for (let i = 7; i >= 0; i--) bits.push((pb >> i) & 1); }
    let bi = 0, up = true;
    for (let col = sz-1; col >= 1; col -= 2) {
        if (col === 6) col = 5;
        for (let ro = 0; ro < sz; ro++) {
            const row = up ? sz-1-ro : ro;
            for (let dc = 0; dc < 2; dc++) {
                const c = col - dc;
                if (matrix[row][c] === null) matrix[row][c] = bi < bits.length ? bits[bi++] === 1 : false;
            }
        }
        up = !up;
    }
    for (let r = 0; r < sz; r++) for (let c = 0; c < sz; c++) {
        const inFinder = (r < 9 && c < 9) || (r < 9 && c >= sz-8) || (r >= sz-8 && c < 9);
        if (!inFinder && r !== 6 && c !== 6 && matrix[r][c] !== null)
            if ((r + c) % 2 === 0) matrix[r][c] = !matrix[r][c];
    }
    const fmt = 0b000000000101100 ^ 0b101010000010010;
    const fb  = []; for (let i = 14; i >= 0; i--) fb.push((fmt >> i) & 1 ? true : false);
    const seq = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    for (let i = 0; i < seq.length && i < fb.length; i++) matrix[seq[i][0]][seq[i][1]] = fb[i];
    for (let i = 0; i < 7; i++) matrix[sz-1-i][8] = fb[i];
    matrix[sz-8][8] = true;
    for (let i = 7; i < 15; i++) matrix[8][sz-15+i] = fb[i];
    return matrix;
}
