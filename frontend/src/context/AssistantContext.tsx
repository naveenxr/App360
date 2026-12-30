'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from './AuthContext';
import assistantService from '../services/assistantService';
import {
  AssistantCapabilities,
  AssistantMessage,
  AssistantPageContext,
  AssistantProposedAction,
  ReportType,
} from '../types/assistant';

interface AssistantContextType {
  isOpen: boolean;
  isLoading: boolean;
  error: string | null;
  messages: AssistantMessage[];
  pageContext: AssistantPageContext;
  capabilities: AssistantCapabilities | null;
  actionProcessingId: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  sendMessage: (text: string) => Promise<void>;
  generateReport: (reportType: ReportType, filters?: { siteId?: string; deviceId?: string }) => Promise<void>;
  retryLastMessage: () => Promise<void>;
  clearChat: () => void;
  navigateToRoute: (path: string) => void;
  decideProposedAction: (
    messageId: string,
    action: AssistantProposedAction,
    decision: 'APPROVE' | 'REJECT',
    editedNotes?: string
  ) => Promise<void>;
}

const AssistantContext = createContext<AssistantContextType | undefined>(undefined);

const generateMessageId = () => `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<AssistantCapabilities | null>(null);
  const [actionProcessingId, setActionProcessingId] = useState<string | null>(null);
  const [pageContext, setPageContext] = useState<AssistantPageContext>({ pathname: '/dashboard' });

  // Sync current route & query parameters without unmounting page state
  useEffect(() => {
    const syncContext = () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      setPageContext({
        pathname,
        siteId: params.get('siteId') || undefined,
        deviceId: params.get('deviceId') || undefined,
        alarmId: params.get('alarmId') || undefined,
        eventId: params.get('eventId') || undefined,
      });
    };

    syncContext();
    window.addEventListener('app360:search-navigate', syncContext);
    window.addEventListener('popstate', syncContext);
    return () => {
      window.removeEventListener('app360:search-navigate', syncContext);
      window.removeEventListener('popstate', syncContext);
    };
  }, [pathname]);

  // Reset state on logout so sessions remain isolated
  useEffect(() => {
    if (!isAuthenticated) {
      setIsOpen(false);
      setMessages([]);
      setError(null);
      setLastPrompt(null);
      setCapabilities(null);
      return;
    }

    let cancelled = false;
    assistantService
      .getCapabilities()
      .then((caps) => {
        if (!cancelled) setCapabilities(caps);
      })
      .catch(() => {
        // Non-blocking: UI still works cleanly using AuthContext defaults
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.id]);

  const openDrawer = useCallback(() => setIsOpen(true), []);
  const closeDrawer = useCallback(() => setIsOpen(false), []);
  const toggleDrawer = useCallback(() => setIsOpen((prev) => !prev), []);
  const navigateToRoute = useCallback(
    (path: string) => {
      if (!path) return;
      router.push(path);
    },
    [router]
  );

  const extractApiError = (err: unknown): string => {
    const e = err as {
      code?: string;
      message?: string;
      response?: { status?: number; data?: { error?: { message?: string } } };
    };
    if (e?.response?.data?.error?.message) {
      return e.response.data.error.message;
    }
    if (e?.code === 'ECONNABORTED' || String(e?.message).toLowerCase().includes('timeout')) {
      return 'The AI service timed out while analyzing App360 data. Please retry.';
    }
    if (e?.response?.status === 429) {
      return 'AI assistant rate limit reached. Please wait a moment before sending another query.';
    }
    return e?.message || 'Unable to reach the App360 AI assistant right now.';
  };

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || isLoading) return;

      setError(null);
      setLastPrompt(trimmed);

      const userMsg: AssistantMessage = {
        id: generateMessageId(),
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };

      const recentHistory = messages
        .slice(-6)
        .filter((m) => !m.error)
        .map((m) => {
          const tags: string[] = [];
          if (m.structured?.incidentSummary?.eventId) {
            tags.push(m.structured.incidentSummary.eventId);
          }
          if (m.structured?.alertDetails?.externalAlarmId) {
            tags.push(m.structured.alertDetails.externalAlarmId);
          }
          if (m.structured?.report?.title) {
            tags.push(m.structured.report.title);
          }
          const suffix = tags.length > 0 ? ` [${tags.join(', ')}]` : '';
          return {
            role: m.role,
            content: `${m.content.slice(0, 420)}${suffix}`,
          };
        });

      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      try {
        const result = await assistantService.query({
          message: trimmed,
          context: pageContext,
          history: recentHistory,
        });

        const assistantMsg: AssistantMessage = {
          id: generateMessageId(),
          role: 'assistant',
          content: result.reply,
          timestamp: new Date().toISOString(),
          intent: result.intent,
          outOfScope: result.outOfScope,
          noData: result.noData,
          structured: result.structured || null,
          model: result.model || null,
          cached: Boolean(result.cached),
        };

        setMessages((prev) => [...prev, assistantMsg]);

        if (
          result.structured?.navigation?.path &&
          result.structured.navigation.autoNavigate !== false
        ) {
          router.push(result.structured.navigation.path);
        }
      } catch (err) {
        const errorMsg = extractApiError(err);
        setError(errorMsg);
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, messages, pageContext, router]
  );

  const generateReport = useCallback(
    async (reportType: ReportType, filters?: { siteId?: string; deviceId?: string }) => {
      if (isLoading) return;

      const labelMap: Record<ReportType, string> = {
        DAILY_ALERT_SUMMARY: 'Daily Alert Summary Report',
        CRITICAL_ALERT_REPORT: 'Critical Alert Report',
        SITE_WISE_ALERT_REPORT: 'Site-Wise Alert Report',
        INCIDENT_SUMMARY_REPORT: 'Incident Summary Report',
        ALERT_TREND_SUMMARY: 'Alert Trend Summary Report',
        DEVICE_WISE_ALERT_ANALYSIS: 'Device-Wise Alert Analysis Report',
      };

      const reportLabel = labelMap[reportType] || reportType;
      const scopeSuffix = filters?.siteId
        ? ` for site ${filters.siteId}`
        : filters?.deviceId
          ? ` for device ${filters.deviceId}`
          : '';

      setError(null);
      const userMsg: AssistantMessage = {
        id: generateMessageId(),
        role: 'user',
        content: `Generate ${reportLabel}${scopeSuffix}`,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      try {
        const result = await assistantService.generateReport({
          reportType,
          siteId: filters?.siteId || pageContext.siteId,
          deviceId: filters?.deviceId || pageContext.deviceId,
          context: pageContext,
        });

        const assistantMsg: AssistantMessage = {
          id: generateMessageId(),
          role: 'assistant',
          content: result.reply,
          timestamp: new Date().toISOString(),
          intent: result.intent,
          outOfScope: result.outOfScope,
          noData: result.noData,
          structured: result.structured || null,
          model: result.model || null,
          cached: Boolean(result.cached),
        };

        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, pageContext]
  );

  const retryLastMessage = useCallback(async () => {
    if (!lastPrompt || isLoading) return;
    setError(null);
    setIsLoading(true);

    try {
      const result = await assistantService.query({
        message: lastPrompt,
        context: pageContext,
        history: [],
      });

      const assistantMsg: AssistantMessage = {
        id: generateMessageId(),
        role: 'assistant',
        content: result.reply,
        timestamp: new Date().toISOString(),
        intent: result.intent,
        outOfScope: result.outOfScope,
        noData: result.noData,
        structured: result.structured || null,
        model: result.model || null,
        cached: Boolean(result.cached),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (
        result.structured?.navigation?.path &&
        result.structured.navigation.autoNavigate !== false
      ) {
        router.push(result.structured.navigation.path);
      }
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setIsLoading(false);
    }
  }, [lastPrompt, isLoading, pageContext, router]);

  const clearChat = useCallback(() => {
    setMessages([]);
    setError(null);
    setLastPrompt(null);
  }, []);

  const decideProposedAction = useCallback(
    async (
      messageId: string,
      action: AssistantProposedAction,
      decision: 'APPROVE' | 'REJECT',
      editedNotes?: string
    ) => {
      setActionProcessingId(action.proposalId);
      setError(null);

      try {
        const res = await assistantService.submitActionDecision({
          proposalId: action.proposalId,
          decision,
          actionType: action.actionType,
          targetId: action.targetId,
          targetLabel: action.targetLabel,
          notes: editedNotes !== undefined ? editedNotes : action.suggestedNotes,
        });

        setMessages((prev) =>
          prev.map((msg) => {
            if (msg.id !== messageId || !msg.structured?.proposedActions) {
              return msg;
            }
            return {
              ...msg,
              structured: {
                ...msg.structured,
                proposedActions: msg.structured.proposedActions.map((pa) =>
                  pa.proposalId === action.proposalId
                    ? {
                        ...pa,
                        status: res.status,
                        decisionNotes: editedNotes !== undefined ? editedNotes : action.suggestedNotes,
                        decidedAt: new Date().toISOString(),
                        executionMessage: res.message,
                      }
                    : pa
                ),
              },
            };
          })
        );
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setActionProcessingId(null);
      }
    },
    []
  );

  return (
    <AssistantContext.Provider
      value={{
        isOpen,
        isLoading,
        error,
        messages,
        pageContext,
        capabilities,
        actionProcessingId,
        openDrawer,
        closeDrawer,
        toggleDrawer,
        sendMessage,
        generateReport,
        retryLastMessage,
        clearChat,
        navigateToRoute,
        decideProposedAction,
      }}
    >
      {children}
    </AssistantContext.Provider>
  );
}

export function useAssistant(): AssistantContextType {
  const context = useContext(AssistantContext);
  if (!context) {
    throw new Error('useAssistant must be used within an AssistantProvider');
  }
  return context;
}
