const axios = require('axios');
const config = require('../config/env');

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

  /**
   * Executes a chat completion request against Mistral's official REST API.
   * Ensures strict timeouts, bounded token output, and sanitized error reporting.
   *
   * @param {Object} params
   * @param {string} params.systemPrompt
   * @param {string} params.userPrompt
   * @param {Array<{role: string, content: string}>} [params.history]
   * @param {boolean} [params.jsonMode]
   * @param {number} [params.maxTokens]
   * @param {number} [params.temperature]
   * @returns {Promise<{ content: string, parsedJson: Object|null, model: string, usage: Object|null }>}
   */
  async completeChat({
    systemPrompt,
    userPrompt,
    history = [],
    jsonMode = true,
    maxTokens = null,
    temperature = 0.1
  }) {
    const apiKey = (process.env.MISTRAL_API_KEY || config.MISTRAL_API_KEY || '').trim();
    if (!apiKey || apiKey.startsWith('replace_with_')) {
      const err = new Error(
        'Mistral AI API key is not configured on the backend server. Please configure MISTRAL_API_KEY.'
      );
      err.statusCode = 503;
      err.code = 'AI_NOT_CONFIGURED';
      throw err;
    }

    const model = this.getModelName();
    const apiUrl = (process.env.MISTRAL_API_URL || config.MISTRAL_API_URL || 'https://api.mistral.ai/v1/chat/completions').trim();
    const timeoutMs = Number(process.env.MISTRAL_TIMEOUT_MS || config.MISTRAL_TIMEOUT_MS) || 20000;
    const resolvedMaxTokens = Number(maxTokens || process.env.MISTRAL_MAX_TOKENS || config.MISTRAL_MAX_TOKENS) || 900;

    // Sanitize bounded conversation history (keep at most 4 recent messages)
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
            content: m.content.trim().slice(0, 600)
          }))
      : [];

    const messages = [
      { role: 'system', content: systemPrompt },
      ...safeHistory,
      { role: 'user', content: userPrompt }
    ];

    const payload = {
      model,
      messages,
      temperature,
      max_tokens: resolvedMaxTokens,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const llmStartAt = Date.now();

    try {
      const response = await axios.post(apiUrl, payload, {
        timeout: timeoutMs,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        }
      });

      const choiceContent = response?.data?.choices?.[0]?.message?.content;
      if (!choiceContent || typeof choiceContent !== 'string') {
        const invalidErr = new Error('Mistral AI returned an empty or malformed response.');
        invalidErr.statusCode = 502;
        invalidErr.code = 'AI_INVALID_RESPONSE';
        throw invalidErr;
      }

      const parsedJson = jsonMode ? this.safeParseJson(choiceContent) : null;

      return {
        content: choiceContent,
        parsedJson,
        model: response?.data?.model || model,
        usage: response?.data?.usage || null,
        llmLatencyMs: Date.now() - llmStartAt
      };
    } catch (error) {
      if (error.code === 'ERR_CANCELED' || error.code === 'ECONNABORTED' || error.name === 'AbortError') {
        const timeoutErr = new Error('Mistral AI request timed out. Please retry shortly.');
        timeoutErr.statusCode = 504;
        timeoutErr.code = 'AI_TIMEOUT';
        throw timeoutErr;
      }

      if (error.statusCode) {
        throw error;
      }

      const status = error.response?.status;
      if (status === 401 || status === 403) {
        const authErr = new Error('Mistral AI authentication failed. Verify MISTRAL_API_KEY configuration.');
        authErr.statusCode = 502;
        authErr.code = 'AI_AUTH_ERROR';
        throw authErr;
      }

      if (status === 429) {
        const rateErr = new Error('Mistral AI rate limit exceeded. Please wait before sending another request.');
        rateErr.statusCode = 429;
        rateErr.code = 'AI_RATE_LIMITED';
        throw rateErr;
      }

      console.error(`⚠️ [MistralClient] Upstream error (${status || error.code || 'NETWORK'}): ${error.message}`);
      const upstreamErr = new Error('Unable to generate AI response right now due to an upstream AI service error.');
      upstreamErr.statusCode = 502;
      upstreamErr.code = 'AI_UPSTREAM_ERROR';
      throw upstreamErr;
    } finally {
      clearTimeout(timer);
    }
  }
}

module.exports = new MistralClientService();
