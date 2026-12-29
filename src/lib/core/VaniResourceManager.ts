/**
 * VaniResourceManager — Single-heavy-engine mutex, module cleanup registry,
 * and storage usage auditor.
 *
 * Prevents RAM/GPU spikes and listener leaks when users switch between Voice,
 * RAG, Marketing Studio, Skills, and Plugins.
 */

export type ResourceScope = 'voice' | 'rag' | 'marketing' | 'plugins' | 'skills' | 'avatar' | 'agent';

export type StorageKeyStat = {
  key: string;
  bytes: number;
};

export type StorageReport = {
  totalLocalStorageBytes: number;
  byKey: StorageKeyStat[];
  activeVoiceEngine: string | null;
  activeScopes: ResourceScope[];
  registeredCleanups: number;
};

export class VaniResourceManager {
  private activeVoiceId: string | null = null;
  private activeVoiceRelease: (() => void | Promise<void>) | null = null;
  private readonly cleanups = new Map<ResourceScope, Set<() => void | Promise<void>>>();
  private releaseCount = 0;

  getActiveVoiceEngine(): string | null {
    return this.activeVoiceId;
  }

  getReleaseCount(): number {
    return this.releaseCount;
  }

  /**
   * Ensures only ONE heavy voice engine is active at a time. Acquiring a new engine
   * automatically releases the previous one before registering the replacement.
   */
  async acquireVoiceEngine(
    engineId: string,
    release: () => void | Promise<void>,
  ): Promise<{ releasedPrevious: string | null }> {
    const prevId = this.activeVoiceId;
    const prevRelease = this.activeVoiceRelease;
    let releasedPrevious: string | null = null;

    if (prevId && prevId !== engineId && prevRelease) {
      releasedPrevious = prevId;
      this.activeVoiceId = null;
      this.activeVoiceRelease = null;
      try {
        await prevRelease();
      } finally {
        this.releaseCount += 1;
      }
    }

    this.activeVoiceId = engineId;
    this.activeVoiceRelease = release;
    return { releasedPrevious };
  }

  async releaseVoiceEngine(): Promise<boolean> {
    if (!this.activeVoiceId) return false;
    const fn = this.activeVoiceRelease;
    this.activeVoiceId = null;
    this.activeVoiceRelease = null;
    if (fn) {
      try {
        await fn();
      } finally {
        this.releaseCount += 1;
      }
    }
    return true;
  }

  registerCleanup(scope: ResourceScope, fn: () => void | Promise<void>): () => void {
    let bucket = this.cleanups.get(scope);
    if (!bucket) {
      bucket = new Set();
      this.cleanups.set(scope, bucket);
    }
    bucket.add(fn);
    return () => {
      bucket?.delete(fn);
      if (bucket && bucket.size === 0) this.cleanups.delete(scope);
    };
  }

  async disposeScope(scope: ResourceScope): Promise<number> {
    const bucket = this.cleanups.get(scope);
    if (!bucket) return 0;
    const fns = Array.from(bucket);
    this.cleanups.delete(scope);
    for (const fn of fns) {
      try {
        await fn();
      } finally {
        this.releaseCount += 1;
      }
    }
    if (scope === 'voice') await this.releaseVoiceEngine();
    return fns.length;
  }

  async disposeAll(): Promise<void> {
    await this.releaseVoiceEngine();
    const scopes = Array.from(this.cleanups.keys());
    for (const s of scopes) {
      await this.disposeScope(s);
    }
  }

  getStorageReport(storage: Storage | undefined = globalThis.localStorage): StorageReport {
    const byKey: StorageKeyStat[] = [];
    let total = 0;
    if (storage) {
      try {
        for (let i = 0; i < storage.length; i += 1) {
          const key = storage.key(i);
          if (!key) continue;
          const val = storage.getItem(key) || '';
          const bytes = (key.length + val.length) * 2; // UTF-16 code unit estimate
          total += bytes;
          byKey.push({ key, bytes });
        }
      } catch {
        /* storage blocked */
      }
    }
    byKey.sort((a, b) => b.bytes - a.bytes);
    let registeredCleanups = 0;
    for (const bucket of this.cleanups.values()) registeredCleanups += bucket.size;
    return {
      totalLocalStorageBytes: total,
      byKey: byKey.slice(0, 12),
      activeVoiceEngine: this.activeVoiceId,
      activeScopes: Array.from(this.cleanups.keys()),
      registeredCleanups,
    };
  }
}
