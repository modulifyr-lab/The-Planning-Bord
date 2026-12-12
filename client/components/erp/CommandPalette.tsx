import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Barcode,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardList,
  Clock,
  Command,
  DollarSign,
  Download,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Package,
  PanelLeft,
  Plus,
  Search,
  Settings,
  ShoppingCart,
  Target,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';

interface SearchResults {
  products: { id: number; name: string; sku: string }[];
  clients: { id: number; companyName: string; contactName: string }[];
  employees: { id: number; fullName: string; position: string }[];
  projects: { id: number; name: string; status: string }[];
  tasks: { id: number; title: string; status: string }[];
}

export interface CommandItem {
  id: string;
  group: 'Navigation' | 'Quick Action' | 'Record';
  label: string;
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onToggleSidebar: () => void;
  onOpenUpdates: () => void;
  onOpenQuickScan?: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onToggleSidebar,
  onOpenUpdates,
  onOpenQuickScan,
}) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [records, setRecords] = useState<SearchResults | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setRecords(null);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const clean = query.replace(/^>\s*/, '').trim();
    if (!clean) {
      setRecords(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api<SearchResults>(`/api/search?q=${encodeURIComponent(clean)}`);
        setRecords(res);
      } catch {
        // ignore search errors
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [query, open]);

  const staticCommands: CommandItem[] = useMemo(
    () => [
      { id: 'act-scan', group: 'Quick Action', label: 'Quick Stock Adjust / Barcode Scan', hint: 'Inventory', icon: <Barcode className="w-4 h-4 text-app-primary" />, onSelect: () => { if (onOpenQuickScan) onOpenQuickScan(); else window.dispatchEvent(new CustomEvent('tpb:open-quick-scan')); } },
      { id: 'act-po', group: 'Quick Action', label: 'Create Purchase Order', hint: 'Supply Chain', icon: <Plus className="w-4 h-4 text-app-primary" />, onSelect: () => navigate('/purchase-orders?new=1') },
      { id: 'act-so', group: 'Quick Action', label: 'Create Sales Order', hint: 'CRM & Sales', icon: <Plus className="w-4 h-4 text-app-primary" />, onSelect: () => navigate('/sales-orders?new=1') },
      { id: 'act-quote', group: 'Quick Action', label: 'Create Client Quote', hint: 'CRM & Sales', icon: <Plus className="w-4 h-4 text-app-primary" />, onSelect: () => navigate('/quotes?new=1') },
      { id: 'act-client', group: 'Quick Action', label: 'Add New Client', hint: 'CRM & Sales', icon: <Plus className="w-4 h-4 text-app-primary" />, onSelect: () => navigate('/clients?new=1') },
      { id: 'act-project', group: 'Quick Action', label: 'Create Project', hint: 'Operations', icon: <Plus className="w-4 h-4 text-app-primary" />, onSelect: () => navigate('/projects?new=1') },
      { id: 'act-sidebar', group: 'Quick Action', label: 'Toggle Sidebar Rail', hint: 'Shortcut: [', icon: <PanelLeft className="w-4 h-4" />, onSelect: () => onToggleSidebar() },
      { id: 'act-updates', group: 'Quick Action', label: 'Check Software Updates', hint: 'System', icon: <Download className="w-4 h-4" />, onSelect: () => onOpenUpdates() },
      { id: 'nav-dash', group: 'Navigation', label: 'Dashboard', hint: 'Overview', icon: <LayoutDashboard className="w-4 h-4" />, onSelect: () => navigate('/') },
      { id: 'nav-cal', group: 'Navigation', label: 'Schedule Calendar', hint: 'Overview', icon: <Calendar className="w-4 h-4" />, onSelect: () => navigate('/calendar') },
      { id: 'nav-clients', group: 'Navigation', label: 'Clients', hint: 'CRM & Sales', icon: <Users className="w-4 h-4" />, onSelect: () => navigate('/clients') },
      { id: 'nav-crm', group: 'Navigation', label: 'CRM Pipeline', hint: 'CRM & Sales', icon: <Target className="w-4 h-4" />, onSelect: () => navigate('/crm-pipeline') },
      { id: 'nav-quotes', group: 'Navigation', label: 'Quotes', hint: 'CRM & Sales', icon: <FileText className="w-4 h-4" />, onSelect: () => navigate('/quotes') },
      { id: 'nav-so', group: 'Navigation', label: 'Sales Orders', hint: 'CRM & Sales', icon: <ClipboardList className="w-4 h-4" />, onSelect: () => navigate('/sales-orders') },
      { id: 'nav-inv', group: 'Navigation', label: 'Inventory & BOM', hint: 'Supply Chain', icon: <Package className="w-4 h-4" />, onSelect: () => navigate('/inventory') },
      { id: 'nav-sup', group: 'Navigation', label: 'Suppliers', hint: 'Supply Chain', icon: <Truck className="w-4 h-4" />, onSelect: () => navigate('/suppliers') },
      { id: 'nav-po', group: 'Navigation', label: 'Purchase Orders', hint: 'Supply Chain', icon: <ShoppingCart className="w-4 h-4" />, onSelect: () => navigate('/purchase-orders') },
      { id: 'nav-tools', group: 'Navigation', label: 'Tools & Assets', hint: 'Supply Chain', icon: <Wrench className="w-4 h-4" />, onSelect: () => navigate('/tools') },
      { id: 'nav-proj', group: 'Navigation', label: 'Projects & Gantt', hint: 'Operations', icon: <FolderKanban className="w-4 h-4" />, onSelect: () => navigate('/projects') },
      { id: 'nav-tasks', group: 'Navigation', label: 'Tasks', hint: 'Operations', icon: <CheckSquare className="w-4 h-4" />, onSelect: () => navigate('/tasks') },
      { id: 'nav-time', group: 'Navigation', label: 'Time Tracking', hint: 'Operations', icon: <Clock className="w-4 h-4" />, onSelect: () => navigate('/time-tracking') },
      { id: 'nav-emp', group: 'Navigation', label: 'Employees', hint: 'HR', icon: <Building2 className="w-4 h-4" />, onSelect: () => navigate('/employees') },
      { id: 'nav-fin', group: 'Navigation', label: 'Finance', hint: 'Finance & System', icon: <DollarSign className="w-4 h-4" />, onSelect: () => navigate('/finance') },
      { id: 'nav-gl', group: 'Navigation', label: 'General Ledger', hint: 'Finance & System', icon: <FileText className="w-4 h-4" />, onSelect: () => navigate('/finance/general-ledger') },
      { id: 'nav-rep', group: 'Navigation', label: 'Reports', hint: 'Finance & System', icon: <FileText className="w-4 h-4" />, onSelect: () => navigate('/reports') },
      { id: 'nav-set', group: 'Navigation', label: 'Settings & Updates', hint: 'System', icon: <Settings className="w-4 h-4" />, onSelect: () => navigate('/settings') },
    ],
    [navigate, onToggleSidebar, onOpenUpdates, onOpenQuickScan]
  );

  const items = useMemo(() => {
    const actionMode = query.trim().startsWith('>');
    const clean = query.replace(/^>\s*/, '').trim().toLowerCase();

    const filteredStatic = staticCommands.filter((item) => {
      if (actionMode && item.group !== 'Quick Action') return false;
      if (!clean) return true;
      return (
        item.label.toLowerCase().includes(clean) ||
        (item.hint || '').toLowerCase().includes(clean)
      );
    });

    const recordItems: CommandItem[] = [];
    if (!actionMode && records) {
      records.products.slice(0, 4).forEach((p) =>
        recordItems.push({
          id: `rec-p-${p.id}`,
          group: 'Record',
          label: p.name,
          hint: `SKU ${p.sku} · Inventory`,
          icon: <Package className="w-4 h-4 text-[#60A5FA]" />,
          onSelect: () => navigate('/inventory'),
        })
      );
      records.clients.slice(0, 4).forEach((c) =>
        recordItems.push({
          id: `rec-c-${c.id}`,
          group: 'Record',
          label: c.companyName,
          hint: `${c.contactName} · Client`,
          icon: <Users className="w-4 h-4 text-[#34D399]" />,
          onSelect: () => navigate('/clients'),
        })
      );
      records.projects.slice(0, 4).forEach((pr) =>
        recordItems.push({
          id: `rec-pr-${pr.id}`,
          group: 'Record',
          label: pr.name,
          hint: `${pr.status} · Project`,
          icon: <FolderKanban className="w-4 h-4 text-[#FBBF24]" />,
          onSelect: () => navigate('/projects'),
        })
      );
      records.employees.slice(0, 3).forEach((e) =>
        recordItems.push({
          id: `rec-e-${e.id}`,
          group: 'Record',
          label: e.fullName,
          hint: `${e.position} · Employee`,
          icon: <Building2 className="w-4 h-4 text-[#9CA3AF]" />,
          onSelect: () => navigate('/employees'),
        })
      );
    }

    return [...recordItems, ...filteredStatic].slice(0, 14);
  }, [query, staticCommands, records, navigate]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [items.length, query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      items[selectedIndex].onSelect();
      onClose();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        className="glass-tier-2 w-full max-w-xl rounded-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-3.5 py-2.5">
          <Search className="w-4 h-4 text-[#9CA3AF] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search modules, SKUs, clients, or type > for actions..."
            className="w-full !border-0 !bg-transparent !p-0 !shadow-none text-[13px] text-[#F3F4F6] placeholder:text-[#6B7280] focus:!ring-0"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#6B7280] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-1.5 space-y-0.5">
          {items.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#6B7280]">
              No matching records or commands for "{query}"
            </div>
          ) : (
            items.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors ${
                    active
                      ? 'bg-[#222834] text-[#F3F4F6]'
                      : 'text-[#9CA3AF] hover:bg-white/[0.04] hover:text-[#F3F4F6]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    <span className="text-[13px] font-medium truncate text-[#F3F4F6]">
                      {item.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.hint && (
                      <span className="text-[11px] font-mono text-[#6B7280]">{item.hint}</span>
                    )}
                    {active && <ArrowRight className="w-3.5 h-3.5 text-[#3B82F6]" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.08] bg-[#0F1218]/90 px-3.5 py-2 text-[11px] text-[#6B7280]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/[0.12] bg-[#141820] px-1.5 py-0.5 font-mono text-[10px]">↑↓</kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/[0.12] bg-[#141820] px-1.5 py-0.5 font-mono text-[10px]">↵</kbd>
              Open
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/[0.12] bg-[#141820] px-1.5 py-0.5 font-mono text-[10px]">&gt;</kbd>
              Actions
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono">
            <Command className="w-3 h-3" />K
          </span>
        </div>
      </div>
    </div>
  );
};
