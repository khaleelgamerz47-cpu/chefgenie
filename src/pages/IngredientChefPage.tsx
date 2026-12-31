import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Package,
  Plus,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { useToast } from '../components/ToastContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { apiRequest } from '../lib/api.ts';

interface SuggestedRecipe {
  id: string;
  title: string;
  englishTitle: string;
  cuisine: string;
  prepTime: number;
  cookTime: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  estimatedCalories: number;
  matchScore: number;
  description: string;
  matchedIngredients: string[];
  missingIngredients: string[];
  quickSteps: string[];
  imageUrl: string | null;
  sourceUrl: string | null;
}

interface IngredientItem {
  value: string;
  labels: { en: string; hi: string; kn: string };
}

const INGREDIENT_GROUPS: Array<{
  id: 'vegetables' | 'proteinsDairy' | 'grainsNoodles' | 'spicesAromatics';
  chipActive: string;
  headerDot: string;
  items: IngredientItem[];
}> = [
  {
    id: 'vegetables',
    chipActive: 'bg-emerald-700 border-emerald-700 text-white',
    headerDot: 'bg-emerald-500',
    items: [
      { value: 'Onion', labels: { en: 'Onion', hi: 'प्याज़', kn: 'ಈರುಳ್ಳಿ' } },
      { value: 'Tomato', labels: { en: 'Tomato', hi: 'टमाटर', kn: 'ಟೊಮ್ಯಾಟೊ' } },
      { value: 'Potato', labels: { en: 'Potato', hi: 'आलू', kn: 'ಆಲೂಗಡ್ಡೆ' } },
      { value: 'Spinach', labels: { en: 'Spinach', hi: 'पालक', kn: 'ಪಾಲಕ್' } },
      { value: 'Bell Pepper', labels: { en: 'Bell Pepper', hi: 'शिमला मिर्च', kn: 'ಕ್ಯಾಪ್ಸಿಕಂ' } },
      { value: 'Cauliflower', labels: { en: 'Cauliflower', hi: 'फूलगोभी', kn: 'ಹೂಕೋಸು' } },
      { value: 'Green Peas', labels: { en: 'Green Peas', hi: 'हरी मटर', kn: 'ಹಸಿರು ಬಟಾಣಿ' } },
      { value: 'Carrot', labels: { en: 'Carrot', hi: 'गाजर', kn: 'ಕ್ಯಾರೆಟ್' } },
      { value: 'Broccoli', labels: { en: 'Broccoli', hi: 'ब्रोकली', kn: 'ಬ್ರೊಕೊಲಿ' } },
      { value: 'Mushroom', labels: { en: 'Mushroom', hi: 'मशरूम', kn: 'ಅಣಬೆ' } },
      { value: 'Cabbage', labels: { en: 'Cabbage', hi: 'पत्तागोभी', kn: 'ಎಲೆಕೋಸು' } },
      { value: 'Eggplant', labels: { en: 'Eggplant', hi: 'बैंगन', kn: 'ಬದನೆಕಾಯಿ' } },
    ],
  },
  {
    id: 'proteinsDairy',
    chipActive: 'bg-amber-500 border-amber-500 text-slate-950',
    headerDot: 'bg-amber-500',
    items: [
      { value: 'Paneer', labels: { en: 'Paneer', hi: 'पनीर', kn: 'ಪನೀರ್' } },
      { value: 'Eggs', labels: { en: 'Eggs', hi: 'अंडे', kn: 'ಮೊಟ್ಟೆ' } },
      { value: 'Chicken', labels: { en: 'Chicken', hi: 'चिकन', kn: 'ಚಿಕನ್' } },
      { value: 'Tofu', labels: { en: 'Tofu', hi: 'टोफू', kn: 'ಟೋಫು' } },
      { value: 'Yogurt / Curd', labels: { en: 'Yogurt / Curd', hi: 'दही', kn: 'ಮೊಸರು' } },
      { value: 'Milk', labels: { en: 'Milk', hi: 'दूध', kn: 'ಹಾಲು' } },
      { value: 'Butter', labels: { en: 'Butter', hi: 'मक्खन', kn: 'ಬೆಣ್ಣೆ' } },
      { value: 'Cheese', labels: { en: 'Cheese', hi: 'चीज़', kn: 'ಚೀಸ್' } },
      { value: 'Chickpeas', labels: { en: 'Chickpeas', hi: 'छोले', kn: 'ಕಡಲೆಕಾಳು' } },
      { value: 'Black Lentils', labels: { en: 'Black Lentils', hi: 'काली उड़द दाल', kn: 'ಉದ್ದಿನ ಬೇಳೆ' } },
      { value: 'Moong Dal', labels: { en: 'Moong Dal', hi: 'मूंग दाल', kn: 'ಹೆಸರು ಬೇಳೆ' } },
      { value: 'Toor Dal', labels: { en: 'Toor Dal', hi: 'तुअर दाल', kn: 'ತೊಗರಿ ಬೇಳೆ' } },
    ],
  },
  {
    id: 'grainsNoodles',
    chipActive: 'bg-indigo-600 border-indigo-600 text-white',
    headerDot: 'bg-indigo-500',
    items: [
      { value: 'Basmati Rice', labels: { en: 'Basmati Rice', hi: 'बासमती चावल', kn: 'ಬಾಸ್ಮತಿ ಅಕ್ಕಿ' } },
      { value: 'Wheat Flour (Atta)', labels: { en: 'Wheat Flour (Atta)', hi: 'गेहूं का आटा', kn: 'ಗೋಧಿ ಹಿಟ್ಟು' } },
      { value: 'Poha', labels: { en: 'Poha', hi: 'पोहा', kn: 'ಅವಲಕ್ಕಿ' } },
      { value: 'Rava / Sooji', labels: { en: 'Rava / Sooji', hi: 'सूजी / रवा', kn: 'ರವೆ' } },
      { value: 'Bread', labels: { en: 'Bread', hi: 'ब्रेड', kn: 'ಬ್ರೆಡ್' } },
      { value: 'Pasta', labels: { en: 'Pasta', hi: 'पास्ता', kn: 'ಪಾಸ್ತಾ' } },
      { value: 'Noodles', labels: { en: 'Noodles', hi: 'नूडल्स', kn: 'ನೂಡಲ್ಸ್' } },
      { value: 'Oats', labels: { en: 'Oats', hi: 'ओट्स', kn: 'ಓಟ್ಸ್' } },
      { value: 'Besan (Gram Flour)', labels: { en: 'Besan', hi: 'बेसन', kn: 'ಕಡಲೆ ಹಿಟ್ಟು' } },
      { value: 'Dosa Batter', labels: { en: 'Dosa Batter', hi: 'डोसा बैटर', kn: 'ದೋಸೆ ಹಿಟ್ಟು' } },
    ],
  },
  {
    id: 'spicesAromatics',
    chipActive: 'bg-teal-700 border-teal-700 text-white',
    headerDot: 'bg-teal-500',
    items: [
      { value: 'Garlic', labels: { en: 'Garlic', hi: 'लहसुन', kn: 'ಬೆಳ್ಳುಳ್ಳಿ' } },
      { value: 'Ginger', labels: { en: 'Ginger', hi: 'अदरक', kn: 'ಶುಂಠಿ' } },
      { value: 'Green Chili', labels: { en: 'Green Chili', hi: 'हरी मिर्च', kn: 'ಹಸಿರು ಮೆಣಸಿನಕಾಯಿ' } },
      { value: 'Coriander Leaves', labels: { en: 'Coriander Leaves', hi: 'धनिया पत्ती', kn: 'ಕೊತ್ತಂಬರಿ ಸೊಪ್ಪು' } },
      { value: 'Curry Leaves', labels: { en: 'Curry Leaves', hi: 'करी पत्ता', kn: 'ಕರಿಬೇವು' } },
      { value: 'Turmeric', labels: { en: 'Turmeric', hi: 'हल्दी', kn: 'ಅರಿಶಿನ' } },
      { value: 'Cumin Seeds', labels: { en: 'Cumin Seeds', hi: 'जीरा', kn: 'ಜೀರಿಗೆ' } },
      { value: 'Mustard Seeds', labels: { en: 'Mustard Seeds', hi: 'राई', kn: 'ಸಾಸಿವೆ' } },
      { value: 'Garam Masala', labels: { en: 'Garam Masala', hi: 'गरम मसाला', kn: 'ಗರಂ ಮಸಾಲಾ' } },
      { value: 'Red Chili Powder', labels: { en: 'Red Chili Powder', hi: 'लाल मिर्च पाउडर', kn: 'ಖಾರದ ಪುಡಿ' } },
      { value: 'Lemon', labels: { en: 'Lemon', hi: 'नींबू', kn: 'ನಿಂಬೆಹಣ್ಣು' } },
      { value: 'Coconut', labels: { en: 'Coconut', hi: 'नारियल', kn: 'ತೆಂಗಿನಕಾಯಿ' } },
    ],
  },
];

const LABEL_MAP = new Map<string, { en: string; hi: string; kn: string }>();
for (const g of INGREDIENT_GROUPS) {
  for (const it of g.items) {
    LABEL_MAP.set(it.value.toLowerCase(), it.labels);
  }
}

export function IngredientChefPage() {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [selected, setSelected] = useState<string[]>(['Onion', 'Tomato', 'Potato']);
  const [customInput, setCustomInput] = useState('');
  const [dietary, setDietary] = useState('Flexible');
  const [mealType, setMealType] = useState('Any');
  const [maxTime, setMaxTime] = useState<number>(45);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SuggestedRecipe[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [importingPantry, setImportingPantry] = useState(false);

  const getDisplayName = (value: string) =>
    LABEL_MAP.get(value.toLowerCase())?.[language] ?? value;

  const toggleIngredient = (item: string) => {
    setSelected((prev) =>
      prev.some((x) => x.toLowerCase() === item.toLowerCase())
        ? prev.filter((x) => x.toLowerCase() !== item.toLowerCase())
        : [...prev, item]
    );
  };

  const handleAddCustom = (e: FormEvent) => {
    e.preventDefault();
    const parts = customInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setSelected((prev) => {
      const existing = new Set(prev.map((x) => x.toLowerCase()));
      const additions = parts.filter((p) => !existing.has(p.toLowerCase()));
      return [...prev, ...additions];
    });
    setCustomInput('');
  };

  const handleImportPantry = async () => {
    if (!user) {
      notify(t.signInPrompt, 'info');
      return;
    }
    setImportingPantry(true);
    try {
      const res = await apiRequest<{ items: Array<{ name: string }> }>('/api/pantry');
      const names = res.items.map((i) => i.name).filter(Boolean);
      if (names.length === 0) {
        notify('Your pantry list is empty right now.', 'info');
      } else {
        setSelected((prev) => {
          const existing = new Set(prev.map((x) => x.toLowerCase()));
          const additions = names.filter((n) => !existing.has(n.toLowerCase()));
          return [...prev, ...additions].slice(0, 30);
        });
        notify(`${names.length} pantry item(s) added.`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load pantry items.', 'error');
    } finally {
      setImportingPantry(false);
    }
  };

  const handleFindRecipes = async () => {
    if (selected.length === 0) {
      notify(t.ingEmptyHint, 'error');
      return;
    }
    setLoading(true);
    setResults([]);
    try {
      const res = await apiRequest<{ recipes: SuggestedRecipe[] }>('/api/ingredients/suggest', {
        method: 'POST',
        body: JSON.stringify({
          ingredients: selected,
          dietaryPreference: dietary,
          mealType,
          maxTime,
          language,
        }),
      });
      setResults(res.recipes);
      if (res.recipes[0]) setExpandedId(res.recipes[0].id);
      notify(`${res.recipes.length} ${t.ingResultsTitle}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to match recipes.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAskInChat = (recipe: SuggestedRecipe) => {
    const prompt =
      language === 'hi'
        ? `${recipe.title} (${recipe.englishTitle}) की पूरी रेसिपी दें। मेरे पास ये सामग्री है: ${selected.join(', ')}।`
        : language === 'kn'
          ? `${recipe.title} (${recipe.englishTitle}) ಸಂಪೂರ್ಣ ರೆಸಿಪಿ ನೀಡಿ. ನನ್ನ ಬಳಿ ಈ ಪದಾರ್ಥಗಳಿವೆ: ${selected.join(', ')}.`
          : `Give me the full step-by-step recipe for ${recipe.englishTitle} using the ingredients I have (${selected.join(', ')}). Include measurements, cooking tips, and exact timing.`;
    navigate('/app', { state: { autoPrompt: prompt, triggerKey: Date.now() } });
  };

  return (
    <div className="space-y-6 animate-wave-enter">
      {/* Header Banner */}
      <section className="rounded-2xl bg-gradient-to-r from-[#2e3b35] via-emerald-800 to-teal-800 p-6 text-white shadow-[0_8px_24px_rgba(16,80,60,0.22)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {t.ingTitle}
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100/95 max-w-2xl leading-relaxed">
            {t.ingSubtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={handleImportPantry}
          disabled={importingPantry}
          className="inline-flex items-center gap-2 rounded-full bg-amber-300 hover:bg-white text-slate-950 px-4 py-2.5 text-xs font-bold shadow-sm hover:shadow-md transition-all whitespace-nowrap self-start sm:self-center shrink-0"
        >
          <Package className="h-4 w-4 text-emerald-900" />
          {importingPantry ? t.ingImporting : t.ingImportPantry}
        </button>
      </section>

      {/* Selected Ingredients + Type Custom + Filters */}
      <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <form onSubmit={handleAddCustom} className="flex flex-1 gap-2">
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder={t.ingCustomPlaceholder}
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1e2230] px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-indigo-700 dark:hover:bg-amber-300 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              {t.ingAddBtn}
            </button>
          </form>

          <button
            type="button"
            onClick={handleFindRecipes}
            disabled={loading || selected.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-slate-950 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:shadow-md disabled:opacity-50 transition-all whitespace-nowrap"
          >
            <Sparkles className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? t.ingFindingBtn : t.ingFindBtn}
          </button>
        </div>

        {/* Active ingredient chips */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t.ingSelectedLabel} ({selected.length})
            </p>
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => setSelected([])}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15 transition-colors"
              >
                <Trash2 className="h-3 w-3" />
                {t.ingClearAll}
              </button>
            )}
          </div>
          {selected.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 italic">
              {t.ingEmptyHint}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {selected.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleIngredient(item)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2e3b35] text-white hover:bg-rose-700 px-3 py-1 text-xs font-semibold shadow-xs transition-colors"
                >
                  <span>{getDisplayName(item)}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Optional preferences */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200/70 dark:border-white/8">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1">
            <span>{t.ingDietaryLabel}</span>
            <select
              value={dietary}
              onChange={(e) => setDietary(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1e2230] px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
            >
              <option value="Flexible">Flexible</option>
              <option value="Vegetarian">{t.filters.dietary.vegetarian}</option>
              <option value="Vegan">{t.filters.dietary.vegan}</option>
              <option value="High-Protein">{t.filters.dietary.highProtein}</option>
              <option value="Low-Carb">{t.filters.dietary.lowCarb}</option>
              <option value="Gluten-Free">{t.filters.dietary.glutenFree}</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1">
            <span>{t.ingMealTypeLabel}</span>
            <select
              value={mealType}
              onChange={(e) => setMealType(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1e2230] px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
            >
              <option value="Any">Any</option>
              <option value="Breakfast">{t.filters.mealTypes.breakfast}</option>
              <option value="Lunch">{t.filters.mealTypes.lunch}</option>
              <option value="Dinner">{t.filters.mealTypes.dinner}</option>
              <option value="Snacks">{t.filters.mealTypes.snacks}</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1">
            <span>
              {t.ingMaxTimeLabel} ({maxTime} {t.minUnit})
            </span>
            <input
              type="range"
              min={15}
              max={90}
              step={5}
              value={maxTime}
              onChange={(e) => setMaxTime(Number(e.target.value))}
              className="w-full accent-emerald-600 mt-2"
            />
          </label>
        </div>
      </section>

      {/* Categorized Quick-Select Ingredient Picker */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {INGREDIENT_GROUPS.map((group) => (
          <div
            key={group.id}
            className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1e2230] p-4 space-y-3"
          >
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${group.headerDot}`} />
              {t.ingCategories[group.id]}
            </h3>
            <div className="flex flex-wrap gap-2">
              {group.items.map((item) => {
                const isSelected = selected.some(
                  (x) => x.toLowerCase() === item.value.toLowerCase()
                );
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => toggleIngredient(item.value)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                      isSelected
                        ? `${group.chipActive} shadow-xs`
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 dark:bg-white/5 dark:border-white/10 dark:text-slate-300 dark:hover:bg-emerald-500/20'
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3" />}
                    {item.labels[language]}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      {/* Interactive Recipe Results */}
      {results.length > 0 && (
        <section className="space-y-4 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Utensils className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              {t.ingResultsTitle} ({results.length})
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t.ingResultsHint}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {results.map((recipe) => {
              const isOpen = expandedId === recipe.id;
              const isEasy = recipe.difficulty === 'Easy';
              return (
                <article
                  key={recipe.id}
                  className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1e2230] overflow-hidden shadow-xs hover:shadow-md hover:border-emerald-500/50 transition-all flex flex-col"
                >
                  {recipe.imageUrl && (
                    <div className="relative aspect-[16/9] w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <img
                        src={recipe.imageUrl}
                        alt={recipe.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}

                  <div className="p-5 flex flex-col flex-1 gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                          {recipe.cuisine}
                        </p>
                        <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white leading-snug">
                          {recipe.title}
                        </h4>
                      </div>
                      <span className="shrink-0 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 text-xs font-bold tabular-nums">
                        {recipe.matchScore}% {t.ingMatchLabel}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {recipe.description}
                    </p>

                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-teal-600 to-emerald-500 transition-all"
                        style={{ width: `${recipe.matchScore}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-white/8 px-2 py-1 tabular-nums">
                        <Clock className="h-3 w-3 text-indigo-500" />
                        {recipe.prepTime + recipe.cookTime} {t.minUnit}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-white/8 px-2 py-1 tabular-nums">
                        <Flame className="h-3 w-3 text-amber-500" />
                        ~{recipe.estimatedCalories} {t.kcalUnit}
                      </span>
                      <span
                        className={`rounded-md px-2 py-1 font-semibold ${
                          isEasy
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                        }`}
                      >
                        {t.difficultyLabels[recipe.difficulty] ?? recipe.difficulty}
                      </span>
                    </div>

                    <div className="space-y-2 pt-1 text-xs">
                      <div className="flex flex-wrap gap-1.5 items-center">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                          {t.ingYouHave}
                        </span>
                        {recipe.matchedIngredients.map((m) => (
                          <span
                            key={m}
                            className="rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 px-2 py-0.5 text-[11px]"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                      {recipe.missingIngredients.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 items-center">
                          <span className="font-semibold text-amber-700 dark:text-amber-300">
                            {t.ingOptionalExtra}
                          </span>
                          {recipe.missingIngredients.map((m) => (
                            <span
                              key={m}
                              className="rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 px-2 py-0.5 text-[11px]"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {isOpen && recipe.quickSteps.length > 0 && (
                      <ol className="list-decimal list-inside space-y-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] p-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {recipe.quickSteps.map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ol>
                    )}

                    <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-white/8">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : recipe.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/15 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        {isOpen ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" />
                            {t.ingHideSteps}
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" />
                            {t.ingQuickSteps}
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAskInChat(recipe)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#2e3b35] hover:bg-amber-400 hover:text-slate-950 px-4 py-1.5 text-xs font-bold text-white shadow-xs transition-all"
                      >
                        <span>{t.askChefGenie}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
