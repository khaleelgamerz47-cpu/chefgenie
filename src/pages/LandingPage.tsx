import { Link } from 'react-router-dom';
import { ArrowRight, Globe, Heart, History, Moon, Sun } from 'lucide-react';
import { AppLogo } from '../components/AppLogo.tsx';
import { RecipeVisual } from '../components/RecipeVisual.tsx';
import { useTheme } from '../context/ThemeContext.tsx';

const SHOWCASE_RECIPES = [
  {
    title: 'Creamy Garlic Pasta',
    cuisine: 'Italian',
    time: '20 min',
    imageUrl: '/assets/recipes/discover_creamy_pasta_1798692665922.jpg',
    description: 'Silky parmesan fettuccine with fresh basil and cracked pepper.',
  },
  {
    title: 'Authentic Shoyu Ramen',
    cuisine: 'Japanese',
    time: '45 min',
    imageUrl: '/assets/recipes/discover_ramen_bowl_1798692665886.jpg',
    description: 'Savory soy broth topped with jammy egg, bok choy, and scallions.',
  },
  {
    title: 'Mexican Street Tacos',
    cuisine: 'Mexican',
    time: '25 min',
    imageUrl: '/assets/recipes/discover_street_tacos_1798692665866.jpg',
    description: 'Charred corn tortillas layered with lime, cilantro, and avocado crema.',
  },
  {
    title: 'Thai Green Curry',
    cuisine: 'Thai',
    time: '30 min',
    imageUrl: '/assets/recipes/discover_thai_green_curry_1798692665631.jpg',
    description: 'Fragrant coconut milk curry simmered with Thai basil and jasmine rice.',
  },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-white text-[#0d0d0d] dark:bg-[#212121] dark:text-[#ececec]">
      {/* Strict 3-zone top bar contract */}
      <header className="sticky top-0 z-30 border-b border-neutral-200 dark:border-white/10 bg-white/95 dark:bg-[#212121]/95 backdrop-blur">
        <div className="mx-auto flex flex-wrap min-h-16 max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8 py-2">
          <Link
            to="/"
            className="flex items-center gap-2 font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
          >
            <AppLogo className="h-9 w-9" />
            <span>ChefGenie</span>
          </Link>

          <nav className="flex flex-wrap items-center gap-4 sm:gap-7 text-sm font-medium text-neutral-600 dark:text-neutral-300">
            <Link to="/app" className="hover:text-[#0d0d0d] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Chat
            </Link>
            <Link to="/app/ingredients" className="hover:text-[#0d0d0d] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Ingredients
            </Link>
            <Link to="/app/dashboard" className="hover:text-[#0d0d0d] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Dashboard
            </Link>
            <Link to="/app/recipes" className="hover:text-[#0d0d0d] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Recipes
            </Link>
            <Link to="/app/nutrition" className="hover:text-[#0d0d0d] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Nutrition
            </Link>
            <Link to="/app/vision" className="hover:text-[#0d0d0d] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Scan Dish
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-white/10 transition-colors"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <Link
              to="/app"
              className="inline-flex items-center justify-center rounded-lg bg-[#0d0d0d] dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-[#0d0d0d] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              Start Cooking
            </Link>
          </div>
        </div>
      </header>

      {/* Hero split */}
      <section className="mx-auto max-w-[1200px] px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-3">
              Global Recipe Assistant · Live Web Search
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-semibold leading-[1.08] tracking-tight text-[#0d0d0d] dark:text-white">
              Ask for any recipe on earth. Cook it tonight.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-neutral-600 dark:text-neutral-300 max-w-xl">
              ChefGenie searches the live web to answer any recipe question with real dish photography, clear step-by-step instructions, saved chat history, and a complete personal kitchen dashboard.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/app"
                className="inline-flex items-center gap-2 rounded-lg bg-[#0d0d0d] dark:bg-white px-5 py-3 text-sm font-medium text-white dark:text-[#0d0d0d] hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                Open ChefGenie Chat
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/auth"
                className="inline-flex items-center rounded-lg border border-neutral-300 dark:border-white/20 px-5 py-3 text-sm font-medium text-[#0d0d0d] dark:text-white hover:bg-neutral-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                Sign In
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-neutral-200 dark:border-white/10 bg-neutral-100 dark:bg-neutral-900 h-full min-h-[280px] lg:min-h-[420px]">
              <img
                src="/assets/recipes/hero_culinary_table_1798520479590.jpg"
                alt="Freshly prepared global dishes laid out on a neutral stone kitchen counter"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* 3 crisp pillars */}
        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-8 pt-10 border-t border-neutral-200 dark:border-white/10">
          <div>
            <Globe className="h-5 w-5 text-neutral-800 dark:text-neutral-200 mb-3" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold">Live Internet Search</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
              Ask about any cuisine, classic dish, viral recipe, or random fridge ingredients and get verified recipes with clickable web sources and real photos.
            </p>
          </div>
          <div>
            <History className="h-5 w-5 text-neutral-800 dark:text-neutral-200 mb-3" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold">Persistent Chat History</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
              Every recipe conversation is organized by date in a clean sidebar—search, rename, delete, and jump right back in anytime.
            </p>
          </div>
          <div>
            <Heart className="h-5 w-5 text-neutral-800 dark:text-neutral-200 mb-3" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold">Complete User Dashboard</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
              Track saved recipes, 7-day meal plans, grocery lists, pantry stock, nutrition swaps, and food photo scans in one place.
            </p>
          </div>
        </div>
      </section>

      {/* Discover global recipes showcase */}
      <section className="mx-auto max-w-[1200px] px-5 sm:px-8 pb-20">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold">
              Discover popular cuisines
            </h2>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Tap into authentic recipes from around the world in one click.
            </p>
          </div>
          <Link
            to="/app"
            className="text-sm font-medium text-neutral-700 hover:text-[#0d0d0d] dark:text-neutral-300 dark:hover:text-white whitespace-nowrap shrink-0"
          >
            Explore in chat →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SHOWCASE_RECIPES.map((recipe) => (
            <Link
              key={recipe.title}
              to="/app"
              className="group overflow-hidden rounded-xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#2a2a2a] hover:border-neutral-400 dark:hover:border-white/25 transition-colors"
            >
              <RecipeVisual
                title={recipe.title}
                cuisine={recipe.cuisine}
                imageUrl={recipe.imageUrl}
                className="aspect-[4/3]"
              />
              <div className="p-4">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {recipe.cuisine} · {recipe.time}
                </p>
                <h3 className="mt-1 font-display text-base font-semibold">
                  {recipe.title}
                </h3>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">
                  {recipe.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <footer className="border-t border-neutral-200 dark:border-white/10">
        <div className="mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 max-w-[1200px] px-5 sm:px-8 py-8 text-sm text-neutral-500 dark:text-neutral-400">
          <p>ChefGenie · Global AI Recipe Chatbot & Kitchen Dashboard</p>
          <div className="flex items-center gap-6">
            <Link to="/app" className="hover:text-[#0d0d0d] dark:hover:text-white">Chat</Link>
            <Link to="/app/dashboard" className="hover:text-[#0d0d0d] dark:hover:text-white">Dashboard</Link>
            <Link to="/app/recipes" className="hover:text-[#0d0d0d] dark:hover:text-white">Recipes</Link>
            <Link to="/auth" className="hover:text-[#0d0d0d] dark:hover:text-white">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
