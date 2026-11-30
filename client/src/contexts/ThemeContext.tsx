import { createContext, useContext, useState, useEffect, ReactNode, useRef } from 'react';
import { appearanceApi } from '../services/api';

type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
    theme: Theme;
    setTheme: (theme: Theme) => void;
    effectiveTheme: 'light' | 'dark';
    accentColor: string;
    setAccentColor: (color: string) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

// Cookie helpers
const COOKIE_NAME = 'podcast-theme';
const COOKIE_EXPIRY_DAYS = 365;
export const DEFAULT_ACCENT_COLOR = '#dc2626';
const ACCENT_STORAGE_KEY = 'podsi-accent-color';

function normalizeHexColor(value: string): string | null {
    const trimmed = value.trim();
    const match = trimmed.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
    if (!match) return null;

    let hex = match[1].toLowerCase();
    if (hex.length === 3) {
        hex = hex.split('').map((char) => `${char}${char}`).join('');
    }

    return `#${hex}`;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
    const normalized = normalizeHexColor(hex);
    if (!normalized) return null;

    const value = normalized.slice(1);
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);

    return { r, g, b };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
    const rNorm = r / 255;
    const gNorm = g / 255;
    const bNorm = b / 255;
    const max = Math.max(rNorm, gNorm, bNorm);
    const min = Math.min(rNorm, gNorm, bNorm);
    const delta = max - min;

    let h = 0;
    let s = 0;
    const l = (max + min) / 2;

    if (delta !== 0) {
        s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
        switch (max) {
            case rNorm:
                h = (gNorm - bNorm) / delta + (gNorm < bNorm ? 6 : 0);
                break;
            case gNorm:
                h = (bNorm - rNorm) / delta + 2;
                break;
            default:
                h = (rNorm - gNorm) / delta + 4;
                break;
        }
        h /= 6;
    }

    return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
    const hNorm = h / 360;
    const sNorm = s / 100;
    const lNorm = l / 100;

    if (sNorm === 0) {
        const gray = Math.round(lNorm * 255);
        return { r: gray, g: gray, b: gray };
    }

    const hue2rgb = (p: number, q: number, t: number) => {
        let temp = t;
        if (temp < 0) temp += 1;
        if (temp > 1) temp -= 1;
        if (temp < 1 / 6) return p + (q - p) * 6 * temp;
        if (temp < 1 / 2) return q;
        if (temp < 2 / 3) return p + (q - p) * (2 / 3 - temp) * 6;
        return p;
    };

    const q = lNorm < 0.5 ? lNorm * (1 + sNorm) : lNorm + sNorm - lNorm * sNorm;
    const p = 2 * lNorm - q;

    const r = hue2rgb(p, q, hNorm + 1 / 3);
    const g = hue2rgb(p, q, hNorm);
    const b = hue2rgb(p, q, hNorm - 1 / 3);

    return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
}

function rgbToHex(r: number, g: number, b: number): string {
    const toHex = (value: number) => value.toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function getAccentContrastColor(rgb: { r: number; g: number; b: number }): string {
    const toLinear = (value: number) => {
        const srgb = value / 255;
        return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
    };

    const r = toLinear(rgb.r);
    const g = toLinear(rgb.g);
    const b = toLinear(rgb.b);
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    return luminance > 0.62 ? '#0f0f0f' : '#ffffff';
}

function buildAccentPalette(hex: string, theme: 'light' | 'dark') {
    const rgb = hexToRgb(hex) || hexToRgb(DEFAULT_ACCENT_COLOR) || { r: 220, g: 38, b: 38 };
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    const lightShift = hsl.l > 60 ? -10 : 8;
    const hoverL = clamp(hsl.l + lightShift, 18, 92);
    const hoverS = clamp(hsl.s + 6, 30, 100);
    const hoverRgb = hslToRgb(hsl.h, hoverS, hoverL);
    const accentHover = rgbToHex(hoverRgb.r, hoverRgb.g, hoverRgb.b);
    const accentLightAlpha = theme === 'dark' ? 0.12 : 0.08;
    const accentLight = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${accentLightAlpha})`;
    const accentContrast = getAccentContrastColor(rgb);

    return {
        accent: hex,
        accentHover,
        accentLight,
        accentContrast
    };
}

function setCookie(name: string, value: string, days: number) {
    const expires = new Date();
    expires.setTime(expires.getTime() + days * 24 * 60 * 60 * 1000);
    document.cookie = `${name}=${value};expires=${expires.toUTCString()};path=/`;
}

function getCookie(name: string): string | null {
    const nameEQ = name + '=';
    const ca = document.cookie.split(';');
    for (let i = 0; i < ca.length; i++) {
        let c = ca[i];
        while (c.charAt(0) === ' ') c = c.substring(1, c.length);
        if (c.indexOf(nameEQ) === 0) return c.substring(nameEQ.length, c.length);
    }
    return null;
}

function getSystemTheme(): 'light' | 'dark' {
    if (typeof window !== 'undefined' && window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
    // Initialize theme from cookie or default to system
    const [theme, setThemeState] = useState<Theme>(() => {
        const savedTheme = getCookie(COOKIE_NAME);
        if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
            return savedTheme;
        }
        return 'system';
    });

    const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(getSystemTheme());
    const [accentColor, setAccentColorState] = useState(() => {
        if (typeof window === 'undefined') {
            return DEFAULT_ACCENT_COLOR;
        }

        const storedAccent = window.localStorage.getItem(ACCENT_STORAGE_KEY);
        const normalized = storedAccent ? normalizeHexColor(storedAccent) : null;
        return normalized || DEFAULT_ACCENT_COLOR;
    });
    const [accentLoaded, setAccentLoaded] = useState(false);
    const hasAccentOverride = useRef(false);

    // Listen to system theme changes
    useEffect(() => {
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const handleChange = (e: MediaQueryListEvent) => {
            setSystemTheme(e.matches ? 'dark' : 'light');
        };

        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
    }, []);

    // Calculate effective theme
    const effectiveTheme: 'light' | 'dark' = theme === 'system' ? systemTheme : theme;

    // Apply theme to document
    useEffect(() => {
        const root = document.documentElement;

        // Remove old theme classes
        root.classList.remove('theme-light', 'theme-dark');

        // Add new theme class
        root.classList.add(`theme-${effectiveTheme}`);

        // Keep the status bar / browser chrome in sync with a manually chosen theme
        const barColor = effectiveTheme === 'dark' ? '#161616' : '#ffffff';
        document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
            meta.content = barColor;
        });
    }, [effectiveTheme]);

    useEffect(() => {
        let isMounted = true;

        const loadAccent = async () => {
            try {
                const appearance = await appearanceApi.get();
                const normalized = normalizeHexColor(appearance.accentColor);
                if (normalized && isMounted && !hasAccentOverride.current) {
                    setAccentColorState(normalized);
                    window.localStorage.setItem(ACCENT_STORAGE_KEY, normalized);
                }
            } catch (error) {
                console.error('Failed to load accent color:', error);
            } finally {
                if (isMounted) {
                    setAccentLoaded(true);
                }
            }
        };

        if (typeof window !== 'undefined') {
            loadAccent();
        }

        return () => {
            isMounted = false;
        };
    }, []);

    useEffect(() => {
        const root = document.documentElement;
        const normalized = normalizeHexColor(accentColor) || DEFAULT_ACCENT_COLOR;
        const palette = buildAccentPalette(normalized, effectiveTheme);
        root.style.setProperty('--color-accent', palette.accent);
        root.style.setProperty('--color-accent-hover', palette.accentHover);
        root.style.setProperty('--color-accent-light', palette.accentLight);
        root.style.setProperty('--color-accent-contrast', palette.accentContrast);
    }, [accentColor, effectiveTheme]);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        if (!accentLoaded && !hasAccentOverride.current) {
            return;
        }

        const timeout = window.setTimeout(() => {
            appearanceApi.update(accentColor).catch((error) => {
                console.error('Failed to sync accent color:', error);
            });
        }, 450);

        return () => window.clearTimeout(timeout);
    }, [accentColor, accentLoaded]);

    const setTheme = (newTheme: Theme) => {
        setThemeState(newTheme);
        setCookie(COOKIE_NAME, newTheme, COOKIE_EXPIRY_DAYS);
    };

    const setAccentColor = (color: string) => {
        const normalized = normalizeHexColor(color) || DEFAULT_ACCENT_COLOR;
        hasAccentOverride.current = true;
        setAccentColorState(normalized);
        if (typeof window !== 'undefined') {
            window.localStorage.setItem(ACCENT_STORAGE_KEY, normalized);
        }
    };

    return (
        <ThemeContext.Provider value={{ theme, setTheme, effectiveTheme, accentColor, setAccentColor }}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
}
