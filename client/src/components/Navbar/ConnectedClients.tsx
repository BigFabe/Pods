import { useEffect, useMemo, useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { liveSync, type LiveSyncPresenceSnapshot } from '../../services/liveSync';
import { useI18n } from '../../contexts/I18nContext';
import { getPlaybackDeviceId } from '../../utils/playbackIdentity';

const MAX_VISIBLE_CLIENTS = 3;

export default function ConnectedClients() {
    const [snapshot, setSnapshot] = useState<LiveSyncPresenceSnapshot | null>(null);
    const { t } = useI18n();
    const currentDeviceId = useMemo(() => getPlaybackDeviceId(), []);

    useEffect(() => {
        return liveSync.subscribePresence((nextSnapshot) => {
            setSnapshot(nextSnapshot);
        });
    }, []);

    const clients = snapshot?.clients ?? [];
    const visibleClients = clients.slice(0, MAX_VISIBLE_CLIENTS);
    const hiddenCount = Math.max(0, clients.length - visibleClients.length);

    return (
        <div className="connected-clients" aria-live="polite">
            <span className="connected-clients-label">{t('connectedClients.label')}</span>
            <div className="connected-clients-list">
                {visibleClients.map((client) => {
                    const isCurrent = client.deviceId === currentDeviceId;
                    const Icon = client.clientType === 'android' ? Smartphone : Monitor;
                    const connectionSuffix = client.connections > 1 ? ` x${client.connections}` : '';
                    const currentSuffix = isCurrent ? t('connectedClients.currentTitleSuffix') : '';

                    return (
                        <span
                            key={`${client.clientType}:${client.deviceId}`}
                            className={`connected-clients-chip connected-clients-chip-${client.clientType}${isCurrent ? ' is-current' : ''}`}
                            title={`${client.clientName}${connectionSuffix}${currentSuffix}`}
                        >
                            <Icon size={12} />
                            <span>
                                {client.clientName}
                                {connectionSuffix}
                                {isCurrent ? t('connectedClients.currentSuffix') : ''}
                            </span>
                        </span>
                    );
                })}

                {clients.length === 0 && (
                    <span className="connected-clients-empty">{t('connectedClients.none')}</span>
                )}

                {hiddenCount > 0 && (
                    <span className="connected-clients-more">+{hiddenCount}</span>
                )}
            </div>
        </div>
    );
}
