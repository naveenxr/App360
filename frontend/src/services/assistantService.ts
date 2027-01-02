import apiClient from './api';
import {
  AssistantActionDecisionRequest,
  AssistantActionDecisionResponse,
  AssistantCapabilities,
  AssistantConversationSummary,
  AssistantImageReference,
  AssistantMessage,
  AssistantPageContext,
  AssistantQueryRequest,
  AssistantQueryResponse,
  PendingCopilotImage,
  ReportType,
} from '../types/assistant';

const AI_REQUEST_TIMEOUT_MS = 45000;

export const assistantService = {
  async query(payload: AssistantQueryRequest): Promise<AssistantQueryResponse> {
    const response = await apiClient.post<{
      success: boolean;
      data: AssistantQueryResponse;
    }>('/assistant/query', payload, {
      timeout: AI_REQUEST_TIMEOUT_MS,
    });
    return response.data.data;
  },

  async generateReport(payload: {
    reportType: ReportType;
    siteId?: string;
    deviceId?: string;
    conversationId?: string;
    context?: AssistantPageContext;
  }): Promise<AssistantQueryResponse> {
    const response = await apiClient.post<{
      success: boolean;
      data: AssistantQueryResponse;
    }>('/assistant/report', payload, {
      timeout: AI_REQUEST_TIMEOUT_MS,
    });
    return response.data.data;
  },

  async submitActionDecision(
    payload: AssistantActionDecisionRequest
  ): Promise<AssistantActionDecisionResponse> {
    const response = await apiClient.post<{
      success: boolean;
      data: AssistantActionDecisionResponse;
    }>('/assistant/actions/decision', payload, {
      timeout: 20000,
    });
    return response.data.data;
  },

  async getCapabilities(): Promise<AssistantCapabilities> {
    const response = await apiClient.get<{
      success: boolean;
      data: AssistantCapabilities;
    }>('/assistant/capabilities');
    return response.data.data;
  },

  async listConversations(search?: string): Promise<AssistantConversationSummary[]> {
    const params = new URLSearchParams();
    if (search && search.trim()) params.set('search', search.trim());
    params.set('limit', '35');
    const response = await apiClient.get<{
      success: boolean;
      data: AssistantConversationSummary[];
    }>(`/assistant/conversations?${params.toString()}`);
    return response.data.data;
  },

  async createConversation(title?: string): Promise<AssistantConversationSummary> {
    const response = await apiClient.post<{
      success: boolean;
      data: AssistantConversationSummary;
    }>('/assistant/conversations', title ? { title } : {});
    return response.data.data;
  },

  async getConversation(
    conversationId: string
  ): Promise<{ conversation: AssistantConversationSummary; messages: AssistantMessage[] }> {
    const response = await apiClient.get<{
      success: boolean;
      data: { conversation: AssistantConversationSummary; messages: AssistantMessage[] };
    }>(`/assistant/conversations/${encodeURIComponent(conversationId)}`);
    return response.data.data;
  },

  async renameConversation(
    conversationId: string,
    title: string
  ): Promise<AssistantConversationSummary> {
    const response = await apiClient.patch<{
      success: boolean;
      data: AssistantConversationSummary;
    }>(`/assistant/conversations/${encodeURIComponent(conversationId)}`, { title });
    return response.data.data;
  },

  async deleteConversation(
    conversationId: string
  ): Promise<{ deleted: boolean; conversationId: string }> {
    const response = await apiClient.delete<{
      success: boolean;
      data: { deleted: boolean; conversationId: string };
    }>(`/assistant/conversations/${encodeURIComponent(conversationId)}`);
    return response.data.data;
  },

  async uploadImage(
    payload: PendingCopilotImage & { conversationId?: string }
  ): Promise<AssistantImageReference> {
    const response = await apiClient.post<{
      success: boolean;
      data: AssistantImageReference;
    }>('/assistant/images', payload, {
      timeout: 25000,
    });
    return response.data.data;
  },

  async fetchProtectedImageUrl(imageUrl: string): Promise<string> {
    const response = await apiClient.get<Blob>(imageUrl, {
      responseType: 'blob',
      timeout: 15000,
    });
    return URL.createObjectURL(response.data);
  },
};

export default assistantService;
