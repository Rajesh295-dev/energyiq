import { useEffect, useRef, useState } from 'react';
import { ApiRequestError, apiClient } from '../../lib/api/client';
import { parseBatterySocPct } from '../campus-twin/lib/simMetrics';
import type { CampusSimulationResponse } from '../../types/api';
import { AnomalySummaryCard, ForecastBandChart, OptimizationSummaryCard } from './AdvisorCharts';
import { SafeMarkdown } from './SafeMarkdown';
import type { ActionProposalDto, AdvisorCampusContext, AdvisorChatResponse } from './types';

interface AdvisorMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  streaming?: boolean;
  statusNote?: string;
  response?: AdvisorChatResponse;
  error?: boolean;
  proposalState?: 'pending' | 'applying' | 'applied' | 'dismissed' | 'expired' | 'rejected';
  proposalNote?: string;
}

const QUICK_PROMPTS = [
  'When will campus demand peak?',
  'How can we cut peak cost?',
  'Explain current anomalies',
  'Switch to Winter snow',
];

function buildContext(sim?: CampusSimulationResponse): AdvisorCampusContext {
  const hubs = sim?.evSimulation?.hubs ?? [];
  const hubA = hubs.find((h) => h.hubId.includes('hub-a') || h.displayName.includes('Hub A')) ?? hubs[0];
  const hubB = hubs.find((h) => h.hubId.includes('hub-b') || h.displayName.includes('Hub B')) ?? hubs[1];
  const batterySoc = sim ? parseBatterySocPct(sim) ?? 50 : 50;
  return {
    season: sim?.season ?? 'SUMMER',
    weatherCondition: sim?.weatherCondition ?? 'CLEAR',
    timeOfDayMinutes: sim?.timeOfDayMinutes ?? 720,
    campusTotalDemandKw: sim?.campusTotalDemandKw ?? 2450,
    solarGenerationKw: sim?.solarGenerationKw ?? 820,
    batterySocPct: batterySoc,
    gridImportKw: sim?.netGridImportKw ?? 1630,
    gridCapacityKw: sim?.gridImportCapacityKw ?? 5000,
    outdoorTempC: sim?.outdoorTempC ?? 25,
    evHubAActiveKw: hubA?.livePowerKw ?? 0,
    evHubBActiveKw: hubB?.livePowerKw ?? 0,
    evHubAOccupancyPct: hubA && hubA.totalPorts > 0 ? Math.round((hubA.occupiedPorts / hubA.totalPorts) * 100) : 0,
    evHubBOccupancyPct: hubB && hubB.totalPorts > 0 ? Math.round((hubB.occupiedPorts / hubB.totalPorts) * 100) : 0,
    simulationMode: sim?.simulationMode ?? 'LIVE',
  };
}

const FRIENDLY_FALLBACK: Record<string, string> = {
  NO_API_KEY: 'Local deterministic mode (no cloud key)',
  DISABLED: 'Local deterministic mode',
  GLOBAL_TPM_LIMIT: 'Local tools active (free-tier token budget)',
  GLOBAL_RPM_LIMIT: 'Local tools active (free-tier rate limit)',
  GLOBAL_RPD_LIMIT: 'Local tools active (daily quota reached)',
  SESSION_RATE_LIMITED: 'Local tools active (brief cooldown)',
  RATE_LIMITED: 'Local tools active (Groq rate limit)',
  TIMEOUT: 'Local tools active (cloud timeout)',
  CONCURRENCY_LIMIT: 'Local tools active (busy)',
  PROVIDER_UNAVAILABLE: 'Local tools active (cloud unreachable)',
  AI_ENGINE_UNAVAILABLE: 'AI service unavailable',
  MAX_ITERATIONS_REACHED: 'Local summary (tool step limit reached)',
  PROMPT_INJECTION_BLOCKED: 'Safety guard active',
};

const FRIENDLY_SOURCE: Record<string, string> = {
  energyiq_get_campus_state: 'Campus State',
  energyiq_get_demand_forecast: 'Demand Forecast',
  energyiq_get_solar_forecast: 'Solar Forecast',
  energyiq_detect_anomalies: 'Anomaly Check',
  energyiq_get_ev_status: 'EV Hubs',
  energyiq_run_optimization: 'OR-Tools Optimizer',
  energyiq_propose_simulation_action: 'Action Proposal',
};

function modeBadge(res: AdvisorChatResponse): { label: string; title?: string; className: string } {
  if (res.mode === 'GROQ_CLOUD') {
    return {
      label: `GroqCloud • ${res.model}`,
      className: 'bg-[#e8f5ea] text-[#1a5a2b] border-[#b7d8bc]',
    };
  }
  if (res.mode === 'OLLAMA_LOCAL') {
    return {
      label: `Ollama • ${res.model}`,
      className: 'bg-[#edf2fb] text-[#22457a] border-[#c2d2eb]',
    };
  }
  const raw = res.fallbackReason ?? undefined;
  const friendly = raw ? FRIENDLY_FALLBACK[raw] ?? 'Local deterministic mode' : 'Local deterministic mode';
  return {
    label: friendly,
    title: raw ? `Diagnostic code: ${raw}` : undefined,
    className: 'bg-[#f4f3eb] text-[#4b544c] border-[#d3d4c7]',
  };
}

export function isAdvisorStreamingEnabled(): boolean {
  return String(import.meta.env.VITE_ADVISOR_STREAMING_ENABLED ?? '').toLowerCase() === 'true';
}

export function AdvisorDrawer({
  open,
  onClose,
  sim,
  onProposalApplied,
  streamingEnabled,
}: {
  open: boolean;
  onClose: () => void;
  sim?: CampusSimulationResponse;
  onProposalApplied?: (updated: CampusSimulationResponse) => void;
  streamingEnabled?: boolean;
}) {
  const useStreaming = streamingEnabled ?? isAdvisorStreamingEnabled();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AdvisorMessage[]>([]);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeRequestSeqRef = useRef(0);

  useEffect(() => {
    if (!open && activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
      setLoading(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (typeof listEndRef.current?.scrollIntoView === 'function') {
      listEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  function stopStream() {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    setLoading(false);
  }

  async function sendPrompt(rawText: string) {
    const text = rawText.trim();
    if (!text || loading) return;
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    const reqSeq = ++activeRequestSeqRef.current;

    const userMsg: AdvisorMessage = { id: `u-${reqSeq}-${Date.now()}`, role: 'user', text };
    const assistantId = `a-${reqSeq}-${Date.now()}`;
    setInput('');
    setLoading(true);
    let receivedDone = false;

    if (!useStreaming) {
      setMessages((prev) => [...prev, userMsg]);
      try {
        const response = await apiClient.advisorChat(
          {
            message: text,
            context: buildContext(sim),
          },
          controller.signal,
        );
        if (activeRequestSeqRef.current !== reqSeq) return;
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            text: response.answer,
            response,
            proposalState: response.actionProposal ? 'pending' : undefined,
          },
        ]);
      } catch (err) {
        if (activeRequestSeqRef.current !== reqSeq) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${reqSeq}-${Date.now()}`,
            role: 'assistant',
            text:
              err instanceof Error
                ? `Advisor unavailable: ${err.message}. Live campus controls remain active.`
                : 'Advisor unavailable. Live campus controls remain active.',
            error: true,
          },
        ]);
      } finally {
        if (activeRequestSeqRef.current === reqSeq) {
          activeAbortRef.current = null;
          setLoading(false);
        }
      }
      return;
    }

    setMessages((prev) => [
      ...prev,
      userMsg,
      {
        id: assistantId,
        role: 'assistant',
        text: '',
        streaming: true,
        statusNote: 'Connecting to EnergyIQ Advisor…',
      },
    ]);

    try {
      await apiClient.advisorChatStream(
        {
          message: text,
          context: buildContext(sim),
        },
        {
          onTool: (tool) => {
            if (activeRequestSeqRef.current !== reqSeq) return;
            const friendly = FRIENDLY_SOURCE[tool.toolName] ?? tool.toolName.replace('energyiq_', '');
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId && !m.text
                  ? { ...m, statusNote: `Checked ${friendly}…` }
                  : m,
              ),
            );
          },
          onToken: (chunk) => {
            if (activeRequestSeqRef.current !== reqSeq) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, text: `${m.text}${chunk}`, statusNote: 'Streaming response…' }
                  : m,
              ),
            );
          },
          onDone: (response) => {
            if (activeRequestSeqRef.current !== reqSeq) return;
            receivedDone = true;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      text: response.answer,
                      response,
                      streaming: false,
                      statusNote: undefined,
                      proposalState: response.actionProposal ? 'pending' : undefined,
                    }
                  : m,
              ),
            );
          },
        },
        controller.signal,
      );
      if (!receivedDone && activeRequestSeqRef.current === reqSeq && controller.signal.aborted) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  streaming: false,
                  statusNote: undefined,
                  text: m.text || 'Response cancelled.',
                }
              : m,
          ),
        );
      }
    } catch (err) {
      if (activeRequestSeqRef.current !== reqSeq) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  streaming: false,
                  statusNote: undefined,
                  text: m.text ? `${m.text}\n\n*(Stopped)*` : 'Response cancelled.',
                }
              : m,
          ),
        );
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                streaming: false,
                statusNote: undefined,
                text:
                  err instanceof Error
                    ? `Advisor unavailable: ${err.message}. Live campus controls remain active.`
                    : 'Advisor unavailable. Live campus controls remain active.',
                error: true,
              }
            : m,
        ),
      );
    } finally {
      if (activeRequestSeqRef.current === reqSeq) {
        activeAbortRef.current = null;
        setLoading(false);
      }
    }
  }

  async function handleApprove(msgId: string, proposal: ActionProposalDto) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, proposalState: 'applying', proposalNote: undefined } : m)),
    );
    try {
      const res = await apiClient.approveProposal(proposal.proposalId, proposal.payload);
      if (res.simulation && onProposalApplied) {
        onProposalApplied(res.simulation);
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, proposalState: 'applied', proposalNote: 'Verified and applied by server.' }
            : m,
        ),
      );
    } catch (err) {
      const isExpired = err instanceof ApiRequestError && err.status === 410;
      const note =
        err instanceof Error ? err.message : 'Server rejected this proposal.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, proposalState: isExpired ? 'expired' : 'rejected', proposalNote: note }
            : m,
        ),
      );
    }
  }

  async function handleDismiss(msgId: string, proposal: ActionProposalDto) {
    try {
      await apiClient.dismissProposal(proposal.proposalId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, proposalState: 'dismissed', proposalNote: 'Dismissed on server — simulation unchanged.' }
            : m,
        ),
      );
    } catch (err) {
      const isExpired = err instanceof ApiRequestError && err.status === 410;
      const note = err instanceof Error ? err.message : 'Unable to dismiss proposal.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, proposalState: isExpired ? 'expired' : 'rejected', proposalNote: note }
            : m,
        ),
      );
    }
  }

  return (
    <aside
      role="dialog"
      aria-label="EnergyIQ Advisor"
      data-testid="advisor-drawer"
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[400px] flex-col border-l border-[#c9cabf] bg-[#f7f5ed] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[#d5d6cb] bg-[#fcfbf6] px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-[#1b2b1e]">EnergyIQ Advisor</h2>
          <p className="text-[11px] text-[#556156]">
            Grounded tools &middot; Confirmation-gated actions
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close EnergyIQ Advisor"
          data-testid="advisor-close-button"
          className="cursor-pointer rounded-md border border-[#8ca791] bg-white px-2.5 py-1 text-xs font-semibold text-[#1a5229] transition-colors hover:border-[#6f9076] hover:bg-[#edf4ec] active:bg-[#dfeadc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a5229] focus-visible:ring-offset-1"
        >
          Close
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[#dfdfd5] bg-[#f4f3ea] px-3 py-2">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => sendPrompt(prompt)}
            className="cursor-pointer rounded-full border border-[#c9cabf] bg-white px-2.5 py-1 text-[11px] font-medium text-[#224129] transition-colors hover:bg-[#e8f1e6] disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {messages.length === 0 && (
          <div className="rounded-lg border border-dashed border-[#c7c9bc] bg-[#fcfbf6] p-3 text-xs text-[#4b564c]">
            Ask about 24-hour demand/solar forecasts, anomalies, EV charging, or OR-Tools
            optimization. Proposed scenario changes always require explicit confirmation.
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
          >
            {msg.role === 'user' ? (
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#1a5229] px-3 py-2 text-xs text-white shadow-sm">
                {msg.text}
              </div>
            ) : (
              <div className="w-full rounded-xl border border-[#d4d5c9] bg-white p-3 text-xs text-[#222d23] shadow-sm">
                {msg.response && (
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const badge = modeBadge(msg.response);
                      return (
                        <span
                          title={badge.title}
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      );
                    })()}
                    <span className="text-[10px] text-[#5e6a5f]">
                      {msg.response.ttftMs != null ? `TTFT ${msg.response.ttftMs} ms · ` : ''}
                      {msg.response.latencyMs} ms &middot; {msg.response.toolCalls.length} tools
                    </span>
                  </div>
                )}

                {msg.streaming && msg.statusNote && !msg.text && (
                  <p className="text-xs text-[#4b564c]">{msg.statusNote}</p>
                )}

                {msg.text && (
                  <SafeMarkdown
                    text={msg.text}
                    className={msg.error ? 'text-[#8c2d19]' : ''}
                  />
                )}

                {msg.streaming && msg.text && (
                  <span
                    aria-hidden="true"
                    className="ml-0.5 inline-block h-3 w-1.5 animate-pulse rounded-xs bg-[#1a5229]/70 align-middle"
                  />
                )}

                {msg.response?.forecast && (
                  <ForecastBandChart
                    title="24h Demand Forecast"
                    forecast={msg.response.forecast}
                    accentColor="#1b7f37"
                  />
                )}

                {msg.response?.solarForecast && (
                  <ForecastBandChart
                    title="24h Solar PV Forecast"
                    forecast={msg.response.solarForecast}
                    accentColor="#b87d14"
                  />
                )}

                {msg.response?.anomalies && (
                  <AnomalySummaryCard anomalies={msg.response.anomalies} />
                )}

                {msg.response?.optimization && (
                  <OptimizationSummaryCard optimization={msg.response.optimization} />
                )}

                {msg.response?.actionProposal && (
                  <div
                    className={`mt-2 rounded-lg border p-2.5 ${
                      msg.proposalState === 'applied'
                        ? 'border-[#b7d8bc] bg-[#f2f8f1]'
                        : msg.proposalState === 'dismissed'
                          ? 'border-[#d3d5ca] bg-[#f6f5ee]'
                          : msg.proposalState === 'expired' || msg.proposalState === 'rejected'
                            ? 'border-[#e0a29a] bg-[#fdf1ef]'
                            : 'border-[#c7b377] bg-[#fffaf0]'
                    }`}
                    data-testid="advisor-action-proposal"
                  >
                    <p
                      className={`text-[11px] font-semibold ${
                        msg.proposalState === 'applied'
                          ? 'text-[#1b6530]'
                          : msg.proposalState === 'dismissed'
                            ? 'text-[#4e584f]'
                            : msg.proposalState === 'expired' || msg.proposalState === 'rejected'
                              ? 'text-[#8c2d19]'
                              : 'text-[#5b4300]'
                      }`}
                    >
                      {msg.proposalState === 'applied'
                        ? 'Action Applied'
                        : msg.proposalState === 'dismissed'
                          ? 'Action Dismissed'
                          : msg.proposalState === 'expired'
                            ? 'Proposal Expired'
                            : msg.proposalState === 'rejected'
                              ? 'Action Rejected'
                              : msg.proposalState === 'applying'
                                ? 'Verifying Approval…'
                                : 'Confirmation Required'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#3f443d]">
                      {msg.response.actionProposal.summary}
                    </p>
                    {msg.proposalState === 'pending' && (
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleApprove(msg.id, msg.response!.actionProposal!)}
                          className="cursor-pointer rounded-md bg-[#1a5229] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#144120]"
                        >
                          Approve &amp; Apply
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDismiss(msg.id, msg.response!.actionProposal!)}
                          className="cursor-pointer rounded-md border border-[#c9cabf] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3f4a40] hover:bg-[#ecebe1]"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                    {msg.proposalState === 'applied' && (
                      <p className="mt-1.5 text-[11px] font-semibold text-[#1b7f37]">
                        {msg.proposalNote ?? 'Applied to your isolated simulation session.'}
                      </p>
                    )}
                    {msg.proposalState === 'dismissed' && (
                      <p className="mt-1.5 text-[11px] text-[#5e665f]">
                        {msg.proposalNote ?? 'Proposal dismissed — simulation unchanged.'}
                      </p>
                    )}
                    {(msg.proposalState === 'expired' || msg.proposalState === 'rejected') && (
                      <p className="mt-1.5 text-[11px] font-medium text-[#8c2d19]">
                        {msg.proposalNote ?? 'Proposal could not be applied.'}
                      </p>
                    )}
                  </div>
                )}

                {msg.response && msg.response.citations.length > 0 && (
                  <div className="mt-2 border-t border-[#e7e8de] pt-1.5">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-[#626d63]">
                      Sources
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {msg.response.citations.map((c, idx) => (
                        <span
                          key={`${c.toolName}-${idx}`}
                          title={c.summary}
                          className="rounded border border-[#d6d8cc] bg-[#f7f6ef] px-1.5 py-0.5 text-[9.5px] font-medium text-[#3b473c]"
                        >
                          {FRIENDLY_SOURCE[c.toolName] ?? c.toolName.replace('energyiq_', '')} &middot; {c.provenance}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        <div ref={listEndRef} />
      </div>

      <form
        className="border-t border-[#d5d6cb] bg-[#fcfbf6] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={1000}
            placeholder="Ask EnergyIQ Advisor…"
            aria-label="Ask EnergyIQ Advisor"
            className="flex-1 rounded-lg border border-[#c7c9bc] bg-white px-3 py-2 text-xs text-[#1f2920] placeholder:text-[#6e776f] focus:border-[#1a5229] focus:outline-none"
          />
          {loading ? (
            <button
              type="button"
              onClick={stopStream}
              aria-label="Stop response"
              className="cursor-pointer rounded-lg border border-[#c7c9bc] bg-white px-3 py-2 text-xs font-semibold text-[#8c2d19] hover:bg-[#fdf1ef]"
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              data-testid="advisor-send-button"
              className="cursor-pointer rounded-lg border border-[#144120] bg-[#1a5229] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#144120] active:bg-[#0f3519] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a5229] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:border-[#c2cabf] disabled:bg-[#dce2da] disabled:text-[#556156] disabled:opacity-100"
            >
              Send
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}
