const crypto = require('crypto');

class AssistantCacheService {
  constructor() {
    this.cache = new Map();
    this.inFlight = new Map();
    this.MAX_CACHE_ENTRIES = 120;
    this.telemetryEpoch = 1;
    this.lastInvalidatedAt = new Date().toISOString();
    this.lastInvalidationReason = 'STARTUP';
  }

  getTelemetryEpoch() {
    return this.telemetryEpoch;
  }

  /**
   * Increments the telemetry epoch and clears cached analytical summaries/reports
   * whenever alarms, incidents, or RBAC configurations change.
   * Safe for any service to call without circular dependencies.
   */
  bumpTelemetryEpoch(reason = 'DATA_MUTATION') {
    this.telemetryEpoch += 1;
    this.cache.clear();
    this.lastInvalidatedAt = new Date().toISOString();
    this.lastInvalidationReason = reason;
    return this.telemetryEpoch;
  }

  invalidate() {
    return this.bumpTelemetryEpoch('EXPLICIT_INVALIDATION');
  }

  buildKey(payload) {
    const raw = JSON.stringify({
      epoch: this.telemetryEpoch,
      ...payload
    });
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  get(key, ttlMs) {
    if (!ttlMs || ttlMs <= 0) return null;
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (Date.now() - entry.createdAt > ttlMs) {
      this.cache.delete(key);
      return null;
    }

    // Refresh LRU order on read
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlMs) {
    if (!ttlMs || ttlMs <= 0) return;

    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }

    this.cache.set(key, {
      createdAt: Date.now(),
      value
    });
  }

  /**
   * Deduplicates concurrent identical in-flight operations so duplicate clicks
   * or bursts do not dispatch duplicate Mistral HTTP calls.
   *
   * @param {string} key
   * @param {Function} factory - Async operation returning result object
   * @returns {Promise<{ value: any, deduplicated: boolean }>}
   */
  async runDeduplicated(key, factory) {
    if (this.inFlight.has(key)) {
      const value = await this.inFlight.get(key);
      return { value, deduplicated: true };
    }

    const promise = (async () => {
      try {
        return await factory();
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    const value = await promise;
    return { value, deduplicated: false };
  }

  getStats() {
    return {
      entries: this.cache.size,
      maxEntries: this.MAX_CACHE_ENTRIES,
      inFlightCount: this.inFlight.size,
      telemetryEpoch: this.telemetryEpoch,
      lastInvalidatedAt: this.lastInvalidatedAt,
      lastInvalidationReason: this.lastInvalidationReason
    };
  }
}

module.exports = new AssistantCacheService();
