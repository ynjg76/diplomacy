import { Grid2x2, Earth } from 'lucide-react';
import { useTheme } from '../theme.ts';

/** Switches between the atlas look and the pixel-art look. */
export function ThemeSwitch({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useTheme();
  const pixel = theme === 'pixel';
  return <button type="button" className={`themeSwitch ${className}`} aria-pressed={pixel}
    aria-label={pixel ? 'Atlas look' : 'Pixel look'}
    title={pixel ? 'Switch to the atlas look' : 'Switch to the pixel-art look'}
    onClick={() => setTheme(pixel ? 'atlas' : 'pixel')}>
    {pixel ? <Earth size={17} /> : <Grid2x2 size={17} />}<span>{pixel ? 'Atlas' : 'Pixel'}</span>
  </button>;
}
