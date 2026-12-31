export const APP_LOGO_SRC = '/assets/aistudio/Screenshot_2026-12-31_112007_20a8dc2e.png';

interface AppLogoProps {
  className?: string;
  alt?: string;
}

/**
 * Displays the custom ChefGenie badge logo uploaded by the user.
 */
export function AppLogo({ className = 'h-9 w-9', alt = 'ChefGenie Logo' }: AppLogoProps) {
  return (
    <img
      src={APP_LOGO_SRC}
      alt={alt}
      className={`${className} rounded-full object-cover bg-[#f4f1ee] shadow-sm ring-1 ring-black/5 dark:ring-white/15 shrink-0`}
    />
  );
}
