import { getAiAdSkippingSettings } from './aiAdSettings';

// Shared across episodes and chunks: limits apply to the provider, not separately per job.
function workerPool(setting: 'transcriptionWorkers' | 'llmWorkers') {
    let active = 0;
    const waiting: Array<() => void> = [];
    const pump = () => {
        const limit = getAiAdSkippingSettings()[setting];
        while (active < limit && waiting.length) {
            active++;
            waiting.shift()!();
        }
    };
    return <T>(task: () => Promise<T>): Promise<T> => new Promise((resolve, reject) => {
        waiting.push(() => {
            void (async () => {
                try { resolve(await task()); }
                catch (error) { reject(error); }
                finally { active--; pump(); }
            })();
        });
        pump();
    });
}

export const withTranscriptionWorker = workerPool('transcriptionWorkers');
export const withLlmWorker = workerPool('llmWorkers');

// Do not mark a job failed/retryable or clean up its workspace while siblings still use it.
export async function settleAiTasks<T>(tasks: Promise<T>[]): Promise<T[]> {
    const results = await Promise.allSettled(tasks);
    const failed = results.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
    return results.map(result => (result as PromiseFulfilledResult<T>).value);
}
