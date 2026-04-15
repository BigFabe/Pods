import { getPlaybackDeviceId } from '../utils/playbackIdentity';

export type LiveSyncMutationEvent = {
    id: string;
    type: 'mutation';
    entityType: 'progress' | 'listen_later';
    operation: 'upsert' | 'delete' | 'add' | 'remove';
    episodeId: number;
    serverUpdatedAt: string;
    sourceDeviceId?: string | null;
    sourceSessionId?: string | null;
};

type MutationListener = (event: LiveSyncMutationEvent) => void;

export type LiveSyncPresenceClient = {
    deviceId: string;
    clientType: 'web' | 'android' | 'unknown';
    clientName: string;
    connectedAt: string;
    connections: number;
};

export type LiveSyncPresenceSnapshot = {
    type: 'presence';
    serverTimestamp: string;
    clients: LiveSyncPresenceClient[];
};

type PresenceListener = (snapshot: LiveSyncPresenceSnapshot) => void;

class LiveSyncClient {
    private source: EventSource | null = null;
    private mutationListeners = new Set<MutationListener>();
    private presenceListeners = new Set<PresenceListener>();

    subscribe(listener: MutationListener): () => void {
        this.mutationListeners.add(listener);
        this.ensureConnected();

        return () => {
            this.mutationListeners.delete(listener);
            this.disconnectIfUnused();
        };
    }

    subscribePresence(listener: PresenceListener): () => void {
        this.presenceListeners.add(listener);
        this.ensureConnected();

        return () => {
            this.presenceListeners.delete(listener);
            this.disconnectIfUnused();
        };
    }

    private ensureConnected() {
        if (this.source || typeof window === 'undefined' || typeof window.EventSource === 'undefined') {
            return;
        }

        const source = new window.EventSource(buildLiveSyncUrl());
        source.addEventListener('mutation', this.handleMutationEvent as EventListener);
        source.addEventListener('presence', this.handlePresenceEvent as EventListener);
        source.onerror = () => {
            if (source.readyState === window.EventSource.CLOSED) {
                this.disconnect();
            }
        };
        this.source = source;
    }

    private disconnectIfUnused() {
        if (this.mutationListeners.size === 0 && this.presenceListeners.size === 0) {
            this.disconnect();
        }
    }

    private disconnect() {
        if (!this.source) {
            return;
        }

        this.source.removeEventListener('mutation', this.handleMutationEvent as EventListener);
        this.source.removeEventListener('presence', this.handlePresenceEvent as EventListener);
        this.source.close();
        this.source = null;
    }

    private handleMutationEvent = (event: Event) => {
        const messageEvent = event as MessageEvent<string>;
        if (!messageEvent.data) {
            return;
        }

        try {
            const payload = JSON.parse(messageEvent.data) as LiveSyncMutationEvent;
            for (const listener of this.mutationListeners) {
                listener(payload);
            }
        } catch {
            // Ignore malformed live-sync payloads and keep the stream open.
        }
    };

    private handlePresenceEvent = (event: Event) => {
        const messageEvent = event as MessageEvent<string>;
        if (!messageEvent.data) {
            return;
        }

        try {
            const payload = JSON.parse(messageEvent.data) as LiveSyncPresenceSnapshot;
            for (const listener of this.presenceListeners) {
                listener(payload);
            }
        } catch {
            // Ignore malformed live-sync payloads and keep the stream open.
        }
    };
}

export const liveSync = new LiveSyncClient();

function buildLiveSyncUrl(): string {
    const params = new URLSearchParams({
        clientType: 'web',
        deviceId: getPlaybackDeviceId(),
    });

    return `/api/podcasts/sync/events?${params.toString()}`;
}
