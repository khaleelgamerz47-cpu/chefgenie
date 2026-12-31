import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { GroceryCategory, GroceryItem, GroceryList, PantryIngredient } from '../types.ts';

const CATEGORIES: GroceryCategory[] = [
  'Vegetables',
  'Fruits',
  'Dairy',
  'Grains',
  'Spices',
  'Meat and seafood',
  'Other groceries',
];

export function GroceryPantryPage() {
  const { user } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<'grocery' | 'pantry'>('grocery');
  const [lists, setLists] = useState<GroceryList[]>([]);
  const [activeList, setActiveList] = useState<GroceryList | null>(null);
  const [pantry, setPantry] = useState<PantryIngredient[]>([]);

  // Manual grocery item
  const [itemName, setItemName] = useState('');
  const [itemQty, setItemQty] = useState('1 unit');
  const [itemCat, setItemCat] = useState<GroceryCategory>('Vegetables');

  // Manual pantry item
  const [pName, setPName] = useState('');
  const [pQty, setPQty] = useState('2');
  const [pUnit, setPUnit] = useState('cups');
  const [pCat, setPCat] = useState<GroceryCategory>('Grains');
  const [pExpiry, setPExpiry] = useState('');

  const loadData = async () => {
    if (!user) return;
    const [gRes, pRes] = await Promise.all([
      apiRequest<{ lists: GroceryList[] }>('/api/grocery-lists'),
      apiRequest<{ items: PantryIngredient[] }>('/api/pantry'),
    ]);
    setLists(gRes.lists);
    setActiveList(gRes.lists[0] ?? null);
    setPantry(pRes.items);
  };

  useEffect(() => {
    loadData().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleGenerateFromPlan = async () => {
    try {
      const res = await apiRequest<{ list: GroceryList }>('/api/grocery-lists/generate', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setLists((prev) => [res.list, ...prev]);
      setActiveList(res.list);
      notify('Grocery list generated from your latest meal plan.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Generate a weekly meal plan first.', 'error');
    }
  };

  const persistItems = async (nextItems: GroceryItem[]) => {
    if (!activeList) return;
    try {
      const res = await apiRequest<{ list: GroceryList }>(`/api/grocery-lists/${activeList.id}`, {
        method: 'PUT',
        body: JSON.stringify({ items: nextItems }),
      });
      setActiveList(res.list);
      setLists((prev) => prev.map((l) => (l.id === res.list.id ? res.list : l)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleAddGrocery = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    if (!activeList) {
      // Create empty list via tool/direct path? Better inform user to generate or auto-create
      notify('Generate a grocery list from your meal plan first.', 'info');
      return;
    }
    const nextItem: GroceryItem = {
      id: `manual-${Date.now()}`,
      name: itemName.trim(),
      quantity: itemQty.trim() || '1',
      category: itemCat,
      estimatedCost: 2.5,
      checked: false,
      sourceMeals: ['Added manually'],
    };
    await persistItems([...activeList.items, nextItem]);
    setItemName('');
    notify('Item added.', 'success');
  };

  const handleAddPantry = async (e: FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    try {
      const res = await apiRequest<{ item: PantryIngredient }>('/api/pantry', {
        method: 'POST',
        body: JSON.stringify({
          name: pName.trim(),
          quantity: pQty.trim() || '1',
          unit: pUnit.trim(),
          category: pCat,
          expiryDate: pExpiry || undefined,
        }),
      });
      setPantry((prev) => {
        const exists = prev.some((x) => x.id === res.item.id);
        return exists ? prev.map((x) => (x.id === res.item.id ? res.item : x)) : [...prev, res.item];
      });
      setPName('');
      setPExpiry('');
      notify(`Saved ${res.item.name} to pantry.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save item', 'error');
    }
  };

  const handleDeletePantry = async (id: string) => {
    try {
      await apiRequest(`/api/pantry/${id}`, { method: 'DELETE' });
      setPantry((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Sign in to manage groceries and pantry
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Track what you already own so generated shopping lists automatically subtract pantry stock.
        </p>
        <Link to="/auth" className="mt-6 inline-flex rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-medium text-white dark:bg-emerald-700">
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Grocery Lists & Pantry Inventory
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Deduplicated, categorized shopping lists that automatically account for your pantry stock.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('grocery')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'grocery'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Grocery Lists ({lists.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('pantry')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'pantry'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Pantry ({pantry.length})
          </button>
        </div>
      </div>

      {tab === 'grocery' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {lists.length > 0 && (
                <select
                  value={activeList?.id || ''}
                  onChange={(e) => setActiveList(lists.find((l) => l.id === e.target.value) ?? null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                >
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>{l.title}</option>
                  ))}
                </select>
              )}
              {activeList && (
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Est. total: ${activeList.estimatedTotalBudget.toFixed(2)}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleGenerateFromPlan}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700 whitespace-nowrap"
            >
              Generate from Latest Meal Plan
            </button>
          </div>

          {activeList ? (
            <>
              <form
                onSubmit={handleAddGrocery}
                className="flex flex-col sm:flex-row gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
              >
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Add manual item..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={itemQty}
                  onChange={(e) => setItemQty(e.target.value)}
                  placeholder="Qty"
                  className="sm:w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
                <select
                  value={itemCat}
                  onChange={(e) => setItemCat(e.target.value as GroceryCategory)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {CATEGORIES.map((cat) => {
                  const catItems = activeList.items.filter((i) => i.category === cat);
                  if (catItems.length === 0) return null;
                  return (
                    <div
                      key={cat}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
                    >
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                        {cat} ({catItems.length})
                      </h3>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                        {catItems.map((item) => (
                          <li key={item.id} className="py-2 flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                persistItems(
                                  activeList.items.map((x) =>
                                    x.id === item.id ? { ...x, checked: !x.checked } : x
                                  )
                                )
                              }
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                item.checked
                                  ? 'bg-emerald-800 border-emerald-800 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                              aria-label={`Toggle ${item.name}`}
                            >
                              {item.checked && <Check className="h-3 w-3" />}
                            </button>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-sm truncate ${
                                  item.checked ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {item.name}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {item.quantity} {item.inPantry ? '· Already in pantry' : `· ~$${item.estimatedCost.toFixed(2)}`}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => persistItems(activeList.items.filter((x) => x.id !== item.id))}
                              className="p-1 text-slate-400 hover:text-red-600"
                              aria-label={`Remove ${item.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center text-sm text-slate-500">
              No grocery list yet. Generate one from your weekly meal plan above.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <form
            onSubmit={handleAddPantry}
            className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <input
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="Ingredient name (e.g. Basmati rice)"
              className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={pQty}
              onChange={(e) => setPQty(e.target.value)}
              placeholder="Qty"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={pUnit}
              onChange={(e) => setPUnit(e.target.value)}
              placeholder="Unit (cups, g)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <select
              value={pCat}
              onChange={(e) => setPCat(e.target.value as GroceryCategory)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button
              type="submit"
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700"
            >
              Add to Pantry
            </button>
          </form>

          {pantry.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
              Your pantry is empty. Add staples above to unlock personalized pantry-match recommendations.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                    <th className="py-3 px-5">Ingredient</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Quantity</th>
                    <th className="py-3 px-5 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pantry.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">{item.name}</td>
                      <td className="py-3 px-3 text-xs text-slate-500">{item.category}</td>
                      <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeletePantry(item.id)}
                          className="p-1 text-slate-400 hover:text-red-600"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
