import apiClient from './api';
import {
  AssistantActionDecisionRequest,
  AssistantActionDecisionResponse,
  AssistantCapabilities,
  AssistantPageContext,
  AssistantQueryRequest,
  AssistantQueryResponse,
  ReportType,
} from '../types/assistant';

const AI_REQUEST_TIMEOUT_MS = 35000;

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
};

export default assistantService;
