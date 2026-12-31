import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Download, RefreshCw, ShoppingBasket, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { DayPlan, MealPlan, PlannedMeal } from '../types.ts';

const SLOTS: Array<{ key: 'breakfast' | 'lunch' | 'snacks' | 'dinner'; label: string }> = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'snacks', label: 'Snacks' },
  { key: 'dinner', label: 'Dinner' },
];

export function MealPlannerPage() {
  const { user, preferences } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [plans, setPlans] = useState<MealPlan[]>([]);
  const [activePlan, setActivePlan] = useState<MealPlan | null>(null);
  const [generating, setGenerating] = useState(false);
  const [regenKey, setRegenKey] = useState<string | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<{ day: string; slot: string; meal: PlannedMeal } | null>(null);

  const [dietaryPreference, setDietaryPreference] = useState(preferences?.dietaryPreference || 'Vegetarian');
  const [cuisinePreference, setCuisinePreference] = useState('Indian & Mediterranean');
  const [allergiesText, setAllergiesText] = useState(preferences?.allergies.join(', ') || '');
  const [servings, setServings] = useState(preferences?.defaultServings || 2);
  const [maxCookingTime, setMaxCookingTime] = useState(preferences?.maxCookingTime || 35);
  const [weeklyBudget, setWeeklyBudget] = useState(preferences?.weeklyBudget || 65);
  const [dailyCalorieTarget, setDailyCalorieTarget] = useState(preferences?.dailyCalorieTarget || 2000);
  const [fitnessGoal, setFitnessGoal] = useState(preferences?.fitnessGoal || 'Balanced Nutrition');
  const [availableIngredients, setAvailableIngredients] = useState('rice, tomatoes, onions, lentils');

  const loadPlans = async () => {
    if (!user) return;
    try {
      const res = await apiRequest<{ plans: MealPlan[] }>('/api/meal-plans');
      setPlans(res.plans);
      if (res.plans.length > 0 && !activePlan) setActivePlan(res.plans[0]);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setGenerating(true);
    try {
      const res = await apiRequest<{ plan: MealPlan }>('/api/meal-plans/generate', {
        method: 'POST',
        body: JSON.stringify({
          dietaryPreference,
          cuisinePreference,
          allergies: allergiesText.split(',').map((s) => s.trim()).filter(Boolean),
          servings,
          maxCookingTime,
          weeklyBudget,
          dailyCalorieTarget,
          fitnessGoal,
          availableIngredients: availableIngredients.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      setPlans((prev) => [res.plan, ...prev]);
      setActivePlan(res.plan);
      notify('7-day structured meal plan generated and validated!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to generate meal plan', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateSlot = async (
    day: DayPlan['day'],
    slot: 'breakfast' | 'lunch' | 'snacks' | 'dinner'
  ) => {
    if (!activePlan) return;
    const key = `${day}-${slot}`;
    setRegenKey(key);
    try {
      const res = await apiRequest<{ plan: MealPlan }>(`/api/meal-plans/${activePlan.id}/regenerate-meal`, {
        method: 'POST',
        body: JSON.stringify({ day, slot }),
      });
      setActivePlan(res.plan);
      setPlans((prev) => prev.map((p) => (p.id === res.plan.id ? res.plan : p)));
      notify(`Replaced ${day} ${slot}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not regenerate meal', 'error');
    } finally {
      setRegenKey(null);
    }
  };

  const handleGenerateGrocery = async () => {
    if (!activePlan) return;
    try {
      await apiRequest('/api/grocery-lists/generate', {
        method: 'POST',
        body: JSON.stringify({ mealPlanId: activePlan.id }),
      });
      notify('Grocery list generated from this meal plan!', 'success');
      navigate('/app/grocery');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Grocery generation failed', 'error');
    }
  };

  const handleExportJson = () => {
    if (!activePlan) return;
    const blob = new Blob([JSON.stringify(activePlan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePlan.title.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeletePlan = async (id: string) => {
    try {
      await apiRequest(`/api/meal-plans/${id}`, { method: 'DELETE' });
      const remaining = plans.filter((p) => p.id !== id);
      setPlans(remaining);
      setActivePlan(remaining[0] ?? null);
      notify('Meal plan deleted.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Sign in to build your weekly meal plan
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Generate Zod-validated 7-day schedules, regenerate individual meals, and auto-create categorized grocery lists.
        </p>
        <Link to="/auth" className="mt-6 inline-flex rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-medium text-white dark:bg-emerald-700">
          Sign In / Register
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Generator Form */}
      <form
        onSubmit={handleGenerate}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
      >
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            Generate AI Weekly Meal Plan
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Produces a validated 7-day structured JSON schedule (Monday–Sunday) matching your calories, allergies, and budget.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Dietary Preference</label>
            <select
              value={dietaryPreference}
              onChange={(e) => setDietaryPreference(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option>Vegetarian</option>
              <option>Vegan</option>
              <option>Omnivore</option>
              <option>Pescatarian</option>
              <option>High-Protein</option>
              <option>Gluten-Free</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Cuisine Focus</label>
            <input
              type="text"
              value={cuisinePreference}
              onChange={(e) => setCuisinePreference(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Allergies (comma-separated)</label>
            <input
              type="text"
              value={allergiesText}
              onChange={(e) => setAllergiesText(e.target.value)}
              placeholder="Peanuts, Shellfish"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Fitness Goal</label>
            <input
              type="text"
              value={fitnessGoal}
              onChange={(e) => setFitnessGoal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Daily Calories (est.)</label>
            <input
              type="number"
              min={1000}
              max={5000}
              value={dailyCalorieTarget}
              onChange={(e) => setDailyCalorieTarget(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Weekly Budget ($)</label>
            <input
              type="number"
              min={15}
              max={1000}
              value={weeklyBudget}
              onChange={(e) => setWeeklyBudget(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Max Time (min/meal)</label>
            <input
              type="number"
              min={10}
              max={120}
              value={maxCookingTime}
              onChange={(e) => setMaxCookingTime(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Servings</label>
            <input
              type="number"
              min={1}
              max={12}
              value={servings}
              onChange={(e) => setServings(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Available ingredients to prioritize
            </label>
            <input
              type="text"
              value={availableIngredients}
              onChange={(e) => setAvailableIngredients(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600 whitespace-nowrap"
          >
            <CalendarDays className="h-4 w-4" />
            {generating ? 'Generating 7-Day Plan...' : 'Generate Weekly Plan'}
          </button>
        </div>
      </form>

      {/* Active Plan Controls & Timetable */}
      {activePlan ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                {activePlan.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {activePlan.summary.totalDays} days · Avg ~{activePlan.summary.avgDailyCalories} kcal/day · Est. ${activePlan.summary.estimatedWeeklyCost}/week · {activePlan.servings} servings
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {plans.length > 1 && (
                <select
                  value={activePlan.id}
                  onChange={(e) => setActivePlan(plans.find((p) => p.id === e.target.value) ?? activePlan)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleGenerateGrocery}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700 whitespace-nowrap"
              >
                <ShoppingBasket className="h-3.5 w-3.5" />
                Generate Grocery List
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => handleDeletePlan(activePlan.id)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-500 hover:text-red-600"
                aria-label="Delete meal plan"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full min-w-[920px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="p-3.5 w-28">Day</th>
                  {SLOTS.map((s) => (
                    <th key={s.key} className="p-3.5">{s.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {activePlan.weeklyPlan.map((dayObj) => (
                  <tr key={dayObj.day} className="align-top">
                    <td className="p-3.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {dayObj.day}
                    </td>
                    {SLOTS.map((slot) => {
                      const meal = dayObj.meals[slot.key];
                      const isRegen = regenKey === `${dayObj.day}-${slot.key}`;
                      return (
                        <td key={slot.key} className="p-3 border-l border-slate-100 dark:border-slate-800/70">
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedMeal({ day: dayObj.day, slot: slot.label, meal })}
                              className="text-left font-medium text-xs text-slate-900 dark:text-slate-100 hover:text-emerald-800 dark:hover:text-emerald-400 leading-snug"
                            >
                              {meal.name}
                            </button>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>{meal.preparationTime}m · ~{meal.estimatedCalories} kcal</span>
                              <button
                                type="button"
                                disabled={isRegen}
                                onClick={() => handleRegenerateSlot(dayObj.day, slot.key)}
                                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-emerald-800 disabled:opacity-40"
                                title="Replace this meal"
                                aria-label={`Regenerate ${dayObj.day} ${slot.label}`}
                              >
                                <RefreshCw className={`h-3 w-3 ${isRegen ? 'animate-spin' : ''}`} />
                              </button>
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            All calorie and cost numbers are AI-generated informational estimates. Click any meal title to inspect ingredients and cooking instructions.
          </p>
        </section>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No saved meal plans yet. Fill in your preferences above and click Generate Weekly Plan.
        </div>
      )}

      {/* Meal detail drawer/modal */}
      {selectedMeal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setSelectedMeal(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <p className="text-xs text-emerald-800 dark:text-emerald-400">
                {selectedMeal.day} · {selectedMeal.slot}
              </p>
              <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {selectedMeal.meal.name}
              </h3>
              <p className="text-xs text-slate-500 tabular-nums mt-1">
                {selectedMeal.meal.preparationTime} min · ~{selectedMeal.meal.estimatedCalories} kcal
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">Ingredients</p>
              <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                {selectedMeal.meal.ingredients.map((ing, i) => <li key={i}>• {ing}</li>)}
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">Preparation Steps</p>
              <ol className="text-xs text-slate-600 dark:text-slate-300 list-decimal pl-4 space-y-1">
                {selectedMeal.meal.instructions.map((st, i) => <li key={i}>{st}</li>)}
              </ol>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMeal(null)}
              className="w-full rounded-lg bg-slate-900 dark:bg-slate-100 py-2 text-sm font-medium text-white dark:text-slate-900"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
