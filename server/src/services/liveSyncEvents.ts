import { Request, Response } from 'express';
import { dbGet } from '../db/database';
import {
    defaultClientName,
    deviceNameSettingKey,
    normalizeClientType,
    normalizeDeviceId,
    normalizeOptionalString,
    type ClientType,
} from './clientIdentity';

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

type LiveSyncClient = {
    id: number;
    response: Response;
    heartbeat: NodeJS.Timeout;
    connectedAt: string;
    identity: LiveSyncClientIdentity;
};

type LiveSyncClientIdentity = {
    deviceId: string;
    clientType: ClientType;
    clientName: string;
};

export type LiveSyncPresenceClient = {
    deviceId: string;
    clientType: ClientType;
    clientName: string;
    connectedAt: string;
    connections: number;
};

type LiveSyncPresenceSnapshot = {
    type: 'presence';
    serverTimestamp: string;
    clients: LiveSyncPresenceClient[];
};

const HEARTBEAT_INTERVAL_MS = 25_000;
const clients = new Map<number, LiveSyncClient>();

let nextClientId = 1;
let nextEventSequence = 1;

export function openLiveSyncStream(request: Request, response: Response) {
    response.setHeader('Content-Type', 'text/event-stream');
    response.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    response.setHeader('Connection', 'keep-alive');
    response.setHeader('X-Accel-Buffering', 'no');
    response.flushHeaders?.();

    const connectedAt = new Date().toISOString();
    const clientId = nextClientId++;
    const heartbeat = setInterval(() => {
        writeChunk(response, ': keepalive\n\n');
    }, HEARTBEAT_INTERVAL_MS);
    const identity = resolveClientIdentity(request);

    clients.set(clientId, { id: clientId, response, heartbeat, connectedAt, identity });

    writeEvent(response, 'connected', {
        clientId,
        serverTimestamp: connectedAt,
    });
    publishPresenceSnapshot();

    response.on('close', () => {
        const client = clients.get(clientId);
        if (!client) {
            return;
        }

        clearInterval(client.heartbeat);
        clients.delete(clientId);
        publishPresenceSnapshot();
    });
}

export function publishLiveSyncMutation(input: Omit<LiveSyncMutationEvent, 'id' | 'type'>) {
    const event: LiveSyncMutationEvent = {
        id: `${Date.now()}-${nextEventSequence++}`,
        type: 'mutation',
        ...input,
    };

    for (const client of clients.values()) {
        writeEvent(client.response, 'mutation', event, event.id);
    }
}

export function updateLiveSyncClientName(deviceId: string, clientType: ClientType, clientName: string) {
    let changed = false;

    for (const client of clients.values()) {
        if (client.identity.deviceId !== deviceId || client.identity.clientType !== clientType) {
            continue;
        }

        if (client.identity.clientName === clientName) {
            continue;
        }

        client.identity.clientName = clientName;
        changed = true;
    }

    if (changed) {
        publishPresenceSnapshot();
    }
}

function writeEvent(response: Response, eventName: string, payload: unknown, id?: string) {
    const data = JSON.stringify(payload);
    const prefix = id ? `id: ${id}\n` : '';
    writeChunk(response, `${prefix}event: ${eventName}\ndata: ${data}\n\n`);
}

function publishPresenceSnapshot() {
    const snapshot: LiveSyncPresenceSnapshot = {
        type: 'presence',
        serverTimestamp: new Date().toISOString(),
        clients: getPresenceClients(),
    };

    for (const client of clients.values()) {
        writeEvent(client.response, 'presence', snapshot);
    }
}

function getPresenceClients(): LiveSyncPresenceClient[] {
    const aggregated = new Map<string, LiveSyncPresenceClient>();

    for (const client of clients.values()) {
        const key = `${client.identity.clientType}:${client.identity.deviceId}`;
        const existing = aggregated.get(key);
        if (existing) {
            existing.connections += 1;
            if (client.connectedAt < existing.connectedAt) {
                existing.connectedAt = client.connectedAt;
            }
            continue;
        }

        aggregated.set(key, {
            deviceId: client.identity.deviceId,
            clientType: client.identity.clientType,
            clientName: client.identity.clientName,
            connectedAt: client.connectedAt,
            connections: 1,
        });
    }

    return Array.from(aggregated.values()).sort((left, right) => {
        if (left.clientType !== right.clientType) {
            return left.clientType.localeCompare(right.clientType);
        }
        return left.clientName.localeCompare(right.clientName, 'en', { sensitivity: 'base' });
    });
}

function resolveClientIdentity(request: Request): LiveSyncClientIdentity {
    const clientType = normalizeClientType(request.query.clientType);
    const deviceId = normalizeDeviceId(request.query.deviceId);
    const explicitName = normalizeOptionalString(request.query.clientName);
    const storedName = loadStoredClientName(clientType, deviceId);

    return {
        clientType,
        deviceId,
        clientName: storedName ?? explicitName ?? defaultClientName(clientType, request.get('user-agent')),
    };
}

function loadStoredClientName(clientType: ClientType, deviceId: string): string | null {
    const stored = dbGet('SELECT value FROM settings WHERE key = ?', [deviceNameSettingKey(clientType, deviceId)]);
    return normalizeOptionalString(stored?.value);
}

function writeChunk(response: Response, chunk: string) {
    try {
        // SSE is best-effort; disconnect a stalled client rather than buffering without a limit.
        if (!response.write(chunk)) response.destroy();
    } catch {
        response.end();
    }
}
