import { useState } from 'react';
import { Utensils } from 'lucide-react';

interface RecipeVisualProps {
  title: string;
  cuisine: string;
  category?: string;
  imageUrl?: string;
  accentTone?: string;
  className?: string;
}

export function RecipeVisual({
  title,
  cuisine,
  category,
  imageUrl,
  accentTone = '#166534',
  className = 'aspect-[4/3]',
}: RecipeVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imageUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-slate-100 dark:bg-slate-800 ${className}`}>
        <img
          src={imageUrl}
          alt={title}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden p-5 ${className}`}
      style={{
        background: `linear-gradient(145deg, ${accentTone} 0%, #0f172a 115%)`,
      }}
    >
      <div className="flex items-center justify-between text-xs text-white/80">
        <span>{cuisine}</span>
        {category ? <span>{category}</span> : null}
      </div>
      <div className="flex items-end justify-between gap-3">
        <p className="font-display text-lg font-semibold leading-snug text-white line-clamp-2">
          {title}
        </p>
        <Utensils className="h-5 w-5 shrink-0 text-white/60" aria-hidden="true" />
      </div>
    </div>
  );
}
