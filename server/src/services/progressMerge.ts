export type ProgressRow = {
    episode_id: number;
    current_time: number | null;
    duration: number | null;
    completed: number | boolean | null;
    last_updated: string;
    last_client_updated_at?: string | null;
    source_device_id?: string | null;
    source_session_id?: string | null;
};

export type IncomingProgressMutation = {
    currentTime: unknown;
    duration: unknown;
    completed: unknown;
    clientUpdatedAt?: string | null;
    deviceId?: string | null;
    sessionId?: string | null;
    receivedAt: string;
};

type PersistedProgressState = {
    currentTime: number;
    duration: number;
    completed: boolean;
    lastUpdated: string;
    lastClientUpdatedAt: string;
    sourceDeviceId: string | null;
    sourceSessionId: string | null;
};

export type ProgressMutationResolution =
    | {
        kind: 'deleted';
        deletedAt: string;
      }
    | {
        kind: 'progress';
        state: PersistedProgressState;
        shouldPersistState: boolean;
        shouldPersistMetadata: boolean;
      };

export function resolveProgressMutation(
    existing: ProgressRow | null,
    deletedAt: string | null,
    incoming: IncomingProgressMutation
): ProgressMutationResolution {
    const receivedAt = incoming.receivedAt;
    const resolvedIncomingTimestamp = clampClientTimestamp(incoming.clientUpdatedAt, receivedAt);

    if (deletedAt && compareIsoTimestamps(resolvedIncomingTimestamp, deletedAt) <= 0) {
        return {
            kind: 'deleted',
            deletedAt,
        };
    }

    const existingCurrentTime = normalizeNumber(existing?.current_time);
    const existingDuration = normalizeNumber(existing?.duration);
    const existingCompleted = Boolean(existing?.completed);
    const existingLastClientUpdatedAt = normalizeTimestamp(existing?.last_client_updated_at) ?? existing?.last_updated ?? null;

    const incomingCurrentTime = normalizeNumber(incoming.currentTime);
    const incomingDuration = normalizeNumber(incoming.duration);
    const incomingCompleted = Boolean(incoming.completed);
    const metadataIsNewer = compareIsoTimestamps(resolvedIncomingTimestamp, existingLastClientUpdatedAt) > 0;
    const incomingIsAuthoritative = !existing || metadataIsNewer || compareIsoTimestamps(resolvedIncomingTimestamp, existingLastClientUpdatedAt) === 0;

    const nextDuration = incomingIsAuthoritative
        ? Math.max(existingDuration, incomingDuration)
        : existingDuration;
    const nextCompleted = incomingIsAuthoritative ? incomingCompleted : existingCompleted;

    let nextCurrentTime = incomingIsAuthoritative ? incomingCurrentTime : existingCurrentTime;
    if (nextCompleted) {
        nextCurrentTime = Math.max(nextCurrentTime, nextDuration);
    }

    const stateChanged =
        !existing ||
        nextCurrentTime !== existingCurrentTime ||
        nextDuration !== existingDuration ||
        nextCompleted !== existingCompleted;

    return {
        kind: 'progress',
        state: {
            currentTime: nextCurrentTime,
            duration: nextDuration,
            completed: nextCompleted,
            lastUpdated: stateChanged ? receivedAt : (existing?.last_updated ?? receivedAt),
            lastClientUpdatedAt: incomingIsAuthoritative
                ? resolvedIncomingTimestamp
                : (existingLastClientUpdatedAt ?? resolvedIncomingTimestamp),
            sourceDeviceId: incomingIsAuthoritative
                ? normalizeIdentifier(incoming.deviceId)
                : normalizeIdentifier(existing?.source_device_id),
            sourceSessionId: incomingIsAuthoritative
                ? normalizeIdentifier(incoming.sessionId)
                : normalizeIdentifier(existing?.source_session_id),
        },
        shouldPersistState: stateChanged,
        shouldPersistMetadata: !stateChanged && Boolean(existing) && metadataIsNewer,
    };
}

export function shouldApplyProgressReset(
    existing: ProgressRow | null,
    clientUpdatedAt: string | null | undefined,
    receivedAt: string
): boolean {
    if (!existing) {
        return true;
    }

    const resolvedIncomingTimestamp = clampClientTimestamp(clientUpdatedAt, receivedAt);
    const existingTimestamp = normalizeTimestamp(existing.last_client_updated_at) ?? existing.last_updated;
    return compareIsoTimestamps(resolvedIncomingTimestamp, existingTimestamp) >= 0;
}

function normalizeNumber(value: unknown): number {
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric)) {
        return 0;
    }

    return Math.max(0, numeric);
}

function normalizeTimestamp(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }

    const parsed = Date.parse(value);
    if (Number.isNaN(parsed)) {
        return null;
    }

    return new Date(parsed).toISOString();
}

function clampClientTimestamp(value: string | null | undefined, receivedAt: string): string {
    const timestamp = normalizeTimestamp(value);
    return timestamp && Date.parse(timestamp) <= Date.parse(receivedAt) ? timestamp : receivedAt;
}

function normalizeIdentifier(value: string | null | undefined): string | null {
    if (typeof value !== 'string') {
        return null;
    }

    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
}

function compareIsoTimestamps(left: string | null, right: string | null): number {
    if (!left && !right) {
        return 0;
    }

    if (!left) {
        return -1;
    }

    if (!right) {
        return 1;
    }

    const leftMs = Date.parse(left);
    const rightMs = Date.parse(right);
    if (Number.isNaN(leftMs) && Number.isNaN(rightMs)) {
        return 0;
    }

    if (Number.isNaN(leftMs)) {
        return -1;
    }

    if (Number.isNaN(rightMs)) {
        return 1;
    }

    if (leftMs === rightMs) {
        return 0;
    }

    return leftMs > rightMs ? 1 : -1;
}
