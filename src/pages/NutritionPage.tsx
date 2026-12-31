import { FormEvent, useState } from 'react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BookOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { Citation } from '../types.ts';

interface NutritionResult {
  dishLabel: string;
  perServing: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
    sodiumMg: number;
    sugarG: number;
  };
  micronutrientHighlights: string[];
  healthNotes: string[];
  breakdown: Array<{ ingredient: string; estimatedCalories: number; proteinG: number }>;
  disclaimer: string;
}

interface SubResult {
  originalIngredient: string;
  substitutes: Array<{
    name: string;
    ratio: string;
    tasteMatch: string;
    textureMatch: string;
    nutritionComparison: string;
    cookingTip: string;
    dietaryFit: string;
  }>;
  citations?: Citation[];
}

const COLORS = ['#166534', '#0284c7', '#d97706', '#64748b'];

export function NutritionPage() {
  const { preferences } = useAuth();
  const { notify } = useToast();
  const [tab, setTab] = useState<'nutrition' | 'substitutes'>('nutrition');

  // Nutrition state
  const [dishName, setDishName] = useState('Vegetable Pulao with Raita');
  const [ingredientsText, setIngredientsText] = useState(
    '1.5 cups basmati rice\n1 tbsp ghee\n1 cup mixed carrots and peas\n1 medium onion\n1/2 cup plain yogurt'
  );
  const [servings, setServings] = useState(2);
  const [cookingMethod, setCookingMethod] = useState('Steamed / simmered');
  const [nutLoading, setNutLoading] = useState(false);
  const [nutResult, setNutResult] = useState<NutritionResult | null>(null);

  // Substitution state
  const [ingredient, setIngredient] = useState('Paneer');
  const [recipeContext, setRecipeContext] = useState('Paneer Tikka Masala');
  const [dietFit, setDietFit] = useState(preferences?.dietaryPreference || 'Vegan');
  const [subLoading, setSubLoading] = useState(false);
  const [subResult, setSubResult] = useState<SubResult | null>(null);

  const handleEstimate = async (e: FormEvent) => {
    e.preventDefault();
    setNutLoading(true);
    try {
      const res = await apiRequest<NutritionResult>('/api/nutrition/estimate', {
        method: 'POST',
        body: JSON.stringify({ dishName, ingredientsText, servings, cookingMethod }),
      });
      setNutResult(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Estimation failed', 'error');
    } finally {
      setNutLoading(false);
    }
  };

  const handleSubstitute = async (e: FormEvent) => {
    e.preventDefault();
    setSubLoading(true);
    try {
      const res = await apiRequest<SubResult>('/api/substitutions', {
        method: 'POST',
        body: JSON.stringify({
          ingredient,
          recipeContext,
          dietaryPreference: dietFit,
        }),
      });
      setSubResult(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Substitution lookup failed', 'error');
    } finally {
      setSubLoading(false);
    }
  };

  const macroChart = nutResult
    ? [
        { name: 'Protein', value: nutResult.perServing.proteinG },
        { name: 'Carbs', value: nutResult.perServing.carbsG },
        { name: 'Fat', value: nutResult.perServing.fatG },
        { name: 'Fiber', value: nutResult.perServing.fiberG },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Nutrition & Ingredient Substitutions
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Estimate dish macronutrients or find allergy-aware culinary swaps.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('nutrition')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'nutrition'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Nutrition Estimator
          </button>
          <button
            type="button"
            onClick={() => setTab('substitutes')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'substitutes'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Ingredient Swaps
          </button>
        </div>
      </div>

      {tab === 'nutrition' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleEstimate}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 h-fit"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Dish name</label>
              <input
                type="text"
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Ingredients & quantities (one per line)
              </label>
              <textarea
                rows={6}
                required
                value={ingredientsText}
                onChange={(e) => setIngredientsText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Servings</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={servings}
                  onChange={(e) => setServings(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Cooking method</label>
                <input
                  type="text"
                  value={cookingMethod}
                  onChange={(e) => setCookingMethod(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={nutLoading}
              className="w-full rounded-lg bg-emerald-800 py-2.5 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
            >
              {nutLoading ? 'Analyzing Nutrition...' : 'Estimate Calories & Macros'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-5">
            {nutResult ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <p className="text-xs text-amber-700 dark:text-amber-400">AI-Generated Estimate (not medically verified)</p>
                    <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {nutResult.dishLabel}
                    </h3>
                  </div>
                  <p className="font-mono text-2xl font-semibold tabular-nums text-emerald-800 dark:text-emerald-400">
                    ~{Math.round(nutResult.perServing.calories)} kcal / srv
                  </p>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 text-center">
                  {[
                    ['Protein', `${nutResult.perServing.proteinG}g`],
                    ['Carbs', `${nutResult.perServing.carbsG}g`],
                    ['Fat', `${nutResult.perServing.fatG}g`],
                    ['Fiber', `${nutResult.perServing.fiberG}g`],
                    ['Sugar', `${nutResult.perServing.sugarG}g`],
                    ['Sodium', `${nutResult.perServing.sodiumMg}mg`],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-2.5">
                      <p className="text-[11px] text-slate-500">{k}</p>
                      <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {v}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={macroChart} dataKey="value" nameKey="name" innerRadius={42} outerRadius={72} paddingAngle={3}>
                          {macroChart.map((_, i) => (
                            <Cell key={i} fill={COLORS[i % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={nutResult.breakdown.slice(0, 6)}>
                        <XAxis dataKey="ingredient" tick={{ fontSize: 10 }} stroke="#64748b" />
                        <YAxis tick={{ fontSize: 10 }} stroke="#64748b" />
                        <Tooltip />
                        <Bar dataKey="estimatedCalories" fill="#166534" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-4">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Highlights</p>
                    <ul className="space-y-1">
                      {nutResult.micronutrientHighlights.map((h, i) => <li key={i}>• {h}</li>)}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Notes</p>
                    <ul className="space-y-1">
                      {nutResult.healthNotes.map((h, i) => <li key={i}>• {h}</li>)}
                    </ul>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{nutResult.disclaimer}</p>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center text-sm text-slate-500">
                Enter your ingredients and click Estimate Calories & Macros to visualize per-serving breakdowns.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubstitute}
            className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 h-fit"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Missing ingredient</label>
              <input
                type="text"
                required
                value={ingredient}
                onChange={(e) => setIngredient(e.target.value)}
                placeholder="e.g. Paneer, Heavy cream, Eggs"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Recipe context</label>
              <input
                type="text"
                value={recipeContext}
                onChange={(e) => setRecipeContext(e.target.value)}
                placeholder="e.g. Curry, Baking, Stir-fry"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Dietary requirement</label>
              <input
                type="text"
                value={dietFit}
                onChange={(e) => setDietFit(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={subLoading}
              className="w-full rounded-lg bg-emerald-800 py-2.5 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
            >
              {subLoading ? 'Finding Swaps...' : 'Find Substitutes'}
            </button>
          </form>

          <div className="lg:col-span-8 space-y-4">
            {subResult ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {subResult.substitutes.map((sub, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                          {sub.name}
                        </h3>
                        <span className="font-mono text-xs text-emerald-800 dark:text-emerald-400">{sub.ratio}</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{sub.dietaryFit}</p>
                      <p className="text-xs text-slate-700 dark:text-slate-300"><span className="font-medium">Taste:</span> {sub.tasteMatch}</p>
                      <p className="text-xs text-slate-700 dark:text-slate-300"><span className="font-medium">Texture:</span> {sub.textureMatch}</p>
                      <p className="text-xs text-slate-700 dark:text-slate-300"><span className="font-medium">Nutrition:</span> {sub.nutritionComparison}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                        Tip: {sub.cookingTip}
                      </p>
                    </div>
                  ))}
                </div>
                {subResult.citations && subResult.citations.length > 0 && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-4 space-y-1.5">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                      <BookOpen className="h-3.5 w-3.5" /> Knowledge Base Sources
                    </p>
                    {subResult.citations.map((c) => (
                      <p key={c.chunkId} className="text-xs text-slate-600 dark:text-slate-300">
                        {c.documentName}, Page {c.pageNumber} — {c.section}
                      </p>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center text-sm text-slate-500">
                Enter an ingredient you are missing to compare taste, texture, nutrition, and cooking behavior of alternatives.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
