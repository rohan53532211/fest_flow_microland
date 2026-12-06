// Visual identity (icon + colour) for each event category.
import { BookOpen, Camera, Cpu, Gamepad2, Music, Rocket, Sparkles, Trophy, Wrench } from 'lucide-react';

const CATEGORY_STYLES = {
  technical:        { icon: Cpu,      hue: '#8b5cf6' },
  cultural:         { icon: Music,    hue: '#ec4899' },
  sports:           { icon: Trophy,   hue: '#22c55e' },
  workshop:         { icon: Wrench,   hue: '#38bdf8' },
  gaming:           { icon: Gamepad2, hue: '#f43f5e' },
  literary:         { icon: BookOpen, hue: '#eab308' },
  arts:             { icon: Camera,   hue: '#f97316' },
  entrepreneurship: { icon: Rocket,   hue: '#14b8a6' },
};

const FALLBACK = { icon: Sparkles, hue: '#a855f7' };

export function categoryStyle(category = '') {
  return CATEGORY_STYLES[category.toLowerCase()] ?? FALLBACK;
}
