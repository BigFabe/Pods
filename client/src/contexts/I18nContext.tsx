import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { translations, type Language, type TranslationKey } from '../i18n/translations';
import { languageSettingsApi } from '../services/api';

const LANGUAGE_STORAGE_KEY = 'podsi-language';

export type Locale = 'de-DE' | 'en-US';

type TranslationParams = Record<string, string | number>;

type I18nContextValue = {
    language: Language;
    locale: Locale;
    setLanguage: (language: Language) => void;
    t: (key: TranslationKey, params?: TranslationParams) => string;
};

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

function getInitialLanguage(): Language {
    if (typeof window === 'undefined') {
        return 'de';
    }

    const storedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (storedLanguage === 'de' || storedLanguage === 'en') {
        return storedLanguage;
    }

    return 'de';
}

function toLocale(language: Language): Locale {
    return language === 'en' ? 'en-US' : 'de-DE';
}

function interpolate(template: string, params?: TranslationParams): string {
    if (!params) {
        return template;
    }

    return template.replace(/\{(\w+)\}/g, (_, key: string) => {
        const value = params[key];
        return value === undefined ? `{${key}}` : String(value);
    });
}

export function I18nProvider({ children }: { children: ReactNode }) {
    const [language, setLanguageState] = useState<Language>(getInitialLanguage);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
        }

        document.documentElement.lang = language;
    }, [language]);

    useEffect(() => {
        let isMounted = true;

        const loadLanguage = async () => {
            try {
                const settings = await languageSettingsApi.get();
                if (isMounted) {
                    setLanguageState(settings.language);
                }
            } catch (error) {
                console.error('Failed to load language settings:', error);
            }
        };

        void loadLanguage();

        return () => {
            isMounted = false;
        };
    }, []);

    const locale = useMemo(() => toLocale(language), [language]);

    const setLanguage = useCallback((nextLanguage: Language) => {
        setLanguageState(nextLanguage);
        void languageSettingsApi.update(nextLanguage).catch((error) => {
            console.error('Failed to update language settings:', error);
        });
    }, []);

    const t = useCallback((key: TranslationKey, params?: TranslationParams) => {
        const template = translations[language][key] ?? translations.de[key] ?? key;
        return interpolate(template, params);
    }, [language]);

    const value = useMemo(() => ({ language, locale, setLanguage, t }), [language, locale, setLanguage, t]);

    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
    const context = useContext(I18nContext);
    if (!context) {
        throw new Error('useI18n must be used within an I18nProvider');
    }

    return context;
}
