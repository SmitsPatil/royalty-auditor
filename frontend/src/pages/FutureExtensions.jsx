import { useState, useEffect, useRef } from 'react';
import {
  Bot, Send, FileText, Zap, Database, Lock, CreditCard,
  Sparkles, CheckCircle2, AlertTriangle, RotateCcw, ShieldCheck,
  Cpu
} from 'lucide-react';
import api from '../api';

const CAPABILITIES = [
  {
    icon: Bot,
    label: 'Natural Language Audit Q&A',
    desc: 'Queries live SQL contracts, play logs, payment ledgers, and audit results to diagnose underpayments, overpayments, and rule violations.',
    badge: 'Live',
    badgeCls: 'badge-green',
  },
  {
    icon: FileText,
    label: 'Contract Clause Extraction',
    desc: 'Parses PDF and CSV licensing bundles client-side and server-side to normalize base rates, tier thresholds, territories, and valid dates.',
    badge: 'Active',
    badgeCls: 'badge-blue',
  },
  {
    icon: Zap,
    label: '8-Agent Swarm Auditing',
    desc: 'Deterministic multi-agent pipeline reconciles playback logs against tiered schedules and flags territory or expiry breaches in milliseconds.',
    badge: 'Active',
    badgeCls: 'badge-purple',
  },
];

const INTEGRATIONS = [
  { icon: CreditCard, label: 'Stripe Connect', sub: 'Royalty payout reconciliation', status: 'Synced' },
  { icon: Database,   label: 'Neon PostgreSQL', sub: 'Cloud relational ledger',     status: 'Connected' },
  { icon: Lock,       label: 'Audit Trail Log', sub: 'Versioned contract history',  status: 'Active' },
];

const DEFAULT_SUGGESTIONS = [
  'Which studio has the highest leakage?',
  'Show top underpaid contracts',
  'Show top overpaid contracts',
  'Summarize all compliance violations',
];

export default function FutureExtensions() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState({ engine: 'sql-engine', gemini_configured: false });
  const [portfolio, setPortfolio] = useState(null);
  const [suggestions, setSuggestions] = useState(DEFAULT_SUGGESTIONS);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me anything about your live licensing contracts, underpaid or overpaid royalties, studio leakage, or compliance violations.',
      mode: 'sql-engine',
      records: [],
      metrics: null,
    },
  ]);

  const chatEndRef = useRef(null);

  useEffect(() => {
    Promise.all([
      api.get('/ai/status').catch(() => ({ data: { engine: 'sql-engine', gemini_configured: false } })),
      api.get('/analytics/summary').catch(() => ({ data: null })),
      api.get('/audit/results?limit=5').catch(() => ({ data: { data: [] } })),
    ]).then(([statusRes, summaryRes, auditRes]) => {
      if (statusRes?.data) setAiStatus(statusRes.data);
      if (summaryRes?.data) setPortfolio(summaryRes.data);
      const rows = auditRes?.data?.data || [];
      const problemRow = rows.find(r => r.status !== 'OK');
      if (problemRow) {
        setSuggestions([
          `Why was ${problemRow.content_id} ${problemRow.status.toLowerCase()}?`,
          `Check ${problemRow.contract_id} details`,
          'Which studio has the highest leakage?',
          'Summarize all compliance violations',
        ]);
      }
    });
  }, []);

  useEffect(() => {
    if (messages.length > 1 && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages]);

  const askQuestion = async (promptText) => {
    const text = (promptText ?? query).trim();
    if (!text || loading) return;

    const userMsg = { id: `u-${Date.now()}`, role: 'user', text };
    setMessages(prev => [...prev, userMsg]);
    if (!promptText) setQuery('');
    setLoading(true);

    try {
      const res = await api.post('/ai/nlq', { question: text });
      const data = res.data || {};
      if (Array.isArray(data.suggested_questions) && data.suggested_questions.length > 0) {
        setSuggestions(data.suggested_questions);
      }
      setMessages(prev => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer || 'No matching records found.',
          mode: data.mode || 'sql-engine',
          intent: data.intent,
          records: Array.isArray(data.records) ? data.records : [],
          metrics: data.metrics || null,
        },
      ]);
    } catch (err) {
      const errMsg = err.response?.data?.detail || err.message || 'Failed to run natural language query.';
      setMessages(prev => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          error: true,
          text: `Query error: ${errMsg}`,
          records: [],
          metrics: null,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const resetChat = () => {
    setMessages([
      {
        id: 'welcome-reset',
        role: 'assistant',
        text: 'Conversation cleared. Ask a question about any contract ID, content title, studio, or violation.',
        mode: aiStatus.engine,
        records: [],
        metrics: null,
      },
    ]);
  };

  return (
    <div className="animate-in delay-1 space-y-6">
      {/* ── Page Header ── */}
      <div className="page-header flex flex-wrap items-center justify-between gap-4" style={{ marginBottom: 0 }}>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">AI Capabilities</h1>
            <span className={`badge ${aiStatus.gemini_configured ? 'badge-purple' : 'badge-blue'}`}>
              {aiStatus.gemini_configured ? 'Gemini + Live SQL' : 'Live SQL Engine'}
            </span>
          </div>
          <p className="page-subtitle">Natural language royalty diagnostics grounded in live contract &amp; audit data</p>
        </div>

        <button type="button" className="btn btn-outline" onClick={resetChat}>
          <RotateCcw size={14} /> Clear Chat
        </button>
      </div>

      {/* ── Dark Hero Context Banner ── */}
      <div className="dashboard-hero" style={{ padding: '1.75rem 2rem', marginBottom: 0 }}>
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-blue-400">
              <Sparkles size={13} /> Enterprise Audit Intelligence
            </div>
            <h2 className="text-lg font-bold text-white">Query your royalty ledger in plain English</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ask about any contract ID, content title, studio leakage, territory breach, or compliance metric. Every answer is verified directly against your live database.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="px-4 py-3 rounded-xl bg-white/[0.05] border border-white/10">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Contracts</div>
              <div className="text-xl font-extrabold text-white mt-0.5 tabular-nums">
                {portfolio ? (portfolio.total_count || 0).toLocaleString() : '—'}
              </div>
            </div>
            <div className="px-4 py-3 rounded-xl bg-white/[0.05] border border-white/10">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Compliance</div>
              <div className="text-xl font-extrabold text-emerald-400 mt-0.5 tabular-nums">
                {portfolio ? `${portfolio.compliance_score}%` : '—'}
              </div>
            </div>
            <div className="px-4 py-3 rounded-xl bg-white/[0.05] border border-white/10">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Flagged</div>
              <div className="text-xl font-extrabold text-amber-400 mt-0.5 tabular-nums">
                {portfolio ? ((portfolio.underpaid || 0) + (portfolio.overpaid || 0)).toLocaleString() : '—'}
              </div>
            </div>
            <div className="px-4 py-3 rounded-xl bg-white/[0.05] border border-white/10">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Variance</div>
              <div className="text-xl font-extrabold text-red-400 mt-0.5 tabular-nums">
                {portfolio ? `₹${(portfolio.total_leakage || 0).toLocaleString()}` : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Interactive Natural Language Query Workspace ── */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <Bot size={16} />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">Natural Language Query Agent</div>
              <div className="text-[11px] text-slate-500">Real-time SQL lookup {aiStatus.gemini_configured ? '+ Gemini synthesis' : 'engine'}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {suggestions.map((s, idx) => (
              <button
                type="button"
                key={idx}
                onClick={() => askQuestion(s)}
                disabled={loading}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-700 transition-colors cursor-pointer"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation Feed */}
        <div className="p-5 space-y-4 max-h-[520px] overflow-y-auto bg-slate-50/30">
          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {m.role === 'user' ? (
                <div className="max-w-xl px-4 py-2.5 rounded-2xl rounded-br-sm bg-slate-900 text-white text-sm font-medium shadow-xs">
                  {m.text}
                </div>
              ) : (
                <div className={`w-full max-w-4xl rounded-xl border p-4 space-y-3 shadow-xs ${
                  m.error
                    ? 'bg-red-50/70 border-red-200'
                    : 'bg-white border-slate-200'
                }`}>
                  <div className="flex items-start gap-3">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      m.error ? 'bg-red-100 text-red-600' : 'bg-blue-50 text-blue-600'
                    }`}>
                      {m.error ? <AlertTriangle size={14} /> : <Bot size={14} />}
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">LRAC Audit Assistant</span>
                        {m.mode && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                            {m.mode === 'gemini+sql' ? 'Gemini + Live DB' : 'Live DB Query'}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{m.text}</p>
                    </div>
                  </div>

                  {/* Supporting Evidence Table */}
                  {m.records && m.records.length > 0 && (
                    <div className="table-wrap" style={{ borderRadius: '8px' }}>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Contract</th>
                            <th>Content</th>
                            <th>Studio</th>
                            <th>Plays</th>
                            <th>Expected</th>
                            <th>Paid</th>
                            <th>Delta</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {m.records.map((r, idx) => (
                            <tr key={r.contract_id || idx}>
                              <td className="text-xs font-bold">{r.contract_id}</td>
                              <td className="text-xs">{r.content_id}</td>
                              <td className="text-xs text-slate-500">{r.studio}</td>
                              <td className="text-xs font-mono">{r.total_plays?.toLocaleString()}</td>
                              <td className="text-xs">₹{r.expected?.toLocaleString()}</td>
                              <td className="text-xs">₹{r.paid?.toLocaleString()}</td>
                              <td className={`text-xs font-bold ${r.difference < 0 ? 'text-red' : r.difference > 0 ? 'text-amber' : 'text-green'}`}>
                                {r.difference > 0 ? '+' : ''}₹{r.difference?.toLocaleString()}
                              </td>
                              <td>
                                <span className={`badge ${
                                  r.status === 'OK' ? 'badge-green' : r.status === 'UNDERPAID' ? 'badge-red' : 'badge-amber'
                                }`}>
                                  {r.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500 pl-2">
              <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
              <span>Querying audit database and analyzing records…</span>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-slate-200 bg-white flex items-center gap-3">
          <input
            id="nlq-query-input"
            name="nlqQuery"
            aria-label="Ask a royalty audit question"
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder='Ask e.g. "Why was Movie_442 underpaid?" or "Which studio has the highest leakage?"'
            onKeyDown={e => e.key === 'Enter' && askQuestion()}
            disabled={loading}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => askQuestion()}
            disabled={loading || !query.trim()}
          >
            <Send size={14} /> {loading ? 'Analyzing...' : 'Ask Agent'}
          </button>
        </div>
      </div>

      {/* ── Core AI Modules & Connected Infrastructure ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Cpu size={14} className="text-blue-600" /> Core AI Modules
            </div>
            <span className="badge badge-purple">Enterprise Engine</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {CAPABILITIES.map(c => {
              const Icon = c.icon;
              return (
                <div key={c.label} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <Icon size={16} />
                    </div>
                    <span className={`badge ${c.badgeCls}`}>{c.badge}</span>
                  </div>
                  <div className="text-sm font-bold text-slate-900">{c.label}</div>
                  <p className="text-xs text-slate-500 leading-relaxed">{c.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <ShieldCheck size={14} className="text-emerald-600" /> Connected Infrastructure
            </div>
            <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
              <CheckCircle2 size={12} /> Operational
            </span>
          </div>

          <div className="space-y-3">
            {INTEGRATIONS.map(item => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                      <Icon size={16} />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{item.label}</div>
                      <div className="text-xs text-slate-500">{item.sub}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    {item.status}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
