'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from './AuthContext';
import assistantService from '../services/assistantService';
import reportService from '../services/reportService';
import {
  AssistantCapabilities,
  AssistantConversationSummary,
  AssistantImageReference,
  AssistantMessage,
  AssistantMetricContext,
  AssistantPageContext,
  AssistantProposedAction,
  AssistantProposedReport,
  PendingCopilotImage,
  ReportType,
} from '../types/assistant';
import { AffectedModule } from '../types/report';

interface AssistantContextType {
  isOpen: boolean;
  isLoading: boolean;
  isUploadingImage: boolean;
  error: string | null;
  messages: AssistantMessage[];
  conversations: AssistantConversationSummary[];
  activeConversationId: string | null;
  activeConversationTitle: string;
  isHistoryLoading: boolean;
  isConversationLoading: boolean;
  historySearch: string;
  pageContext: AssistantPageContext;
  capabilities: AssistantCapabilities | null;
  actionProcessingId: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  setHistorySearch: (query: string) => void;
  refreshConversations: (searchOverride?: string) => Promise<void>;
  startNewChat: () => void;
  selectConversation: (conversationId: string) => Promise<void>;
  renameConversation: (conversationId: string, title: string) => Promise<void>;
  deleteConversation: (conversationId: string) => Promise<void>;
  sendMessage: (
    text: string,
    overrideContext?: Partial<AssistantPageContext>,
    imageFile?: PendingCopilotImage | null
  ) => Promise<void>;
  explainMetricWithAi: (params: {
    prompt: string;
    metricContext: AssistantMetricContext;
    siteId?: string;
    deviceId?: string;
    alarmId?: string;
    eventId?: string;
  }) => Promise<void>;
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
  confirmProposedReport: (
    messageId: string,
    proposal: AssistantProposedReport,
    decision: 'SUBMIT' | 'CANCEL',
    overrides?: {
      title?: string;
      description?: string;
      affectedModule?: AffectedModule;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    }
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
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [conversations, setConversations] = useState<AssistantConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeConversationTitle, setActiveConversationTitle] = useState<string>('New App360 Chat');
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [isConversationLoading, setIsConversationLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [lastContext, setLastContext] = useState<AssistantPageContext | null>(null);
  const [lastImageId, setLastImageId] = useState<string | null>(null);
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

  const refreshConversations = useCallback(
    async (searchOverride?: string) => {
      if (!isAuthenticated) return;
      setIsHistoryLoading(true);
      try {
        const list = await assistantService.listConversations(
          searchOverride !== undefined ? searchOverride : historySearch
        );
        setConversations(list);
      } catch {
        // Non-blocking fallback
      } finally {
        setIsHistoryLoading(false);
      }
    },
    [isAuthenticated, historySearch]
  );

  // Reset state on logout so user sessions remain strictly isolated
  useEffect(() => {
    if (!isAuthenticated) {
      setIsOpen(false);
      setMessages([]);
      setConversations([]);
      setActiveConversationId(null);
      setActiveConversationTitle('New App360 Chat');
      setHistorySearch('');
      setError(null);
      setLastPrompt(null);
      setLastContext(null);
      setLastImageId(null);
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

    assistantService
      .listConversations('')
      .then((list) => {
        if (!cancelled) setConversations(list);
      })
      .catch(() => {
        // Non-blocking
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.id]);

  // Debounced history search whenever historySearch changes while authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    const timer = setTimeout(() => {
      refreshConversations(historySearch);
    }, 220);
    return () => clearTimeout(timer);
  }, [isAuthenticated, historySearch, refreshConversations]);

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

  const startNewChat = useCallback(() => {
    setActiveConversationId(null);
    setActiveConversationTitle('New App360 Chat');
    setMessages([]);
    setError(null);
    setLastPrompt(null);
    setLastContext(null);
    setLastImageId(null);
  }, []);

  const selectConversation = useCallback(async (conversationId: string) => {
    if (!conversationId) return;
    setIsOpen(true);
    setIsConversationLoading(true);
    setError(null);
    try {
      const data = await assistantService.getConversation(conversationId);
      setActiveConversationId(data.conversation.conversationId);
      setActiveConversationTitle(data.conversation.title);
      setMessages(data.messages);
      setLastPrompt(null);
      setLastImageId(null);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setIsConversationLoading(false);
    }
  }, []);

  const renameConversation = useCallback(
    async (conversationId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      try {
        const updated = await assistantService.renameConversation(conversationId, clean);
        setConversations((prev) =>
          prev.map((c) => (c.conversationId === conversationId ? { ...c, ...updated } : c))
        );
        if (activeConversationId === conversationId) {
          setActiveConversationTitle(updated.title);
        }
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [activeConversationId]
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      try {
        await assistantService.deleteConversation(conversationId);
        setConversations((prev) => prev.filter((c) => c.conversationId !== conversationId));
        if (activeConversationId === conversationId) {
          startNewChat();
        }
      } catch (err) {
        setError(extractApiError(err));
      }
    },
    [activeConversationId, startNewChat]
  );

  const sendMessage = useCallback(
    async (
      rawText: string,
      overrideContext?: Partial<AssistantPageContext>,
      imageFile?: PendingCopilotImage | null
    ) => {
      const trimmed = rawText.trim();
      if ((!trimmed && !imageFile) || isLoading || isUploadingImage) return;

      const mergedContext: AssistantPageContext = {
        ...pageContext,
        ...overrideContext,
      };

      setError(null);
      setLastContext(mergedContext);

      let uploadedImageRef: AssistantImageReference | undefined;
      if (imageFile) {
        setIsUploadingImage(true);
        try {
          const ref = await assistantService.uploadImage({
            ...imageFile,
            conversationId: activeConversationId || undefined,
          });
          uploadedImageRef = {
            ...ref,
            previewDataUrl: imageFile.dataUrl,
          };
          setLastImageId(ref.imageId);
        } catch (err) {
          setError(extractApiError(err));
          setIsUploadingImage(false);
          return;
        } finally {
          setIsUploadingImage(false);
        }
      } else {
        setLastImageId(null);
      }

      const displayPrompt =
        trimmed || (uploadedImageRef ? `Analyze uploaded image (${uploadedImageRef.fileName})` : '');
      setLastPrompt(displayPrompt);

      const userMsg: AssistantMessage = {
        id: generateMessageId(),
        conversationId: activeConversationId || undefined,
        role: 'user',
        content: displayPrompt,
        imageReference: uploadedImageRef || null,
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
            content: `${m.content.slice(0, 600)}${suffix}`,
          };
        });

      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      try {
        const result = await assistantService.query({
          message: trimmed,
          conversationId: activeConversationId || undefined,
          imageId: uploadedImageRef?.imageId,
          context: mergedContext,
          history: recentHistory,
        });

        const resolvedConvId = result.conversationId || activeConversationId || undefined;
        if (result.conversationId) {
          setActiveConversationId(result.conversationId);
        }
        if (result.conversationTitle) {
          setActiveConversationTitle(result.conversationTitle);
        }

        const assistantMsg: AssistantMessage = {
          id: result.assistantMessageId || generateMessageId(),
          messageId: result.assistantMessageId,
          conversationId: resolvedConvId,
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
        refreshConversations();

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
    [
      isLoading,
      isUploadingImage,
      pageContext,
      activeConversationId,
      messages,
      refreshConversations,
      router,
    ]
  );

  const explainMetricWithAi = useCallback(
    async ({
      prompt,
      metricContext,
      siteId,
      deviceId,
      alarmId,
      eventId,
    }: {
      prompt: string;
      metricContext: AssistantMetricContext;
      siteId?: string;
      deviceId?: string;
      alarmId?: string;
      eventId?: string;
    }) => {
      setIsOpen(true);
      await sendMessage(prompt, {
        metricContext,
        siteId,
        deviceId,
        alarmId,
        eventId,
      });
    },
    [sendMessage]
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
        conversationId: activeConversationId || undefined,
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
          conversationId: activeConversationId || undefined,
          context: pageContext,
        });

        if (result.conversationId) {
          setActiveConversationId(result.conversationId);
        }
        if (result.conversationTitle) {
          setActiveConversationTitle(result.conversationTitle);
        }

        const assistantMsg: AssistantMessage = {
          id: result.assistantMessageId || generateMessageId(),
          messageId: result.assistantMessageId,
          conversationId: result.conversationId || activeConversationId || undefined,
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
        refreshConversations();
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, activeConversationId, pageContext, refreshConversations]
  );

  const retryLastMessage = useCallback(async () => {
    if ((!lastPrompt && !lastImageId) || isLoading) return;
    setError(null);
    setIsLoading(true);

    try {
      const result = await assistantService.query({
        message: lastPrompt || '',
        conversationId: activeConversationId || undefined,
        imageId: lastImageId || undefined,
        context: lastContext || pageContext,
        history: [],
      });

      if (result.conversationId) {
        setActiveConversationId(result.conversationId);
      }
      if (result.conversationTitle) {
        setActiveConversationTitle(result.conversationTitle);
      }

      const assistantMsg: AssistantMessage = {
        id: result.assistantMessageId || generateMessageId(),
        messageId: result.assistantMessageId,
        conversationId: result.conversationId || activeConversationId || undefined,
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
      refreshConversations();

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
  }, [
    lastPrompt,
    lastImageId,
    isLoading,
    activeConversationId,
    lastContext,
    pageContext,
    refreshConversations,
    router,
  ]);

  const clearChat = useCallback(() => {
    startNewChat();
  }, [startNewChat]);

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

  const confirmProposedReport = useCallback(
    async (
      messageId: string,
      proposal: AssistantProposedReport,
      decision: 'SUBMIT' | 'CANCEL',
      overrides?: {
        title?: string;
        description?: string;
        affectedModule?: AffectedModule;
        priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      }
    ) => {
      if (decision === 'CANCEL') {
        setMessages((prev) =>
          prev.map((msg) => {
            if (msg.id !== messageId || !msg.structured?.proposedReport) return msg;
            return {
              ...msg,
              structured: {
                ...msg.structured,
                proposedReport: {
                  ...msg.structured.proposedReport,
                  status: 'CANCELLED' as const,
                  executionMessage: 'Submission cancelled by user. No report was created.',
                },
              },
            };
          })
        );
        return;
      }

      setActionProcessingId(proposal.proposalId);
      setError(null);

      try {
        const created = await reportService.createReport({
          reportType: proposal.reportType,
          title: (overrides?.title ?? proposal.title).trim(),
          description: (overrides?.description ?? proposal.description).trim(),
          affectedModule: (overrides?.affectedModule ?? proposal.affectedModule) as AffectedModule,
          priority: overrides?.priority ?? proposal.priority,
          sourceRoute: proposal.sourceRoute || pageContext.pathname,
          sourceChannel: 'AI_COPILOT',
        });

        const typeLabel =
          created.reportType === 'FEATURE_SUGGESTION'
            ? 'feature suggestion'
            : 'bug report';
        const confirmText = `Your ${typeLabel} has been submitted successfully. Report ID: ${created.reportId}.`;

        setMessages((prev) => [
          ...prev.map((msg) => {
            if (msg.id !== messageId || !msg.structured?.proposedReport) return msg;
            return {
              ...msg,
              structured: {
                ...msg.structured,
                proposedReport: {
                  ...msg.structured.proposedReport,
                  title: created.title,
                  description: created.description,
                  affectedModule: created.affectedModule,
                  priority: created.priority,
                  status: 'SUBMITTED' as const,
                  submittedReportId: created.reportId,
                  submittedStatus: created.status,
                  executionMessage: `Submitted as ${created.reportId} (${created.status})`,
                },
              },
            };
          }),
          {
            id: generateMessageId(),
            role: 'assistant',
            content: confirmText,
            timestamp: new Date().toISOString(),
            intent: 'REPORT_CONFIRM_SUBMIT',
            structured: {
              summary: confirmText,
              confirmedFacts: [
                { label: 'Report ID', value: created.reportId },
                {
                  label: 'Type',
                  value: created.reportType === 'FEATURE_SUGGESTION' ? 'Feature Suggestion' : 'Bug',
                },
                { label: 'Module', value: created.affectedModule },
                { label: 'Priority', value: created.priority },
                { label: 'Status', value: created.status },
              ],
              navigation: {
                path: '/settings',
                label: 'Track in Settings',
                description: `View ${created.reportId} under My Submitted Reports`,
                autoNavigate: false,
              },
            },
          },
        ]);
      } catch (err) {
        setError(extractApiError(err));
      } finally {
        setActionProcessingId(null);
      }
    },
    [pageContext.pathname]
  );

  return (
    <AssistantContext.Provider
      value={{
        isOpen,
        isLoading,
        isUploadingImage,
        error,
        messages,
        conversations,
        activeConversationId,
        activeConversationTitle,
        isHistoryLoading,
        isConversationLoading,
        historySearch,
        pageContext,
        capabilities,
        actionProcessingId,
        openDrawer,
        closeDrawer,
        toggleDrawer,
        setHistorySearch,
        refreshConversations,
        startNewChat,
        selectConversation,
        renameConversation,
        deleteConversation,
        sendMessage,
        explainMetricWithAi,
        generateReport,
        retryLastMessage,
        clearChat,
        navigateToRoute,
        decideProposedAction,
        confirmProposedReport,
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
