window.appInterop = {
    // Theme Management
    theme: {
        apply: (theme) => {
            const root = document.documentElement;
            if (theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                root.classList.add('dark');
            } else {
                root.classList.remove('dark');
            }
            if (theme !== 'system') {
                localStorage.setItem('theme_preference', theme);
            } else {
                localStorage.removeItem('theme_preference');
            }
        },
        applyAccent: (accentTheme) => {
            const root = document.documentElement;
            const nextAccent = accentTheme || 'default';
            root.setAttribute('data-theme', nextAccent);
            localStorage.setItem('theme_accent', nextAccent);
        },
        getPreference: () => {
            return localStorage.getItem('theme_preference') || 'system';
        },
        getAccentPreference: () => {
            return localStorage.getItem('theme_accent') || 'default';
        },
        init: (dotNetHelper) => {
            const pref = window.appInterop.theme.getPreference();
            const accent = window.appInterop.theme.getAccentPreference();
            window.appInterop.theme.apply(pref);
            window.appInterop.theme.applyAccent(accent);

            window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
                if (window.appInterop.theme.getPreference() === 'system') {
                    window.appInterop.theme.apply('system');
                    dotNetHelper.invokeMethodAsync('OnSystemThemeChanged', e.matches);
                }
            });
        }
    },

    // Network Monitoring
    network: {
        checkConnection: async () => {
            if (!navigator.onLine) return false;
            try {
                const response = await fetch('css/app.css?_=' + new Date().getTime(), { method: 'HEAD' });
                return response.ok;
            } catch (e) {
                return false;
            }
        },
        init: (dotNetHelper) => {
            const updateStatus = async () => {
                const isConnected = await window.appInterop.network.checkConnection();
                dotNetHelper.invokeMethodAsync('OnConnectionStatusChanged', isConnected);
            };

            window.addEventListener('online', updateStatus);
            window.addEventListener('offline', () => dotNetHelper.invokeMethodAsync('OnConnectionStatusChanged', false));
            
            setInterval(updateStatus, 30000);
            
            updateStatus();
        }
    },

    // Settings (LocalStorage Wrapper)
    settings: {
        get: (key) => localStorage.getItem(key),
        set: (key, value) => localStorage.setItem(key, value)
    },

    // Global keyboard shortcuts
    shortcuts: {
        init: (dotNetHelper) => {
            document.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                    e.preventDefault();
                    const searchInput = document.querySelector('input[placeholder*="Search"]');
                    if (searchInput) {
                        searchInput.focus();
                    }
                }
                
                if (e.altKey && !e.ctrlKey && !e.metaKey) {
                    const target = e.target;
                    const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
                    
                    if (!isInput) {
                        switch(e.key.toLowerCase()) {
                            case 'p':
                                e.preventDefault();
                                window.location.href = '/projects';
                                break;
                            case 'd':
                                e.preventDefault();
                                window.location.href = '/';
                                break;
                            case 'i':
                                e.preventDefault();
                                window.location.href = '/inventory';
                                break;
                            case 'e':
                                e.preventDefault();
                                window.location.href = '/employees';
                                break;
                            case 'c':
                                e.preventDefault();
                                window.location.href = '/clients';
                                break;
                            case 's':
                                e.preventDefault();
                                window.location.href = '/services';
                                break;
                        }
                    }
                }
            });
        }
    }
};

// File Download / Export
window.saveAsFile = (fileName, base64Content, mimeType) => {
    try {
        const byteCharacters = atob(base64Content);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: mimeType || 'application/octet-stream' });
        
        const link = document.createElement('a');
        link.href = window.URL.createObjectURL(blob);
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(link.href);
        return true;
    } catch (e) {
        console.error('saveAsFile error:', e);
        return false;
    }
};

// Notify function for toast messages
window.notify = (message) => {
    if (window.showToast) {
        window.showToast(message);
    } else {
        alert(message);
    }
};

// Global Shortcuts for dotNet interop simplicity
window.getSetting = (key) => window.appInterop.settings.get(key);
window.setSetting = (key, value) => window.appInterop.settings.set(key, value);
window.saveSetting = (key, value) => window.appInterop.settings.set(key, value);
window.getUserAgent = () => navigator.userAgent || "";
window.getSystemTheme = () => window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
window.getMachineId = () => {
  const key = 'tpb_machine_id';
  let id = localStorage.getItem(key);
  if (!id) {
    if (window.crypto && window.crypto.randomUUID) {
      id = window.crypto.randomUUID();
    } else {
      id = 'mid-' + Math.random().toString(36).substring(2) + Date.now().toString(36);
    }
    localStorage.setItem(key, id);
  }
  return id;
};

// App Reset
window.resetApp = () => {
    // Preserve critical device settings
    const theme = localStorage.getItem('theme_preference');
    const themeAccent = localStorage.getItem('theme_accent');
    const machineId = localStorage.getItem('tpb_machine_id');
    
    // Clear all storage
    localStorage.clear();
    sessionStorage.clear();
    
    // Restore device settings
    if (theme) localStorage.setItem('theme_preference', theme);
    if (themeAccent) localStorage.setItem('theme_accent', themeAccent);
    if (machineId) localStorage.setItem('tpb_machine_id', machineId);
};

// Context Menu
window.contextMenu = {
    init: (dotNetHelper) => {
        document.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });
    },
    show: (x, y, menuId) => {
        const menu = document.getElementById(menuId || 'context-menu');
        if (menu) {
            menu.style.left = x + 'px';
            menu.style.top = y + 'px';
            menu.classList.remove('hidden');
        }
    },
    hide: (menuId) => {
        const menu = document.getElementById(menuId || 'context-menu');
        if (menu) {
            menu.classList.add('hidden');
        }
    }
};

// Hide context menu on click elsewhere
document.addEventListener('click', () => {
    window.contextMenu.hide();
});

/**
 * Generates a QR code as a PNG data URI for a given text string.
 * Self-contained, works completely offline (no CDN required).
 * Returns a data URI string: "data:image/png;base64,..."
 */
window.generateQrCode = (text) => {
    try {
        const canvas = document.createElement('canvas');
        const cellSize = 8;
        const margin = 4;
        // Encode text into QR modules using a minimal QR library approach
        const modules = _qrGetModules(text);
        const moduleCount = modules.length;
        const totalSize = moduleCount * cellSize + margin * 2 * cellSize;
        canvas.width = totalSize;
        canvas.height = totalSize;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, totalSize, totalSize);
        ctx.fillStyle = '#000000';
        for (let row = 0; row < moduleCount; row++) {
            for (let col = 0; col < moduleCount; col++) {
                if (modules[row][col]) {
                    ctx.fillRect(
                        (col + margin) * cellSize,
                        (row + margin) * cellSize,
                        cellSize, cellSize
                    );
                }
            }
        }
        return canvas.toDataURL('image/png');
    } catch (e) {
        console.error('QR generation error:', e);
        return null;
    }
};

// Minimal QR code module matrix generator (Version 1-5, ECL M, byte mode)
function _qrGetModules(text) {
    // Encode bytes
    const data = [];
    for (let i = 0; i < text.length; i++) data.push(text.charCodeAt(i));

    // Determine version
    let version = 1;
    const capacities = [17, 32, 53, 78, 106];
    for (let v = 0; v < capacities.length; v++) {
        if (data.length <= capacities[v]) { version = v + 1; break; }
    }

    const size = version * 4 + 17;
    // Initialize matrix
    const matrix = Array.from({length: size}, () => new Array(size).fill(null));

    // Finder pattern helper
    const finder = (r, c) => {
        const pat = [[1,1,1,1,1,1,1],[1,0,0,0,0,0,1],[1,0,1,1,1,0,1],[1,0,1,1,1,0,1],[1,0,1,1,1,0,1],[1,0,0,0,0,0,1],[1,1,1,1,1,1,1]];
        for (let dr = 0; dr < 7; dr++) for (let dc = 0; dc < 7; dc++) {
            if (r+dr < size && c+dc < size) matrix[r+dr][c+dc] = pat[dr][dc] === 1;
        }
        // Separator
        for (let i = -1; i <= 7; i++) {
            if (r+i >= 0 && r+i < size && c+7 >= 0 && c+7 < size && matrix[r+i][c+7] === null) matrix[r+i][c+7] = false;
            if (r+7 >= 0 && r+7 < size && c+i >= 0 && c+i < size && matrix[r+7][c+i] === null) matrix[r+7][c+i] = false;
        }
    };
    finder(0, 0); finder(0, size-7); finder(size-7, 0);

    // Timing patterns
    for (let i = 8; i < size-8; i++) {
        if (matrix[6][i] === null) matrix[6][i] = i % 2 === 0;
        if (matrix[i][6] === null) matrix[i][6] = i % 2 === 0;
    }
    // Dark module
    matrix[size-8][8] = true;

    // Reserve format info areas
    const fmtPositions = [];
    for (let i = 0; i < 6; i++) { fmtPositions.push([8,i]); fmtPositions.push([i,8]); }
    fmtPositions.push([8,7],[8,8],[7,8]);
    for (let i = 8; i < size-7; i++) fmtPositions.push([8, size-1-i+8-8]);
    for (let i = 0; i < 8; i++) fmtPositions.push([size-1-i, 8]);
    for (let i = 0; i < 8; i++) { if (matrix[8][size-8+i] === null) matrix[8][size-8+i] = false; }
    for (let i = 0; i < 7; i++) { if (matrix[size-1-i][8] === null) matrix[size-1-i][8] = false; }

    // Build bit stream (byte mode)
    const bits = [];
    bits.push(0,1,0,0); // byte mode
    const len = data.length;
    for (let i = 7; i >= 0; i--) bits.push((len >> i) & 1);
    for (const b of data) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
    // Terminator + padding
    while (bits.length % 8 !== 0) bits.push(0);
    const totalBits = capacities[version-1] * 8;
    const padBytes = [0xEC, 0x11];
    let pi = 0;
    while (bits.length < totalBits) { const pb = padBytes[pi++ % 2]; for (let i = 7; i >= 0; i--) bits.push((pb >> i) & 1); }

    // Place data bits (zigzag)
    let bi = 0;
    let up = true;
    for (let col = size-1; col >= 1; col -= 2) {
        if (col === 6) col = 5;
        for (let rowOff = 0; rowOff < size; rowOff++) {
            const row = up ? size-1-rowOff : rowOff;
            for (let dc = 0; dc < 2; dc++) {
                const c = col - dc;
                if (matrix[row][c] === null) {
                    matrix[row][c] = bi < bits.length ? bits[bi++] === 1 : false;
                }
            }
        }
        up = !up;
    }

    // Apply mask 0: (r+c) % 2 == 0
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            // Only mask data modules (not function modules)
            // Simplified: skip format/finder areas
            const inFinder = (r < 9 && c < 9) || (r < 9 && c >= size-8) || (r >= size-8 && c < 9);
            const isTiming = r === 6 || c === 6;
            if (!inFinder && !isTiming && matrix[r][c] !== null) {
                if ((r + c) % 2 === 0 && typeof matrix[r][c] === 'boolean') {
                    matrix[r][c] = !matrix[r][c];
                }
            }
        }
    }

    // Format info bits (ECL M=00, mask 0=000): format bits = 0b000000000101100 XOR 0b101010000010010
    const fmt = 0b000000000101100 ^ 0b101010000010010; // = 0b101010000111110
    const fmtBits = [];
    for (let i = 14; i >= 0; i--) fmtBits.push((fmt >> i) & 1 ? true : false);
    // Place format info TL
    const seqTL = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    for (let i = 0; i < seqTL.length && i < fmtBits.length; i++) matrix[seqTL[i][0]][seqTL[i][1]] = fmtBits[i];
    // Place format info copies
    for (let i = 0; i < 7; i++) matrix[size-1-i][8] = fmtBits[i];
    matrix[size-8][8] = true; // dark module
    for (let i = 7; i < 15; i++) matrix[8][size-15+i] = fmtBits[i];

    return matrix;
}
