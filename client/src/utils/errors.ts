export function extractApiErrorMessage(err: unknown, fallbackMessage: string): string {
    if (!err) return fallbackMessage;

    const axiosErr = err as {
        response?: {
            status?: number;
            statusText?: string;
            data?: unknown;
        };
        message?: string;
    };

    if (axiosErr.response) {
        const { status, statusText, data } = axiosErr.response;

        let backendMsg = '';
        if (data && typeof data === 'object') {
            const dataObj = data as Record<string, unknown>;
            if (typeof dataObj.error === 'string' && dataObj.error.trim()) {
                backendMsg = dataObj.error;
            } else if (typeof dataObj.message === 'string' && dataObj.message.trim()) {
                backendMsg = dataObj.message;
            } else if (typeof dataObj.detail === 'string' && dataObj.detail.trim()) {
                backendMsg = dataObj.detail;
            }
        } else if (typeof data === 'string' && data.trim()) {
            const stripped = data.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
            if (stripped && stripped.length < 500) {
                backendMsg = stripped;
            }
        }

        if (backendMsg) {
            return `Fehler (${status}): ${backendMsg}`;
        }

        if (status === 504) {
            return '504 Gateway Timeout: Die Anfrage hat das Zeitlimit überschritten. Bei langen Episoden (über 1 Stunde) benötigt die Transkription und Werbeerkennung mehr Zeit.';
        }
        if (status === 502) {
            return '502 Bad Gateway: Der Server oder das nachgelagerte KI-Backend ist nicht erreichbar.';
        }
        if (status === 401 || status === 403) {
            return `${status} Unauthorized: Ungültiger API-Key oder Zugriff verweigert.`;
        }

        return `HTTP ${status}${statusText ? ` (${statusText})` : ''}: ${axiosErr.message || fallbackMessage}`;
    }

    if (axiosErr.message) {
        return axiosErr.message;
    }

    return fallbackMessage;
}
