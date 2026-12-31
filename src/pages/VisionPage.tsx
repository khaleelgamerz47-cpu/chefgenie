import { ChangeEvent, DragEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Flame,
  Lightbulb,
  ListChecks,
  Sparkles,
  Upload,
  Users,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import { RecipeVisual } from '../components/RecipeVisual.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { isImageFile, prepareUploadImage } from '../lib/imageUpload.ts';
import type { Recipe } from '../types.ts';

interface VisionAnalysis {
  dishName: string;
  englishDishName: string;
  foodCategory: string;
  cuisine: string;
  confidenceLevel: 'High' | 'Moderate' | 'Low';
  prepTimeMinutes: number;
  cookTimeMinutes: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  servings: string;
  visibleIngredients: string[];
  possibleHiddenIngredients: string[];
  keyIngredientsWithAmounts: string[];
  equipment: string[];
  cookingSteps: string[];
  chefTips: string[];
  estimatedCaloriesRange: string;
  uncertaintyNotes: string;
  suggestedRecipeIdeas: string[];
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? '').trim()).filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeVisionAnalysis(raw: Partial<VisionAnalysis> | null | undefined): VisionAnalysis {
  const dishName = typeof raw?.dishName === 'string' && raw.dishName.trim() ? raw.dishName.trim() : 'Analyzed Dish';
  const englishDishName =
    typeof raw?.englishDishName === 'string' && raw.englishDishName.trim()
      ? raw.englishDishName.trim()
      : dishName;

  return {
    dishName,
    englishDishName,
    foodCategory: typeof raw?.foodCategory === 'string' && raw.foodCategory.trim() ? raw.foodCategory.trim() : 'Main Dish',
    cuisine: typeof raw?.cuisine === 'string' && raw.cuisine.trim() ? raw.cuisine.trim() : 'Global',
    confidenceLevel:
      raw?.confidenceLevel === 'High' || raw?.confidenceLevel === 'Moderate' || raw?.confidenceLevel === 'Low'
        ? raw.confidenceLevel
        : 'Moderate',
    prepTimeMinutes: typeof raw?.prepTimeMinutes === 'number' && Number.isFinite(raw.prepTimeMinutes) ? raw.prepTimeMinutes : 15,
    cookTimeMinutes: typeof raw?.cookTimeMinutes === 'number' && Number.isFinite(raw.cookTimeMinutes) ? raw.cookTimeMinutes : 25,
    difficulty:
      raw?.difficulty === 'Easy' || raw?.difficulty === 'Medium' || raw?.difficulty === 'Hard'
        ? raw.difficulty
        : 'Medium',
    servings: typeof raw?.servings === 'string' && raw.servings.trim() ? raw.servings.trim() : '2–4 servings',
    visibleIngredients: toStringArray(raw?.visibleIngredients),
    possibleHiddenIngredients: toStringArray(raw?.possibleHiddenIngredients),
    keyIngredientsWithAmounts: toStringArray(raw?.keyIngredientsWithAmounts),
    equipment: toStringArray(raw?.equipment),
    cookingSteps: toStringArray(raw?.cookingSteps),
    chefTips: toStringArray(raw?.chefTips),
    estimatedCaloriesRange:
      typeof raw?.estimatedCaloriesRange === 'string' && raw.estimatedCaloriesRange.trim()
        ? raw.estimatedCaloriesRange.trim()
        : '300–450 kcal',
    uncertaintyNotes:
      typeof raw?.uncertaintyNotes === 'string' && raw.uncertaintyNotes.trim()
        ? raw.uncertaintyNotes.trim()
        : 'Visual estimates may vary based on exact portion size and cooking fats used.',
    suggestedRecipeIdeas: toStringArray(raw?.suggestedRecipeIdeas),
  };
}

export function VisionPage() {
  const { notify } = useToast();
  const { language, t } = useLanguage();
  const navigate = useNavigate();

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<VisionAnalysis | null>(null);
  const [matchedRecipes, setMatchedRecipes] = useState<Recipe[]>([]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const clearSelectedPhoto = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setFile(null);
    setPreviewUrl(null);
    setAnalysis(null);
    setMatchedRecipes([]);
  };

  const selectFile = async (picked?: File) => {
    if (!picked) return;
    if (!isImageFile(picked)) {
      notify('Please pick a valid photo (JPG, PNG, WEBP, or HEIC).', 'error');
      return;
    }
    setPreparingPhoto(true);
    try {
      const prepared = await prepareUploadImage(picked);
      if (prepared.file.size > 4_400_000) {
        if (prepared.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(prepared.previewUrl);
        }
        notify('Photo is too large even after compression. Please pick a smaller image under 4 MB.', 'error');
        return;
      }
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
      setFile(prepared.file);
      setPreviewUrl(prepared.previewUrl);
      setAnalysis(null);
      setMatchedRecipes([]);
    } catch {
      notify('Could not process that photo on this device. Please try another image.', 'error');
    } finally {
      setPreparingPhoto(false);
    }
  };

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    try {
      await selectFile(picked);
    } finally {
      e.target.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    void selectFile(e.dataTransfer.files?.[0]);
  };

  const handleAnalyze = async () => {
    if (!file || preparingPhoto) return;
    setAnalyzing(true);
    try {
      const form = new FormData();
      form.append('image', file, file.name || 'dish-photo.jpg');
      form.append('language', language);
      const res = await apiRequest<{ analysis?: Partial<VisionAnalysis>; matchedRecipes?: Recipe[] }>(
        '/api/vision/analyze',
        {
          method: 'POST',
          body: form,
        }
      );
      const safeAnalysis = normalizeVisionAnalysis(res?.analysis);
      const safeMatched = Array.isArray(res?.matchedRecipes) ? res.matchedRecipes.filter(Boolean) : [];
      setAnalysis(safeAnalysis);
      setMatchedRecipes(safeMatched);
      notify(safeAnalysis.dishName, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Analysis failed', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAskInChat = () => {
    if (!analysis) return;
    const ing = (analysis.visibleIngredients ?? []).slice(0, 8).join(', ');
    const prompt =
      language === 'hi'
        ? `${analysis.dishName} (${analysis.englishDishName}) की पूरी रेसिपी और पकाने की बारीक टिप्स बताएं। सामग्री: ${ing}।`
        : language === 'kn'
          ? `${analysis.dishName} (${analysis.englishDishName}) ಸಂಪೂರ್ಣ ರೆಸಿಪಿ ಮತ್ತು ಅಡುಗೆ ಸಲಹೆಗಳನ್ನು ತಿಳಿಸಿ. ಪದಾರ್ಥಗಳು: ${ing}.`
          : `Share the complete step-by-step recipe for ${analysis.englishDishName} (${analysis.cuisine}), including exact measurements, serving suggestions, and pro cooking tips. Detected ingredients: ${ing}.`;
    navigate('/app', { state: { autoPrompt: prompt, triggerKey: Date.now() } });
  };

  const confidenceTone =
    analysis?.confidenceLevel === 'High'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
      : analysis?.confidenceLevel === 'Moderate'
        ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
        : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/15';

  return (
    <div className="space-y-7 animate-wave-enter">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#2e3b35] via-[#344e41] to-teal-800 p-5 sm:p-6 text-white shadow-[0_8px_24px_rgba(46,59,53,0.18)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {t.visTitle}
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
            {t.visSubtitle}
          </p>
        </div>
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-xs shrink-0">
          <Camera className="h-6 w-6 text-amber-300" />
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Upload / Camera Capture Panel */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-[#1e2230] p-5 space-y-4">
          <input
            id="vision-browse-input"
            type="file"
            accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif"
            onChange={handleFile}
            className="sr-only"
          />
          <input
            id="vision-camera-input"
            type="file"
            accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif"
            capture="environment"
            onChange={handleFile}
            className="sr-only"
          />

          <div className="relative">
            <label
              htmlFor="vision-browse-input"
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed cursor-pointer p-5 min-h-[250px] sm:min-h-[270px] transition-all overflow-hidden relative bg-white dark:bg-[#171a23] ${
                dragging
                  ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/30 scale-[1.01]'
                  : 'border-slate-300 dark:border-slate-600 hover:border-teal-600 dark:hover:border-teal-400'
              }`}
            >
              {preparingPhoto ? (
                <div className="text-center space-y-2">
                  <Sparkles className="h-7 w-7 mx-auto text-teal-600 animate-spin" />
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Preparing photo...
                  </p>
                </div>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt={t.visTitle}
                  className="max-h-72 w-full object-cover rounded-xl"
                />
              ) : (
                <div className="text-center space-y-2.5">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                    <Upload className="h-6 w-6" />
                  </span>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {t.visDropLabel}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t.visCameraHint}</p>
                </div>
              )}
            </label>

            {previewUrl && !preparingPhoto && (
              <button
                type="button"
                onClick={clearSelectedPhoto}
                aria-label="Clear selected photo"
                className="absolute top-3 right-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/75 text-white hover:bg-rose-600 transition-colors shadow-sm"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label
              htmlFor="vision-browse-input"
              className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-white/8 border border-slate-200 dark:border-white/12 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 py-2.5 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-all select-none"
            >
              <Upload className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              {t.visChoosePhoto}
            </label>
            <label
              htmlFor="vision-camera-input"
              className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-white/8 border border-slate-200 dark:border-white/12 hover:border-amber-400 hover:text-amber-800 dark:hover:text-amber-300 py-2.5 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-all select-none"
            >
              <Camera className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              {t.visTakePhoto}
            </label>
          </div>

          <button
            type="button"
            disabled={!file || analyzing || preparingPhoto}
            onClick={handleAnalyze}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 py-3 px-4 text-sm font-bold text-white shadow-sm hover:shadow-md disabled:opacity-50 transition-all"
          >
            <Sparkles className={`h-4 w-4 ${analyzing ? 'animate-spin' : ''}`} />
            {analyzing ? t.visAnalyzing : t.visAnalyzeBtn}
          </button>
        </div>

        {/* Rich Cooking Details Results Panel */}
        <div className="lg:col-span-7">
          {analysis ? (
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1e2230] p-5 sm:p-6 space-y-5 shadow-xs">
              {/* Top Dish Identity */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 dark:border-white/10 pb-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-teal-700 dark:text-teal-300 uppercase tracking-wider">
                    {analysis.cuisine} · {analysis.foodCategory}
                  </p>
                  <h3 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white leading-tight">
                    {analysis.dishName}
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold shrink-0 self-start ${confidenceTone}`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t.visConfidence}: {analysis.confidenceLevel}
                </span>
              </div>

              {/* Meta KPI strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Clock className="h-3 w-3 text-indigo-500" />
                    {t.visPrepLabel}
                  </p>
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {analysis.prepTimeMinutes} {t.minUnit}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Utensils className="h-3 w-3 text-emerald-600" />
                    {t.visCookLabel}
                  </p>
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {analysis.cookTimeMinutes} {t.minUnit}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Users className="h-3 w-3 text-teal-600" />
                    {t.visServingsLabel}
                  </p>
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                    {analysis.servings}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Flame className="h-3 w-3 text-amber-500" />
                    {t.kcalUnit}
                  </p>
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                    {analysis.estimatedCaloriesRange}
                  </p>
                </div>
              </div>

              {/* Visible vs Hidden Ingredients */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-500/20 bg-emerald-50/60 dark:bg-emerald-500/5 p-3.5">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-2">
                    {t.visVisibleIng}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(analysis.visibleIngredients ?? []).map((item, idx) => (
                      <span
                        key={idx}
                        className="rounded-md bg-white dark:bg-white/10 border border-emerald-200/70 dark:border-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200/70 dark:border-amber-500/20 bg-amber-50/60 dark:bg-amber-500/5 p-3.5">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-300 mb-2">
                    {t.visHiddenIng}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(analysis.possibleHiddenIngredients ?? []).map((item, idx) => (
                      <span
                        key={idx}
                        className="rounded-md bg-white dark:bg-white/10 border border-amber-200/70 dark:border-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Ingredients With Estimated Amounts & Equipment */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-8 space-y-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ListChecks className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    {t.visKeyAmounts}
                  </p>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                    {(analysis.keyIngredientsWithAmounts ?? []).map((line, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-indigo-500 shrink-0" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="sm:col-span-4 space-y-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Wrench className="h-4 w-4 text-slate-500" />
                    {t.visEquipment}
                  </p>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {(analysis.equipment ?? []).map((eq, i) => (
                      <li key={i}>• {eq}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Step-by-Step Cooking Instructions */}
              {analysis.cookingSteps && analysis.cookingSteps.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {t.visCookingSteps}
                  </h4>
                  <ol className="space-y-2">
                    {analysis.cookingSteps.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-white/[0.04] p-3 text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 leading-relaxed"
                      >
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-700 text-white text-[11px] font-bold shrink-0">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Chef Tips */}
              {analysis.chefTips && analysis.chefTips.length > 0 && (
                <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-500/25 bg-indigo-50/70 dark:bg-indigo-500/10 p-4 space-y-1.5">
                  <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <Lightbulb className="h-4 w-4 text-amber-500" />
                    {t.visChefTips}
                  </p>
                  <ul className="space-y-1 text-xs text-indigo-950/90 dark:text-indigo-100/90">
                    {analysis.chefTips.map((tip, i) => (
                      <li key={i}>• {tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Uncertainty Note */}
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <span className="font-semibold">{t.visUncertainty}: </span>
                  {analysis.uncertaintyNotes}
                </div>
              </div>

              {/* Action bar: Related Ideas + Ask ChefGenie in Chat */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-white/10">
                <div className="flex flex-wrap gap-1.5">
                  {(analysis.suggestedRecipeIdeas ?? []).slice(0, 3).map((idea, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-slate-100 dark:bg-white/8 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300"
                    >
                      {idea}
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleAskInChat}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 hover:bg-amber-400 hover:text-slate-950 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:shadow-md transition-all whitespace-nowrap shrink-0"
                >
                  <span>{t.visAskFullRecipe}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 sm:p-14 text-center space-y-3 bg-slate-50/50 dark:bg-white/[0.02]">
              <Camera className="h-9 w-9 mx-auto text-teal-600/70" />
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                {t.visEmptyState}
              </p>
            </div>
          )}
        </div>
      </div>

      {(matchedRecipes ?? []).length > 0 && (
        <section className="space-y-4">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {t.visMatchingCatalog}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(matchedRecipes ?? []).map((r) => (
              <Link
                key={r.id}
                to={`/app/recipes/${r.id}`}
                className="group overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1e2230] p-2 hover:-translate-y-0.5 hover:shadow-md hover:border-teal-500/50 transition-all"
              >
                <div className="overflow-hidden rounded-xl">
                  <RecipeVisual
                    title={r.title}
                    cuisine={r.cuisine}
                    category={r.category}
                    imageUrl={r.imageUrl}
                    accentTone={r.accentTone}
                  />
                </div>
                <div className="px-1.5 pt-3 pb-1">
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                    {r.title}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {r.cuisine} · {r.totalTime} {t.minUnit} · {r.nutrition?.calories ?? 0} {t.kcalUnit}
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
