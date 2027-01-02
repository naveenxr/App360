class AssistantTelemetryService {
  constructor() {
    this.MAX_RECENT_EVENTS = 25;
    this.reset();
  }

  reset() {
    this.startedAt = new Date().toISOString();
    this.totalRequests = 0;
    this.mistralApiCalls = 0;
    this.mistralRetries = 0;
    this.mistralSuccessCount = 0;
    this.mistralFailureCount = 0;
    this.cacheHits = 0;
    this.cacheMisses = 0;
    this.deterministicBypassCount = 0;
    this.deduplicatedRequests = 0;
    this.tokens = {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0
    };
    this.totalLlmLatencyMs = 0;
    this.totalEndToEndLatencyMs = 0;
    this.byFeature = {};
    this.byModel = {};
    this.recentEvents = [];
  }

  _ensureFeature(feature) {
    const key = feature || 'UNKNOWN';
    if (!this.byFeature[key]) {
      this.byFeature[key] = {
        requests: 0,
        mistralCalls: 0,
        cacheHits: 0,
        deterministicBypasses: 0,
        deduplicated: 0,
        failures: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0
      };
    }
    return this.byFeature[key];
  }

  _ensureModel(model) {
    const key = model || 'unknown';
    if (!this.byModel[key]) {
      this.byModel[key] = {
        calls: 0,
        failures: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        totalLatencyMs: 0
      };
    }
    return this.byModel[key];
  }

  /**
   * Records a single upstream Mistral HTTP request (without prompts, keys, or PII).
   */
  recordLlmCall({
    feature = 'CHAT',
    model = 'mistral-small-latest',
    usage = null,
    latencyMs = 0,
    success = true,
    retriesUsed = 0,
    errorCode = null
  }) {
    const attempts = 1 + (retriesUsed || 0);
    this.mistralApiCalls += attempts;
    this.mistralRetries += retriesUsed || 0;

    const inputTokens = Number(usage?.prompt_tokens || 0);
    const outputTokens = Number(usage?.completion_tokens || 0);
    const totalTokens = Number(usage?.total_tokens || inputTokens + outputTokens);

    const featureStats = this._ensureFeature(feature);
    featureStats.mistralCalls += attempts;

    const modelStats = this._ensureModel(model);
    modelStats.calls += attempts;
    modelStats.totalLatencyMs += latencyMs;

    if (success) {
      this.mistralSuccessCount += 1;
      this.totalLlmLatencyMs += latencyMs;
      this.tokens.inputTokens += inputTokens;
      this.tokens.outputTokens += outputTokens;
      this.tokens.totalTokens += totalTokens;

      featureStats.inputTokens += inputTokens;
      featureStats.outputTokens += outputTokens;
      featureStats.totalTokens += totalTokens;

      modelStats.inputTokens += inputTokens;
      modelStats.outputTokens += outputTokens;
      modelStats.totalTokens += totalTokens;
    } else {
      this.mistralFailureCount += 1;
      featureStats.failures += 1;
      modelStats.failures += 1;
    }

    if (errorCode) {
      modelStats.lastErrorCode = errorCode;
    }
  }

  /**
   * Records high-level assistant request outcomes across cache hits, bypasses, and errors.
   */
  recordOutcome({
    feature = 'UNKNOWN',
    model = null,
    cacheHit = false,
    deterministic = false,
    deduplicated = false,
    success = true,
    latencyMs = 0,
    usage = null
  }) {
    this.totalRequests += 1;
    this.totalEndToEndLatencyMs += latencyMs;

    const featureStats = this._ensureFeature(feature);
    featureStats.requests += 1;

    if (cacheHit) {
      this.cacheHits += 1;
      featureStats.cacheHits += 1;
    } else if (!deterministic && success) {
      this.cacheMisses += 1;
    }

    if (deterministic) {
      this.deterministicBypassCount += 1;
      featureStats.deterministicBypasses += 1;
    }

    if (deduplicated) {
      this.deduplicatedRequests += 1;
      featureStats.deduplicated += 1;
    }

    if (!success) {
      featureStats.failures += 1;
    }

    this.recentEvents.unshift({
      timestamp: new Date().toISOString(),
      feature,
      model,
      cacheHit,
      deterministic,
      deduplicated,
      success,
      latencyMs,
      inputTokens: Number(usage?.prompt_tokens || 0),
      outputTokens: Number(usage?.completion_tokens || 0),
      totalTokens: Number(usage?.total_tokens || 0)
    });

    if (this.recentEvents.length > this.MAX_RECENT_EVENTS) {
      this.recentEvents.length = this.MAX_RECENT_EVENTS;
    }
  }

  getSummary() {
    const completedCacheChecks = this.cacheHits + this.cacheMisses;
    const cacheHitRatePercent =
      completedCacheChecks > 0
        ? Math.round((this.cacheHits / completedCacheChecks) * 100)
        : 0;
    const llmAvoidanceRatePercent =
      this.totalRequests > 0
        ? Math.round(
            ((this.cacheHits + this.deterministicBypassCount + this.deduplicatedRequests) /
              this.totalRequests) *
              100
          )
        : 0;
    const avgLlmLatencyMs =
      this.mistralSuccessCount > 0
        ? Math.round(this.totalLlmLatencyMs / this.mistralSuccessCount)
        : 0;
    const avgEndToEndLatencyMs =
      this.totalRequests > 0
        ? Math.round(this.totalEndToEndLatencyMs / this.totalRequests)
        : 0;

    return {
      startedAt: this.startedAt,
      totalRequests: this.totalRequests,
      mistralApiCalls: this.mistralApiCalls,
      mistralRetries: this.mistralRetries,
      mistralSuccessCount: this.mistralSuccessCount,
      mistralFailureCount: this.mistralFailureCount,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      cacheHitRatePercent,
      deterministicBypassCount: this.deterministicBypassCount,
      deduplicatedRequests: this.deduplicatedRequests,
      llmAvoidanceRatePercent,
      avgLlmLatencyMs,
      avgEndToEndLatencyMs,
      tokens: { ...this.tokens },
      byFeature: this.byFeature,
      byModel: Object.fromEntries(
        Object.entries(this.byModel).map(([name, m]) => [
          name,
          {
            calls: m.calls,
            failures: m.failures,
            inputTokens: m.inputTokens,
            outputTokens: m.outputTokens,
            totalTokens: m.totalTokens,
            avgLatencyMs: m.calls > 0 ? Math.round(m.totalLatencyMs / m.calls) : 0
          }
        ])
      ),
      recentEvents: this.recentEvents
    };
  }
}

module.exports = new AssistantTelemetryService();
