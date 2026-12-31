import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { RecipeVisual } from '../components/RecipeVisual.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { Recipe, RecommendedRecipe } from '../types.ts';

const CUISINES = ['All', 'Indian', 'Chinese', 'Mediterranean', 'Continental', 'East Asian', 'Italian', 'Mexican', 'Middle Eastern'];
const DIETS = ['All', 'Vegetarian', 'Vegan', 'Gluten-Free', 'High-Protein', 'Quick', 'Budget-Friendly'];
const CATEGORIES = ['All', 'Breakfast', 'Lunch', 'Dinner', 'Snack'];

export function RecipesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'discover' | 'recommended'>('discover');
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recommended, setRecommended] = useState<RecommendedRecipe[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [dietary, setDietary] = useState('All');
  const [category, setCategory] = useState('All');
  const [maxTime, setMaxTime] = useState('');
  const [ingredientsFilter, setIngredientsFilter] = useState('');

  const fetchRecipes = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (cuisine !== 'All') qs.set('cuisine', cuisine);
      if (dietary !== 'All') qs.set('dietary', dietary);
      if (category !== 'All') qs.set('category', category);
      if (maxTime) qs.set('maxTime', maxTime);
      if (ingredientsFilter.trim()) qs.set('ingredients', ingredientsFilter.trim());
      const res = await apiRequest<{ recipes: Recipe[] }>(`/api/recipes?${qs.toString()}`);
      setRecipes(res.recipes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecipes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuisine, dietary, category, maxTime]);

  useEffect(() => {
    if (user && tab === 'recommended') {
      setLoading(true);
      apiRequest<{ recommendations: RecommendedRecipe[] }>('/api/recipes/recommendations/me?limit=12')
        .then((res) => setRecommended(res.recommendations))
        .finally(() => setLoading(false));
    }
  }, [user, tab]);

  return (
    <div className="space-y-6">
      {/* Header & tab switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Recipe Discovery
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Filter by cuisine, cooking time, diet, or pantry ingredients.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'discover'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All Recipes
          </button>
          <button
            type="button"
            onClick={() => setTab('recommended')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'recommended'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            For You
          </button>
        </div>
      </div>

      {tab === 'discover' ? (
        <>
          {/* Search & filter bar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchRecipes()}
                  placeholder="Search dish name, spice, or cuisine..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="md:col-span-5">
                <input
                  type="text"
                  value={ingredientsFilter}
                  onChange={(e) => setIngredientsFilter(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchRecipes()}
                  placeholder="Ingredients you have (e.g. tomato, rice, chickpeas)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={fetchRecipes}
                className="md:col-span-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700 dark:hover:bg-emerald-600 transition-colors"
              >
                Search
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <select
                value={cuisine}
                onChange={(e) => setCuisine(e.target.value)}
                aria-label="Filter by cuisine"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
              >
                {CUISINES.map((c) => (
                  <option key={c} value={c}>{c === 'All' ? 'All Cuisines' : c}</option>
                ))}
              </select>
              <select
                value={dietary}
                onChange={(e) => setDietary(e.target.value)}
                aria-label="Filter by dietary tag"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
              >
                {DIETS.map((d) => (
                  <option key={d} value={d}>{d === 'All' ? 'All Diets' : d}</option>
                ))}
              </select>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Filter by meal category"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c === 'All' ? 'All Meals' : c}</option>
                ))}
              </select>
              <select
                value={maxTime}
                onChange={(e) => setMaxTime(e.target.value)}
                aria-label="Filter by max cooking time"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="">Any time</option>
                <option value="20">Under 20 min</option>
                <option value="30">Under 30 min</option>
                <option value="45">Under 45 min</option>
              </select>
            </div>
          </div>

          {/* Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 animate-pulse" />
              ))}
            </div>
          ) : recipes.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No recipes match your current filters. Try widening the time limit or clearing search terms.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {recipes.map((recipe) => (
                <Link
                  key={recipe.id}
                  to={`/app/recipes/${recipe.id}`}
                  className="group overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col"
                >
                  <RecipeVisual
                    title={recipe.title}
                    cuisine={recipe.cuisine}
                    category={recipe.category}
                    imageUrl={recipe.imageUrl}
                    accentTone={recipe.accentTone}
                  />
                  <div className="p-4 flex-1 flex flex-col">
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {recipe.cuisine} · {recipe.totalTime} min · {recipe.nutrition.calories} kcal · {recipe.ratingAvg.toFixed(1)}★
                    </p>
                    <h3 className="mt-1.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100 group-hover:text-emerald-800 dark:group-hover:text-emerald-400">
                      {recipe.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 flex-1">
                      {recipe.description}
                    </p>
                    <p className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {recipe.dietaryTags.join(' · ')}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </>
      ) : !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
          <p className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Personalized Recommendations
          </p>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Sign in so our hybrid engine can match recipes against your dietary profile, pantry items, ratings, and strictly exclude allergens.
          </p>
          <Link
            to="/auth"
            className="mt-5 inline-flex rounded-lg bg-emerald-800 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700"
          >
            Sign In
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {recommended.map(({ recipe, matchReasons, pantryMatches }) => (
            <Link
              key={recipe.id}
              to={`/app/recipes/${recipe.id}`}
              className="group overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-700 transition-colors"
            >
              <RecipeVisual
                title={recipe.title}
                cuisine={recipe.cuisine}
                category={recipe.category}
                imageUrl={recipe.imageUrl}
                accentTone={recipe.accentTone}
              />
              <div className="p-4">
                <p className="text-xs text-emerald-800 dark:text-emerald-400 truncate">
                  {matchReasons.slice(0, 2).join(' · ')}
                </p>
                <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  {recipe.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {recipe.totalTime} min · {recipe.nutrition.calories} kcal · {recipe.nutrition.protein}g protein
                </p>
                {pantryMatches.length > 0 && (
                  <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-400">
                    In pantry: {pantryMatches.join(', ')}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
