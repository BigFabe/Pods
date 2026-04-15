type LogPayload = Record<string, unknown>;

function roundMb(bytes: number): number {
    return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

export function getMemoryUsageSnapshot() {
    const usage = process.memoryUsage();
    return {
        rssMb: roundMb(usage.rss),
        heapUsedMb: roundMb(usage.heapUsed),
        heapTotalMb: roundMb(usage.heapTotal),
        externalMb: roundMb(usage.external),
    };
}

function serializeError(error: unknown) {
    if (!(error instanceof Error)) {
        return {
            message: String(error),
        };
    }

    return {
        name: error.name,
        message: error.message,
        stack: error.stack?.split('\n').slice(0, 4).join(' | '),
    };
}

function writeLog(level: 'info' | 'warn' | 'error', event: string, payload: LogPayload = {}) {
    const line = JSON.stringify({
        ts: new Date().toISOString(),
        level,
        event,
        ...payload,
    });

    if (level === 'error') {
        console.error(line);
        return;
    }

    console.log(line);
}

export function logInfo(event: string, payload: LogPayload = {}) {
    writeLog('info', event, payload);
}

export function logWarn(event: string, payload: LogPayload = {}) {
    writeLog('warn', event, payload);
}

export function logError(event: string, error: unknown, payload: LogPayload = {}) {
    writeLog('error', event, {
        ...payload,
        error: serializeError(error),
    });
}
