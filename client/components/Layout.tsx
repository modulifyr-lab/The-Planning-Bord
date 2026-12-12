import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Download, ExternalLink, HelpCircle, Menu, RefreshCw, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatFileSize, getDesktopUpdater } from '../lib/desktop';

interface SearchResults {
  products: { id: number; name: string; sku: string }[];
  clients: { id: number; companyName: string; contactName: string }[];
  employees: { id: number; fullName: string; position: string }[];
  projects: { id: number; name: string; status: string }[];
  tasks: { id: number; title: string; status: string }[];
}

export const Layout: React.FC = () => {
  const {
    companyName,
    businessType,
    licenseTier,
    licenseLimits,
    user,
    logout,
    toasts,
    dismissToast,
    appVersion,
    updateStatus,
    checkingUpdates,
    checkForUpdates,
    showToast,
  } = useApp();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [installingDesktop, setInstallingDesktop] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const desktopUpdater = getDesktopUpdater();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const q = searchTerm.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`);
        setSearchResults(res);
        setSearchOpen(true);
      } catch {
        // ignore
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const role = user?.role || 'CEO';
  const isCeoOrManager = role === 'CEO' || role === 'Manager';
  const isProduct = businessType === 'product-only' || businessType === 'both';
  const isService = businessType === 'service-only' || businessType === 'both';

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `app-nav-item ${isActive ? 'app-nav-item-active' : ''}`;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const hasResults =
    searchResults &&
    (searchResults.products.length > 0 ||
      searchResults.clients.length > 0 ||
      searchResults.employees.length > 0 ||
      searchResults.projects.length > 0 ||
      searchResults.tasks.length > 0);

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <aside
        className={`app-sidebar ${sidebarOpen ? 'fixed inset-y-0 left-0 z-40 block' : 'hidden md:block'}`}
      >
        <nav className="w-full flex-shrink-0 flex flex-col justify-between min-h-full">
          <div className="mt-5">
            <div className="flex items-center justify-between px-5 mb-8">
              <span className="text-white text-2xl font-semibold truncate">{companyName}</span>
              <button
                type="button"
                className="md:hidden text-white/70 hover:text-white"
                onClick={() => setSidebarOpen(false)}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="app-nav" onClick={() => setSidebarOpen(false)}>
              {licenseLimits.hasDashboard && (
                <NavLink to="/" end className={navClass}>
                  <span className="mr-1">📊</span> Dashboard
                </NavLink>
              )}

              {isCeoOrManager && (
                <NavLink to="/clients" className={navClass}>
                  <span className="mr-1">👥</span> Clients
                </NavLink>
              )}

              {isProduct && (
                <>
                  <NavLink to="/inventory" className={navClass}>
                    <span className="mr-1">📦</span> Inventory
                  </NavLink>
                  {isCeoOrManager && (
                    <NavLink to="/suppliers" className={navClass}>
                      <span className="mr-1">🏭</span> Suppliers
                    </NavLink>
                  )}
                  <NavLink to="/purchase-orders" className={navClass}>
                    <span className="mr-1">🛒</span> Purchase Orders
                  </NavLink>
                  <NavLink to="/sales-orders" className={navClass}>
                    <span className="mr-1">📋</span> Sales Orders
                  </NavLink>
                </>
              )}

              {isService && (
                <>
                  {isCeoOrManager && (
                    <>
                      <NavLink to="/services" className={navClass}>
                        <span className="mr-1">🔧</span> Services
                      </NavLink>
                      <NavLink to="/contracts" className={navClass}>
                        <span className="mr-1">📜</span> Contracts
                      </NavLink>
                      <NavLink to="/quotes" className={navClass}>
                        <span className="mr-1">💬</span> Quotes
                      </NavLink>
                    </>
                  )}
                  <NavLink to="/time-tracking" className={navClass}>
                    <span className="mr-1">⏱️</span> Time Tracking
                  </NavLink>
                  {licenseLimits.hasEmployees && isCeoOrManager && (
                    <NavLink to="/resource-planning" className={navClass}>
                      <span className="mr-1">🗓️</span> Resource Planning
                    </NavLink>
                  )}
                </>
              )}

              {licenseLimits.hasTools && (
                <NavLink to="/tools" className={navClass}>
                  <span className="mr-1">🛠️</span> Tools
                </NavLink>
              )}

              {licenseLimits.hasEmployees && isCeoOrManager && (
                <NavLink to="/employees" className={navClass}>
                  <span className="mr-1">👥</span> Employees
                </NavLink>
              )}

              {licenseLimits.hasFinance && (
                <>
                  <NavLink to="/finance" end className={navClass}>
                    <span className="mr-1">💰</span> Finance
                  </NavLink>
                  <NavLink to="/finance/general-ledger" className={({ isActive }) => `app-nav-item ml-4 ${isActive ? 'app-nav-item-active' : ''}`}>
                    <span className="mr-1">📒</span> General Ledger
                  </NavLink>
                </>
              )}

              <NavLink to="/tasks" className={navClass}>
                <span className="mr-1">✅</span> Tasks
              </NavLink>
              <NavLink to="/projects" className={navClass}>
                <span className="mr-1">🚀</span> Projects
              </NavLink>

              {licenseLimits.hasEmployees && (
                <>
                  <NavLink to="/attendance" className={navClass}>
                    <span className="mr-1">🕒</span> Attendance
                  </NavLink>
                  {isCeoOrManager && (
                    <NavLink to="/reports" className={navClass}>
                      <span className="mr-1">📈</span> Reports
                    </NavLink>
                  )}
                  <NavLink to="/integrations" className={navClass}>
                    <span className="mr-1">🔗</span> Integrations
                  </NavLink>
                  {isCeoOrManager && (
                    <>
                      <div className="app-nav-title mt-4">Automation</div>
                      <NavLink to="/workflows" className={navClass}>
                        <span className="mr-1">⚡</span> Workflows
                      </NavLink>
                      <NavLink to="/approvals" className={navClass}>
                        <span className="mr-1">✓</span> Approvals
                      </NavLink>
                      <NavLink to="/scheduled-tasks" className={navClass}>
                        <span className="mr-1">⏰</span> Scheduled Tasks
                      </NavLink>
                    </>
                  )}
                  <NavLink to="/complaints" className={navClass}>
                    <span className="mr-1">📢</span> Complaints
                  </NavLink>
                </>
              )}

              {licenseTier !== 'single' && (
                <>
                  <NavLink to="/activity-feed" className={navClass}>
                    <span className="mr-1">📋</span> Activity Feed
                  </NavLink>
                  <NavLink to="/messages" className={navClass}>
                    <span className="mr-1">✉️</span> Messages
                  </NavLink>
                </>
              )}

              <NavLink to="/calendar" className={navClass}>
                <span className="mr-1">📅</span> Schedule Calendar
              </NavLink>

              {licenseLimits.hasCrm && (
                <NavLink to="/crm-pipeline" className={navClass}>
                  <span className="mr-1">🎯</span> CRM Pipeline
                </NavLink>
              )}

              {licenseLimits.hasAssets && (
                <NavLink to="/assets" className={navClass}>
                  <span className="mr-1">🏛️</span> Asset Management
                </NavLink>
              )}

              {licenseLimits.hasSlaTracking && (
                <NavLink to="/sla-tracking" className={navClass}>
                  <span className="mr-1">⏱️</span> SLA Tracking
                </NavLink>
              )}

              <NavLink to="/notifications" className={navClass}>
                <span className="mr-1">🔔</span> Notifications
              </NavLink>
              <NavLink to="/help" className={navClass}>
                <span className="mr-1">❓</span> Help
              </NavLink>
              <NavLink to="/feedback" className={navClass}>
                <span className="mr-1">💬</span> Feedback
              </NavLink>
            </div>
          </div>

          <div className="px-3 pb-5 pt-4">
            <NavLink to="/settings" className={navClass}>
              <span className="mr-1">⚙️</span> Settings
            </NavLink>
          </div>
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <header className="app-header">
          <div className="app-header-inner">
            <div className="flex items-center min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                className="mr-4 app-button-ghost md:hidden"
                aria-label="Toggle Menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <h1 className="app-title">{companyName}</h1>
            </div>

            <div className="flex items-center space-x-3">
              {/* Global Search */}
              <div className="relative hidden sm:block w-64">
                <Search className="w-4 h-4 text-app-foreground-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchRef}
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onFocus={() => searchResults && setSearchOpen(true)}
                  placeholder="Search (Ctrl+K)..."
                  className="app-input app-input-search py-2 text-sm"
                />
                {searchOpen && searchTerm.trim() && (
                  <div className="app-dropdown right-0">
                    {!hasResults ? (
                      <div className="p-4 text-sm text-app-foreground-muted text-center">No matches found</div>
                    ) : (
                      <>
                        {searchResults!.products.length > 0 && (
                          <div>
                            <div className="app-dropdown-header">Products</div>
                            {searchResults!.products.map((p) => (
                              <button
                                key={`p-${p.id}`}
                                type="button"
                                className="app-dropdown-item"
                                onClick={() => {
                                  setSearchOpen(false);
                                  navigate('/inventory');
                                }}
                              >
                                <div className="text-sm font-medium">{p.name}</div>
                                <div className="text-xs text-app-foreground-muted">{p.sku}</div>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults!.clients.length > 0 && (
                          <div>
                            <div className="app-dropdown-header">Clients</div>
                            {searchResults!.clients.map((c) => (
                              <button
                                key={`c-${c.id}`}
                                type="button"
                                className="app-dropdown-item"
                                onClick={() => {
                                  setSearchOpen(false);
                                  navigate('/clients');
                                }}
                              >
                                <div className="text-sm font-medium">{c.companyName}</div>
                                <div className="text-xs text-app-foreground-muted">{c.contactName}</div>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults!.employees.length > 0 && (
                          <div>
                            <div className="app-dropdown-header">Employees</div>
                            {searchResults!.employees.map((emp) => (
                              <button
                                key={`e-${emp.id}`}
                                type="button"
                                className="app-dropdown-item"
                                onClick={() => {
                                  setSearchOpen(false);
                                  navigate('/employees');
                                }}
                              >
                                <div className="text-sm font-medium">{emp.fullName}</div>
                                <div className="text-xs text-app-foreground-muted">{emp.position}</div>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults!.projects.length > 0 && (
                          <div>
                            <div className="app-dropdown-header">Projects</div>
                            {searchResults!.projects.map((pr) => (
                              <button
                                key={`pr-${pr.id}`}
                                type="button"
                                className="app-dropdown-item"
                                onClick={() => {
                                  setSearchOpen(false);
                                  navigate('/projects');
                                }}
                              >
                                <div className="text-sm font-medium">{pr.name}</div>
                                <div className="text-xs text-app-foreground-muted">{pr.status}</div>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setUpdatesOpen(true)}
                className={
                  updateStatus?.updateAvailable && updateStatus.latestRelease
                    ? 'app-button-primary text-xs px-3 py-1.5 inline-flex items-center gap-1.5'
                    : 'app-button-ghost text-xs px-2.5 py-1.5 inline-flex items-center gap-1.5 font-mono tabular-nums'
                }
                title="Software Updates"
              >
                <Download className="h-4 w-4" />
                <span>
                  {updateStatus?.updateAvailable && updateStatus.latestRelease
                    ? `Update v${updateStatus.latestRelease.version}`
                    : `v${appVersion}`}
                </span>
              </button>

              <button type="button" onClick={() => setHelpOpen(true)} className="app-button-ghost" title="Help">
                <HelpCircle className="h-5 w-5" />
              </button>

              <span className="app-badge hidden md:inline-flex capitalize" title="Active subscription tier">
                {licenseTier || 'Enterprise'}
              </span>

              <button type="button" onClick={handleLogout} className="app-button-danger text-sm">
                Logout
              </button>
            </div>
          </div>
        </header>

        <main className="app-main">
          <div className="app-content">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Toast Container */}
      <div className="fixed bottom-5 right-5 z-50 space-y-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => dismissToast(t.id)}
            className={`app-card px-4 py-3 text-sm font-medium cursor-pointer border-l-4 ${
              t.type === 'error'
                ? 'border-l-red-500 text-red-600 dark:text-red-300'
                : t.type === 'success'
                  ? 'border-l-green-500 text-green-700 dark:text-green-300'
                  : t.type === 'warning'
                    ? 'border-l-amber-500 text-amber-700 dark:text-amber-300'
                    : 'border-l-indigo-500 text-app-foreground'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>

      {/* Quick Help Modal */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="app-card max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="app-section-title">The Planning Bord — Quick Guide</h3>
              <button type="button" onClick={() => setHelpOpen(false)} className="app-button-ghost p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 text-sm text-app-foreground-muted">
              <p><strong>Ctrl/Cmd + K:</strong> Focus global search across products, clients, employees, and projects.</p>
              <p><strong>Business Mode:</strong> Switch between Product-Only, Service-Only, or Both in Settings &rarr; Maintenance or Setup.</p>
              <p><strong>Appearance:</strong> Choose Light/Dark/System and 6 glassmorphic palettes in Settings &rarr; General.</p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setHelpOpen(false); navigate('/help'); }} className="app-button-secondary text-sm">
                Full Documentation
              </button>
              <button type="button" onClick={() => setHelpOpen(false)} className="app-button-primary text-sm">
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Application Updates Modal */}
      {updatesOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="app-card max-w-xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <Download className="w-5 h-5 text-app-primary" />
                <div>
                  <h3 className="app-section-title">Application Updates</h3>
                  <p className="text-xs text-app-foreground-muted font-mono tabular-nums">
                    Installed version v{appVersion}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setUpdatesOpen(false)} className="app-button-ghost p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-2xl border border-app-border bg-app-surface-muted/40 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {updateStatus?.updateAvailable ? (
                    <span className="app-badge bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                      Update Available
                    </span>
                  ) : updateStatus?.status === 'error' ? (
                    <span className="app-badge bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> Check Unavailable
                    </span>
                  ) : (
                    <span className="app-badge bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {updateStatus?.status === 'no-releases' ? 'No Releases Yet' : 'Up to Date'}
                    </span>
                  )}
                  {updateStatus?.checkedAt && (
                    <span className="text-xs text-app-foreground-muted tabular-nums">
                      Checked {new Date(updateStatus.checkedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={checkingUpdates}
                  onClick={() => checkForUpdates(true)}
                  className="app-button-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  {checkingUpdates ? 'Checking...' : 'Check Now'}
                </button>
              </div>
              <p className="text-sm text-app-foreground">
                {updateStatus?.message || 'Click Check Now to fetch the latest release from GitHub.'}
              </p>
            </div>

            {updateStatus?.latestRelease && (
              <div className="p-4 rounded-2xl border border-app-border space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">
                      {updateStatus.latestRelease.name || `Release v${updateStatus.latestRelease.version}`}
                    </div>
                    <div className="text-xs text-app-foreground-muted">
                      Tag <span className="font-mono">{updateStatus.latestRelease.tagName}</span>
                      {updateStatus.latestRelease.publishedAt
                        ? ` · Published ${new Date(updateStatus.latestRelease.publishedAt).toLocaleDateString()}`
                        : ''}
                    </div>
                  </div>
                  {updateStatus.latestRelease.prerelease && (
                    <span className="app-badge">Pre-release</span>
                  )}
                </div>

                {updateStatus.latestRelease.notes && (
                  <pre className="text-xs text-app-foreground-muted whitespace-pre-wrap font-sans bg-app-surface-muted/30 p-3 rounded-xl max-h-40 overflow-y-auto border border-app-border/60">
                    {updateStatus.latestRelease.notes}
                  </pre>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {desktopUpdater?.isDesktop && desktopUpdater.downloadAndInstall && updateStatus.updateAvailable && (
                    <button
                      type="button"
                      disabled={installingDesktop}
                      onClick={async () => {
                        setInstallingDesktop(true);
                        try {
                          const res = await desktopUpdater.downloadAndInstall?.();
                          showToast(res?.message || 'Downloading and installing update...', 'info');
                        } catch (err: any) {
                          showToast(err?.message || 'Desktop auto-install failed', 'error');
                        } finally {
                          setInstallingDesktop(false);
                        }
                      }}
                      className="app-button-primary text-xs inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {installingDesktop ? 'Installing...' : 'Install & Restart Desktop App'}
                    </button>
                  )}

                  {updateStatus.latestRelease.exeAsset && (
                    <a
                      href={updateStatus.latestRelease.exeAsset.downloadUrl}
                      download={updateStatus.latestRelease.exeAsset.name}
                      className="app-button-primary text-xs inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Installer (.exe
                      {formatFileSize(updateStatus.latestRelease.exeAsset.size)
                        ? ` · ${formatFileSize(updateStatus.latestRelease.exeAsset.size)}`
                        : ''})
                    </a>
                  )}

                  {updateStatus.latestRelease.portableAsset && (
                    <a
                      href={updateStatus.latestRelease.portableAsset.downloadUrl}
                      download={updateStatus.latestRelease.portableAsset.name}
                      className="app-button-secondary text-xs inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Portable .exe
                    </a>
                  )}

                  <a
                    href={updateStatus.latestRelease.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="app-button-ghost text-xs inline-flex items-center gap-1"
                  >
                    Release Notes <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}

            <div className="flex justify-between items-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setUpdatesOpen(false);
                  navigate('/settings?tab=updates');
                }}
                className="app-button-secondary text-sm"
              >
                Update Settings &amp; History
              </button>
              <button type="button" onClick={() => setUpdatesOpen(false)} className="app-button-ghost text-sm">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
