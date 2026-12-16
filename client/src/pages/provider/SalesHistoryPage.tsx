import React, { useCallback, useEffect, useState } from 'react';
import { Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/UiPrimitives';
import { useToast } from '../../context/ToastContext';
import { apiRequest, getApiBaseUrl } from '../../lib/api';
import type { EventType, HistoricalSale } from '../../types/domain';

export function SalesHistoryPage() {
  const { pushToast } = useToast();
  const [records, setRecords] = useState<HistoricalSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [foodFilter, setFoodFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Manual form
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [foodItem, setFoodItem] = useState('Veg Biryani Meal');
  const [preparedQuantity, setPreparedQuantity] = useState('220');
  const [soldQuantity, setSoldQuantity] = useState('205');
  const [pricePerUnit, setPricePerUnit] = useState('85');
  const [eventType, setEventType] = useState<EventType>('normal');
  const [editTarget, setEditTarget] = useState<HistoricalSale | null>(null);
  const [editPrep, setEditPrep] = useState('');
  const [editSold, setEditSold] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editEvent, setEditEvent] = useState<EventType>('normal');

  // CSV upload
  const [csvText, setCsvText] = useState('');
  const [csvReport, setCsvReport] = useState<{
    insertedCount: number;
    duplicateCount: number;
    invalidRows: Array<{ rowNumber: number; raw: string; error: string }>;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (foodFilter !== 'all') qs.set('foodItem', foodFilter);
      const res = await apiRequest<{ records: HistoricalSale[] }>(
        `/sales-history?${qs.toString()}`
      );
      setRecords(res.records);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, foodFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/sales-history', {
        method: 'POST',
        body: JSON.stringify({
          date,
          foodItem,
          preparedQuantity: Number(preparedQuantity),
          soldQuantity: Number(soldQuantity),
          pricePerUnit: Number(pricePerUnit),
          eventType,
        }),
      });
      pushToast({ type: 'success', title: 'Sales record saved' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Validation error', message: err.message });
    }
  };

  const handleCsvUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{
        insertedCount: number;
        duplicateCount: number;
        invalidRows: Array<{ rowNumber: number; raw: string; error: string }>;
      }>('/sales-history/csv', {
        method: 'POST',
        body: JSON.stringify({ csvText }),
      });
      setCsvReport(res);
      pushToast({
        type: 'success',
        title: `CSV Processed: ${res.insertedCount} added`,
        message: `${res.duplicateCount} duplicate(s), ${res.invalidRows.length} invalid row(s)`,
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'CSV Import Failed', message: err.message });
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/sales-history/${id}`, { method: 'DELETE' });
      setRecords((prev) => prev.filter((r) => r.id !== id));
      pushToast({ type: 'info', title: 'Record deleted' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Delete failed', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading historical sales data..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const foodItems = Array.from(new Set(records.map((r) => r.foodItem)));
  const chartData = [...records]
    .slice(0, 30)
    .reverse()
    .map((r) => ({
      date: r.date.slice(5),
      Prepared: r.preparedQuantity,
      Sold: r.soldQuantity,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0f3d2e]">Historical Sales Management</h1>
          <p className="text-sm text-[#52665a]">
            Import CSV or enter daily sales to power statistical demand forecasting.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            const token = localStorage.getItem('zw_auth_token');
            const resp = await fetch(`${getApiBaseUrl()}/sales-history/template`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            const blob = await resp.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'zerowaste_sales_template.csv';
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold hover:bg-stone-50"
        >
          <Download className="h-4 w-4 text-emerald-700" /> Download CSV Template
        </button>
      </div>

      {/* Forms Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleManualAdd}
          className="rounded-2xl border border-stone-200 bg-white p-5"
        >
          <h2 className="text-sm font-bold text-[#14241b]">Manual Sales Entry</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={foodItem}
              onChange={(e) => setFoodItem(e.target.value)}
              placeholder="Food item"
              className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              required
              value={preparedQuantity}
              onChange={(e) => setPreparedQuantity(e.target.value)}
              placeholder="Prepared qty"
              className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              required
              value={soldQuantity}
              onChange={(e) => setSoldQuantity(e.target.value)}
              placeholder="Sold qty"
              className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              step="0.01"
              required
              value={pricePerUnit}
              onChange={(e) => setPricePerUnit(e.target.value)}
              placeholder="Price per unit"
              className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as EventType)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
            >
              <option value="normal">Normal Day</option>
              <option value="weekend">Weekend</option>
              <option value="exam">Examination Period</option>
              <option value="holiday">Holiday</option>
              <option value="college_event">College Event</option>
              <option value="special_event">Special Event</option>
            </select>
          </div>
          <button
            type="submit"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
          >
            <Plus className="h-4 w-4" /> Add Record
          </button>
        </form>

        <form
          onSubmit={handleCsvUpload}
          className="rounded-2xl border border-stone-200 bg-white p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#14241b]">CSV Bulk Upload</h2>
            <input type="file" accept=".csv,text/csv" onChange={handleFilePick} className="text-xs" />
          </div>
          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="date,food_item,prepared_quantity,sold_quantity,price_per_unit,event_type"
            className="mt-3 w-full rounded-xl border border-stone-300 p-3 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={!csvText.trim()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" /> Validate & Import CSV
          </button>

          {csvReport && (
            <div className="mt-3 rounded-xl border border-stone-200 bg-[#faf9f6] p-3 text-xs">
              <div>
                Inserted: <strong>{csvReport.insertedCount}</strong> • Duplicates skipped:{' '}
                <strong>{csvReport.duplicateCount}</strong> • Invalid rows:{' '}
                <strong>{csvReport.invalidRows.length}</strong>
              </div>
              {csvReport.invalidRows.length > 0 && (
                <ul className="mt-2 list-disc pl-4 text-rose-700">
                  {csvReport.invalidRows.slice(0, 5).map((ir) => (
                    <li key={ir.rowNumber}>
                      Row {ir.rowNumber}: {ir.error}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Filters & Chart */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#14241b]">
            Prepared vs Sold Trend ({records.length} records)
          </h2>
          <div className="flex flex-wrap gap-2 text-xs">
            <select
              value={foodFilter}
              onChange={(e) => setFoodFilter(e.target.value)}
              className="rounded-lg border border-stone-300 px-2.5 py-1.5"
            >
              <option value="all">All Food Items</option>
              {foodItems.map((fi) => (
                <option key={fi} value={fi}>
                  {fi}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-stone-300 px-2.5 py-1.5"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-stone-300 px-2.5 py-1.5"
            />
          </div>
        </div>

        {chartData.length > 0 && (
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="Prepared" stroke="#0f3d2e" strokeWidth={2} />
                <Line type="monotone" dataKey="Sold" stroke="#10b981" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Records Table */}
      {records.length === 0 ? (
        <EmptyState
          title="No historical sales records"
          description="Add records manually or upload a CSV file above to begin demand forecasting."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-200 bg-[#faf9f6] text-[#52665a]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Food Item</th>
                <th className="px-4 py-3">Prepared</th>
                <th className="px-4 py-3">Sold</th>
                <th className="px-4 py-3">Excess</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {records.slice(0, 60).map((r) => (
                <tr key={r.id} className="border-b border-stone-100 hover:bg-stone-50/50">
                  <td className="px-4 py-2.5 font-medium">{r.date}</td>
                  <td className="px-4 py-2.5">{r.foodItem}</td>
                  <td className="px-4 py-2.5">{r.preparedQuantity}</td>
                  <td className="px-4 py-2.5">{r.soldQuantity}</td>
                  <td className="px-4 py-2.5 text-amber-700">
                    {Math.max(0, r.preparedQuantity - r.soldQuantity)}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={r.eventType} />
                  </td>
                  <td className="px-4 py-2.5 text-stone-500">
                    {r.isDemo ? 'Demo Seed' : r.source}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => {
                          setEditTarget(r);
                          setEditPrep(String(r.preparedQuantity));
                          setEditSold(String(r.soldQuantity));
                          setEditPrice(String(r.pricePerUnit));
                          setEditEvent(r.eventType);
                        }}
                        className="rounded p-1 text-stone-400 hover:text-emerald-700"
                        title="Edit record"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(r.id)}
                        className="rounded p-1 text-stone-400 hover:text-rose-600"
                        title="Delete record"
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

      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiRequest(`/sales-history/${editTarget.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    preparedQuantity: Number(editPrep),
                    soldQuantity: Number(editSold),
                    pricePerUnit: Number(editPrice),
                    eventType: editEvent,
                  }),
                });
                pushToast({ type: 'success', title: 'Sales record updated' });
                setEditTarget(null);
                await load();
              } catch (err: any) {
                pushToast({ type: 'error', title: 'Update failed', message: err.message });
              }
            }}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-bold text-[#14241b]">
              Edit Sales Record ({editTarget.date} — {editTarget.foodItem})
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-semibold">Prepared Qty</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editPrep}
                  onChange={(e) => setEditPrep(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Sold Qty</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editSold}
                  onChange={(e) => setEditSold(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Price/Unit</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Event Type</label>
                <select
                  value={editEvent}
                  onChange={(e) => setEditEvent(e.target.value as EventType)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                >
                  <option value="normal">Normal Day</option>
                  <option value="weekend">Weekend</option>
                  <option value="exam">Exam</option>
                  <option value="holiday">Holiday</option>
                  <option value="college_event">College Event</option>
                  <option value="special_event">Special Event</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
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
