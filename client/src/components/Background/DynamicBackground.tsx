import React from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import './DynamicBackground.css';

function hexToRgb(hex: string): string {
    const normalized = hex.trim().replace('#', '');

    if (!/^[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(normalized)) {
        return '220, 38, 38';
    }

    const value = normalized.length === 3
        ? normalized.split('').map((char) => `${char}${char}`).join('')
        : normalized;

    return `${parseInt(value.slice(0, 2), 16)}, ${parseInt(value.slice(2, 4), 16)}, ${parseInt(value.slice(4, 6), 16)}`;
}

const DynamicBackground: React.FC = () => {
    const { accentColor } = useTheme();
    const style = {
        '--glow-rgb': hexToRgb(accentColor),
    } as React.CSSProperties;

    return <div className="ambient-bg" style={style} />;
};

export default DynamicBackground;
