import { Sun, Moon, Monitor } from 'lucide-react';
import { DEFAULT_ACCENT_COLOR, useTheme } from '../../contexts/ThemeContext';
import './ThemeSwitcher.css';

const ACCENT_PRESETS = [
    '#dc2626',
    '#f97316',
    '#f59e0b',
    '#84cc16',
    '#22c55e',
    '#14b8a6',
    '#06b6d4',
    '#0ea5e9',
    '#3b82f6',
    '#6366f1',
    '#a855f7',
    '#ec4899'
];

export default function ThemeSwitcher() {
    const { theme, setTheme, accentColor, setAccentColor } = useTheme();

    const options: Array<{ value: 'light' | 'dark' | 'system'; label: string; icon: JSX.Element }> = [
        { value: 'light', label: 'Hell', icon: <Sun size={18} /> },
        { value: 'dark', label: 'Dunkel', icon: <Moon size={18} /> },
        { value: 'system', label: 'System', icon: <Monitor size={18} /> },
    ];

    return (
        <div className="theme-switcher">
            <h3 className="theme-switcher-title">Darstellung</h3>
            <div className="theme-options">
                {options.map((option) => (
                    <button
                        key={option.value}
                        className={`theme-option ${theme === option.value ? 'active' : ''}`}
                        onClick={() => setTheme(option.value)}
                    >
                        <span className="theme-option-icon">{option.icon}</span>
                        <span className="theme-option-label">{option.label}</span>
                    </button>
                ))}
            </div>

            <div className="accent-section">
                <div className="accent-header">
                    <h4 className="accent-title">Akzent</h4>
                    <span className="accent-hint">Buttons, Highlights und Player</span>
                </div>

                <div className="accent-swatches">
                    {ACCENT_PRESETS.map((color) => (
                        <button
                            key={color}
                            type="button"
                            className={`accent-swatch ${accentColor === color ? 'active' : ''}`}
                            style={{ background: color }}
                            onClick={() => setAccentColor(color)}
                            aria-label={`Akzentfarbe ${color}`}
                        />
                    ))}
                </div>

                <div className="accent-custom">
                    <label className="accent-custom-label" htmlFor="accentColor">
                        Benutzerdefiniert
                    </label>
                    <div className="accent-custom-controls">
                        <input
                            id="accentColor"
                            type="color"
                            className="accent-color-input"
                            value={accentColor}
                            onChange={(event) => setAccentColor(event.target.value)}
                            aria-label="Akzentfarbe waehlen"
                        />
                        <span className="accent-custom-value">{accentColor}</span>
                        <button
                            type="button"
                            className="btn btn-ghost accent-reset"
                            onClick={() => setAccentColor(DEFAULT_ACCENT_COLOR)}
                        >
                            Standard
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
