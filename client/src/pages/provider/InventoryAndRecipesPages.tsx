import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/UiPrimitives';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';
import type { InventoryItem, Recipe } from '../../types/domain';

export function InventoryPage() {
  const { pushToast } = useToast();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [alerts, setAlerts] = useState<any>({ lowStock: [], expiringSoon: [], expired: [], fefoQueue: [] });
  const [transactions, setTransactions] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add form
  const [ingredientName, setIngredientName] = useState('');
  const [quantity, setQuantity] = useState('25');
  const [unit, setUnit] = useState('kg');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState(
    new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  );
  const [costPerUnit, setCostPerUnit] = useState('80');
  const [minimumStockLevel, setMinimumStockLevel] = useState('10');
  const [supplierName, setSupplierName] = useState('');
  const [batchInfo, setBatchInfo] = useState('BATCH-001');

  // Stock transaction modal state
  const [txTarget, setTxTarget] = useState<InventoryItem | null>(null);
  const [txType, setTxType] = useState<'stock_in' | 'stock_out' | 'adjustment'>('stock_out');
  const [txQty, setTxQty] = useState('5');
  const [txUnit, setTxUnit] = useState('kg');
  const [txReason, setTxReason] = useState('Daily kitchen preparation');
  const [editItem, setEditItem] = useState<InventoryItem | null>(null);
  const [editMinStock, setEditMinStock] = useState('');
  const [editExpiry, setEditExpiry] = useState('');
  const [editCost, setEditCost] = useState('');
  const [editSupplier, setEditSupplier] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (filter !== 'all') qs.set('filter', filter);
      const res = await apiRequest<{ items: InventoryItem[]; alerts: any; transactions: any[] }>(
        `/inventory?${qs.toString()}`
      );
      setItems(res.items);
      setAlerts(res.alerts);
      setTransactions(res.transactions);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, filter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/inventory', {
        method: 'POST',
        body: JSON.stringify({
          ingredientName,
          quantity: Number(quantity),
          unit,
          purchaseDate,
          expiryDate,
          costPerUnit: Number(costPerUnit),
          minimumStockLevel: Number(minimumStockLevel),
          supplierName: supplierName || undefined,
          batchInfo,
        }),
      });
      setIngredientName('');
      pushToast({ type: 'success', title: 'Inventory batch added' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  const handleTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txTarget) return;
    try {
      await apiRequest(`/inventory/${txTarget.id}/transaction`, {
        method: 'POST',
        body: JSON.stringify({
          type: txType,
          quantity: Number(txQty),
          unit: txUnit,
          reason: txReason,
        }),
      });
      pushToast({ type: 'success', title: 'Inventory updated' });
      setTxTarget(null);
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Transaction blocked', message: err.message });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/inventory/${id}`, { method: 'DELETE' });
      pushToast({ type: 'info', title: 'Item deleted' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Failed', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading ingredient inventory..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">Ingredient Inventory & FEFO Queue</h1>
        <p className="text-sm text-[#52665a]">
          Track ingredient batches, expiry warnings, low-stock alerts, and First-Expiring-First-Out
          usage.
        </p>
      </div>

      {(alerts.lowStock.length > 0 || alerts.expiringSoon.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {alerts.lowStock.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-700" /> Low Stock Alerts (
                {alerts.lowStock.length})
              </div>
              <ul className="mt-2 space-y-1">
                {alerts.lowStock.map((i: InventoryItem) => (
                  <li key={i.id}>
                    <strong>{i.ingredientName}</strong>: {i.quantity} {i.unit} (min{' '}
                    {i.minimumStockLevel} {i.unit})
                  </li>
                ))}
              </ul>
            </div>
          )}
          {alerts.expiringSoon.length > 0 && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-950">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="h-4 w-4 text-rose-700" /> Expiring Within 3 Days (FEFO
                Priority)
              </div>
              <ul className="mt-2 space-y-1">
                {alerts.expiringSoon.map((i: any) => (
                  <li key={i.id}>
                    <strong>{i.ingredientName}</strong> ({i.batchInfo}): {i.quantity} {i.unit} •{' '}
                    {i.daysRemaining} day(s) left
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Add Form */}
      <form
        onSubmit={handleAddItem}
        className="rounded-2xl border border-stone-200 bg-white p-5"
      >
        <h2 className="text-sm font-bold text-[#14241b]">Add Inventory Batch</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <input
            required
            placeholder="Ingredient name"
            value={ingredientName}
            onChange={(e) => setIngredientName(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.01"
            min={0}
            required
            placeholder="Quantity"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <select
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          >
            <option value="kg">kg</option>
            <option value="g">g</option>
            <option value="l">l</option>
            <option value="ml">ml</option>
            <option value="pcs">pcs</option>
          </select>
          <input
            type="date"
            required
            value={purchaseDate}
            onChange={(e) => setPurchaseDate(e.target.value)}
            title="Purchase Date"
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="date"
            required
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            title="Expiry Date"
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.01"
            min={0}
            required
            placeholder="Cost/unit"
            value={costPerUnit}
            onChange={(e) => setCostPerUnit(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.01"
            min={0}
            required
            placeholder="Min stock"
            value={minimumStockLevel}
            onChange={(e) => setMinimumStockLevel(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Supplier (optional)"
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Batch code"
            value={batchInfo}
            onChange={(e) => setBatchInfo(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
          >
            <Plus className="h-4 w-4" /> Add Batch
          </button>
        </div>
      </form>

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ingredient, batch, supplier..."
            className="w-full rounded-xl border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">All Batches</option>
          <option value="low_stock">Low Stock</option>
          <option value="expiring_soon">Expiring Soon</option>
          <option value="expired">Expired</option>
        </select>
      </div>

      {/* Inventory Table */}
      {items.length === 0 ? (
        <EmptyState
          title="No matching inventory items"
          description="Add ingredient batches above or adjust your search filter."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-200 bg-[#faf9f6] text-[#52665a]">
              <tr>
                <th className="px-4 py-3">Ingredient</th>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Stock</th>
                <th className="px-4 py-3">Min Stock</th>
                <th className="px-4 py-3">Expiry</th>
                <th className="px-4 py-3">Cost/Unit</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-stone-100">
                  <td className="px-4 py-3 font-semibold text-[#14241b]">{item.ingredientName}</td>
                  <td className="px-4 py-3 font-mono text-stone-600">{item.batchInfo}</td>
                  <td className="px-4 py-3 font-bold">
                    {item.quantity} {item.unit}
                  </td>
                  <td className="px-4 py-3">
                    {item.minimumStockLevel} {item.unit}
                  </td>
                  <td className="px-4 py-3">{item.expiryDate}</td>
                  <td className="px-4 py-3">₹{item.costPerUnit}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setTxTarget(item);
                          setTxUnit(item.unit);
                        }}
                        className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium hover:bg-stone-50"
                      >
                        Stock In / Out
                      </button>
                      <button
                        onClick={() => {
                          setEditItem(item);
                          setEditMinStock(String(item.minimumStockLevel));
                          setEditExpiry(item.expiryDate);
                          setEditCost(String(item.costPerUnit));
                          setEditSupplier(item.supplierName || '');
                        }}
                        className="rounded p-1 text-stone-400 hover:text-emerald-700"
                        title="Edit batch metadata"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(item.id)}
                        className="rounded p-1 text-stone-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Transaction History */}
      {transactions.length > 0 && (
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <h3 className="text-sm font-bold text-[#14241b]">Recent Stock Transactions</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-[#52665a]">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Ingredient</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Change</th>
                  <th className="py-2">Reason</th>
                </tr>
              </thead>
              <tbody>
                {transactions.slice(0, 15).map((tx) => (
                  <tr key={tx.id} className="border-b border-stone-100">
                    <td className="py-2 pr-3">{new Date(tx.createdAt).toLocaleString()}</td>
                    <td className="py-2 pr-3 font-medium">{tx.ingredientName}</td>
                    <td className="py-2 pr-3">
                      <StatusBadge status={tx.type} />
                    </td>
                    <td className="py-2 pr-3 font-semibold">
                      {tx.quantityChange > 0 ? `+${tx.quantityChange}` : tx.quantityChange} {tx.unit}
                    </td>
                    <td className="py-2">{tx.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock Transaction Modal */}
      {txTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleTransaction}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
          >
            <h3 className="text-lg font-bold text-[#14241b]">
              Update Stock: {txTarget.ingredientName}
            </h3>
            <p className="mt-1 text-xs text-[#52665a]">
              Available: {txTarget.quantity} {txTarget.unit}
            </p>
            <div className="mt-4 space-y-3">
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as any)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              >
                <option value="stock_out">Stock Out (Usage)</option>
                <option value="stock_in">Stock In (Restock)</option>
                <option value="adjustment">Audit Adjustment</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  required
                  value={txQty}
                  onChange={(e) => setTxQty(e.target.value)}
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  value={txUnit}
                  onChange={(e) => setTxUnit(e.target.value)}
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <input
                required
                value={txReason}
                onChange={(e) => setTxReason(e.target.value)}
                placeholder="Reason"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTxTarget(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white"
              >
                Apply Transaction
              </button>
            </div>
          </form>
        </div>
      )}

      {editItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiRequest(`/inventory/${editItem.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    minimumStockLevel: Number(editMinStock),
                    expiryDate: editExpiry,
                    costPerUnit: Number(editCost),
                    supplierName: editSupplier || undefined,
                  }),
                });
                pushToast({ type: 'success', title: 'Inventory metadata updated' });
                setEditItem(null);
                await load();
              } catch (err: any) {
                pushToast({ type: 'error', title: 'Update failed', message: err.message });
              }
            }}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-bold text-[#14241b]">
              Edit Batch: {editItem.ingredientName} ({editItem.batchInfo})
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-semibold">Min Stock Level ({editItem.unit})</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={editMinStock}
                  onChange={(e) => setEditMinStock(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Cost / Unit</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={editCost}
                  onChange={(e) => setEditCost(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Expiry Date</label>
                <input
                  type="date"
                  required
                  value={editExpiry}
                  onChange={(e) => setEditExpiry(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Supplier</label>
                <input
                  value={editSupplier}
                  onChange={(e) => setEditSupplier(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function RecipesPage() {
  const { pushToast } = useToast();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [foodItemName, setFoodItemName] = useState('');
  const [ingredients, setIngredients] = useState([
    { ingredientName: 'Basmati Rice', quantityPerServing: '0.15', unit: 'kg' },
  ]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ recipes: Recipe[] }>('/recipes');
      setRecipes(res.recipes);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/recipes', {
        method: 'POST',
        body: JSON.stringify({
          foodItemName,
          yieldServings: 1,
          ingredients: ingredients.map((i) => ({
            ingredientName: i.ingredientName,
            quantityPerServing: Number(i.quantityPerServing),
            unit: i.unit,
          })),
        }),
      });
      setFoodItemName('');
      pushToast({ type: 'success', title: 'Recipe saved' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading recipes..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">Recipe & Bill-of-Materials Management</h1>
        <p className="text-sm text-[#52665a]">
          Define ingredient quantities per serving to compute purchasing requirements accurately.
        </p>
      </div>

      <form onSubmit={handleCreate} className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-bold text-[#14241b]">Create Recipe</h2>
        <div className="mt-3 space-y-3">
          <input
            required
            placeholder="Food Item Name (e.g. Veg Pulao)"
            value={foodItemName}
            onChange={(e) => setFoodItemName(e.target.value)}
            className="w-full max-w-md rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          {ingredients.map((ing, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-3">
              <input
                required
                placeholder="Ingredient name"
                value={ing.ingredientName}
                onChange={(e) =>
                  setIngredients((prev) =>
                    prev.map((row, i) =>
                      i === idx ? { ...row, ingredientName: e.target.value } : row
                    )
                  )
                }
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                step="0.001"
                min={0.001}
                required
                placeholder="Qty per serving"
                value={ing.quantityPerServing}
                onChange={(e) =>
                  setIngredients((prev) =>
                    prev.map((row, i) =>
                      i === idx ? { ...row, quantityPerServing: e.target.value } : row
                    )
                  )
                }
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Unit (kg, g, l, ml, pcs)"
                value={ing.unit}
                onChange={(e) =>
                  setIngredients((prev) =>
                    prev.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row))
                  )
                }
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                setIngredients((prev) => [
                  ...prev,
                  { ingredientName: '', quantityPerServing: '0.1', unit: 'kg' },
                ])
              }
              className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium"
            >
              + Add Ingredient Row
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#0f3d2e] px-4 py-1.5 text-xs font-semibold text-white"
            >
              Save Recipe
            </button>
          </div>
        </div>
      </form>

      <div className="grid gap-4 md:grid-cols-2">
        {recipes.map((r) => (
          <div key={r.id} className="rounded-2xl border border-stone-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#14241b]">{r.foodItemName}</h3>
              <button
                onClick={async () => {
                  await apiRequest(`/recipes/${r.id}`, { method: 'DELETE' });
                  await load();
                }}
                className="text-stone-400 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs text-[#52665a]">
              {r.ingredients.map((i, idx) => (
                <li key={idx} className="flex justify-between rounded-lg bg-[#faf9f6] px-3 py-1.5">
                  <span className="font-medium text-[#14241b]">{i.ingredientName}</span>
                  <span>
                    {i.quantityPerServing} {i.unit} / serving
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
