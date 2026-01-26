import { Sun, Moon, Monitor } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import './ThemeSwitcher.css';

export default function ThemeSwitcher() {
    const { theme, setTheme } = useTheme();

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
        </div>
    );
}
