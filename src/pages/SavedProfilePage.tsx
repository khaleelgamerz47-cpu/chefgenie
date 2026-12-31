import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { RecipeVisual } from '../components/RecipeVisual.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { Recipe, UserPreferences } from '../types.ts';

interface SavedItem {
  id: string;
  recipeId: string;
  collection: string;
  notes: string;
  recipe: Recipe;
}

export function SavedProfilePage() {
  const { user, preferences, setPreferences } = useAuth();
  const { notify } = useToast();

  const [saved, setSaved] = useState<SavedItem[]>([]);
  const [diet, setDiet] = useState(preferences?.dietaryPreference || 'Vegetarian');
  const [cuisines, setCuisines] = useState((preferences?.cuisinePreferences || ['Indian', 'Mediterranean']).join(', '));
  const [allergies, setAllergies] = useState((preferences?.allergies || []).join(', '));
  const [goal, setGoal] = useState(preferences?.fitnessGoal || 'Balanced Nutrition');
  const [calories, setCalories] = useState(preferences?.dailyCalorieTarget || 2000);
  const [maxTime, setMaxTime] = useState(preferences?.maxCookingTime || 35);
  const [budget, setBudget] = useState(preferences?.weeklyBudget || 65);
  const [servings, setServings] = useState(preferences?.defaultServings || 2);
  const [skill, setSkill] = useState<'Beginner' | 'Intermediate' | 'Advanced' | 'Professional'>(
    preferences?.skillLevel || 'Beginner'
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    if (!user) return;
    apiRequest<{ items: SavedItem[] }>('/api/saved-recipes')
      .then((res) => setSaved(res.items))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!preferences) return;
    setDiet(preferences.dietaryPreference);
    setCuisines(preferences.cuisinePreferences.join(', '));
    setAllergies(preferences.allergies.join(', '));
    setGoal(preferences.fitnessGoal);
    setCalories(preferences.dailyCalorieTarget);
    setMaxTime(preferences.maxCookingTime);
    setBudget(preferences.weeklyBudget);
    setServings(preferences.defaultServings);
    setSkill(preferences.skillLevel);
  }, [preferences]);

  const handleSavePrefs = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const updated = await apiRequest<UserPreferences>('/api/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          dietaryPreference: diet,
          cuisinePreferences: cuisines.split(',').map((s) => s.trim()).filter(Boolean),
          allergies: allergies.split(',').map((s) => s.trim()).filter(Boolean),
          fitnessGoal: goal,
          dailyCalorieTarget: calories,
          maxCookingTime: maxTime,
          weeklyBudget: budget,
          currency: 'USD',
          defaultServings: servings,
          skillLevel: skill,
        }),
      });
      setPreferences(updated);
      notify('Dietary preferences updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleRemoveSaved = async (recipeId: string) => {
    try {
      await apiRequest(`/api/saved-recipes/${recipeId}`, { method: 'DELETE' });
      setSaved((prev) => prev.filter((s) => s.recipeId !== recipeId));
      notify('Removed from collection.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Sign in to manage saved recipes and preferences
        </h2>
        <Link to="/auth" className="mt-6 inline-flex rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-medium text-white dark:bg-emerald-700">
          Sign In / Register
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <form
        onSubmit={handleSavePrefs}
        className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            Dietary Profile & Goals
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {user.name} · {user.email} · {user.role}
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Dietary preference</label>
          <select
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option>Vegetarian</option>
            <option>Vegan</option>
            <option>Omnivore</option>
            <option>Pescatarian</option>
            <option>Gluten-Free</option>
            <option>High-Protein</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Preferred cuisines</label>
          <input
            type="text"
            value={cuisines}
            onChange={(e) => setCuisines(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Allergies (strictly excluded from AI & recommendations)
          </label>
          <input
            type="text"
            value={allergies}
            onChange={(e) => setAllergies(e.target.value)}
            placeholder="e.g. Peanuts, Tree Nuts, Dairy, Sesame"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Daily kcal target</label>
            <input
              type="number"
              value={calories}
              onChange={(e) => setCalories(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Max cook time (min)</label>
            <input
              type="number"
              value={maxTime}
              onChange={(e) => setMaxTime(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Weekly budget ($)</label>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Default servings</label>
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
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Fitness goal</label>
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Skill level</label>
            <select
              value={skill}
              onChange={(e) => setSkill(e.target.value as typeof skill)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
              <option>Professional</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingPrefs}
          className="w-full rounded-lg bg-emerald-800 py-2.5 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60 dark:bg-emerald-700"
        >
          {savingPrefs ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      <div className="lg:col-span-7 space-y-4">
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
          Saved Recipe Collection ({saved.length})
        </h2>
        {saved.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
            No saved recipes yet. Open any recipe and click Save Recipe to build your collection.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {saved.map((item) => (
              <div
                key={item.id}
                className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <Link to={`/app/recipes/${item.recipe.id}`} className="group block">
                  <RecipeVisual
                    title={item.recipe.title}
                    cuisine={item.recipe.cuisine}
                    category={item.recipe.category}
                    imageUrl={item.recipe.imageUrl}
                    accentTone={item.recipe.accentTone}
                  />
                </Link>
                <div className="p-4 flex items-start justify-between gap-2">
                  <div>
                    <Link
                      to={`/app/recipes/${item.recipe.id}`}
                      className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-emerald-800"
                    >
                      {item.recipe.title}
                    </Link>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {item.collection} · {item.recipe.totalTime} min · {item.recipe.nutrition.calories} kcal
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSaved(item.recipeId)}
                    className="p-1.5 text-slate-400 hover:text-red-600"
                    aria-label="Remove saved recipe"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
