import { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  CornerDownRight,
  Edit3,
  Globe,
  Heart,
  Home,
  LayoutDashboard,
  Leaf,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Sun,
  Trash2,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { AppLogo } from '../components/AppLogo.tsx';
import { useWaterWave } from '../components/WaterWaveOverlay.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useChat } from '../context/ChatContext.tsx';
import { LANGUAGE_OPTIONS, useLanguage } from '../context/LanguageContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useToast } from '../components/ToastContext.tsx';
import type { Conversation } from '../types.ts';

const MEAL_TYPES = [
  { label: 'Breakfast', prompt: 'Give me an authentic and healthy Breakfast recipe with exact ingredients and steps.' },
  { label: 'Lunch', prompt: 'Give me a balanced, flavorful Lunch recipe ready in 30 minutes.' },
  { label: 'Dinner', prompt: 'Give me a comforting Dinner recipe with step-by-step instructions.' },
  { label: 'Snacks', prompt: 'Give me a crispy, tasty evening Snack recipe.' },
  { label: 'Desserts', prompt: 'Give me a classic homemade Dessert recipe with exact measurements.' },
  { label: 'Drinks', prompt: 'Give me a refreshing homemade Drink or Beverage recipe.' },
];

const DIETARY_FILTERS = [
  { label: 'Vegetarian', prompt: 'Give me a popular Vegetarian recipe with high flavor and exact steps.' },
  { label: 'High-Protein', prompt: 'Give me a High-Protein healthy meal recipe with estimated macros.' },
  { label: 'Low-Carb', prompt: 'Give me a satisfying Low-Carb dinner recipe.' },
  { label: 'Gluten-Free', prompt: 'Give me a naturally Gluten-Free flavorful recipe.' },
  { label: 'Vegan', prompt: 'Give me a delicious plant-based Vegan recipe.' },
  { label: 'Dairy-Free', prompt: 'Give me a rich and comforting Dairy-Free recipe.' },
];

const CUISINE_FILTERS = [
  { label: 'South Indian', prompt: 'Give me an authentic South Indian recipe (like Masala Dosa or Bisi Bele Bath).' },
  { label: 'North Indian', prompt: 'Give me an authentic North Indian recipe (like Butter Chicken or Paneer Tikka).' },
  { label: 'Chinese', prompt: 'Give me an authentic Chinese recipe (like Vegetable Hakka Noodles, Kung Pao Chicken, or Fried Rice) with exact measurements and steps.' },
  { label: 'Italian', prompt: 'Give me an authentic Italian pasta or pizza recipe.' },
  { label: 'Thai', prompt: 'Give me an aromatic Thai curry or stir-fry recipe.' },
  { label: 'Mexican', prompt: 'Give me a fresh Mexican tacos or burrito bowl recipe.' },
  { label: 'Japanese', prompt: 'Give me an authentic Japanese ramen or teriyaki recipe.' },
  { label: 'Mediterranean', prompt: 'Give me a healthy Mediterranean grain bowl or grilled recipe.' },
];

function groupConversationsByDate(
  list: Conversation[],
  labels: { today: string; yesterday: string; prev7Days: string; older: string }
): Array<{ label: string; items: Conversation[] }> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOfWeek = startOfToday - 7 * 86_400_000;

  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  for (const conv of list) {
    const ts = new Date(conv.updatedAt || conv.createdAt).getTime();
    if (ts >= startOfToday) today.push(conv);
    else if (ts >= startOfYesterday) yesterday.push(conv);
    else if (ts >= startOfWeek) week.push(conv);
    else older.push(conv);
  }

  return [
    { label: labels.today, items: today },
    { label: labels.yesterday, items: yesterday },
    { label: labels.prev7Days, items: week },
    { label: labels.older, items: older },
  ].filter((g) => g.items.length > 0);
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const {
    conversations,
    searchQuery,
    setSearchQuery,
    activeConvId,
    setActiveConvId,
    loadConversations,
    renameConversation,
    deleteConversation,
    startNewChat,
  } = useChat();
  const { language, setLanguage, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { triggerWave } = useWaterWave();
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMealType, setOpenMealType] = useState(false);
  const [openDietary, setOpenDietary] = useState(false);
  const [openCuisine, setOpenCuisine] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const mealTypeItems = useMemo(
    () => [
      { key: 'Breakfast', label: t.filters.mealTypes.breakfast, prompt: MEAL_TYPES[0].prompt },
      { key: 'Lunch', label: t.filters.mealTypes.lunch, prompt: MEAL_TYPES[1].prompt },
      { key: 'Dinner', label: t.filters.mealTypes.dinner, prompt: MEAL_TYPES[2].prompt },
      { key: 'Snacks', label: t.filters.mealTypes.snacks, prompt: MEAL_TYPES[3].prompt },
      { key: 'Desserts', label: t.filters.mealTypes.desserts, prompt: MEAL_TYPES[4].prompt },
      { key: 'Drinks', label: t.filters.mealTypes.drinks, prompt: MEAL_TYPES[5].prompt },
    ],
    [t]
  );

  const dietaryItems = useMemo(
    () => [
      { key: 'Vegetarian', label: t.filters.dietary.vegetarian, prompt: DIETARY_FILTERS[0].prompt },
      { key: 'High-Protein', label: t.filters.dietary.highProtein, prompt: DIETARY_FILTERS[1].prompt },
      { key: 'Low-Carb', label: t.filters.dietary.lowCarb, prompt: DIETARY_FILTERS[2].prompt },
      { key: 'Gluten-Free', label: t.filters.dietary.glutenFree, prompt: DIETARY_FILTERS[3].prompt },
      { key: 'Vegan', label: t.filters.dietary.vegan, prompt: DIETARY_FILTERS[4].prompt },
      { key: 'Dairy-Free', label: t.filters.dietary.dairyFree, prompt: DIETARY_FILTERS[5].prompt },
    ],
    [t]
  );

  const cuisineItems = useMemo(
    () => [
      { key: 'South Indian', label: t.filters.cuisines.southIndian, prompt: CUISINE_FILTERS[0].prompt },
      { key: 'North Indian', label: t.filters.cuisines.northIndian, prompt: CUISINE_FILTERS[1].prompt },
      { key: 'Chinese', label: t.filters.cuisines.chinese, prompt: CUISINE_FILTERS[2].prompt },
      { key: 'Italian', label: t.filters.cuisines.italian, prompt: CUISINE_FILTERS[3].prompt },
      { key: 'Thai', label: t.filters.cuisines.thai, prompt: CUISINE_FILTERS[4].prompt },
      { key: 'Mexican', label: t.filters.cuisines.mexican, prompt: CUISINE_FILTERS[5].prompt },
      { key: 'Japanese', label: t.filters.cuisines.japanese, prompt: CUISINE_FILTERS[6].prompt },
      { key: 'Mediterranean', label: t.filters.cuisines.mediterranean, prompt: CUISINE_FILTERS[7].prompt },
    ],
    [t]
  );

  const isChatRoute =
    location.pathname === '/app' ||
    location.pathname === '/app/chat' ||
    location.pathname.startsWith('/app/chat/');

  const topNavItems = [
    { to: '/app', label: t.navHome, icon: Home, end: true, activeBg: 'bg-[#1f2937] text-white dark:bg-white dark:text-slate-900', hoverTone: 'hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-500/20' },
    { to: '/app/ingredients', label: t.navIngredients, icon: Sparkles, wave: true, activeBg: 'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950', hoverTone: 'hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 dark:hover:bg-emerald-500/20' },
    { to: '/app/dashboard', label: t.navDashboard, icon: LayoutDashboard, activeBg: 'bg-indigo-700 text-white dark:bg-indigo-500 dark:text-white', hoverTone: 'hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-500/20' },
    { to: '/app/recipes', label: t.navRecipes, icon: UtensilsCrossed, activeBg: 'bg-amber-500 text-slate-950', hoverTone: 'hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800 dark:hover:bg-amber-500/20' },
    { to: '/app/meal-planner', label: t.navMealPlans, icon: CalendarDays, activeBg: 'bg-sky-700 text-white dark:bg-sky-500 dark:text-slate-950', hoverTone: 'hover:border-sky-400 hover:bg-sky-50 hover:text-sky-800 dark:hover:bg-sky-500/20' },
    { to: '/app/nutrition', label: t.navNutrition, icon: Scale, activeBg: 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-950', hoverTone: 'hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/15' },
    { to: '/app/grocery', label: t.navGroceries, icon: ShoppingBasket, activeBg: 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950', hoverTone: 'hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 dark:hover:bg-teal-500/20' },
    { to: '/app/vision', label: t.navScanDish, icon: Camera, activeBg: 'bg-[#2e3b35] text-white dark:bg-emerald-400 dark:text-slate-950', hoverTone: 'hover:border-teal-500 hover:bg-teal-50 hover:text-teal-800 dark:hover:bg-teal-500/20' },
    { to: '/app/saved', label: t.navSaved, icon: Heart, activeBg: 'bg-rose-600 text-white dark:bg-rose-500 dark:text-white', hoverTone: 'hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/20' },
    ...(user?.role === 'admin'
      ? [{ to: '/app/admin', label: t.navAdmin, icon: ShieldCheck, activeBg: 'bg-rose-700 text-white', hoverTone: 'hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700' }]
      : []),
  ];

  const groupedHistory = useMemo(
    () =>
      groupConversationsByDate(conversations, {
        today: t.today,
        yesterday: t.yesterday,
        prev7Days: t.prev7Days,
        older: t.older,
      }),
    [conversations, t]
  );

  const handleNewChat = () => {
    setSelectedFilter(null);
    startNewChat();
    setMobileOpen(false);
    navigate('/app');
  };

  const handleQuickFilter = (label: string, prompt: string) => {
    setSelectedFilter(label);
    setMobileOpen(false);
    navigate('/app', { state: { autoPrompt: prompt, triggerKey: Date.now() } });
  };

  const handleOpenConversation = (id: string) => {
    setActiveConvId(id);
    setMobileOpen(false);
    navigate(`/app/chat/${id}`);
  };

  const handleSaveRename = async (id: string) => {
    if (!renameDraft.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      await renameConversation(id, renameDraft);
      setRenamingId(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Rename failed', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteConversation(id);
      if (activeConvId === id || location.pathname === `/app/chat/${id}`) {
        navigate('/app');
      }
      notify('Chat deleted.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-[#171a23] rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Search + New Chat CTA */}
      <div className="p-3.5 space-y-2.5 border-b border-slate-100 dark:border-white/8">
        <div className="flex items-center justify-between lg:hidden pb-1">
          <span className="font-display font-semibold text-sm text-slate-900 dark:text-white">
            ChefGenie
          </span>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              setSearchQuery(val);
              void loadConversations(val);
            }}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-full bg-slate-100/90 dark:bg-white/6 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#635bff]/30 transition-all"
          />
        </div>

        <button
          type="button"
          onClick={handleNewChat}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#635bff] hover:bg-[#4f46e5] px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm hover:shadow-md transition-all active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>{t.newChat}</span>
        </button>
      </div>

      {/* Scrollable chat history + quick filters */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Chat History Section (Prominent at top of sidebar for BOTH signed-in & guest users) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {t.chatHistory}
            </span>
            {conversations.length > 0 && (
              <span className="text-[11px] font-semibold text-[#635bff] tabular-nums">
                {conversations.length}
              </span>
            )}
          </div>

          {groupedHistory.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-slate-500 dark:text-slate-400">
              {t.noChats}
            </p>
          ) : (
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-0.5">
              {groupedHistory.map((group) => (
                <div key={group.label} className="space-y-0.5">
                  <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {group.label}
                  </p>
                  {group.items.map((conv) => {
                    const isActive =
                      activeConvId === conv.id || location.pathname === `/app/chat/${conv.id}`;
                    return (
                      <div
                        key={conv.id}
                        onClick={() => renamingId !== conv.id && handleOpenConversation(conv.id)}
                        className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-[#635bff]/10 text-[#4f46e5] dark:bg-[#635bff]/20 dark:text-white font-semibold'
                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/6'
                        }`}
                      >
                        {renamingId === conv.id ? (
                          <div
                            className="flex flex-1 items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveRename(conv.id);
                                if (e.key === 'Escape') setRenamingId(null);
                              }}
                              className="min-w-0 flex-1 rounded bg-white dark:bg-slate-800 px-2 py-0.5 text-xs border border-slate-300 dark:border-slate-600"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveRename(conv.id)}
                              aria-label="Save title"
                              className="p-1 text-emerald-600 dark:text-emerald-400"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="truncate flex-1">{conv.title}</span>
                            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingId(conv.id);
                                  setRenameDraft(conv.title);
                                }}
                                aria-label="Rename chat"
                                className="rounded p-1 text-slate-400 hover:text-[#635bff]"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(conv.id);
                                }}
                                aria-label="Delete chat"
                                className="rounded p-1 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {!user && (
            <div className="mx-1 rounded-xl bg-slate-50 dark:bg-white/5 px-2.5 py-2 flex items-center justify-between gap-2">
              <span className="text-[10.5px] leading-snug text-slate-500 dark:text-slate-400">
                {t.syncHistoryHint}
              </span>
              <Link
                to="/auth"
                onClick={() => setMobileOpen(false)}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-white px-2 py-1 text-[10.5px] font-semibold text-white dark:text-slate-900 hover:bg-[#635bff] dark:hover:bg-amber-300 transition-colors"
              >
                <LogIn className="h-3 w-3" />
                {t.signIn}
              </Link>
            </div>
          )}
        </div>

        <div className="pt-2.5 border-t border-slate-100 dark:border-white/8 space-y-2">
          {/* Accordion 1: Cuisine (Open by default so Chinese + regional cuisines are immediately visible) */}
          <div>
            <button
              type="button"
              onClick={() => setOpenCuisine((v) => !v)}
              className={`w-full flex items-center justify-between gap-2 rounded-full px-3 py-2 text-xs font-semibold transition-all ${
                openCuisine
                  ? 'bg-emerald-100 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-200'
                  : 'text-slate-700 hover:bg-emerald-50 dark:text-slate-300 dark:hover:bg-white/6'
              }`}
            >
              <span className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {t.cuisines}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                  openCuisine ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openCuisine && (
              <div className="mt-1 pl-2 space-y-0.5">
                {cuisineItems.map((item) => {
                  const active = selectedFilter === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleQuickFilter(item.key, item.prompt)}
                      className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors text-left ${
                        active
                          ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200 font-semibold'
                          : 'text-slate-600 hover:bg-emerald-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/6 dark:hover:text-white'
                      }`}
                    >
                      <CornerDownRight className="h-3 w-3 shrink-0 opacity-60" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Accordion 2: Dietary Preferences */}
          <div>
            <button
              type="button"
              onClick={() => setOpenDietary((v) => !v)}
              className={`w-full flex items-center justify-between gap-2 rounded-full px-3 py-2 text-xs font-semibold transition-all ${
                openDietary
                  ? 'bg-amber-300 text-slate-900 shadow-xs hover:bg-amber-400/90'
                  : 'text-slate-700 hover:bg-amber-100/70 dark:text-slate-300 dark:hover:bg-amber-500/15'
              }`}
            >
              <span className="flex items-center gap-2">
                <Leaf className={`h-3.5 w-3.5 ${openDietary ? 'text-slate-900' : 'text-amber-500'}`} />
                {t.dietaryPrefs}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  openDietary ? 'rotate-180 text-slate-800' : 'text-slate-400'
                }`}
              />
            </button>
            {openDietary && (
              <div className="mt-1 pl-2 space-y-0.5">
                {dietaryItems.map((item) => {
                  const active = selectedFilter === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleQuickFilter(item.key, item.prompt)}
                      className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors text-left ${
                        active
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200 font-semibold'
                          : 'text-slate-600 hover:bg-amber-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/6 dark:hover:text-white'
                      }`}
                    >
                      <CornerDownRight className="h-3 w-3 shrink-0 opacity-60" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Accordion 3: Meal Type */}
          <div>
            <button
              type="button"
              onClick={() => setOpenMealType((v) => !v)}
              className={`w-full flex items-center justify-between gap-2 rounded-full px-3 py-2 text-xs font-semibold transition-all ${
                openMealType
                  ? 'bg-slate-100 text-slate-900 dark:bg-white/10 dark:text-white'
                  : 'text-slate-700 hover:bg-slate-100/70 dark:text-slate-300 dark:hover:bg-white/6'
              }`}
            >
              <span className="flex items-center gap-2">
                <Utensils className="h-3.5 w-3.5 text-[#635bff]" />
                {t.mealTypes}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                  openMealType ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openMealType && (
              <div className="mt-1 pl-2 space-y-0.5">
                {mealTypeItems.map((item) => {
                  const active = selectedFilter === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleQuickFilter(item.key, item.prompt)}
                      className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors text-left ${
                        active
                          ? 'bg-[#635bff]/10 text-[#4f46e5] dark:bg-[#635bff]/20 dark:text-[#b4b0ff] font-semibold'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/6 dark:hover:text-white'
                      }`}
                    >
                      <CornerDownRight className="h-3 w-3 shrink-0 opacity-60" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Saved profile quick link footer */}
      <div className="p-3 border-t border-slate-100 dark:border-white/8 bg-slate-50/70 dark:bg-white/[0.02]">
        <NavLink
          to="/app/saved"
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
              isActive
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/6 dark:hover:text-white'
            }`
          }
        >
          <Heart className="h-3.5 w-3.5 text-rose-500" />
          <span>{t.navSaved}</span>
        </NavLink>
      </div>
    </div>
  );

  const currentNavRoute =
    topNavItems.find((item) =>
      item.end
        ? location.pathname === item.to ||
          location.pathname === '/app/chat' ||
          location.pathname.startsWith('/app/chat/')
        : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
    )?.to ?? '/app';

  return (
    <div className="min-h-screen bg-[#f4f5f7] dark:bg-[#0f1117] text-[#111827] dark:text-[#f1f5f9] flex flex-col">
      {/* Top Navigation Header: All pills visible on Desktop; "Filters" Spin-Box on Mobile */}
      <header className="sticky top-0 z-40 shrink-0 bg-[#f4f5f7]/95 dark:bg-[#0f1117]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 lg:py-0 lg:h-16 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 lg:gap-3">
          <div className="flex items-center justify-between gap-2.5 w-full lg:w-auto">
            {/* Left: mobile sidebar toggle + brand mark */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open menu"
                className="lg:hidden flex h-9 w-9 items-center justify-center rounded-xl bg-white dark:bg-[#171a23] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-[#635bff] transition-colors"
              >
                <Menu className="h-4.5 w-4.5" />
              </button>

              <Link
                to="/app"
                onClick={handleNewChat}
                className="flex items-center gap-2.5 group whitespace-nowrap"
              >
                <AppLogo className="h-8 w-8 sm:h-9 sm:w-9 group-hover:scale-105 transition-transform" />
                <div className="leading-tight">
                  <p className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                    ChefGenie
                  </p>
                  <p className="hidden sm:block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {t.brandTag}
                  </p>
                </div>
              </Link>
            </div>

            {/* Utility Controls (Visible on Mobile Right-Side & Moved to Desktop Right-Side via lg:hidden / lg:flex) */}
            <div className="flex lg:hidden items-center gap-1.5 shrink-0">
              <div
                role="group"
                aria-label="Language selector"
                className="inline-flex items-center rounded-full bg-white dark:bg-[#171a23] border border-slate-200/90 dark:border-white/10 p-0.5 shadow-xs"
              >
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      title={opt.englishLabel}
                      onClick={() => setLanguage(opt.code)}
                      className={`rounded-full px-2 py-1 text-[11px] font-semibold transition-all whitespace-nowrap ${
                        active
                          ? 'bg-[#2e3b35] text-white dark:bg-emerald-500 dark:text-slate-950 shadow-xs'
                          : 'text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 dark:text-slate-300 dark:hover:bg-white/10'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={(e) => toggleTheme(e)}
                aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white dark:bg-[#171a23] border border-slate-200/90 dark:border-white/10 text-slate-600 dark:text-amber-300 shadow-xs"
              >
                {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>

              {user ? (
                <Link
                  to="/app/saved"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#635bff] to-indigo-700 text-xs font-bold text-white shadow-xs"
                >
                  {(user.name || user.email).slice(0, 1).toUpperCase()}
                </Link>
              ) : (
                <Link
                  to="/auth"
                  className="inline-flex items-center gap-1 rounded-full bg-[#111827] dark:bg-white dark:text-[#111827] px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap"
                >
                  <LogIn className="h-3 w-3" />
                  <span>{t.signIn}</span>
                </Link>
              )}
            </div>
          </div>

          {/* Mobile-Only Spin Box ("Filters") Containing All Header Navigation Options */}
          <div className="lg:hidden flex items-center gap-2 pt-1.5 border-t border-slate-200/70 dark:border-white/8">
            <label
              htmlFor="mobile-header-filters"
              className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 shrink-0"
            >
              Filters
            </label>
            <div className="relative flex-1">
              <select
                id="mobile-header-filters"
                aria-label="Filters"
                value={currentNavRoute}
                onChange={(e) => {
                  const target = e.target.value;
                  if (target === '/app/ingredients') {
                    triggerWave('ingredients');
                  }
                  navigate(target);
                }}
                className="w-full appearance-none rounded-xl bg-white dark:bg-[#171a23] border border-slate-200 dark:border-white/15 pl-3.5 pr-9 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 shadow-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/35"
              >
                {topNavItems.map((item) => (
                  <option key={item.to} value={item.to}>
                    {item.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none h-4 w-4 text-slate-500 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Desktop Only: All Header Pills Visible Directly */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-1.5 overflow-x-auto py-1"
          >
            {topNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={(e) => {
                    if (item.wave) {
                      triggerWave('ingredients', e);
                    }
                  }}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                      isActive
                        ? `${item.activeBg} shadow-sm`
                        : `bg-white/95 text-slate-700 border border-slate-200/80 dark:bg-[#171a23] dark:text-slate-300 dark:border-white/10 ${item.hoverTone}`
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Desktop Right: Language Switcher + Theme Toggle + Account */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Language selector"
              className="inline-flex items-center rounded-full bg-white dark:bg-[#171a23] border border-slate-200/90 dark:border-white/10 p-0.5 shadow-xs"
            >
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = language === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    title={opt.englishLabel}
                    onClick={() => setLanguage(opt.code)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all whitespace-nowrap ${
                      active
                        ? 'bg-[#2e3b35] text-white dark:bg-emerald-500 dark:text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 dark:text-slate-300 dark:hover:bg-white/10'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white dark:bg-[#171a23] border border-slate-200/90 dark:border-white/10 text-slate-600 dark:text-amber-300 hover:border-amber-400 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-500/15 transition-all shadow-xs"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5">
                <Link
                  to="/app/saved"
                  className="flex items-center gap-2 rounded-full bg-white dark:bg-[#171a23] border border-slate-200/90 dark:border-white/10 pl-1 pr-3 py-1 hover:border-[#635bff]/60 transition-all shadow-xs"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#635bff] to-indigo-700 text-xs font-bold text-white">
                    {(user.name || user.email).slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden xl:block text-xs font-semibold text-slate-800 dark:text-slate-200 max-w-[100px] truncate">
                    {user.name.split(' ')[0]}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/app');
                  }}
                  title={t.signOut}
                  aria-label={t.signOut}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white dark:bg-[#171a23] border border-slate-200/90 dark:border-white/10 text-slate-500 hover:border-rose-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-all shadow-xs"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111827] hover:bg-[#635bff] dark:bg-white dark:text-[#111827] dark:hover:bg-amber-300 px-4 py-2 text-xs font-semibold text-white transition-all shadow-xs whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{t.signIn}</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Shell */}
      <div className="flex-1 flex gap-4 p-3 sm:p-4 lg:p-5 max-w-[1600px] w-full mx-auto min-h-0">
        {/* Desktop Floating Rounded Sidebar */}
        <aside className="hidden lg:block w-[264px] shrink-0 sticky top-[84px] h-[calc(100vh-104px)]">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 w-[290px] max-w-[86vw] h-full p-2.5">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Active Workspace Pane */}
        <main
          className={
            isChatRoute
              ? 'flex-1 min-w-0 flex flex-col min-h-[calc(100vh-104px)]'
              : 'flex-1 min-w-0 bg-white dark:bg-[#171a23] rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-[0_2px_12px_rgba(15,23,42,0.04)] p-5 sm:p-7'
          }
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
