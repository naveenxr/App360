const axios = require('axios');
const config = require('../config/env');
const AssistantTelemetryService = require('./AssistantTelemetryService');

const TRANSIENT_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const TRANSIENT_NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ENOTFOUND',
  'EPIPE',
  'ERR_CANCELED'
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class MistralClientService {
  /**
   * Checks whether a Mistral API key is configured in backend environment variables.
   * @returns {boolean}
   */
  isConfigured() {
    const key = (process.env.MISTRAL_API_KEY || config.MISTRAL_API_KEY || '').trim();
    return key.length > 0 && !key.startsWith('replace_with_');
  }

  getModelName() {
    return (process.env.MISTRAL_MODEL || config.MISTRAL_MODEL || 'mistral-small-latest').trim();
  }

  getVisionModelName() {
    return (process.env.MISTRAL_VISION_MODEL || config.MISTRAL_VISION_MODEL || 'pixtral-12b-2409').trim();
  }

  getVisionEndpointUrl() {
    return (process.env.VISION_API_URL || config.VISION_API_URL || '').trim();
  }

  isExternalPublicUrl(rawUrl) {
    if (!rawUrl) return false;
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      const blockedPublicHosts = [
        'api.mistral.ai',
        'api.openai.com',
        'api.anthropic.com',
        'generativelanguage.googleapis.com'
      ];
      return blockedPublicHosts.some((b) => host === b || host.endsWith(`.${b}`));
    } catch {
      return true;
    }
  }

  isVisionEnabled() {
    const raw = process.env.MISTRAL_VISION_ENABLED;
    return raw !== undefined ? raw === 'true' : config.MISTRAL_VISION_ENABLED !== false;
  }

  isVisionConfigured() {
    if (!this.isVisionEnabled()) return false;
    const visionUrl = this.getVisionEndpointUrl();
    if (!visionUrl) return false;
    const allowExternal =
      (process.env.VISION_ALLOW_EXTERNAL || String(config.VISION_ALLOW_EXTERNAL)) === 'true';
    if (!allowExternal && this.isExternalPublicUrl(visionUrl)) {
      return false;
    }
    return true;
  }

  /**
   * Safely parses JSON from Mistral message content, stripping optional markdown code fences.
   * @param {string} rawText
   * @returns {Object|null}
   */
  safeParseJson(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;

    const trimmed = rawText.trim();
    try {
      return JSON.parse(trimmed);
    } catch {
      const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fencedMatch && fencedMatch[1]) {
        try {
          return JSON.parse(fencedMatch[1].trim());
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  isRetryableError(error) {
    const status = error?.response?.status;
    if (status && TRANSIENT_HTTP_STATUSES.has(status)) {
      return true;
    }
    if (
      TRANSIENT_NETWORK_CODES.has(error?.code) ||
      error?.name === 'AbortError' ||
      /timeout/i.test(String(error?.message || ''))
    ) {
      return true;
    }
    return false;
  }

  async _postChatRequest({
    model,
    messages,
    jsonMode = true,
    maxTokens = null,
    temperature = 0.1,
    feature = 'CHAT',
    maxRetries = null,
    apiUrlOverride = null,
    apiKeyOverride = null,
    requireApiKey = true
  }) {
    const apiKey = (
      apiKeyOverride !== null
        ? apiKeyOverride
        : process.env.MISTRAL_API_KEY || config.MISTRAL_API_KEY || ''
    ).trim();
    if (requireApiKey && (!apiKey || apiKey.startsWith('replace_with_'))) {
      const err = new Error(
        'Mistral AI API key is not configured on the backend server. Please configure MISTRAL_API_KEY.'
      );
      err.statusCode = 503;
      err.code = 'AI_NOT_CONFIGURED';
      throw err;
    }

    const apiUrl = (
      apiUrlOverride ||
      process.env.MISTRAL_API_URL ||
      config.MISTRAL_API_URL ||
      'https://api.mistral.ai/v1/chat/completions'
    ).trim();
    const timeoutMs = Number(process.env.MISTRAL_TIMEOUT_MS || config.MISTRAL_TIMEOUT_MS) || 20000;
    const resolvedMaxTokens =
      Number(maxTokens || process.env.MISTRAL_MAX_TOKENS || config.MISTRAL_MAX_TOKENS) || 900;
    const resolvedMaxRetries =
      maxRetries !== null
        ? maxRetries
        : Number(process.env.MISTRAL_RETRY_MAX ?? 2);
    const retryBaseMs = Number(process.env.MISTRAL_RETRY_BASE_MS || 150);

    const payload = {
      model,
      messages,
      temperature,
      max_tokens: resolvedMaxTokens,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
    };

    const overallStartedAt = Date.now();
    let retriesUsed = 0;

    for (let attempt = 0; attempt <= resolvedMaxRetries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const headers = {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
        };

        const response = await axios.post(apiUrl, payload, {
          timeout: timeoutMs,
          signal: controller.signal,
          headers
        });

        clearTimeout(timer);

        const choiceContent = response?.data?.choices?.[0]?.message?.content;
        if (!choiceContent || typeof choiceContent !== 'string') {
          const invalidErr = new Error('Mistral AI returned an empty or malformed response.');
          invalidErr.statusCode = 502;
          invalidErr.code = 'AI_INVALID_RESPONSE';
          throw invalidErr;
        }

        const parsedJson = jsonMode ? this.safeParseJson(choiceContent) : null;
        const resolvedModel = response?.data?.model || model;
        const usage = response?.data?.usage || null;
        const llmLatencyMs = Date.now() - overallStartedAt;

        AssistantTelemetryService.recordLlmCall({
          feature,
          model: resolvedModel,
          usage,
          latencyMs: llmLatencyMs,
          success: true,
          retriesUsed
        });

        return {
          content: choiceContent,
          parsedJson,
          model: resolvedModel,
          usage,
          llmLatencyMs,
          retriesUsed
        };
      } catch (error) {
        clearTimeout(timer);

        const canRetry = attempt < resolvedMaxRetries && this.isRetryableError(error);
        if (canRetry) {
          retriesUsed += 1;
          const jitter = Math.floor(Math.random() * 40);
          const backoffMs = Math.min(2000, retryBaseMs * Math.pow(2, attempt) + jitter);
          await sleep(backoffMs);
          continue;
        }

        const totalLatencyMs = Date.now() - overallStartedAt;

        if (error.code === 'ERR_CANCELED' || error.code === 'ECONNABORTED' || error.name === 'AbortError') {
          AssistantTelemetryService.recordLlmCall({
            feature,
            model,
            latencyMs: totalLatencyMs,
            success: false,
            retriesUsed,
            errorCode: 'AI_TIMEOUT'
          });
          const timeoutErr = new Error('Mistral AI request timed out. Please retry shortly.');
          timeoutErr.statusCode = 504;
          timeoutErr.code = 'AI_TIMEOUT';
          throw timeoutErr;
        }

        if (error.statusCode) {
          AssistantTelemetryService.recordLlmCall({
            feature,
            model,
            latencyMs: totalLatencyMs,
            success: false,
            retriesUsed,
            errorCode: error.code || 'AI_ERROR'
          });
          throw error;
        }

        const status = error.response?.status;
        if (status === 401 || status === 403) {
          AssistantTelemetryService.recordLlmCall({
            feature,
            model,
            latencyMs: totalLatencyMs,
            success: false,
            retriesUsed,
            errorCode: 'AI_AUTH_ERROR'
          });
          const authErr = new Error(
            'Mistral AI authentication failed. Verify MISTRAL_API_KEY configuration.'
          );
          authErr.statusCode = 502;
          authErr.code = 'AI_AUTH_ERROR';
          throw authErr;
        }

        if (status === 429) {
          AssistantTelemetryService.recordLlmCall({
            feature,
            model,
            latencyMs: totalLatencyMs,
            success: false,
            retriesUsed,
            errorCode: 'AI_RATE_LIMITED'
          });
          const rateErr = new Error(
            'Mistral AI rate limit exceeded. Please wait before sending another request.'
          );
          rateErr.statusCode = 429;
          rateErr.code = 'AI_RATE_LIMITED';
          throw rateErr;
        }

        AssistantTelemetryService.recordLlmCall({
          feature,
          model,
          latencyMs: totalLatencyMs,
          success: false,
          retriesUsed,
          errorCode: 'AI_UPSTREAM_ERROR'
        });

        console.error(
          `⚠️ [MistralClient] Upstream error (${status || error.code || 'NETWORK'}): ${error.message}`
        );
        const upstreamErr = new Error(
          'Unable to generate AI response right now due to an upstream AI service error.'
        );
        upstreamErr.statusCode = 502;
        upstreamErr.code = 'AI_UPSTREAM_ERROR';
        throw upstreamErr;
      }
    }
  }

  /**
   * Executes a chat completion request against Mistral's official REST API
   * with controlled exponential backoff for transient errors and anonymized usage tracking.
   */
  async completeChat({
    systemPrompt,
    userPrompt,
    history = [],
    jsonMode = true,
    maxTokens = null,
    temperature = 0.1,
    feature = 'CHAT',
    maxRetries = null
  }) {
    const safeHistory = Array.isArray(history)
      ? history
          .filter(
            (m) =>
              m &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0
          )
          .slice(-4)
          .map((m) => ({
            role: m.role,
            content: m.content.trim().slice(0, 420)
          }))
      : [];

    return await this._postChatRequest({
      model: this.getModelName(),
      messages: [
        { role: 'system', content: systemPrompt },
        ...safeHistory,
        { role: 'user', content: userPrompt }
      ],
      jsonMode,
      maxTokens,
      temperature,
      feature,
      maxRetries
    });
  }

  /**
   * Executes a multimodal Vision request strictly against a separately hosted,
   * company-controlled Mistral vision model endpoint (`VISION_API_URL`).
   * Never sends image payloads to public external APIs.
   */
  async completeVisionChat({
    systemPrompt,
    userPrompt,
    imageDataUrl,
    history = [],
    jsonMode = true,
    maxTokens = 550,
    temperature = 0.1,
    feature = 'VISION_ANALYSIS',
    maxRetries = null
  }) {
    const visionUrl = this.getVisionEndpointUrl();
    if (!this.isVisionEnabled() || !visionUrl) {
      const err = new Error(
        'Company-controlled Mistral Vision endpoint (VISION_API_URL) is not configured on the backend.'
      );
      err.statusCode = 503;
      err.code = 'VISION_NOT_CONFIGURED';
      throw err;
    }

    const allowExternal =
      (process.env.VISION_ALLOW_EXTERNAL || String(config.VISION_ALLOW_EXTERNAL)) === 'true';
    if (!allowExternal && this.isExternalPublicUrl(visionUrl)) {
      const blockErr = new Error(
        'External vision API transmission is disabled by App360 security policy. Configure a company-controlled internal VISION_API_URL.'
      );
      blockErr.statusCode = 403;
      blockErr.code = 'EXTERNAL_VISION_BLOCKED';
      throw blockErr;
    }

    const visionApiKey = (process.env.VISION_API_KEY || config.VISION_API_KEY || '').trim();

    const safeHistory = Array.isArray(history)
      ? history
          .filter(
            (m) =>
              m &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0
          )
          .slice(-4)
          .map((m) => ({
            role: m.role,
            content: m.content.trim().slice(0, 320)
          }))
      : [];

    return await this._postChatRequest({
      model: this.getVisionModelName(),
      messages: [
        { role: 'system', content: systemPrompt },
        ...safeHistory,
        {
          role: 'user',
          content: [
            { type: 'text', text: userPrompt },
            { type: 'image_url', image_url: imageDataUrl }
          ]
        }
      ],
      jsonMode,
      maxTokens,
      temperature,
      feature,
      maxRetries,
      apiUrlOverride: visionUrl,
      apiKeyOverride: visionApiKey,
      requireApiKey: false
    });
  }
}

module.exports = new MistralClientService();
