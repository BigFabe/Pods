import type { Request, Response, NextFunction } from 'express';

export function boundedInteger(value: unknown, fallback: number, max: number, min = 1): number {
    if (typeof value !== 'string' && typeof value !== 'number') return fallback;
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.min(max, Math.max(min, Math.trunc(numeric))) : fallback;
}

export function positiveIdParam(_req: Request, res: Response, next: NextFunction, value: string) {
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) <= 0) {
        res.status(400).json({ error: 'ID must be a positive integer' });
        return;
    }
    next();
}
