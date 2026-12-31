import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.tsx';
import { getCuratedTrendingFallback } from '../data/trendingIndiaFallback.ts';
import { apiRequest } from '../lib/api.ts';

export interface TrendingIndiaItem {
  id: string;
  rank: number;
  title: string;
  englishTitle: string;
  region: string;
  tagline: string;
  cookTime: number;
  calories: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  trendReason: string;
  imageUrl: string | null;
  fallbackImageUrl?: string;
  sourceUrl?: string;
}

interface TrendingIndiaResponse {
  refreshedAt: string;
  nextRefreshAt: string;
  ttlSeconds: number;
  language: 'en' | 'hi' | 'kn';
  source: 'live-hourly' | 'curated-hourly';
  recipes: TrendingIndiaItem[];
}

interface TrendingIndiaBannerProps {
  onAskChefGenie: (dish: TrendingIndiaItem) => void;
  askButtonLabel?: string;
  language?: 'en' | 'hi' | 'kn';
}

const AUTO_SWIPE_MS = 5000;
const HOURLY_REFRESH_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export function TrendingIndiaBanner({
  onAskChefGenie,
  askButtonLabel,
  language: propLang,
}: TrendingIndiaBannerProps) {
  const { language: ctxLang, t, locale } = useLanguage();
  const activeLang = propLang ?? ctxLang;

  const [recipes, setRecipes] = useState<TrendingIndiaItem[]>(() =>
    getCuratedTrendingFallback(activeLang)
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<string>(() => new Date().toISOString());
  const [progressKey, setProgressKey] = useState(0);
  const [usingFallbackSlides, setUsingFallbackSlides] = useState<Set<string>>(new Set());
  const [brokenImages, setBrokenImages] = useState<Set<string>>(new Set());
  const [retriedSlideUrls, setRetriedSlideUrls] = useState<Record<string, number>>({});

  const touchStartX = useRef<number | null>(null);
  const refreshedOnErrorRef = useRef(false);

  const applyFallbackDeck = useCallback((lang: 'en' | 'hi' | 'kn') => {
    const fallback = getCuratedTrendingFallback(lang);
    setRecipes(fallback);
    setRefreshedAt(new Date().toISOString());
    setBrokenImages(new Set());
    setUsingFallbackSlides(new Set());
    setRetriedSlideUrls({});
    setActiveIndex((prev) => (prev >= fallback.length ? 0 : prev));
  }, []);

  const loadTrending = useCallback(
    async (force = false) => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      try {
        if (force) {
          setRefreshing(true);
          setBrokenImages(new Set());
          setUsingFallbackSlides(new Set());
          setRetriedSlideUrls({});
        }
        const res = await apiRequest<TrendingIndiaResponse>(
          `/api/trending/india?lang=${activeLang}${force ? '&refresh=true' : ''}`,
          { signal: controller.signal }
        );

        if (Array.isArray(res?.recipes) && res.recipes.length > 0) {
          const usable = res.recipes.filter(
            (r) => Boolean(r.imageUrl) || Boolean(r.fallbackImageUrl)
          );
          if (usable.length > 0) {
            setRecipes(usable);
            setRefreshedAt(res.refreshedAt || new Date().toISOString());
            setBrokenImages(new Set());
            setUsingFallbackSlides(new Set());
            setRetriedSlideUrls({});
            setActiveIndex((prev) => (prev >= usable.length ? 0 : prev));
            return;
          }
        }
        applyFallbackDeck(activeLang);
      } catch {
        applyFallbackDeck(activeLang);
      } finally {
        window.clearTimeout(timeoutId);
        setRefreshing(false);
      }
    },
    [activeLang, applyFallbackDeck]
  );

  // Immediately show localized deck & re-fetch live trending every language switch and every hour
  useEffect(() => {
    refreshedOnErrorRef.current = false;
    applyFallbackDeck(activeLang);
    void loadTrending(false);
    const interval = setInterval(() => {
      void loadTrending(false);
    }, HOURLY_REFRESH_MS);
    return () => clearInterval(interval);
  }, [activeLang, applyFallbackDeck, loadTrending]);

  const activeDeck =
    recipes.filter((r) => (Boolean(r.imageUrl) || Boolean(r.fallbackImageUrl)) && !brokenImages.has(r.id));

  const validRecipes = activeDeck.length > 0 ? activeDeck : getCuratedTrendingFallback(activeLang);
  const safeIndex = validRecipes.length > 0 ? activeIndex % validRecipes.length : 0;

  // Preload next 2 dish photos for instant swipe transitions
  useEffect(() => {
    if (validRecipes.length <= 1) return;
    [1, 2].forEach((offset) => {
      const next = validRecipes[(safeIndex + offset) % validRecipes.length];
      const nextUrl =
        next && usingFallbackSlides.has(next.id)
          ? next.fallbackImageUrl || next.imageUrl
          : next?.imageUrl || next?.fallbackImageUrl;
      if (nextUrl) {
        const pre = new Image();
        pre.src = nextUrl;
      }
    });
  }, [safeIndex, validRecipes, usingFallbackSlides]);

  // Auto-swipe carousel every 5s when not paused
  useEffect(() => {
    if (paused || validRecipes.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % validRecipes.length);
      setProgressKey((k) => k + 1);
    }, AUTO_SWIPE_MS);
    return () => clearInterval(timer);
  }, [paused, validRecipes.length]);

  const goPrev = () => {
    if (validRecipes.length === 0) return;
    setActiveIndex((prev) => (prev - 1 + validRecipes.length) % validRecipes.length);
    setProgressKey((k) => k + 1);
  };

  const goNext = () => {
    if (validRecipes.length === 0) return;
    setActiveIndex((prev) => (prev + 1) % validRecipes.length);
    setProgressKey((k) => k + 1);
  };

  const handleImageError = (item: TrendingIndiaItem) => {
    // Step 1: if this slide has a bundled static fallback distinct from its primary imageUrl, switch to it
    if (
      item.fallbackImageUrl &&
      item.imageUrl !== item.fallbackImageUrl &&
      !usingFallbackSlides.has(item.id)
    ) {
      setUsingFallbackSlides((prev) => {
        const next = new Set(prev);
        next.add(item.id);
        return next;
      });
      return;
    }

    // Step 2: retry once with cache buster
    const attempt = retriedSlideUrls[item.id] ?? 0;
    if (attempt < 1) {
      setRetriedSlideUrls((prev) => ({ ...prev, [item.id]: attempt + 1 }));
      return;
    }

    // Step 3: drop only this broken slide while keeping rest of deck intact
    setBrokenImages((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });
    if (!refreshedOnErrorRef.current) {
      refreshedOnErrorRef.current = true;
      void loadTrending(true);
    }
  };

  if (validRecipes.length === 0) return null;

  const current = validRecipes[safeIndex] ?? validRecipes[0];
  const baseSrc = usingFallbackSlides.has(current.id)
    ? current.fallbackImageUrl || current.imageUrl
    : current.imageUrl || current.fallbackImageUrl || null;
  const retryNum = retriedSlideUrls[current.id] ?? 0;
  const resolvedSrc = baseSrc
    ? retryNum > 0
      ? `${baseSrc}${baseSrc.includes('?') ? '&' : '?'}r=${retryNum}`
      : baseSrc
    : null;
  const updatedTimeLabel = refreshedAt
    ? new Date(refreshedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    : '';
  const diffLabel = t.difficultyLabels[current.difficulty] || current.difficulty;

  return (
    <section
      aria-label={t.trendingBadge}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const diff = endX - touchStartX.current;
        if (Math.abs(diff) > 45) {
          if (diff < 0) goNext();
          else goPrev();
        }
        touchStartX.current = null;
      }}
      className="group relative w-full h-[300px] sm:h-[350px] lg:h-[390px] rounded-2xl overflow-hidden bg-slate-900 shadow-[0_14px_38px_rgba(15,23,42,0.18)] border border-slate-200/70 dark:border-white/10 select-none"
    >
      {/* Full-bleed vibrant dish photography */}
      {resolvedSrc && (
        <img
          key={`${current.id}-${resolvedSrc}`}
          src={resolvedSrc}
          alt={current.title}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => handleImageError(current)}
          className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.04]"
        />
      )}

      {/* Balanced directional scrim: crisp typography on left, vivid dish photo visible on right */}
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/48 to-slate-950/10" />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-slate-950/30" />

      {/* Foreground Content */}
      <div className="relative z-10 flex h-full flex-col justify-between p-5 sm:p-7 lg:p-9">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white/95">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 text-slate-950 px-3 py-1 text-[11px] font-bold shadow-xs">
              <TrendingUp className="h-3.5 w-3.5" />
              {t.trendingBadge}
            </span>
            {updatedTimeLabel && (
              <span className="hidden sm:inline text-[11px] text-white/85 font-medium drop-shadow-xs">
                {t.trendingLiveUpdated} {updatedTimeLabel}
              </span>
            )}
            <button
              type="button"
              onClick={() => void loadTrending(true)}
              disabled={refreshing}
              title={t.trendingRefreshLabel}
              aria-label={t.trendingRefreshLabel}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-500/80 hover:bg-teal-400 text-slate-950 transition-colors backdrop-blur-xs shadow-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <span className="font-mono text-xs font-semibold text-white tabular-nums bg-slate-950/55 px-2.5 py-1 rounded-full backdrop-blur-xs border border-white/15">
            {String(safeIndex + 1).padStart(2, '0')} / {String(validRecipes.length).padStart(2, '0')}
          </span>
        </div>

        {/* Center-Left Interactive Recipe Typography */}
        <div className="max-w-xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-300 drop-shadow-xs">
            #{current.rank} · {current.region} · {current.trendReason}
          </p>

          <button
            type="button"
            onClick={() => onAskChefGenie(current)}
            className="text-left block group/title focus:outline-none"
          >
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white drop-shadow-sm group-hover/title:text-amber-300 transition-colors leading-[1.1]">
              {current.title}
            </h2>
          </button>

          <p className="text-xs sm:text-sm text-slate-100 leading-relaxed line-clamp-2 max-w-lg drop-shadow-xs">
            {current.tagline}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onAskChefGenie(current)}
              className="inline-flex items-center gap-2 rounded-full bg-emerald-500 hover:bg-amber-400 text-slate-950 px-5 py-2.5 text-xs sm:text-sm font-bold shadow-lg hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 transition-all"
            >
              <span>{askButtonLabel ?? t.askChefGenie}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/55 border border-white/15 backdrop-blur-xs px-2.5 py-1 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-amber-300" />
                {current.cookTime} {t.minUnit}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/55 border border-white/15 backdrop-blur-xs px-2.5 py-1 tabular-nums">
                <Flame className="h-3.5 w-3.5 text-orange-300" />
                {current.calories} {t.kcalUnit}
              </span>
              <span className="hidden sm:inline-flex items-center rounded-full bg-slate-950/55 border border-white/15 backdrop-blur-xs px-2.5 py-1">
                {diffLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom controls: dots + prev/next arrows */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-[75%] py-1">
            {validRecipes.map((r, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setActiveIndex(idx);
                    setProgressKey((k) => k + 1);
                  }}
                  title={r.title}
                  aria-label={`${idx + 1}: ${r.title}`}
                  className={`h-2 rounded-full transition-all shrink-0 ${
                    active ? 'w-7 bg-amber-400 shadow-xs' : 'w-2 bg-white/45 hover:bg-white/80'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous trending recipe"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/55 border border-white/20 hover:bg-white hover:text-slate-950 text-white backdrop-blur-xs transition-all"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next trending recipe"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/55 border border-white/20 hover:bg-white hover:text-slate-950 text-white backdrop-blur-xs transition-all"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Auto-swipe progress bar */}
      {!paused && validRecipes.length > 1 && (
        <div
          key={progressKey}
          className="absolute bottom-0 left-0 right-0 h-1 bg-white/20 overflow-hidden z-20"
        >
          <div
            className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-orange-400 origin-left"
            style={{
              animation: `trendingProgress ${AUTO_SWIPE_MS}ms linear forwards`,
            }}
          />
        </div>
      )}
    </section>
  );
}
