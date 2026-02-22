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
            // Persist for next load (if not system)
            if (theme !== 'system') {
                localStorage.setItem('theme_preference', theme);
            } else {
                localStorage.removeItem('theme_preference');
            }
        },
        getPreference: () => {
            return localStorage.getItem('theme_preference') || 'light';
        },
        init: (dotNetHelper) => {
            const pref = window.appInterop.theme.getPreference();
            window.appInterop.theme.apply(pref);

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
    const machineId = localStorage.getItem('tpb_machine_id');
    
    // Clear all storage
    localStorage.clear();
    sessionStorage.clear();
    
    // Restore device settings
    if (theme) localStorage.setItem('theme_preference', theme);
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

// Reset App State
window.resetApp = () => {
    try {
        localStorage.clear();
        sessionStorage.clear();
        console.log('App state cleared');
    } catch (e) {
        console.error('Failed to clear app state', e);
    }
};
