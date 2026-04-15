export type SearchLiteral =
    | {
        type: 'term';
        raw: string;
        normalized: string;
    }
    | {
        type: 'phrase';
        raw: string;
        normalized: string;
    }
    | {
        type: 'range';
        raw: string;
        min: number;
        max: number;
    };

export type SearchExpression =
    | SearchLiteral
    | {
        type: 'matchAll';
    }
    | {
        type: 'and';
        children: SearchExpression[];
    }
    | {
        type: 'or';
        children: SearchExpression[];
    }
    | {
        type: 'not';
        child: SearchExpression;
    };

export type SearchSort = 'relevance' | 'latest' | 'listened';

export type ParsedSearchQuery = {
    expression: SearchExpression;
    positiveLiterals: SearchLiteral[];
    sortBy: SearchSort;
};

type SearchToken =
    | { type: 'term'; value: string }
    | { type: 'phrase'; value: string }
    | { type: 'range'; value: string; min: number; max: number }
    | { type: 'sort'; value: SearchSort }
    | { type: 'or' }
    | { type: 'minus' }
    | { type: 'lparen' }
    | { type: 'rparen' };

export type SearchableText = {
    rawText: string;
    normalizedText: string;
    words: string[];
    numericValues: number[];
};

export type SearchLiteralMatchKind = 'none' | 'phrase' | 'exactWord' | 'prefixWord' | 'text' | 'range';

export type SearchLiteralMatch = {
    matched: boolean;
    score: number;
    position: number;
    kind: SearchLiteralMatchKind;
};

const RANGE_PATTERN = /^(?<min>-?\d+(?:[.,]\d+)?)?\.\.(?<max>-?\d+(?:[.,]\d+)?)?$/;

function parseSortToken(value: string): SearchSort | null {
    const normalizedValue = value.trim().toLowerCase();

    if (normalizedValue === 'sort:latest') {
        return 'latest';
    }

    if (normalizedValue === 'sort:listened' || normalizedValue === 'sort:listend') {
        return 'listened';
    }

    return null;
}

function parseRangeNumber(value: string): number {
    return Number.parseFloat(value.replace(',', '.'));
}

function tokenizeSearchQuery(query: string): SearchToken[] {
    const tokens: SearchToken[] = [];
    let cursor = 0;

    while (cursor < query.length) {
        const currentChar = query[cursor];

        if (/\s/.test(currentChar)) {
            cursor += 1;
            continue;
        }

        if (currentChar === '(') {
            tokens.push({ type: 'lparen' });
            cursor += 1;
            continue;
        }

        if (currentChar === ')') {
            tokens.push({ type: 'rparen' });
            cursor += 1;
            continue;
        }

        if (currentChar === '-' && cursor + 1 < query.length && !/\s/.test(query[cursor + 1])) {
            tokens.push({ type: 'minus' });
            cursor += 1;
            continue;
        }

        if (currentChar === '"') {
            cursor += 1;
            let value = '';
            let escaped = false;

            while (cursor < query.length) {
                const nextChar = query[cursor];

                if (escaped) {
                    value += nextChar;
                    escaped = false;
                    cursor += 1;
                    continue;
                }

                if (nextChar === '\\') {
                    escaped = true;
                    cursor += 1;
                    continue;
                }

                if (nextChar === '"') {
                    cursor += 1;
                    break;
                }

                value += nextChar;
                cursor += 1;
            }

            if (value.trim()) {
                tokens.push({ type: 'phrase', value });
            }
            continue;
        }

        const start = cursor;
        while (cursor < query.length && !/\s|\(|\)/.test(query[cursor])) {
            cursor += 1;
        }

        const rawToken = query.slice(start, cursor);
        if (!rawToken) {
            continue;
        }

        if (rawToken === 'OR') {
            tokens.push({ type: 'or' });
            continue;
        }

        const sortValue = parseSortToken(rawToken);
        if (sortValue) {
            tokens.push({ type: 'sort', value: sortValue });
            continue;
        }

        const rangeMatch = rawToken.match(RANGE_PATTERN);
        if (rangeMatch && (rangeMatch.groups?.min || rangeMatch.groups?.max)) {
            const min = rangeMatch.groups?.min ? parseRangeNumber(rangeMatch.groups.min) : Number.NEGATIVE_INFINITY;
            const max = rangeMatch.groups?.max ? parseRangeNumber(rangeMatch.groups.max) : Number.POSITIVE_INFINITY;

            if (Number.isFinite(min) || Number.isFinite(max)) {
                tokens.push({
                    type: 'range',
                    value: rawToken,
                    min,
                    max,
                });
                continue;
            }
        }

        tokens.push({ type: 'term', value: rawToken });
    }

    return tokens;
}

export function normalizeSearchText(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/ß/gu, 'ss')
        .replace(/[\u0300-\u036f]/gu, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
        .replace(/\s+/gu, ' ');
}

export function createSearchableText(rawText: string): SearchableText {
    const normalizedText = normalizeSearchText(rawText);
    const numericValues = [...rawText.matchAll(/-?\d+(?:[.,]\d+)?/g)]
        .map((match) => parseRangeNumber(match[0]))
        .filter((value) => Number.isFinite(value));

    return {
        rawText,
        normalizedText,
        words: normalizedText ? normalizedText.split(' ') : [],
        numericValues,
    };
}

function createLiteralFromToken(token: SearchToken): SearchLiteral | null {
    switch (token.type) {
        case 'term': {
            const normalized = normalizeSearchText(token.value);
            return normalized
                ? {
                    type: 'term',
                    raw: token.value,
                    normalized,
                }
                : null;
        }
        case 'phrase': {
            const normalized = normalizeSearchText(token.value);
            return normalized
                ? {
                    type: 'phrase',
                    raw: token.value,
                    normalized,
                }
                : null;
        }
        case 'range':
            return {
                type: 'range',
                raw: token.value,
                min: token.min,
                max: token.max,
            };
        default:
            return null;
    }
}

export function collectPositiveLiterals(expression: SearchExpression | null, negated = false): SearchLiteral[] {
    if (!expression) {
        return [];
    }

    switch (expression.type) {
        case 'matchAll':
            return [];
        case 'and':
        case 'or':
            return expression.children.flatMap((child) => collectPositiveLiterals(child, negated));
        case 'not':
            return collectPositiveLiterals(expression.child, !negated);
        case 'term':
        case 'phrase':
        case 'range':
            return negated ? [] : [expression];
        default:
            return [];
    }
}

export function parseSearchQuery(query: string): ParsedSearchQuery {
    const allTokens = tokenizeSearchQuery(query);
    const sortBy = [...allTokens].reverse().find((token) => token.type === 'sort')?.value ?? 'relevance';
    const tokens = allTokens.filter((token) => token.type !== 'sort');
    let cursor = 0;

    const parseExpression = (): SearchExpression | null => parseOrExpression();

    const parseOrExpression = (): SearchExpression | null => {
        const children: SearchExpression[] = [];
        const firstChild = parseAndExpression();

        if (firstChild) {
            children.push(firstChild);
        }

        while (cursor < tokens.length && tokens[cursor].type === 'or') {
            cursor += 1;
            const nextChild = parseAndExpression();
            if (nextChild) {
                children.push(nextChild);
            }
        }

        if (children.length === 0) {
            return null;
        }

        if (children.length === 1) {
            return children[0];
        }

        return {
            type: 'or',
            children,
        };
    };

    const parseAndExpression = (): SearchExpression | null => {
        const children: SearchExpression[] = [];

        while (cursor < tokens.length) {
            const currentToken = tokens[cursor];
            if (currentToken.type === 'or' || currentToken.type === 'rparen') {
                break;
            }

            const child = parseUnaryExpression();
            if (child) {
                children.push(child);
                continue;
            }

            cursor += 1;
        }

        if (children.length === 0) {
            return null;
        }

        if (children.length === 1) {
            return children[0];
        }

        return {
            type: 'and',
            children,
        };
    };

    const parseUnaryExpression = (): SearchExpression | null => {
        let negated = false;

        while (cursor < tokens.length && tokens[cursor].type === 'minus') {
            negated = !negated;
            cursor += 1;
        }

        const primary = parsePrimaryExpression();
        if (!primary) {
            return null;
        }

        if (!negated) {
            return primary;
        }

        return {
            type: 'not',
            child: primary,
        };
    };

    const parsePrimaryExpression = (): SearchExpression | null => {
        const token = tokens[cursor];
        if (!token) {
            return null;
        }

        if (token.type === 'lparen') {
            cursor += 1;
            const nested = parseExpression();
            if (cursor < tokens.length && tokens[cursor].type === 'rparen') {
                cursor += 1;
            }
            return nested;
        }

        const literal = createLiteralFromToken(token);
        if (literal) {
            cursor += 1;
        }
        return literal;
    };

    const expression = parseExpression() ?? {
        type: 'matchAll',
    };

    return {
        expression,
        positiveLiterals: collectPositiveLiterals(expression),
        sortBy,
    };
}

export function matchesSearchExpression(expression: SearchExpression, target: SearchableText): boolean {
    switch (expression.type) {
        case 'matchAll':
            return true;
        case 'and':
            return expression.children.every((child) => matchesSearchExpression(child, target));
        case 'or':
            return expression.children.some((child) => matchesSearchExpression(child, target));
        case 'not':
            return !matchesSearchExpression(expression.child, target);
        case 'term':
        case 'phrase':
        case 'range':
            return matchSearchLiteral(expression, target).matched;
        default:
            return false;
    }
}

export function matchSearchLiteral(literal: SearchLiteral, target: SearchableText): SearchLiteralMatch {
    if (literal.type === 'range') {
        const matched = target.numericValues.some((value) => value >= literal.min && value <= literal.max);
        return {
            matched,
            score: matched ? 55 : 0,
            position: Number.POSITIVE_INFINITY,
            kind: matched ? 'range' : 'none',
        };
    }

    if (!literal.normalized || !target.normalizedText) {
        return {
            matched: false,
            score: 0,
            position: Number.POSITIVE_INFINITY,
            kind: 'none',
        };
    }

    if (literal.type === 'phrase') {
        const position = target.normalizedText.indexOf(literal.normalized);
        return {
            matched: position >= 0,
            score: position >= 0 ? 180 + Math.max(0, 24 - position) : 0,
            position: position >= 0 ? position : Number.POSITIVE_INFINITY,
            kind: position >= 0 ? 'phrase' : 'none',
        };
    }

    const exactWordIndex = target.words.findIndex((word) => word === literal.normalized);
    if (exactWordIndex >= 0) {
        const position = target.normalizedText.indexOf(literal.normalized);
        return {
            matched: true,
            score: 110 + Math.max(0, 18 - exactWordIndex),
            position: position >= 0 ? position : Number.POSITIVE_INFINITY,
            kind: 'exactWord',
        };
    }

    const prefixWordIndex = target.words.findIndex((word) => word.startsWith(literal.normalized));
    if (prefixWordIndex >= 0) {
        const position = target.normalizedText.indexOf(literal.normalized);
        return {
            matched: true,
            score: 80 + Math.max(0, 14 - prefixWordIndex),
            position: position >= 0 ? position : Number.POSITIVE_INFINITY,
            kind: 'prefixWord',
        };
    }

    const position = target.normalizedText.indexOf(literal.normalized);
    return {
        matched: position >= 0,
        score: position >= 0 ? 45 + Math.max(0, 12 - position) : 0,
        position: position >= 0 ? position : Number.POSITIVE_INFINITY,
        kind: position >= 0 ? 'text' : 'none',
    };
}
