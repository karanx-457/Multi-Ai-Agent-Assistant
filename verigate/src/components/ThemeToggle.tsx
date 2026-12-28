import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  theme: 'light' | 'dark';
  onToggle: () => void;
}

export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.97]"
      style={{
        backgroundColor: 'var(--pr-card)',
        borderColor: 'var(--pr-border)',
        color: 'var(--pr-text)',
      }}
    >
      {isDark ? (
        <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
      ) : (
        <Moon className="w-3.5 h-3.5 text-[#4F46E5]" />
      )}
      <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
