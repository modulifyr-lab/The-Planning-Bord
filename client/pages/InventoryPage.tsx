import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Barcode,
  Download,
  Edit,
  FileText,
  GitBranch,
  Layers,
  LayoutGrid,
  List,
  Package,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import { api, downloadCsv, downloadPdf, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Badge, Button, Tabs } from '../components/ui/Primitives';
import { ConfirmDialog, PermissionGate } from '../components/ui/StateComponents';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { ErpTreeTable, type ErpTreeColumn, type ErpTreeNode } from '../components/erp/ErpTreeTable';
import { ErpDrawer } from '../components/erp/ErpDrawer';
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

const ITEM_TYPE_LABEL: Record<Product['itemType'], string> = {
  goods: 'Finished Good',
  ingredients: 'BOM Material',
  assets: 'Capital Asset',
};

export const InventoryPage: React.FC = () => {
  const { showToast, companyName } = useApp();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'products' | 'tools' | 'velocity'>('products');
  const [viewMode, setViewMode] = useState<'list' | 'grid' | 'bom'>('list');
  const [products, setProducts] = useState<Product[]>([]);
  const [tools, setTools] = useState<Tool[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [velocity, setVelocity] = useState<VelocityItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [pendingDeleteProduct, setPendingDeleteProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);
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
    const onInvUpdated = () => loadData();
    window.addEventListener('tpb:inventory-updated', onInvUpdated);
    return () => window.removeEventListener('tpb:inventory-updated', onInvUpdated);
  }, [loadData]);

  const inventoryMetrics = useMemo(() => {
    const totalSkus = products.length;
    const bomMaterials = products.filter((p) => p.itemType === 'ingredients').length;
    const totalUnits = products.reduce((sum, p) => sum + p.currentQuantity, 0);
    const lowStock = products.filter((p) => p.currentQuantity > 0 && p.currentQuantity <= p.minimumQuantity).length;
    const outOfStock = products.filter((p) => p.currentQuantity <= 0).length;
    const retailValue = products.reduce((sum, p) => sum + p.currentQuantity * p.unitPrice, 0);
    const costValue = products.reduce((sum, p) => sum + p.currentQuantity * p.costPrice, 0);
    const marginPct = retailValue > 0 ? ((retailValue - costValue) / retailValue) * 100 : 0;

    const assignedTools = tools.filter((t) => t.status === 'assigned').length;
    const availableTools = tools.filter((t) => t.status === 'available').length;
    const maintenanceTools = tools.filter((t) => t.status === 'maintenance').length;

    const sold30d = velocity.reduce((sum, v) => sum + v.totalSoldLast30Days, 0);
    const reorderNeeded = velocity.filter((v) => v.recommendedReorderQty > 0).length;
    const criticalRunway = velocity.filter((v) => v.estimatedDaysStock < 21).length;

    return {
      totalSkus,
      bomMaterials,
      totalUnits,
      lowStock,
      outOfStock,
      retailValue,
      costValue,
      marginPct,
      assignedTools,
      availableTools,
      maintenanceTools,
      sold30d,
      reorderNeeded,
      criticalRunway,
    };
  }, [products, tools, velocity]);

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

  const confirmDeleteProduct = async () => {
    if (!pendingDeleteProduct) return;
    const deletedSnapshot = { ...pendingDeleteProduct };
    setDeletingProduct(true);
    try {
      await api(`/api/products/${deletedSnapshot.id}`, { method: 'DELETE' });
      if (selectedProduct?.id === deletedSnapshot.id) setSelectedProduct(null);
      setPendingDeleteProduct(null);
      await loadData();
      showToast(`Deleted "${deletedSnapshot.name}"`, 'info', {
        actionLabel: 'Undo',
        onAction: async () => {
          await api('/api/products/restore', {
            method: 'POST',
            body: JSON.stringify(deletedSnapshot),
          });
          showToast(`Restored "${deletedSnapshot.name}"`, 'success');
          await loadData();
        },
      });
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setDeletingProduct(false);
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

  const exportCsv = () => {
    if (activeTab === 'tools') {
      downloadCsv(
        'inventory_tools.csv',
        ['Tool', 'Type', 'Condition', 'Status', 'Assigned To', 'Purchase Date'],
        tools.map((t) => [
          t.name,
          t.typeName,
          t.condition,
          t.status,
          employees.find((e) => e.id === t.assignedToEmployeeId)?.fullName || 'Unassigned',
          t.purchaseDate,
        ])
      );
      showToast('Tools exported to CSV', 'success');
      return;
    }

    if (activeTab === 'velocity') {
      downloadCsv(
        'inventory_velocity_report.csv',
        ['SKU', 'Product', 'Current Stock', 'Sold (30d)', 'Avg Daily Sales', 'Est. Days Stock', 'Recommended Reorder'],
        velocity.map((v) => [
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
      ['SKU', 'Name', 'BOM Type', 'Category', 'Quantity', 'Minimum', 'UnitPrice', 'CostPrice', 'StockValue'],
      products.map((p) => [
        p.sku,
        p.name,
        ITEM_TYPE_LABEL[p.itemType] || p.itemType,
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
      downloadPdf({
        filename: 'inventory_tools_report.pdf',
        companyName,
        title: 'Tools & Equipment Inventory Report',
        subtitle: 'All tracked tools',
        summaryItems: [
          { label: 'Total Tools', value: String(tools.length) },
          { label: 'Assigned', value: String(inventoryMetrics.assignedTools) },
          { label: 'Available', value: String(inventoryMetrics.availableTools) },
          { label: 'Maintenance', value: String(inventoryMetrics.maintenanceTools) },
        ],
        headers: ['Tool', 'Type', 'Condition', 'Status', 'Assigned To', 'Purchased'],
        rows: tools.map((t) => [
          t.name,
          t.typeName,
          t.condition,
          t.status,
          employees.find((e) => e.id === t.assignedToEmployeeId)?.fullName || 'Unassigned',
          t.purchaseDate,
        ]),
      });
      showToast('Tools report exported to PDF', 'success');
      return;
    }

    if (activeTab === 'velocity') {
      downloadPdf({
        filename: 'inventory_velocity_report.pdf',
        companyName,
        title: 'Inventory Sales Velocity & Reorder Report',
        subtitle: '30-day stock velocity analysis',
        orientation: 'landscape',
        summaryItems: [
          { label: 'Tracked SKUs', value: String(velocity.length) },
          { label: '30d Units Sold', value: String(inventoryMetrics.sold30d) },
          { label: 'Reorder Needed', value: String(inventoryMetrics.reorderNeeded) },
          { label: 'Critical (<21d)', value: String(inventoryMetrics.criticalRunway) },
        ],
        headers: ['SKU', 'Product', 'Current Stock', 'Sold (30d)', 'Avg Daily', 'Est. Days Stock', 'Reorder Rec.'],
        rows: velocity.map((v) => [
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

    downloadPdf({
      filename: 'inventory_stock_report.pdf',
      companyName,
      title: 'Inventory Stock & Valuation Report',
      subtitle: 'All active SKUs and BOM components',
      orientation: 'landscape',
      summaryItems: [
        { label: 'Total SKUs', value: String(inventoryMetrics.totalSkus) },
        { label: 'Total Units', value: inventoryMetrics.totalUnits.toLocaleString() },
        { label: 'Inventory Value', value: formatCurrency(inventoryMetrics.retailValue) },
        { label: 'Low Stock SKUs', value: String(inventoryMetrics.lowStock + inventoryMetrics.outOfStock) },
      ],
      headers: ['SKU', 'Name', 'BOM Type', 'Category', 'Stock', 'Min', 'Unit Price', 'Stock Value', 'Status'],
      rows: products.map((p) => [
        p.sku,
        p.name,
        ITEM_TYPE_LABEL[p.itemType] || p.itemType,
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

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))).map((c) => ({ id: c, label: c, value: c })),
    [products]
  );

  const productColumns: ErpColumn<Product>[] = [
    {
      key: 'sku',
      label: 'SKU',
      sortValue: (p) => p.sku,
      render: (p) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{p.sku}</span>,
    },
    {
      key: 'name',
      label: 'Product / Component',
      sortValue: (p) => p.name,
      render: (p) => <span className="font-medium text-[#F3F4F6]">{p.name}</span>,
    },
    {
      key: 'itemType',
      label: 'BOM Class',
      sortValue: (p) => p.itemType,
      render: (p) => (
        <Badge tone={p.itemType === 'ingredients' ? 'info' : 'neutral'}>
          {ITEM_TYPE_LABEL[p.itemType] || p.itemType}
        </Badge>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      sortValue: (p) => p.category,
      render: (p) => <Badge tone="neutral">{p.category}</Badge>,
    },
    {
      key: 'stock',
      label: 'On Hand',
      align: 'right',
      sortValue: (p) => p.currentQuantity,
      render: (p) => (
        <span className="font-mono font-medium text-[#F3F4F6] tabular-nums">
          {p.currentQuantity.toLocaleString()}
        </span>
      ),
    },
    {
      key: 'min',
      label: 'Min',
      align: 'right',
      defaultHidden: true,
      sortValue: (p) => p.minimumQuantity,
      render: (p) => (
        <span className="font-mono text-[#9CA3AF] tabular-nums">
          {p.minimumQuantity.toLocaleString()}
        </span>
      ),
    },
    {
      key: 'cost',
      label: 'Unit Cost',
      align: 'right',
      defaultHidden: true,
      sortValue: (p) => p.costPrice,
      render: (p) => <span className="font-mono text-[#9CA3AF] tabular-nums">{formatCurrency(p.costPrice)}</span>,
    },
    {
      key: 'price',
      label: 'Unit Price',
      align: 'right',
      sortValue: (p) => p.unitPrice,
      render: (p) => <span className="font-mono text-[#F3F4F6] tabular-nums">{formatCurrency(p.unitPrice)}</span>,
    },
    {
      key: 'valuation',
      label: 'Stock Value',
      align: 'right',
      sortValue: (p) => p.currentQuantity * p.unitPrice,
      render: (p) => (
        <span className="font-mono font-semibold text-[#F3F4F6] tabular-nums">
          {formatCurrency(p.currentQuantity * p.unitPrice)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortValue: (p) => (p.currentQuantity <= 0 ? 0 : p.currentQuantity <= p.minimumQuantity ? 1 : 2),
      render: (p) => {
        const label = p.currentQuantity <= 0 ? 'Out of Stock' : p.currentQuantity <= p.minimumQuantity ? 'Low Stock' : 'In Stock';
        return <Badge status={label}>{label}</Badge>;
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setSellModalProduct(p);
              setSellQty(1);
            }}
          >
            Sell
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setEditingProduct(p);
              setProductModalOpen(true);
            }}
          >
            Edit
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setPendingDeleteProduct(p)}
            className="text-[#F87171] hover:text-[#FCA5A5]"
            aria-label={`Delete ${p.name}`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const toolColumns: ErpColumn<Tool>[] = [
    { key: 'name', label: 'Tool', sortValue: (t) => t.name, render: (t) => <span className="font-medium text-[#F3F4F6]">{t.name}</span> },
    { key: 'type', label: 'Type', sortValue: (t) => t.typeName, render: (t) => <span className="text-[#9CA3AF]">{t.typeName}</span> },
    { key: 'condition', label: 'Condition', sortValue: (t) => t.condition, render: (t) => <span className="text-[#9CA3AF]">{t.condition}</span> },
    {
      key: 'purchaseDate',
      label: 'Purchased',
      sortValue: (t) => t.purchaseDate,
      render: (t) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{t.purchaseDate}</span>,
    },
    { key: 'status', label: 'Status', sortValue: (t) => t.status, render: (t) => <Badge status={t.status}>{t.status}</Badge> },
    {
      key: 'assigned',
      label: 'Assigned To',
      render: (tool) => (
        <select
          value={tool.assignedToEmployeeId ?? ''}
          onChange={(e) => assignTool(tool, e.target.value)}
          className="h-7 max-w-[220px] py-0.5 text-xs"
        >
          <option value="">Unassigned</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.fullName} ({emp.department})
            </option>
          ))}
        </select>
      ),
    },
  ];

  const velocityColumns: ErpColumn<VelocityItem>[] = [
    {
      key: 'sku',
      label: 'SKU',
      sortValue: (v) => v.sku,
      render: (v) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{v.sku}</span>,
    },
    {
      key: 'name',
      label: 'Product',
      sortValue: (v) => v.productName,
      render: (v) => <span className="font-medium text-[#F3F4F6]">{v.productName}</span>,
    },
    {
      key: 'stock',
      label: 'Stock',
      align: 'right',
      sortValue: (v) => v.currentQuantity,
      render: (v) => <span className="font-mono text-[#F3F4F6] tabular-nums">{v.currentQuantity.toLocaleString()}</span>,
    },
    {
      key: 'sold',
      label: 'Sold (30d)',
      align: 'right',
      sortValue: (v) => v.totalSoldLast30Days,
      render: (v) => <span className="font-mono text-[#F3F4F6] tabular-nums">{v.totalSoldLast30Days.toLocaleString()}</span>,
    },
    {
      key: 'avg',
      label: 'Avg / Day',
      align: 'right',
      sortValue: (v) => v.avgDailySales,
      render: (v) => <span className="font-mono text-[#9CA3AF] tabular-nums">{v.avgDailySales.toFixed(1)}</span>,
    },
    {
      key: 'days',
      label: 'Est. Runway',
      align: 'right',
      sortValue: (v) => v.estimatedDaysStock,
      render: (v) => (
        <span className="font-mono font-medium text-[#F3F4F6] tabular-nums">
          {v.estimatedDaysStock} d
        </span>
      ),
    },
    {
      key: 'rec',
      label: 'Recommendation',
      sortValue: (v) => v.recommendedReorderQty,
      render: (v) =>
        v.recommendedReorderQty > 0 ? (
          <Badge tone={v.estimatedDaysStock < 21 ? 'danger' : 'warning'}>
            Order +{v.recommendedReorderQty}
          </Badge>
        ) : (
          <Badge tone="success">Healthy</Badge>
        ),
    },
    {
      key: 'poAction',
      label: 'Replenish',
      align: 'right',
      render: (v) =>
        v.recommendedReorderQty > 0 ? (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => navigate(`/purchase-orders?new=1&productId=${v.productId}`)}
          >
            Create PO
          </Button>
        ) : (
          <span className="text-xs text-[#6B7280]">—</span>
        ),
    },
  ];

  interface BomTreeRow {
    product: Product;
    rolledUpCost: number;
    componentCount: number;
  }

  const bomTreeNodes = useMemo<ErpTreeNode<BomTreeRow>[]>(() => {
    const ids = new Set(products.map((p) => p.id));
    const buildNode = (prod: Product, seen = new Set<number>()): ErpTreeNode<BomTreeRow> => {
      const nextSeen = new Set(seen);
      nextSeen.add(prod.id);
      const childProducts = products.filter(
        (c) => c.bomParentId === prod.id && !nextSeen.has(c.id)
      );
      const children = childProducts.map((c) => buildNode(c, nextSeen));
      const childCostSum = children.reduce(
        (sum, c) => sum + c.data.rolledUpCost * (c.data.product.bomQuantity || 1),
        0
      );
      return {
        id: prod.id,
        data: {
          product: prod,
          rolledUpCost: children.length > 0 ? childCostSum : prod.costPrice,
          componentCount: children.length,
        },
        children: children.length > 0 ? children : undefined,
      };
    };
    const roots = products.filter((p) => !p.bomParentId || !ids.has(p.bomParentId));
    return roots.map((r) => buildNode(r));
  }, [products]);

  const bomColumns: ErpTreeColumn<BomTreeRow>[] = [
    {
      key: 'item',
      label: 'Assembly / BOM Component',
      render: (node, _depth, hasChildren) => (
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-xs text-[#9CA3AF] shrink-0">
            {node.data.product.sku}
          </span>
          <span className={`truncate ${hasChildren ? 'font-semibold text-[#F3F4F6]' : 'text-[#F3F4F6]'}`}>
            {node.data.product.name}
          </span>
          {hasChildren && (
            <Badge tone="info">{node.data.componentCount} parts</Badge>
          )}
        </div>
      ),
    },
    {
      key: 'class',
      label: 'BOM Class',
      render: (node) => (
        <Badge tone={node.data.product.itemType === 'ingredients' ? 'info' : 'neutral'}>
          {ITEM_TYPE_LABEL[node.data.product.itemType] || node.data.product.itemType}
        </Badge>
      ),
    },
    {
      key: 'bomQty',
      label: 'Qty / Assy',
      align: 'right',
      render: (node) => (
        <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">
          {node.data.product.bomParentId ? `${node.data.product.bomQuantity || 1}x` : 'Root'}
        </span>
      ),
    },
    {
      key: 'onHand',
      label: 'On Hand',
      align: 'right',
      render: (node) => (
        <span className="font-mono text-[#F3F4F6] tabular-nums">
          {node.data.product.currentQuantity.toLocaleString()}
        </span>
      ),
    },
    {
      key: 'rolledCost',
      label: 'Rolled-Up Cost',
      align: 'right',
      render: (node) => (
        <PermissionGate
          permission="viewMargins"
          fallback={<span className="text-xs text-[#6B7280]">Restricted</span>}
        >
          <span className="font-mono font-medium text-[#F3F4F6] tabular-nums">
            {formatCurrency(node.data.rolledUpCost)}
          </span>
        </PermissionGate>
      ),
    },
    {
      key: 'stockVal',
      label: 'Stock Value',
      align: 'right',
      render: (node) => (
        <span className="font-mono font-semibold text-[#F3F4F6] tabular-nums">
          {formatCurrency(node.data.product.currentQuantity * node.data.product.unitPrice)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (node) => {
        const p = node.data.product;
        const label = p.currentQuantity <= 0 ? 'Out of Stock' : p.currentQuantity <= p.minimumQuantity ? 'Low Stock' : 'In Stock';
        return <Badge status={label}>{label}</Badge>;
      },
    },
  ];

  const drawerIndex = selectedProduct ? products.findIndex((p) => p.id === selectedProduct.id) : -1;

  const sharedActions = (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => window.dispatchEvent(new CustomEvent('tpb:open-quick-scan'))}
      >
        <Barcode className="w-3.5 h-3.5" /> Quick Scan
      </Button>
      <Button variant="secondary" size="sm" onClick={exportCsv}>
        <Download className="w-3.5 h-3.5" /> CSV
      </Button>
      <Button variant="secondary" size="sm" onClick={exportPdf}>
        <FileText className="w-3.5 h-3.5" /> PDF
      </Button>
    </>
  );

  const tabSwitcher = (
    <Tabs
      value={activeTab}
      onChange={(v) => setActiveTab(v as 'products' | 'tools' | 'velocity')}
      items={[
        { id: 'products', label: 'Products & BOM', count: products.length },
        { id: 'tools', label: 'Tools & Gear', count: tools.length },
        { id: 'velocity', label: 'Velocity Report', count: velocity.length },
      ]}
    />
  );

  const activeKpis =
    activeTab === 'products'
      ? [
          {
            label: 'Catalog SKUs & BOM',
            value: inventoryMetrics.totalSkus.toLocaleString(),
            badge: { label: `${inventoryMetrics.bomMaterials} BOM`, tone: 'info' as const },
            sub: `${inventoryMetrics.totalSkus - inventoryMetrics.bomMaterials} finished goods`,
            icon: Layers,
          },
          {
            label: 'Total Units on Hand',
            value: inventoryMetrics.totalUnits.toLocaleString(),
            badge: {
              label:
                inventoryMetrics.lowStock + inventoryMetrics.outOfStock > 0
                  ? `${inventoryMetrics.lowStock + inventoryMetrics.outOfStock} alerts`
                  : 'Healthy',
              tone:
                inventoryMetrics.outOfStock > 0
                  ? ('danger' as const)
                  : inventoryMetrics.lowStock > 0
                    ? ('warning' as const)
                    : ('success' as const),
            },
            sub: `${inventoryMetrics.lowStock} low · ${inventoryMetrics.outOfStock} out of stock`,
            icon: Package,
          },
          {
            label: 'Warehouse Valuation',
            value: formatCurrency(inventoryMetrics.retailValue),
            badge: { label: 'Retail', tone: 'neutral' as const },
            sub: `Cost basis ${formatCurrency(inventoryMetrics.costValue)}`,
            icon: TrendingUp,
          },
          {
            label: 'Weighted Gross Margin',
            value: `${inventoryMetrics.marginPct.toFixed(1)}%`,
            badge: {
              label: inventoryMetrics.marginPct >= 35 ? 'Target Met' : 'Review',
              tone: inventoryMetrics.marginPct >= 35 ? ('success' as const) : ('warning' as const),
            },
            sub: `Spread ${formatCurrency(inventoryMetrics.retailValue - inventoryMetrics.costValue)}`,
            icon: ShoppingCart,
          },
        ]
      : activeTab === 'tools'
        ? [
            {
              label: 'Tracked Equipment',
              value: tools.length.toLocaleString(),
              badge: { label: 'Registry', tone: 'info' as const },
              sub: 'Workshop & field gear',
              icon: Wrench,
            },
            {
              label: 'Assigned to Staff',
              value: inventoryMetrics.assignedTools.toLocaleString(),
              badge: { label: 'Active Custody', tone: 'info' as const },
              sub: `${tools.length > 0 ? Math.round((inventoryMetrics.assignedTools / tools.length) * 100) : 0}% deployed`,
              icon: Layers,
            },
            {
              label: 'Available in Crib',
              value: inventoryMetrics.availableTools.toLocaleString(),
              badge: { label: 'Ready', tone: 'success' as const },
              sub: 'Ready for dispatch',
              icon: Package,
            },
            {
              label: 'In Maintenance',
              value: inventoryMetrics.maintenanceTools.toLocaleString(),
              badge: {
                label: inventoryMetrics.maintenanceTools > 0 ? 'Service' : 'Clear',
                tone: inventoryMetrics.maintenanceTools > 0 ? ('warning' as const) : ('success' as const),
              },
              sub: 'Calibration & repair queue',
              icon: Wrench,
            },
          ]
        : [
            {
              label: 'Tracked Velocity SKUs',
              value: velocity.length.toLocaleString(),
              badge: { label: '30d Window', tone: 'info' as const },
              sub: 'Rolling demand model',
              icon: TrendingUp,
            },
            {
              label: '30-Day Units Sold',
              value: inventoryMetrics.sold30d.toLocaleString(),
              badge: { label: 'Throughput', tone: 'success' as const },
              sub: 'Outbound movement',
              icon: ShoppingCart,
            },
            {
              label: 'Reorder Recommendations',
              value: inventoryMetrics.reorderNeeded.toLocaleString(),
              badge: {
                label: inventoryMetrics.reorderNeeded > 0 ? 'Action' : 'Optimal',
                tone: inventoryMetrics.reorderNeeded > 0 ? ('warning' as const) : ('success' as const),
              },
              sub: 'SKUs below target cover',
              icon: Package,
            },
            {
              label: 'Critical Runway (<21d)',
              value: inventoryMetrics.criticalRunway.toLocaleString(),
              badge: {
                label: inventoryMetrics.criticalRunway > 0 ? 'Urgent' : 'Clear',
                tone: inventoryMetrics.criticalRunway > 0 ? ('danger' as const) : ('success' as const),
              },
              sub: 'Immediate PO candidates',
              icon: Layers,
            },
          ];

  return (
    <div className="space-y-4">
      {/* Engineered Glass Inventory & BOM KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {activeKpis.map((kpi) => {
          const Icon = kpi.icon;
          const isMarginKpi = kpi.label === 'Weighted Gross Margin';
          const card = (
            <div
              key={kpi.label}
              className="glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF]">
                  <Icon className="w-3.5 h-3.5 text-[#6B7280]" strokeWidth={1.75} />
                  {kpi.label}
                </span>
                <Badge tone={kpi.badge.tone}>{kpi.badge.label}</Badge>
              </div>
              <div>
                <div className="text-[22px] font-semibold text-[#F3F4F6] tracking-tight tabular-nums leading-tight">
                  {kpi.value}
                </div>
                <div className="text-[11px] text-[#6B7280] tabular-nums mt-1">
                  {kpi.label === 'Warehouse Valuation' ? (
                    <PermissionGate permission="viewMargins" fallback={<span>Retail stock valuation</span>}>
                      {kpi.sub}
                    </PermissionGate>
                  ) : (
                    kpi.sub
                  )}
                </div>
              </div>
            </div>
          );

          if (isMarginKpi) {
            return (
              <PermissionGate key={kpi.label} permission="viewMargins">
                {card}
              </PermissionGate>
            );
          }
          return card;
        })}
      </div>

      {activeTab === 'products' && (
        <ErpListReport
          title="Inventory & BOM"
          subtitle="SKU stock levels, BOM components, unit pricing, and warehouse valuation"
          rows={products}
          rowKey={(p) => p.id}
          columns={productColumns}
          loading={loading}
          searchPlaceholder="Filter SKUs, product names, categories..."
          searchPredicate={(p, q) =>
            p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            (p.supplierName || '').toLowerCase().includes(q)
          }
          savedViews={[
            { id: 'all', label: 'All SKUs', predicate: () => true },
            { id: 'bom', label: 'BOM Materials', predicate: (p) => p.itemType === 'ingredients' },
            { id: 'goods', label: 'Finished Goods', predicate: (p) => p.itemType === 'goods' },
            { id: 'low', label: 'Low Stock', predicate: (p) => p.currentQuantity <= p.minimumQuantity },
          ]}
          quickFilters={[
            {
              id: 'category',
              label: 'Category',
              options: categories,
              predicate: (p, val) => p.category === val,
            },
            {
              id: 'itemType',
              label: 'BOM Class',
              options: [
                { id: 'goods', label: 'Finished Goods', value: 'goods' },
                { id: 'ingredients', label: 'BOM Materials', value: 'ingredients' },
                { id: 'assets', label: 'Capital Assets', value: 'assets' },
              ],
              predicate: (p, val) => p.itemType === val,
            },
          ]}
          viewSwitcher={
            <div className="flex items-center gap-2">
              {tabSwitcher}
              <div className="inline-flex rounded-md border border-white/[0.08] bg-[#141820] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`rounded-[5px] p-1.5 ${viewMode === 'list' ? 'bg-[#222834] text-[#F3F4F6]' : 'text-[#6B7280]'}`}
                  title="Table View"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('bom')}
                  className={`rounded-[5px] p-1.5 ${viewMode === 'bom' ? 'bg-[#222834] text-[#F3F4F6]' : 'text-[#6B7280]'}`}
                  title="BOM Tree View"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`rounded-[5px] p-1.5 ${viewMode === 'grid' ? 'bg-[#222834] text-[#F3F4F6]' : 'text-[#6B7280]'}`}
                  title="Card Grid View"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          }
          headerExtra={sharedActions}
          primaryAction={{ label: 'Add Product', onClick: openAddProduct }}
          onRowClick={(p) => setSelectedProduct(p)}
          bulkActions={(selected, clear) => (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                downloadCsv(
                  'inventory_selected.csv',
                  ['SKU', 'Name', 'BOM Type', 'Category', 'Qty', 'UnitPrice', 'StockValue'],
                  selected.map((p) => [
                    p.sku,
                    p.name,
                    ITEM_TYPE_LABEL[p.itemType] || p.itemType,
                    p.category,
                    p.currentQuantity,
                    p.unitPrice,
                    Number((p.currentQuantity * p.unitPrice).toFixed(2)),
                  ])
                );
                clear();
                showToast(`Exported ${selected.length} selected SKUs`, 'success');
              }}
            >
              <Download className="w-3.5 h-3.5" /> Export Selected
            </Button>
          )}
          customContent={
            viewMode === 'bom'
              ? () => (
                  <ErpTreeTable
                    title="Bill of Materials (BOM) Hierarchy"
                    subtitle="Expand finished assemblies to inspect nested subcomponents and rolled-up BOM costs"
                    nodes={bomTreeNodes}
                    columns={bomColumns}
                    onRowClick={(node) => setSelectedProduct(node.data.product)}
                  />
                )
              : viewMode === 'grid'
                ? (filteredRows) => (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {filteredRows.length === 0 ? (
                        <div className="col-span-full glass-tier-1 rounded-[10px] p-10 text-center text-xs text-[#6B7280]">
                          No matching SKUs or BOM materials found.
                        </div>
                      ) : (
                        filteredRows.map((p) => {
                          const pct = Math.min(100, Math.round((p.currentQuantity * 100) / Math.max(1, p.minimumQuantity * 2)));
                          const barColor =
                            p.currentQuantity <= 0
                              ? 'bg-[#EF4444]'
                              : p.currentQuantity <= p.minimumQuantity
                                ? 'bg-[#F59E0B]'
                                : 'bg-[#10B981]';
                          const statusLabel =
                            p.currentQuantity <= 0
                              ? 'Out of Stock'
                              : p.currentQuantity <= p.minimumQuantity
                                ? 'Low Stock'
                                : 'In Stock';
                          return (
                            <div
                              key={p.id}
                              onClick={() => setSelectedProduct(p)}
                              className="glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between gap-3 cursor-pointer hover:border-white/[0.15] transition-colors"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h4 className="text-[13px] font-semibold text-[#F3F4F6] truncate">{p.name}</h4>
                                  <p className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                                    {p.sku} · {ITEM_TYPE_LABEL[p.itemType] || p.itemType}
                                  </p>
                                </div>
                                <Badge status={statusLabel}>{statusLabel}</Badge>
                              </div>
                              <div className="flex items-end justify-between">
                                <div>
                                  <div className="text-[11px] text-[#6B7280] uppercase">Unit Price</div>
                                  <div className="text-base font-semibold tabular-nums text-[#F3F4F6]">
                                    {formatCurrency(p.unitPrice)}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-[11px] text-[#6B7280] uppercase">Stock Value</div>
                                  <div className="text-xs font-mono font-medium tabular-nums text-[#F3F4F6]">
                                    {formatCurrency(p.currentQuantity * p.unitPrice)}
                                  </div>
                                </div>
                              </div>
                              <div className="space-y-1">
                                <div className="flex justify-between text-[11px] tabular-nums">
                                  <span className="text-[#6B7280]">Stock Level</span>
                                  <span className="font-mono text-[#F3F4F6] tabular-nums">
                                    {p.currentQuantity.toLocaleString()} / Min {p.minimumQuantity.toLocaleString()}
                                  </span>
                                </div>
                                <div className="w-full bg-[#141820] rounded-[3px] h-1.5 overflow-hidden">
                                  <div className={`${barColor} h-1.5 rounded-[3px]`} style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]" onClick={(e) => e.stopPropagation()}>
                                <Button
                                  variant="primary"
                                  size="xs"
                                  onClick={() => {
                                    setSellModalProduct(p);
                                    setSellQty(1);
                                  }}
                                >
                                  <ShoppingCart className="w-3 h-3" /> Sell
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() => {
                                    setEditingProduct(p);
                                    setProductModalOpen(true);
                                  }}
                                >
                                  <Edit className="w-3 h-3" /> Edit
                                </Button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )
                : undefined
          }
        />
      )}

      {activeTab === 'tools' && (
        <ErpListReport
          title="Tools & Equipment"
          subtitle="Field gear assignments, maintenance status, and employee custody"
          rows={tools}
          rowKey={(t) => t.id}
          columns={toolColumns}
          searchPlaceholder="Search tools, type, status..."
          savedViews={[
            { id: 'all', label: 'All Gear', predicate: () => true },
            { id: 'available', label: 'Available', predicate: (t) => t.status === 'available' },
            { id: 'assigned', label: 'Assigned', predicate: (t) => t.status === 'assigned' },
            { id: 'maintenance', label: 'Maintenance', predicate: (t) => t.status === 'maintenance' },
          ]}
          viewSwitcher={tabSwitcher}
          headerExtra={sharedActions}
          primaryAction={{ label: 'Add Tool', onClick: () => setToolModalOpen(true) }}
        />
      )}

      {activeTab === 'velocity' && (
        <ErpListReport
          title="Sales Velocity Report"
          subtitle="30-day SKU movement velocity and automated reorder runway"
          rows={velocity}
          rowKey={(v) => v.productId}
          columns={velocityColumns}
          searchPlaceholder="Filter SKUs..."
          savedViews={[
            { id: 'all', label: 'All SKUs', predicate: () => true },
            { id: 'reorder', label: 'Reorder Needed', predicate: (v) => v.recommendedReorderQty > 0 },
            { id: 'critical', label: 'Critical (<21d)', predicate: (v) => v.estimatedDaysStock < 21 },
          ]}
          viewSwitcher={tabSwitcher}
          headerExtra={sharedActions}
        />
      )}

      {/* Slide-Over Product Drawer */}
      <ErpDrawer
        open={Boolean(selectedProduct)}
        onClose={() => setSelectedProduct(null)}
        title={selectedProduct?.name || ''}
        subtitle={
          selectedProduct
            ? `SKU ${selectedProduct.sku} · ${ITEM_TYPE_LABEL[selectedProduct.itemType] || selectedProduct.itemType} · ${selectedProduct.category}`
            : undefined
        }
        status={
          selectedProduct
            ? selectedProduct.currentQuantity <= 0
              ? 'Out of Stock'
              : selectedProduct.currentQuantity <= selectedProduct.minimumQuantity
                ? 'Low Stock'
                : 'In Stock'
            : undefined
        }
        hasPrev={drawerIndex > 0}
        hasNext={drawerIndex >= 0 && drawerIndex < products.length - 1}
        onPrev={() => drawerIndex > 0 && setSelectedProduct(products[drawerIndex - 1])}
        onNext={() => drawerIndex < products.length - 1 && setSelectedProduct(products[drawerIndex + 1])}
        footer={
          selectedProduct && (
            <>
              <Button variant="danger" size="sm" onClick={() => setPendingDeleteProduct(selectedProduct)}>
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </Button>
              <div className="flex items-center gap-2">
                {selectedProduct.currentQuantity <= selectedProduct.minimumQuantity && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const id = selectedProduct.id;
                      setSelectedProduct(null);
                      navigate(`/purchase-orders?new=1&productId=${id}`);
                    }}
                  >
                    Create PO
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setEditingProduct(selectedProduct);
                    setProductModalOpen(true);
                  }}
                >
                  Edit SKU
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setSellModalProduct(selectedProduct);
                    setSellQty(1);
                  }}
                >
                  <ShoppingCart className="w-3.5 h-3.5" /> Record Sale
                </Button>
              </div>
            </>
          )
        }
      >
        {selectedProduct && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="glass-tier-1-elevated rounded-[10px] p-3">
                <div className="text-[11px] uppercase text-[#6B7280]">Unit Price</div>
                <div className="text-lg font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                  {formatCurrency(selectedProduct.unitPrice)}
                </div>
              </div>
              <PermissionGate permission="viewMargins">
                <div className="glass-tier-1-elevated rounded-[10px] p-3">
                  <div className="text-[11px] uppercase text-[#6B7280]">Unit Cost</div>
                  <div className="text-lg font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                    {formatCurrency(selectedProduct.costPrice)}
                  </div>
                </div>
              </PermissionGate>
              <div className="glass-tier-1-elevated rounded-[10px] p-3">
                <div className="text-[11px] uppercase text-[#6B7280]">Current Quantity</div>
                <div className="text-lg font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                  {selectedProduct.currentQuantity.toLocaleString()}
                </div>
              </div>
              <div className="glass-tier-1-elevated rounded-[10px] p-3">
                <div className="text-[11px] uppercase text-[#6B7280]">Minimum / Reorder</div>
                <div className="text-lg font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                  {selectedProduct.minimumQuantity.toLocaleString()} / {selectedProduct.reorderQuantity.toLocaleString()}
                </div>
              </div>
            </div>
            <div className="glass-tier-1-elevated rounded-[10px] p-3.5 space-y-2">
              <div className="text-[11px] uppercase text-[#6B7280]">BOM Classification &amp; Valuation</div>
              <div className="flex justify-between text-xs">
                <span className="text-[#9CA3AF]">Classification</span>
                <span className="font-medium text-[#F3F4F6]">
                  {ITEM_TYPE_LABEL[selectedProduct.itemType] || selectedProduct.itemType}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#9CA3AF]">Primary Supplier</span>
                <span className="font-medium text-[#F3F4F6]">{selectedProduct.supplierName || 'Internal'}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#9CA3AF]">Retail Stock Valuation</span>
                <span className="font-mono font-semibold text-[#F3F4F6] tabular-nums">
                  {formatCurrency(selectedProduct.currentQuantity * selectedProduct.unitPrice)}
                </span>
              </div>
              <PermissionGate permission="viewMargins">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9CA3AF]">Unit Gross Margin</span>
                  <span className="font-mono font-medium text-[#F3F4F6] tabular-nums">
                    {selectedProduct.unitPrice > 0
                      ? `${(((selectedProduct.unitPrice - selectedProduct.costPrice) / selectedProduct.unitPrice) * 100).toFixed(1)}%`
                      : '0.0%'}
                  </span>
                </div>
              </PermissionGate>
            </div>
          </div>
        )}
      </ErpDrawer>

      {/* Add/Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={saveProduct} className="glass-tier-2 max-w-lg w-full rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">
                {editingProduct.id ? 'Edit Product / BOM Item' : 'Add Product / BOM Item'}
              </h3>
              <button type="button" onClick={() => setProductModalOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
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
                <label className="block mb-1">BOM Class</label>
                <select
                  value={editingProduct.itemType || 'goods'}
                  onChange={(e) => setEditingProduct({ ...editingProduct, itemType: e.target.value as Product['itemType'] })}
                >
                  <option value="goods">Finished Good</option>
                  <option value="ingredients">BOM Material / Component</option>
                  <option value="assets">Capital Asset</option>
                </select>
              </div>
              <div>
                <label className="block mb-1">Category</label>
                <input value={editingProduct.category || ''} onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Supplier</label>
                <input value={editingProduct.supplierName || ''} onChange={(e) => setEditingProduct({ ...editingProduct, supplierName: e.target.value })} />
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
              <div>
                <label className="block mb-1">BOM Parent Assembly</label>
                <select
                  value={editingProduct.bomParentId ?? ''}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      bomParentId: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                >
                  <option value="">None (Top-level SKU)</option>
                  {products
                    .filter((p) => p.id !== editingProduct.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block mb-1">Qty per Assembly</label>
                <input
                  type="number"
                  min={1}
                  disabled={!editingProduct.bomParentId}
                  value={editingProduct.bomQuantity ?? 1}
                  onChange={(e) => setEditingProduct({ ...editingProduct, bomQuantity: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
              <Button variant="secondary" onClick={() => setProductModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Product</Button>
            </div>
          </form>
        </div>
      )}

      {/* Sell Modal */}
      {sellModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleSell} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">Sell {sellModalProduct.name}</h3>
              <button type="button" onClick={() => setSellModalProduct(null)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#9CA3AF] tabular-nums">
              Available: {sellModalProduct.currentQuantity.toLocaleString()} · Unit Price: {formatCurrency(sellModalProduct.unitPrice)}
            </p>
            <div>
              <label className="block mb-1">Quantity</label>
              <input type="number" min={1} max={sellModalProduct.currentQuantity} value={sellQty} onChange={(e) => setSellQty(Number(e.target.value))} />
            </div>
            <div>
              <label className="block mb-1">Notes</label>
              <input value={sellNotes} onChange={(e) => setSellNotes(e.target.value)} placeholder="Customer or order reference" />
            </div>
            <div className="text-sm font-semibold text-[#F3F4F6] tabular-nums">
              Total: {formatCurrency(sellQty * sellModalProduct.unitPrice)}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
              <Button variant="secondary" onClick={() => setSellModalProduct(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Complete Sale</Button>
            </div>
          </form>
        </div>
      )}

      {/* Add Tool Modal */}
      {toolModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={saveTool} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">Add Tool</h3>
              <button type="button" onClick={() => setToolModalOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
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
            <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
              <Button variant="secondary" onClick={() => setToolModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Tool</Button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(pendingDeleteProduct)}
        title={`Delete ${pendingDeleteProduct?.name || 'SKU'}?`}
        description="This removes the item from active inventory. You can restore it immediately via the Undo toast."
        confirmLabel="Delete SKU"
        variant="danger"
        loading={deletingProduct}
        onConfirm={confirmDeleteProduct}
        onCancel={() => setPendingDeleteProduct(null)}
      />
    </div>
  );
};
