import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Camera,
  Heart,
  MessageSquare,
  Scale,
  ShoppingBasket,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { RecipeVisual } from '../components/RecipeVisual.tsx';
import { useWaterWave } from '../components/WaterWaveOverlay.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useChat } from '../context/ChatContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { Recipe, RecommendedRecipe } from '../types.ts';

interface OverviewStats {
  totalRecipes: number;
  savedRecipes: number;
  pantryItems: number;
  mealPlans: number;
  groceryLists: number;
  conversations: number;
  maintenanceNotice?: string;
}

const FEATURED_FALLBACK_IMAGES = [
  '/assets/recipes/discover_creamy_pasta_1798692665922.jpg',
  '/assets/recipes/discover_ramen_bowl_1798692665886.jpg',
  '/assets/recipes/discover_street_tacos_1798692665866.jpg',
  '/assets/recipes/discover_thai_green_curry_1798692665631.jpg',
];

export function DashboardPage() {
  const { user, preferences } = useAuth();
  const { conversations } = useChat();
  const { t, locale } = useLanguage();
  const { triggerWave } = useWaterWave();
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [recommended, setRecommended] = useState<RecommendedRecipe[]>([]);
  const [fallbackRecipes, setFallbackRecipes] = useState<Recipe[]>([]);

  useEffect(() => {
    apiRequest<OverviewStats>('/api/overview/stats')
      .then(setStats)
      .catch(() => {});

    if (user) {
      apiRequest<{ recommendations: RecommendedRecipe[] }>('/api/recipes/recommendations/me?limit=4')
        .then((res) => setRecommended(res.recommendations))
        .catch(() => {});
    } else {
      apiRequest<{ recipes: Recipe[] }>('/api/recipes')
        .then((res) => setFallbackRecipes(res.recipes.slice(0, 4)))
        .catch(() => {});
    }
  }, [user]);

  const metricCells = [
    {
      label: t.chatHistory,
      value: user ? conversations.length : 0,
      sub: t.dashSyncedThreads,
      accent: 'text-indigo-700 dark:text-indigo-300',
      bg: 'bg-indigo-50 dark:bg-indigo-500/15',
    },
    {
      label: t.navSaved,
      value: user ? stats?.savedRecipes ?? 0 : 0,
      sub: t.dashPersonalCookbook,
      accent: 'text-rose-700 dark:text-rose-400',
      bg: 'bg-rose-50 dark:bg-rose-500/15',
    },
    {
      label: t.navMealPlans,
      value: user ? stats?.mealPlans ?? 0 : 0,
      sub: t.dashWeeklySchedules,
      accent: 'text-amber-700 dark:text-amber-400',
      bg: 'bg-amber-50 dark:bg-amber-500/15',
    },
    {
      label: t.dashPantryItems,
      value: user ? stats?.pantryItems ?? 0 : 0,
      sub: `${stats?.groceryLists ?? 0} ${t.navGroceries}`,
      accent: 'text-emerald-700 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-500/15',
    },
  ];

  const tools = [
    {
      to: '/app',
      title: t.navHome,
      desc: t.heroSubtitle,
      icon: MessageSquare,
      tile: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
      hoverBorder: 'hover:border-indigo-400',
      wave: false,
    },
    {
      to: '/app/ingredients',
      title: t.navIngredients,
      desc: t.ingSubtitle,
      icon: Sparkles,
      tile: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
      hoverBorder: 'hover:border-emerald-400',
      wave: true,
    },
    {
      to: '/app/meal-planner',
      title: t.navMealPlans,
      desc: t.dashWeeklySchedules,
      icon: CalendarDays,
      tile: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
      hoverBorder: 'hover:border-amber-400/70',
      wave: false,
    },
    {
      to: '/app/grocery',
      title: t.navGroceries,
      desc: 'Auto-built shopping lists & live pantry tracker',
      icon: ShoppingBasket,
      tile: 'bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300',
      hoverBorder: 'hover:border-teal-400/70',
      wave: false,
    },
    {
      to: '/app/nutrition',
      title: t.navNutrition,
      desc: 'Macro estimates & smart ingredient swaps',
      icon: Scale,
      tile: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
      hoverBorder: 'hover:border-sky-400/70',
      wave: false,
    },
    {
      to: '/app/vision',
      title: t.navScanDish,
      desc: t.visSubtitle,
      icon: Camera,
      tile: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
      hoverBorder: 'hover:border-violet-400/70',
      wave: false,
    },
    {
      to: '/app/saved',
      title: t.navSaved,
      desc: t.signInPrompt,
      icon: Heart,
      tile: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
      hoverBorder: 'hover:border-rose-400/70',
      wave: false,
    },
  ];

  const cardsToShow: Array<{ recipe: Recipe; reason?: string; imgFallback?: string }> = user
    ? recommended.map((r, i) => ({
        recipe: r.recipe,
        reason: r.matchReasons[0],
        imgFallback: FEATURED_FALLBACK_IMAGES[i % FEATURED_FALLBACK_IMAGES.length],
      }))
    : fallbackRecipes.map((r, i) => ({
        recipe: r,
        reason: `${r.cuisine} · ${r.totalTime} min`,
        imgFallback: FEATURED_FALLBACK_IMAGES[i % FEATURED_FALLBACK_IMAGES.length],
      }));

  return (
    <div className="space-y-8">
      {stats?.maintenanceNotice && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          {stats.maintenanceNotice}
        </div>
      )}

      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-100 dark:border-white/10">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {user && preferences
              ? `${preferences.dietaryPreference} · ${preferences.dailyCalorieTarget} ${t.kcalUnit} · ${preferences.maxCookingTime} ${t.minUnit}`
              : t.dashGuestHint}
          </p>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {user ? `${user.name.split(' ')[0]} — ${t.dashTitle}` : t.dashTitle}
          </h2>
        </div>
        <Link
          to={user ? '/app' : '/auth'}
          className="inline-flex items-center gap-2 rounded-full bg-[#635bff] hover:bg-[#4f46e5] px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:shadow-md transition-all whitespace-nowrap self-start sm:self-auto"
        >
          <span>{user ? t.newChat : t.signIn}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      {/* Colored KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {metricCells.map((m) => (
          <div
            key={m.label}
            className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-5 hover:border-[#635bff]/40 transition-colors"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{m.label}</p>
            <p className={`mt-2 font-display text-3xl font-bold tabular-nums ${m.accent}`}>
              {m.value}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{m.sub}</p>
          </div>
        ))}
      </section>

      {/* Interactive Kitchen Tool Cards */}
      <section>
        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-4">
          {t.dashToolsTitle}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tools.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={(e) => {
                  if (item.wave) triggerWave('ingredients', e);
                }}
                className={`group rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1e2230] p-5 hover:-translate-y-0.5 hover:shadow-md transition-all ${item.hoverBorder}`}
              >
                <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl mb-3.5 ${item.tile}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h4 className="font-display text-base font-bold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">
                  {item.title}
                </h4>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                  {item.desc}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent chat history */}
      <section>
        <div className="flex items-end justify-between gap-4 mb-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t.dashRecentChats}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.dashRecentSubtitle}
            </p>
          </div>
          <Link
            to="/app"
            className="rounded-full bg-indigo-50 dark:bg-indigo-500/15 hover:bg-[#635bff] hover:text-white px-3.5 py-1.5 text-xs font-semibold text-[#4f46e5] dark:text-indigo-300 transition-all whitespace-nowrap"
          >
            {t.newChat} →
          </Link>
        </div>

        {!user ? (
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-6 text-sm text-slate-600 dark:text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span>{t.signInPrompt}</span>
            <Link
              to="/auth"
              className="inline-flex items-center justify-center rounded-full bg-[#111827] hover:bg-[#635bff] dark:bg-white dark:text-[#111827] px-5 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
            >
              {t.signIn}
            </Link>
          </div>
        ) : conversations.length === 0 ? (
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-6 text-sm text-slate-600 dark:text-slate-400">
            {t.noChats}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1e2230] divide-y divide-slate-100 dark:divide-white/8 overflow-hidden">
            {conversations.slice(0, 6).map((conv) => (
              <Link
                key={conv.id}
                to={`/app/chat/${conv.id}`}
                className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-indigo-50/60 dark:hover:bg-white/5 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <MessageSquare className="h-4 w-4 shrink-0 text-[#635bff]" aria-hidden="true" />
                  <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {conv.title}
                  </span>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                  {conv.messageCount} {t.dashMsgsUnit} · {new Date(conv.updatedAt || conv.createdAt).toLocaleDateString(locale)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Recommended / featured recipes */}
      {cardsToShow.length > 0 && (
        <section>
          <div className="flex items-end justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {user ? t.recommendedTitle : t.dashFeaturedTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t.dashFeaturedSubtitle}
              </p>
            </div>
            <Link
              to="/app/recipes"
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-white/12 hover:border-[#635bff] hover:text-[#4f46e5] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap"
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              {t.browseCatalog}
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {cardsToShow.map(({ recipe, reason, imgFallback }) => (
              <Link
                key={recipe.id}
                to={`/app/recipes/${recipe.id}`}
                className="group overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1e2230] p-2 hover:-translate-y-1 hover:shadow-md hover:border-[#635bff]/50 transition-all"
              >
                <div className="overflow-hidden rounded-xl">
                  <RecipeVisual
                    title={recipe.title}
                    cuisine={recipe.cuisine}
                    category={recipe.category}
                    imageUrl={recipe.imageUrl || imgFallback}
                    accentTone={recipe.accentTone}
                  />
                </div>
                <div className="px-1.5 pt-3 pb-1">
                  <p className="text-[11px] font-medium text-[#635bff] dark:text-[#a5a0ff] truncate">
                    {reason}
                  </p>
                  <h4 className="mt-0.5 font-display text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                    {recipe.title}
                  </h4>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {recipe.totalTime} min · {recipe.nutrition.calories} kcal · ${recipe.estimatedCostPerServing.toFixed(2)}/srv
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
