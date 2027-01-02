import apiClient from './api';
import {
  CreateReportPayload,
  ReportAdminSummaryCounts,
  ReportItem,
  ReportStatus,
} from '../types/report';

export interface MyReportsListResponse {
  reports: ReportItem[];
  total: number;
  page: number;
  totalPages: number;
}

export interface AdminReportsListResponse {
  reports: ReportItem[];
  total: number;
  page: number;
  totalPages: number;
  summary: ReportAdminSummaryCounts;
}

export const reportService = {
  async createReport(payload: CreateReportPayload): Promise<ReportItem> {
    const response = await apiClient.post<{
      success: boolean;
      data: { report: ReportItem };
    }>('/reports', payload);
    return response.data.data.report;
  },

  async getMyReports(params?: {
    reportType?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<MyReportsListResponse> {
    const response = await apiClient.get<{
      success: boolean;
      data: MyReportsListResponse;
    }>('/reports/my', { params });
    return response.data.data;
  },

  async getReportById(reportId: string): Promise<ReportItem> {
    const response = await apiClient.get<{
      success: boolean;
      data: { report: ReportItem };
    }>(`/reports/${encodeURIComponent(reportId)}`);
    return response.data.data.report;
  },

  async adminGetReports(params?: {
    search?: string;
    reportType?: string;
    affectedModule?: string;
    priority?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<AdminReportsListResponse> {
    const response = await apiClient.get<{
      success: boolean;
      data: AdminReportsListResponse;
    }>('/admin/reports', { params });
    return response.data.data;
  },

  async adminGetReportById(reportId: string): Promise<ReportItem> {
    const response = await apiClient.get<{
      success: boolean;
      data: { report: ReportItem };
    }>(`/admin/reports/${encodeURIComponent(reportId)}`);
    return response.data.data.report;
  },

  async adminUpdateStatus(
    reportId: string,
    payload: {
      status: ReportStatus;
      resolutionNotes?: string;
      adminNotes?: string;
      notes?: string;
    }
  ): Promise<ReportItem> {
    const response = await apiClient.patch<{
      success: boolean;
      data: { report: ReportItem };
    }>(`/admin/reports/${encodeURIComponent(reportId)}/status`, payload);
    return response.data.data.report;
  },

  async adminUpdateNotes(
    reportId: string,
    payload: {
      adminNotes?: string;
      resolutionNotes?: string;
    }
  ): Promise<ReportItem> {
    const response = await apiClient.patch<{
      success: boolean;
      data: { report: ReportItem };
    }>(`/admin/reports/${encodeURIComponent(reportId)}/notes`, payload);
    return response.data.data.report;
  },
};

export default reportService;
