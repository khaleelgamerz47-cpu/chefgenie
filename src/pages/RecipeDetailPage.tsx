import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bookmark, Check, Clock, Flame, SlidersHorizontal, Star, Users } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RecipeVisual } from '../components/RecipeVisual.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { Recipe } from '../types.ts';

interface AdaptedRecipe {
  adaptedTitle: string;
  changesSummary: string[];
  estimatedTotalTime: number;
  estimatedCostPerServing: number;
  ingredients: string[];
  instructions: string[];
  notes: string;
}

export function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { notify } = useToast();

  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [servings, setServings] = useState(2);
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  // AI adaptation state
  const [showAdapt, setShowAdapt] = useState(false);
  const [targetTime, setTargetTime] = useState(25);
  const [budgetGoal, setBudgetGoal] = useState('Budget-friendly');
  const [dietGoal, setDietGoal] = useState('');
  const [adapting, setAdapting] = useState(false);
  const [adapted, setAdapted] = useState<AdaptedRecipe | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    apiRequest<{ recipe: Recipe; isSaved: boolean }>(`/api/recipes/${id}`)
      .then((res) => {
        setRecipe(res.recipe);
        setIsSaved(res.isSaved);
        setServings(res.recipe.servings);
      })
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [id, notify]);

  const toggleSave = async () => {
    if (!user || !recipe) {
      notify('Please sign in to save recipes.', 'info');
      return;
    }
    try {
      if (isSaved) {
        await apiRequest(`/api/saved-recipes/${recipe.id}`, { method: 'DELETE' });
        setIsSaved(false);
        notify('Removed from saved collection.', 'info');
      } else {
        await apiRequest('/api/saved-recipes', {
          method: 'POST',
          body: JSON.stringify({ recipeId: recipe.id, collection: 'Favorites' }),
        });
        setIsSaved(true);
        notify('Saved to your personal collection.', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleRate = async () => {
    if (!user || !recipe) {
      notify('Please sign in to rate recipes.', 'info');
      return;
    }
    try {
      const res = await apiRequest<{ updatedRecipe: Recipe }>(`/api/recipes/${recipe.id}/rate`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment }),
      });
      setRecipe(res.updatedRecipe);
      setComment('');
      notify('Thanks for rating this recipe!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save rating', 'error');
    }
  };

  const handleAdapt = async () => {
    if (!user || !recipe) {
      notify('Please sign in to adapt recipes with AI.', 'info');
      return;
    }
    setAdapting(true);
    try {
      const res = await apiRequest<AdaptedRecipe>(`/api/recipes/${recipe.id}/modify`, {
        method: 'POST',
        body: JSON.stringify({
          targetTimeMinutes: targetTime,
          targetServings: servings,
          budgetGoal,
          dietaryAdaptation: dietGoal || undefined,
        }),
      });
      setAdapted(res);
      notify('Recipe adapted to your constraints.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Adaptation failed', 'error');
    } finally {
      setAdapting(false);
    }
  };

  if (loading) {
    return <div className="h-96 rounded-xl bg-slate-100 dark:bg-slate-900 animate-pulse" />;
  }

  if (!recipe) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-400">Recipe not found.</p>
        <Link to="/app/recipes" className="mt-4 inline-block text-sm text-emerald-800 dark:text-emerald-400 underline">
          Back to Recipes
        </Link>
      </div>
    );
  }

  const scaleFactor = servings / recipe.servings;
  const macroData = [
    { name: 'Protein (g)', value: Math.round(recipe.nutrition.protein * scaleFactor) },
    { name: 'Carbs (g)', value: Math.round(recipe.nutrition.carbs * scaleFactor) },
    { name: 'Fat (g)', value: Math.round(recipe.nutrition.fat * scaleFactor) },
    { name: 'Fiber (g)', value: Math.round(recipe.nutrition.fiber * scaleFactor) },
  ];

  const toggleStep = (idx: number) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/app/recipes"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Recipes
        </Link>

        {user?.role === 'admin' && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowAdapt((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Modify for Time / Budget
            </button>
            <button
              type="button"
              onClick={toggleSave}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                isSaved
                  ? 'bg-emerald-800 text-white dark:bg-emerald-700'
                  : 'border border-emerald-800 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-400 dark:hover:bg-emerald-950/50'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              {isSaved ? 'Saved' : 'Save Recipe'}
            </button>
          </div>
        )}
      </div>

      {/* Hero split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <RecipeVisual
            title={recipe.title}
            cuisine={recipe.cuisine}
            category={recipe.category}
            imageUrl={recipe.imageUrl}
            accentTone={recipe.accentTone}
            className="h-full min-h-[280px] aspect-[4/3]"
          />
        </div>

        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs text-emerald-800 dark:text-emerald-400">
            {recipe.cuisine} · {recipe.category} · {recipe.difficulty}
          </p>
          <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-slate-900 dark:text-slate-100">
            {recipe.title}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {recipe.description}
          </p>

          <div className="mt-6 grid grid-cols-3 border-t border-b border-slate-200 dark:border-slate-800 py-4 gap-4 text-xs">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              <div>
                <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {recipe.totalTime} min
                </p>
                <p className="text-slate-500">Prep {recipe.prepTime} + Cook {recipe.cookTime}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-slate-400" />
              <div>
                <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {recipe.nutrition.calories} kcal
                </p>
                <p className="text-slate-500">Per serving est.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-slate-400" />
              <div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setServings((s) => Math.max(1, s - 1))}
                    className="h-5 w-5 rounded border border-slate-300 dark:border-slate-700 text-xs"
                  >
                    −
                  </button>
                  <span className="font-mono font-semibold tabular-nums">{servings}</span>
                  <button
                    type="button"
                    onClick={() => setServings((s) => Math.min(12, s + 1))}
                    className="h-5 w-5 rounded border border-slate-300 dark:border-slate-700 text-xs"
                  >
                    +
                  </button>
                </div>
                <p className="text-slate-500">Servings</p>
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Dietary: {recipe.dietaryTags.join(' · ')}
            {recipe.allergens.length > 0 ? ` — Contains: ${recipe.allergens.join(', ')}` : ' — No common allergens listed'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Rating: {recipe.ratingAvg.toFixed(1)}★ ({recipe.ratingCount} reviews) · Est. ${recipe.estimatedCostPerServing.toFixed(2)}/serving
          </p>
        </div>
      </div>

      {/* AI Adaptation Panel */}
      {showAdapt && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Adapt Recipe for Time, Budget or Diet
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="number"
              min={10}
              max={180}
              value={targetTime}
              onChange={(e) => setTargetTime(Number(e.target.value))}
              placeholder="Max minutes"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={budgetGoal}
              onChange={(e) => setBudgetGoal(e.target.value)}
              placeholder="Budget goal"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={dietGoal}
              onChange={(e) => setDietGoal(e.target.value)}
              placeholder="Diet tweak (e.g. Vegan, Nut-Free)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={adapting}
              onClick={handleAdapt}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
            >
              {adapting ? 'Adapting...' : 'Generate Variation'}
            </button>
          </div>
          {adapted && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-sm">
              <p className="font-display text-base font-semibold text-emerald-800 dark:text-emerald-400">
                {adapted.adaptedTitle} ({adapted.estimatedTotalTime} min · ~${adapted.estimatedCostPerServing.toFixed(2)}/srv)
              </p>
              <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                {adapted.changesSummary.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div>
                  <p className="font-semibold text-xs mb-1.5">Updated Ingredients</p>
                  <ul className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                    {adapted.ingredients.map((ing, i) => <li key={i}>• {ing}</li>)}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-xs mb-1.5">Updated Steps</p>
                  <ol className="text-xs list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {adapted.instructions.map((st, i) => <li key={i}>{st}</li>)}
                  </ol>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Ingredients + Cooking checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Ingredients ({servings} servings)
            </h3>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {recipe.ingredients.map((ing, i) => (
                <li key={i} className="py-2.5 flex items-baseline justify-between gap-4">
                  <span className="text-slate-800 dark:text-slate-200">
                    {ing.name} {ing.optional ? <span className="text-xs text-slate-400">(optional)</span> : null}
                  </span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                    {scaleFactor === 1 ? ing.quantity : `${ing.quantity} × ${scaleFactor.toFixed(1)}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Nutrition Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {recipe.nutrition.sourceLabel || 'Reference Estimate'} · Scaled for {servings} serving(s)
            </p>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={macroData}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#64748b" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                  <Tooltip />
                  <Bar dataKey="value" fill="#166534" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Cooking Progress Checklist
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {checkedSteps.size}/{recipe.instructions.length} completed
              </span>
            </div>
            <ol className="space-y-3">
              {recipe.instructions.map((step, idx) => {
                const done = checkedSteps.has(idx);
                return (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => toggleStep(idx)}
                      className={`w-full text-left flex items-start gap-3.5 rounded-lg border px-4 py-3.5 transition-colors ${
                        done
                          ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${
                          done
                            ? 'bg-emerald-800 border-emerald-800 text-white'
                            : 'border-slate-300 dark:border-slate-600 text-slate-400'
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                      </span>
                      <span
                        className={`text-sm leading-relaxed ${
                          done ? 'line-through text-slate-500 dark:text-slate-400' : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {step}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {recipe.tips.length > 0 && (
              <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Kitchen Tips</p>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  {recipe.tips.map((tip, i) => <li key={i}>• {tip}</li>)}
                </ul>
              </div>
            )}
          </div>

          {/* Rating form (Admin only) */}
          {user?.role === 'admin' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Rate this Recipe
              </h3>
              <div className="flex items-center gap-1 mb-3">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`Rate ${n} stars`}
                    className="p-1"
                  >
                    <Star
                      className={`h-5 w-5 ${
                        n <= rating ? 'fill-amber-500 text-amber-500' : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Optional note about flavor or substitutions..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleRate}
                  className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 whitespace-nowrap"
                >
                  Submit
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
