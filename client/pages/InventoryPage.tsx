import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutGrid, List, Plus, Search, ShoppingCart, Edit, Download, FileText, Trash2 } from 'lucide-react';
import { api, downloadCsv, downloadPdf, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import type { Employee, Product, Tool } from '../../server/types';

interface VelocityItem {
  productId: number;
  productName: string;
  sku: string;
  currentQuantity: number;
  totalSoldLast30Days: number;
  avgDailySales: number;
  estimatedDaysStock: number;
  recommendedReorderQty: number;
}

export const InventoryPage: React.FC = () => {
  const { showToast, companyName } = useApp();
  const [activeTab, setActiveTab] = useState<'products' | 'tools' | 'velocity'>('products');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchTerm, setSearchTerm] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [tools, setTools] = useState<Tool[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [velocity, setVelocity] = useState<VelocityItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<Product>>({});
  const [sellModalProduct, setSellModalProduct] = useState<Product | null>(null);
  const [sellQty, setSellQty] = useState(1);
  const [sellNotes, setSellNotes] = useState('');

  const [toolModalOpen, setToolModalOpen] = useState(false);
  const [newTool, setNewTool] = useState<Partial<Tool>>({ status: 'available', condition: 'Excellent' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prods, tls, emps, vel] = await Promise.all([
        api<Product[]>('/api/products'),
        api<Tool[]>('/api/tools'),
        api<Employee[]>('/api/employees'),
        api<VelocityItem[]>('/api/velocity'),
      ]);
      setProducts(prods);
      setTools(tls);
      setEmployees(emps);
      setVelocity(vel);
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [products, searchTerm]);

  const openAddProduct = () => {
    setEditingProduct({
      name: '',
      sku: `PROD-${String(products.length + 1).padStart(4, '0')}`,
      category: 'Electronics',
      itemType: 'goods',
      currentQuantity: 25,
      minimumQuantity: 10,
      reorderQuantity: 25,
      unitPrice: 150,
      costPrice: 80,
      supplierName: 'Himalaya Tech Supply',
    });
    setProductModalOpen(true);
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingProduct.id) {
        await api(`/api/products/${editingProduct.id}`, { method: 'PUT', body: JSON.stringify(editingProduct) });
        showToast('Product updated', 'success');
      } else {
        await api('/api/products', { method: 'POST', body: JSON.stringify(editingProduct) });
        showToast('Product added', 'success');
      }
      setProductModalOpen(false);
      await loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteProduct = async (id: number) => {
    try {
      await api(`/api/products/${id}`, { method: 'DELETE' });
      showToast('Product deleted', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleSell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellModalProduct) return;
    try {
      await api(`/api/products/${sellModalProduct.id}/sell`, {
        method: 'POST',
        body: JSON.stringify({ quantity: sellQty, notes: sellNotes }),
      });
      showToast(`Sold ${sellQty} x ${sellModalProduct.name}`, 'success');
      setSellModalProduct(null);
      setSellQty(1);
      setSellNotes('');
      await loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const saveTool = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/tools', { method: 'POST', body: JSON.stringify(newTool) });
      showToast('Tool added', 'success');
      setToolModalOpen(false);
      setNewTool({ status: 'available', condition: 'Excellent' });
      await loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const assignTool = async (tool: Tool, empId: string) => {
    const assignedToEmployeeId = empId ? Number(empId) : null;
    try {
      await api(`/api/tools/${tool.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          assignedToEmployeeId,
          status: assignedToEmployeeId ? 'assigned' : 'available',
        }),
      });
      showToast('Tool assignment updated', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const filteredTools = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return tools;
    return tools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.typeName.toLowerCase().includes(q) ||
        t.status.toLowerCase().includes(q)
    );
  }, [tools, searchTerm]);

  const filteredVelocity = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return velocity;
    return velocity.filter((v) => v.productName.toLowerCase().includes(q) || v.sku.toLowerCase().includes(q));
  }, [velocity, searchTerm]);

  const exportCsv = () => {
    if (activeTab === 'tools') {
      downloadCsv(
        'inventory_tools.csv',
        ['Tool', 'Type', 'Condition', 'Status', 'Assigned To'],
        filteredTools.map((t) => [
          t.name,
          t.typeName,
          t.condition,
          t.status,
          employees.find((e) => e.id === t.assignedToEmployeeId)?.fullName || 'Unassigned',
        ])
      );
      showToast('Tools exported to CSV', 'success');
      return;
    }

    if (activeTab === 'velocity') {
      downloadCsv(
        'inventory_velocity_report.csv',
        ['SKU', 'Product', 'Current Stock', 'Sold (30d)', 'Avg Daily Sales', 'Est. Days Stock', 'Recommended Reorder'],
        filteredVelocity.map((v) => [
          v.sku,
          v.productName,
          v.currentQuantity,
          v.totalSoldLast30Days,
          v.avgDailySales,
          v.estimatedDaysStock,
          v.recommendedReorderQty,
        ])
      );
      showToast('Velocity report exported to CSV', 'success');
      return;
    }

    downloadCsv(
      'inventory_products.csv',
      ['SKU', 'Name', 'Category', 'Quantity', 'Minimum', 'UnitPrice', 'CostPrice', 'StockValue'],
      filteredProducts.map((p) => [
        p.sku,
        p.name,
        p.category,
        p.currentQuantity,
        p.minimumQuantity,
        p.unitPrice,
        p.costPrice,
        Number((p.currentQuantity * p.unitPrice).toFixed(2)),
      ])
    );
    showToast('Inventory exported to CSV', 'success');
  };

  const exportPdf = () => {
    if (activeTab === 'tools') {
      const assignedCount = filteredTools.filter((t) => t.status === 'assigned').length;
      const availableCount = filteredTools.filter((t) => t.status === 'available').length;
      downloadPdf({
        filename: 'inventory_tools_report.pdf',
        companyName,
        title: 'Tools & Equipment Inventory Report',
        subtitle: searchTerm ? `Filtered by "${searchTerm}"` : 'All tracked tools',
        summaryItems: [
          { label: 'Total Tools', value: String(filteredTools.length) },
          { label: 'Assigned', value: String(assignedCount) },
          { label: 'Available', value: String(availableCount) },
          { label: 'Maintenance', value: String(filteredTools.filter((t) => t.status === 'maintenance').length) },
        ],
        headers: ['Tool', 'Type', 'Condition', 'Status', 'Assigned To'],
        rows: filteredTools.map((t) => [
          t.name,
          t.typeName,
          t.condition,
          t.status,
          employees.find((e) => e.id === t.assignedToEmployeeId)?.fullName || 'Unassigned',
        ]),
      });
      showToast('Tools report exported to PDF', 'success');
      return;
    }

    if (activeTab === 'velocity') {
      const reorderCount = filteredVelocity.filter((v) => v.recommendedReorderQty > 0).length;
      const soldTotal = filteredVelocity.reduce((sum, v) => sum + v.totalSoldLast30Days, 0);
      downloadPdf({
        filename: 'inventory_velocity_report.pdf',
        companyName,
        title: 'Inventory Sales Velocity & Reorder Report',
        subtitle: searchTerm ? `Filtered by "${searchTerm}"` : '30-day stock velocity analysis',
        orientation: 'landscape',
        summaryItems: [
          { label: 'Tracked SKUs', value: String(filteredVelocity.length) },
          { label: '30d Units Sold', value: String(soldTotal) },
          { label: 'Reorder Needed', value: String(reorderCount) },
          {
            label: 'Critical (<21d)',
            value: String(filteredVelocity.filter((v) => v.estimatedDaysStock < 21).length),
          },
        ],
        headers: ['SKU', 'Product', 'Current Stock', 'Sold (30d)', 'Avg Daily', 'Est. Days Stock', 'Reorder Rec.'],
        rows: filteredVelocity.map((v) => [
          v.sku,
          v.productName,
          v.currentQuantity,
          v.totalSoldLast30Days,
          v.avgDailySales,
          `${v.estimatedDaysStock} d`,
          v.recommendedReorderQty > 0 ? `+${v.recommendedReorderQty}` : 'Healthy',
        ]),
      });
      showToast('Velocity report exported to PDF', 'success');
      return;
    }

    const totalUnits = filteredProducts.reduce((sum, p) => sum + p.currentQuantity, 0);
    const totalValuation = filteredProducts.reduce((sum, p) => sum + p.currentQuantity * p.unitPrice, 0);
    const lowStockCount = filteredProducts.filter((p) => p.currentQuantity <= p.minimumQuantity).length;

    downloadPdf({
      filename: 'inventory_stock_report.pdf',
      companyName,
      title: 'Inventory Stock & Valuation Report',
      subtitle: searchTerm ? `Filtered by "${searchTerm}"` : 'All active SKUs',
      orientation: 'landscape',
      summaryItems: [
        { label: 'Total SKUs', value: String(filteredProducts.length) },
        { label: 'Total Units', value: totalUnits.toLocaleString() },
        { label: 'Inventory Value', value: formatCurrency(totalValuation) },
        { label: 'Low Stock SKUs', value: String(lowStockCount) },
      ],
      headers: ['SKU', 'Name', 'Category', 'Stock', 'Min', 'Unit Price', 'Stock Value', 'Status'],
      rows: filteredProducts.map((p) => [
        p.sku,
        p.name,
        p.category,
        p.currentQuantity,
        p.minimumQuantity,
        formatCurrency(p.unitPrice),
        formatCurrency(p.currentQuantity * p.unitPrice),
        p.currentQuantity <= 0 ? 'Out of Stock' : p.currentQuantity <= p.minimumQuantity ? 'Low Stock' : 'In Stock',
      ]),
    });
    showToast('Inventory report exported to PDF', 'success');
  };

  return (
    <div className="flex flex-col h-full">
      <div className="app-page-header">
        <div>
          <h3 className="app-page-title">Inventory Management</h3>
          <p className="app-page-subtitle">Track products, tools, and sales velocity.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-app-foreground-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search products..."
              className="app-input app-input-search"
            />
          </div>

          {activeTab === 'products' && (
            <div className="flex bg-app-surface-muted p-1 rounded-xl border border-app-border">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`px-3 py-1.5 rounded-lg text-sm ${viewMode === 'grid' ? 'bg-app-surface shadow text-app-primary' : 'text-app-foreground-muted'}`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-3 py-1.5 rounded-lg text-sm ${viewMode === 'list' ? 'bg-app-surface shadow text-app-primary' : 'text-app-foreground-muted'}`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          )}

          <button type="button" onClick={exportCsv} className="app-button-secondary text-sm">
            <Download className="w-4 h-4" /> Export CSV
          </button>

          <button type="button" onClick={exportPdf} className="app-button-secondary text-sm">
            <FileText className="w-4 h-4" /> Export PDF
          </button>

          <button
            type="button"
            onClick={() => (activeTab === 'tools' ? setToolModalOpen(true) : openAddProduct())}
            className="app-button-primary text-sm"
          >
            <Plus className="w-4 h-4" /> Add {activeTab === 'tools' ? 'Tool' : 'Product'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 border-b border-app-border">
        <nav className="-mb-px flex space-x-8">
          {(['products', 'tools', 'velocity'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`py-3 px-1 border-b-2 font-medium text-sm capitalize ${
                activeTab === tab
                  ? 'border-app-primary text-app-primary'
                  : 'border-transparent text-app-foreground-muted hover:text-app-foreground'
              }`}
            >
              {tab === 'velocity' ? 'Velocity Report' : tab}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'products' && (
        <>
          {loading ? (
            <div className="app-card p-10 text-center text-app-foreground-muted">Loading inventory...</div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {filteredProducts.map((p) => {
                const pct = Math.min(100, Math.round((p.currentQuantity * 100) / Math.max(1, p.minimumQuantity * 2)));
                const barColor =
                  p.currentQuantity <= 0 ? 'bg-red-500' : p.currentQuantity <= p.minimumQuantity ? 'bg-amber-500' : 'bg-emerald-500';
                return (
                  <div key={p.id} className="app-card flex flex-col group overflow-hidden">
                    <div className="p-4 border-b border-app-border bg-app-surface-muted/40 flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-app-foreground truncate">{p.name}</h4>
                        <p className="text-xs text-app-foreground-muted font-mono">{p.sku}</p>
                      </div>
                      {p.currentQuantity <= 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 uppercase">Out</span>
                      ) : p.currentQuantity <= p.minimumQuantity ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 uppercase">Low</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase">OK</span>
                      )}
                    </div>
                    <div className="p-4 flex-1 space-y-4">
                      <div className="flex justify-between items-end">
                        <div>
                          <p className="text-xs text-app-foreground-muted uppercase">Price</p>
                          <p className="text-lg font-bold text-app-foreground">{formatCurrency(p.unitPrice)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-app-foreground-muted uppercase">Category</p>
                          <p className="text-sm font-medium text-app-foreground-muted">{p.category}</p>
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-app-foreground-muted uppercase">Stock Level</span>
                          <span className={`font-bold ${p.currentQuantity <= p.minimumQuantity ? 'text-red-500' : ''}`}>
                            {p.currentQuantity} / Min {p.minimumQuantity}
                          </span>
                        </div>
                        <div className="w-full bg-app-surface-muted rounded-full h-1.5">
                          <div className={`${barColor} h-1.5 rounded-full`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="p-3 border-t border-app-border grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSellModalProduct(p);
                          setSellQty(1);
                        }}
                        className="app-button-primary py-1.5 text-xs"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" /> Sell
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProduct(p);
                          setProductModalOpen(true);
                        }}
                        className="app-button-secondary py-1.5 text-xs"
                      >
                        <Edit className="w-3.5 h-3.5" /> Edit
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="app-card overflow-x-auto">
              <table className="app-table">
                <thead className="app-table-head">
                  <tr>
                    <th>SKU</th>
                    <th>Name</th>
                    <th>Category</th>
                    <th>Stock</th>
                    <th>Unit Price</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="app-table-row">
                      <td className="font-mono text-xs">{p.sku}</td>
                      <td className="font-medium">{p.name}</td>
                      <td>{p.category}</td>
                      <td>{p.currentQuantity}</td>
                      <td>{formatCurrency(p.unitPrice)}</td>
                      <td>
                        <span className="app-badge">
                          {p.currentQuantity <= p.minimumQuantity ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      <td className="text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => setSellModalProduct(p)}
                          className="text-app-primary text-xs font-medium hover:underline"
                        >
                          Sell
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProduct(p);
                            setProductModalOpen(true);
                          }}
                          className="text-app-foreground-muted text-xs font-medium hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p.id)}
                          className="text-red-500 text-xs font-medium hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {activeTab === 'tools' && (
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head">
              <tr>
                <th>Tool</th>
                <th>Type</th>
                <th>Condition</th>
                <th>Status</th>
                <th>Assigned To</th>
              </tr>
            </thead>
            <tbody>
              {filteredTools.map((tool) => (
                <tr key={tool.id} className="app-table-row">
                  <td className="font-medium">{tool.name}</td>
                  <td>{tool.typeName}</td>
                  <td>{tool.condition}</td>
                  <td>
                    <span className="app-badge capitalize">{tool.status}</span>
                  </td>
                  <td>
                    <select
                      value={tool.assignedToEmployeeId ?? ''}
                      onChange={(e) => assignTool(tool, e.target.value)}
                      className="max-w-xs py-1.5 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName} ({emp.department})
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'velocity' && (
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head">
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Current Stock</th>
                <th>Sold (30d)</th>
                <th>Avg Daily</th>
                <th>Est. Days Stock</th>
                <th>Reorder Rec.</th>
              </tr>
            </thead>
            <tbody>
              {filteredVelocity.map((v) => (
                <tr key={v.productId} className="app-table-row">
                  <td className="font-medium">{v.productName}</td>
                  <td className="font-mono text-xs">{v.sku}</td>
                  <td>{v.currentQuantity}</td>
                  <td>{v.totalSoldLast30Days}</td>
                  <td>{v.avgDailySales}</td>
                  <td className={v.estimatedDaysStock < 21 ? 'text-red-500 font-semibold' : ''}>{v.estimatedDaysStock} d</td>
                  <td>
                    {v.recommendedReorderQty > 0 ? (
                      <span className="app-badge">Order +{v.recommendedReorderQty}</span>
                    ) : (
                      <span className="text-xs text-app-foreground-muted">Healthy</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add/Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveProduct} className="app-card max-w-lg w-full p-6 space-y-4">
            <h3 className="app-section-title">{editingProduct.id ? 'Edit Product' : 'Add Product'}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block mb-1">Name</label>
                <input required value={editingProduct.name || ''} onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">SKU</label>
                <input required value={editingProduct.sku || ''} onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Category</label>
                <input value={editingProduct.category || ''} onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Unit Price ($)</label>
                <input type="number" step="0.01" value={editingProduct.unitPrice ?? 0} onChange={(e) => setEditingProduct({ ...editingProduct, unitPrice: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block mb-1">Cost Price ($)</label>
                <input type="number" step="0.01" value={editingProduct.costPrice ?? 0} onChange={(e) => setEditingProduct({ ...editingProduct, costPrice: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block mb-1">Current Quantity</label>
                <input type="number" value={editingProduct.currentQuantity ?? 0} onChange={(e) => setEditingProduct({ ...editingProduct, currentQuantity: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block mb-1">Minimum Quantity</label>
                <input type="number" value={editingProduct.minimumQuantity ?? 0} onChange={(e) => setEditingProduct({ ...editingProduct, minimumQuantity: Number(e.target.value) })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setProductModalOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save Product</button>
            </div>
          </form>
        </div>
      )}

      {/* Sell Modal */}
      {sellModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSell} className="app-card max-w-md w-full p-6 space-y-4">
            <h3 className="app-section-title">Sell {sellModalProduct.name}</h3>
            <p className="text-xs text-app-foreground-muted">
              Available: {sellModalProduct.currentQuantity} | Unit Price: {formatCurrency(sellModalProduct.unitPrice)}
            </p>
            <div>
              <label className="block mb-1">Quantity</label>
              <input type="number" min={1} max={sellModalProduct.currentQuantity} value={sellQty} onChange={(e) => setSellQty(Number(e.target.value))} />
            </div>
            <div>
              <label className="block mb-1">Notes</label>
              <input value={sellNotes} onChange={(e) => setSellNotes(e.target.value)} placeholder="Customer or order reference" />
            </div>
            <div className="text-sm font-semibold">Total: {formatCurrency(sellQty * sellModalProduct.unitPrice)}</div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSellModalProduct(null)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Complete Sale</button>
            </div>
          </form>
        </div>
      )}

      {/* Add Tool Modal */}
      {toolModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveTool} className="app-card max-w-md w-full p-6 space-y-4">
            <h3 className="app-section-title">Add Tool</h3>
            <div>
              <label className="block mb-1">Tool Name</label>
              <input required value={newTool.name || ''} onChange={(e) => setNewTool({ ...newTool, name: e.target.value })} />
            </div>
            <div>
              <label className="block mb-1">Type</label>
              <input required value={newTool.typeName || ''} onChange={(e) => setNewTool({ ...newTool, typeName: e.target.value })} />
            </div>
            <div>
              <label className="block mb-1">Condition</label>
              <input value={newTool.condition || ''} onChange={(e) => setNewTool({ ...newTool, condition: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setToolModalOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save Tool</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
