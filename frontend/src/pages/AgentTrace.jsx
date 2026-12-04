import { useState, useEffect, useRef } from 'react';
import {
  Play, Pause, Square, RotateCcw, Activity,
  CheckCircle2, Terminal, Cpu, Database,
  FileSearch, CreditCard, AlertTriangle, Send,
  Search, Shield, Target, ShieldCheck, ChevronDown,
  Check, Zap, Clock, Layers, ArrowRight, Sparkles
} from 'lucide-react';
import api from '../api';

const AGENTS = [
  { id: 'PlannerAgent',        step: '01', icon: Cpu,           role: 'Pipeline Routing',    desc: 'Initializes audit run scope, filters, and orchestration plan.' },
  { id: 'ContractReaderAgent', step: '02', icon: FileSearch,    role: 'License Extraction',  desc: 'Loads active licensing agreements, rates, tiers, and territory clauses.' },
  { id: 'UsageAgent',          step: '03', icon: Database,      role: 'Play Aggregation',    desc: 'Aggregates valid playback events within territory and contract windows.' },
  { id: 'LedgerAgent',         step: '04', icon: CreditCard,    role: 'Ledger Lookup',       desc: 'Retrieves disbursed royalty payments from the financial ledger.' },
  { id: 'RoyaltyAgent',        step: '05', icon: Activity,      role: 'Royalty Engine',      desc: 'Computes expected royalties using base and tiered threshold rates.' },
  { id: 'AuditAgent',          step: '06', icon: Shield,        role: 'Delta Reconciliation',desc: 'Reconciles expected vs. paid amounts to classify OK, Underpaid, or Overpaid.' },
  { id: 'ViolationAgent',      step: '07', icon: AlertTriangle, role: 'Breach Detection',    desc: 'Flags territory mismatches, expired window plays, and missing payments.' },
  { id: 'ReporterAgent',       step: '08', icon: Send,          role: 'Report Persistence',  desc: 'Persists verified audit records and compiles the executive summary.' },
];

const getLogLevel = (msg) => {
  if (!msg || typeof msg !== 'string') return 'info';
  const low = msg.toLowerCase();
  if (low.includes('error') || low.includes('fail') || low.includes('underpaid')) return 'error';
  if (low.includes('warn') || low.includes('violation') || low.includes('detected') || low.includes('risk') || low.includes('overpaid')) return 'warn';
  if (low.includes('saved') || low.includes('completed') || low.includes('success') || low.includes('ok')) return 'success';
  return 'info';
};

const LEVEL_STYLES = {
  info:    { badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30',       text: 'text-slate-200',  label: 'INFO' },
  warn:    { badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',    text: 'text-amber-300',  label: 'WARN' },
  error:   { badge: 'bg-red-500/15 text-red-300 border-red-500/30',          text: 'text-red-300',    label: 'ERR' },
  success: { badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', text: 'text-emerald-300', label: 'OK' },
};

function formatDataPreview(data) {
  if (data === null || data === undefined) return null;
  if (Array.isArray(data)) {
    if (data.length === 0) return '0 items';
    if (data.length <= 4) return data.join(', ');
    return `${data.slice(0, 4).join(', ')} (+${data.length - 4} more)`;
  }
  if (typeof data === 'object') {
    const entries = Object.entries(data).filter(([, v]) => v !== null && v !== undefined);
    if (entries.length === 0) return null;
    return entries
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : v}`)
      .join(' · ');
  }
  return String(data);
}

export default function AgentTrace() {
  const [contracts, setContracts] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [scopeMode, setScopeMode] = useState('selected'); // 'selected' | 'all'
  const [speedMode, setSpeedMode] = useState('live');     // 'live' | 'instant'

  const [playback, setPlayback] = useState('idle');       // 'idle' | 'running' | 'paused' | 'stopped' | 'done'
  const [progress, setProgress] = useState(0);
  const [agentLogs, setAgentLogs] = useState({});
  const [agentStatus, setAgentStatus] = useState({});
  const [agentLatency, setAgentLatency] = useState({});
  const [summary, setSummary] = useState(null);

  const [focusedAgentId, setFocusedAgentId] = useState(AGENTS[0].id);
  const [telemetry, setTelemetry] = useState([]);
  const [consoleScope, setConsoleScope] = useState('all'); // 'all' | 'agent'
  const [levelFilter, setLevelFilter] = useState('all');   // 'all' | 'issues' | 'success'
  const [logSearch, setLogSearch] = useState('');

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [contractSearch, setContractSearch] = useState('');

  const playbackRef = useRef('idle');
  useEffect(() => { playbackRef.current = playback; }, [playback]);

  const consoleEndRef = useRef(null);
  useEffect(() => {
    if (consoleEndRef.current) {
      consoleEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [telemetry]);

  useEffect(() => {
    api.get('/contracts?limit=1000').then(res => {
      const data = res.data?.data || res.data || [];
      const list = Array.isArray(data) ? data : [];
      setContracts(list);
      if (list.length > 0) {
        setSelectedIds(list.slice(0, 5).map(c => c.contract_id));
      }
    }).catch(console.error);
  }, []);

  const resetAudit = () => {
    setPlayback('idle');
    playbackRef.current = 'idle';
    setProgress(0);
    setAgentLogs({});
    setAgentStatus({});
    setAgentLatency({});
    setSummary(null);
    setTelemetry([]);
    setFocusedAgentId(AGENTS[0].id);
  };

  const buildFilters = () => {
    if (scopeMode === 'all') return null;
    return { contract_id: selectedIds };
  };

  const executeAgentStep = async (agentId, filters) => {
    const t0 = performance.now();
    const res = await api.post('/audit/run-step', {
      agent_name: agentId,
      filters,
    });
    const elapsed = Math.round(performance.now() - t0);
    return { res: res.data, elapsed };
  };

  const runAudit = async () => {
    if (playback === 'paused') {
      setPlayback('running');
      playbackRef.current = 'running';
      return;
    }

    if (scopeMode === 'selected' && selectedIds.length === 0) return;

    resetAudit();
    setPlayback('running');
    playbackRef.current = 'running';
    const filters = buildFilters();
    const stepDelay = speedMode === 'live' ? 350 : 0;

    for (let i = 0; i < AGENTS.length; i++) {
      if (playbackRef.current === 'stopped') break;
      while (playbackRef.current === 'paused') {
        await new Promise(r => setTimeout(r, 150));
        if (playbackRef.current === 'stopped') return;
      }

      const agent = AGENTS[i];
      setFocusedAgentId(agent.id);
      setAgentStatus(prev => ({ ...prev, [agent.id]: 'running' }));
      setProgress(Math.round((i / AGENTS.length) * 100));

      try {
        if (stepDelay > 0) {
          await new Promise(r => setTimeout(r, stepDelay));
        }
        const { res, elapsed } = await executeAgentStep(agent.id, filters);
        const logs = res.trace || res.agent_trace || [];
        setAgentLogs(prev => ({ ...prev, [agent.id]: logs }));
        setAgentLatency(prev => ({ ...prev, [agent.id]: elapsed }));
        setAgentStatus(prev => ({ ...prev, [agent.id]: 'done' }));
        setTelemetry(prev => [...prev, ...logs.map(l => ({ ...l, agent: l.agent || agent.id }))]);
        setProgress(Math.round(((i + 1) / AGENTS.length) * 100));

        if (agent.id === 'ReporterAgent' && res.summary) {
          setSummary(res.summary);
        }
      } catch (err) {
        console.error(`Agent ${agent.id} failed:`, err);
        const errMsg = err.response?.data?.detail || err.message || 'Step failed';
        setAgentStatus(prev => ({ ...prev, [agent.id]: 'error' }));
        const errLog = { agent: agent.id, message: errMsg, timestamp: new Date().toISOString() };
        setAgentLogs(prev => ({ ...prev, [agent.id]: [errLog] }));
        setTelemetry(prev => [...prev, errLog]);
        setPlayback('stopped');
        return;
      }
    }

    if (playbackRef.current !== 'stopped') {
      setPlayback('done');
      setProgress(100);
    }
  };

  const runSingleAgent = async (agentId) => {
    if (playback === 'running') return;
    if (scopeMode === 'selected' && selectedIds.length === 0) return;

    setFocusedAgentId(agentId);
    setAgentStatus(prev => ({ ...prev, [agentId]: 'running' }));
    try {
      const { res, elapsed } = await executeAgentStep(agentId, buildFilters());
      const logs = res.trace || res.agent_trace || [];
      setAgentLogs(prev => ({ ...prev, [agentId]: logs }));
      setAgentLatency(prev => ({ ...prev, [agentId]: elapsed }));
      setAgentStatus(prev => ({ ...prev, [agentId]: 'done' }));
      setTelemetry(prev => [
        ...prev.filter(t => t.agent !== agentId),
        ...logs.map(l => ({ ...l, agent: l.agent || agentId })),
      ]);
      if (res.summary) setSummary(res.summary);
    } catch (err) {
      const errMsg = err.response?.data?.detail || err.message || 'Step failed';
      setAgentStatus(prev => ({ ...prev, [agentId]: 'error' }));
      setAgentLogs(prev => ({ ...prev, [agentId]: [{ agent: agentId, message: errMsg, timestamp: new Date().toISOString() }] }));
    }
  };

  const toggleContract = (id) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const filteredContracts = contracts.filter(c => {
    const q = contractSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.content_id || '').toLowerCase().includes(q) ||
      (c.studio || '').toLowerCase().includes(q) ||
      (c.contract_id || '').toLowerCase().includes(q)
    );
  });

  const focusedAgent = AGENTS.find(a => a.id === focusedAgentId) || AGENTS[0];
  const focusedLogs = agentLogs[focusedAgent.id] || [];

  const visibleTelemetry = telemetry.filter(log => {
    if (consoleScope === 'agent' && log.agent !== focusedAgent.id) return false;
    const msg = log.message || log.detail || '';
    const lvl = getLogLevel(msg);
    if (levelFilter === 'issues' && lvl !== 'warn' && lvl !== 'error') return false;
    if (levelFilter === 'success' && lvl !== 'success') return false;
    if (logSearch.trim()) {
      const q = logSearch.trim().toLowerCase();
      const preview = formatDataPreview(log.data) || '';
      if (!msg.toLowerCase().includes(q) && !(log.agent || '').toLowerCase().includes(q) && !preview.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const canRun = scopeMode === 'all' || selectedIds.length > 0;
  const completedCount = AGENTS.filter(a => agentStatus[a.id] === 'done').length;

  const statusMeta = {
    idle:    { label: 'Ready',     cls: 'badge-blue' },
    running: { label: 'Executing', cls: 'badge-amber' },
    paused:  { label: 'Paused',    cls: 'badge-purple' },
    stopped: { label: 'Stopped',   cls: 'badge-red' },
    done:    { label: 'Completed', cls: 'badge-green' },
  }[playback] || { label: 'Ready', cls: 'badge-blue' };

  return (
    <div className="animate-in delay-1 space-y-6" onClick={() => isMenuOpen && setIsMenuOpen(false)}>
      {/* ── Page Header ── */}
      <div className="page-header flex flex-wrap items-center justify-between gap-4" style={{ marginBottom: 0 }}>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">AI Agent Trace</h1>
            <span className={`badge ${statusMeta.cls}`}>{statusMeta.label}</span>
          </div>
          <p className="page-subtitle">Interactive 8-agent royalty audit pipeline, step inspector & live telemetry</p>
        </div>

        {/* Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-3" onClick={e => e.stopPropagation()}>
          {/* Scope Toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setScopeMode('selected')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                scopeMode === 'selected' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Selected ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={() => { setScopeMode('all'); setIsMenuOpen(false); }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                scopeMode === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Active ({contracts.length})
            </button>
          </div>

          {/* Contract Selector Dropdown (when Selected mode) */}
          {scopeMode === 'selected' && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsMenuOpen(prev => !prev)}
                className="btn btn-outline flex items-center gap-2 bg-white"
              >
                <Database size={14} className="text-blue-600" />
                <span>
                  {selectedIds.length === 0
                    ? 'Choose Contracts'
                    : selectedIds.length === 1
                    ? (contracts.find(c => c.contract_id === selectedIds[0])?.contract_id || selectedIds[0])
                    : `${selectedIds.length} Contracts`}
                </span>
                <ChevronDown size={14} className={`transition-transform ${isMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {isMenuOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl z-50 p-3">
                  <div className="relative mb-2">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      id="trace-contract-search"
                      name="traceContractSearch"
                      aria-label="Search contracts for trace"
                      type="text"
                      placeholder="Search contract, content, studio..."
                      value={contractSearch}
                      onChange={e => setContractSearch(e.target.value)}
                      style={{ paddingLeft: '2rem' }}
                      autoFocus
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-semibold px-1 py-1.5 border-b border-slate-100 mb-1">
                    <div className="flex gap-3">
                      <button type="button" className="text-blue-600 hover:underline cursor-pointer" onClick={() => setSelectedIds(contracts.slice(0, 10).map(c => c.contract_id))}>
                        Top 10
                      </button>
                      <button type="button" className="text-blue-600 hover:underline cursor-pointer" onClick={() => setSelectedIds(contracts.map(c => c.contract_id))}>
                        All ({contracts.length})
                      </button>
                    </div>
                    <button type="button" className="text-slate-400 hover:text-slate-700 cursor-pointer" onClick={() => setSelectedIds([])}>
                      Clear
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-1">
                    {filteredContracts.slice(0, 150).map(c => {
                      const checked = selectedIds.includes(c.contract_id);
                      return (
                        <button
                          type="button"
                          key={c.contract_id}
                          onClick={() => toggleContract(c.contract_id)}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                            checked ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{c.contract_id} · {c.content_id}</div>
                            <div className="text-[11px] text-slate-400 truncate">{c.studio} · {c.territory || 'Global'}</div>
                          </div>
                          <div className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            checked ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 bg-white'
                          }`}>
                            {checked && <Check size={11} />}
                          </div>
                        </button>
                      );
                    })}
                    {filteredContracts.length === 0 && (
                      <div className="text-center py-4 text-xs text-slate-400">No contracts match your search.</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Speed Toggle */}
          <button
            type="button"
            onClick={() => setSpeedMode(prev => (prev === 'live' ? 'instant' : 'live'))}
            className="btn btn-outline bg-white"
            title="Toggle trace playback speed"
          >
            <Zap size={14} className={speedMode === 'instant' ? 'text-amber-500' : 'text-slate-400'} />
            <span>{speedMode === 'live' ? 'Live' : 'Instant'}</span>
          </button>

          {/* Playback Actions */}
          {playback === 'running' ? (
            <>
              <button
                type="button"
                className="btn btn-outline bg-white"
                onClick={() => { setPlayback('paused'); playbackRef.current = 'paused'; }}
              >
                <Pause size={14} /> Pause
              </button>
              <button
                type="button"
                className="btn btn-red"
                onClick={() => { setPlayback('stopped'); playbackRef.current = 'stopped'; }}
              >
                <Square size={14} /> Stop
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={runAudit}
              disabled={!canRun}
              style={{ opacity: canRun ? 1 : 0.5 }}
            >
              <Play size={14} /> {playback === 'paused' ? 'Resume Trace' : 'Run Trace'}
            </button>
          )}

          <button type="button" className="btn btn-outline bg-white" onClick={resetAudit}>
            <RotateCcw size={14} /> Reset
          </button>
        </div>
      </div>

      {/* ── Command Center Hero: 8-Agent Pipeline ── */}
      <div className="dashboard-hero" style={{ padding: '1.75rem 2rem', marginBottom: 0 }}>
        {/* Top Metrics & Progress Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-blue-400 mb-1">
              <Sparkles size={13} /> Multi-Agent Swarm Orchestration
            </div>
            <div className="text-slate-300 text-xs">
              {playback === 'running'
                ? `Executing stage ${Math.min(completedCount + 1, AGENTS.length)} of ${AGENTS.length}: ${focusedAgent.id}`
                : playback === 'done'
                ? `All ${AGENTS.length} agents completed successfully (${telemetry.length} trace events)`
                : `Select contracts or All Active, then run the 8-agent audit pipeline`}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div className="text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Pipeline</div>
              <div className="text-lg font-extrabold text-white tabular-nums">{completedCount}/{AGENTS.length} <span className="text-xs font-semibold text-blue-400">({progress}%)</span></div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Events</div>
              <div className="text-lg font-extrabold text-white tabular-nums">{telemetry.length}</div>
            </div>
            {summary && (
              <>
                <div className="text-right">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Revenue at Risk</div>
                  <div className="text-lg font-extrabold text-red-400 tabular-nums">₹{(summary.total_leakage || 0).toLocaleString()}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Compliance</div>
                  <div className="text-lg font-extrabold text-emerald-400 tabular-nums">{summary.success_rate}%</div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden mb-5">
          <div
            className="h-full bg-gradient-to-r from-blue-500 via-indigo-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* 8-Agent Interactive Pipeline Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {AGENTS.map((agent) => {
            const Icon = agent.icon;
            const status = agentStatus[agent.id] || 'idle';
            const isFocused = focusedAgent.id === agent.id;
            const count = (agentLogs[agent.id] || []).length;
            const ms = agentLatency[agent.id];

            const statusBadge =
              status === 'running' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' :
              status === 'done'    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' :
              status === 'error'   ? 'bg-red-500/20 text-red-300 border-red-500/40' :
                                     'bg-white/5 text-slate-400 border-white/10';

            return (
              <button
                type="button"
                key={agent.id}
                onClick={() => setFocusedAgentId(agent.id)}
                className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
                  isFocused
                    ? 'bg-blue-500/15 border-blue-400/70 shadow-lg shadow-blue-950/40'
                    : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08] hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 font-mono">{agent.step}</span>
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      status === 'done' ? 'bg-emerald-500/20 text-emerald-300' :
                      status === 'running' ? 'bg-amber-500/20 text-amber-300' :
                      isFocused ? 'bg-blue-500/25 text-blue-300' : 'bg-white/10 text-slate-300'
                    }`}>
                      {status === 'done' ? <CheckCircle2 size={15} /> : <Icon size={15} />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{agent.id}</div>
                      <div className="text-[11px] text-slate-400 truncate">{agent.role}</div>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border shrink-0 ${statusBadge}`}>
                    {status === 'idle' ? 'Queued' : status}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-white/5">
                  <span>{count} {count === 1 ? 'event' : 'events'}</span>
                  <span className="font-mono text-slate-300">{ms !== undefined ? `${ms} ms` : '—'}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Split Observability Workspace ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Focused Agent Step Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <focusedAgent.icon size={18} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 truncate">{focusedAgent.id}</h2>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600">Step {focusedAgent.step}</span>
                </div>
                <p className="text-xs text-slate-500 truncate">{focusedAgent.desc}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => runSingleAgent(focusedAgent.id)}
              disabled={playback === 'running' || !canRun}
              className="btn btn-outline shrink-0"
              style={{ padding: '0.35rem 0.7rem', fontSize: '0.75rem' }}
              title={`Execute ${focusedAgent.id} step`}
            >
              <Play size={12} /> Run Step
            </button>
          </div>

          <div className="p-4 max-h-[460px] overflow-y-auto space-y-3">
            {focusedLogs.length === 0 ? (
              <div className="py-16 text-center text-slate-400">
                <Layers size={28} className="mx-auto mb-2 opacity-30" />
                <div className="text-sm font-medium text-slate-500">No events recorded for {focusedAgent.id}</div>
                <div className="text-xs mt-1">Run the trace or click <strong>Run Step</strong> to inspect this agent&apos;s output.</div>
              </div>
            ) : (
              focusedLogs.map((log, i) => {
                const msg = log.message || log.detail || 'Processed';
                const lvl = getLogLevel(msg);
                const preview = formatDataPreview(log.data);
                const pillCls =
                  lvl === 'error'   ? 'badge-red' :
                  lvl === 'warn'    ? 'badge-amber' :
                  lvl === 'success' ? 'badge-green' : 'badge-blue';

                return (
                  <div key={i} className="p-3 rounded-lg border border-slate-100 bg-slate-50/60 hover:border-blue-200 transition-colors">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`badge ${pillCls}`} style={{ fontSize: '10px', padding: '1px 7px' }}>
                        {LEVEL_STYLES[lvl].label}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
                        <Clock size={11} />
                        {log.timestamp ? new Date(log.timestamp).toLocaleTimeString([], { hour12: false }) : '--:--:--'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-800">{msg}</div>
                    {preview && (
                      <div className="mt-2 p-2 rounded bg-white border border-slate-200/80 font-mono text-[11px] text-slate-600 break-words">
                        {preview}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Live Telemetry Stream */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0b1120] text-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-white/10 bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Terminal size={14} className="text-blue-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-white">Live Telemetry</span>
              </div>
              <div className="inline-flex rounded-md bg-white/5 p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setConsoleScope('all')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    consoleScope === 'all' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All Agents
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleScope('agent')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    consoleScope === 'agent' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {focusedAgent.id}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md bg-white/5 p-0.5 border border-white/10 text-[11px]">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'issues', label: 'Alerts' },
                  { id: 'success', label: 'OK' },
                ].map(tab => (
                  <button
                    type="button"
                    key={tab.id}
                    onClick={() => setLevelFilter(tab.id)}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                      levelFilter === tab.id ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="trace-log-search"
                  name="traceLogSearch"
                  aria-label="Filter telemetry logs"
                  type="text"
                  placeholder="Filter logs..."
                  value={logSearch}
                  onChange={e => setLogSearch(e.target.value)}
                  className="bg-white/5 border border-white/10 rounded-md text-xs text-white placeholder:text-slate-500 pl-7 pr-2.5 py-1 outline-none focus:border-blue-500"
                  style={{ width: '160px', background: 'rgba(255,255,255,0.06)', color: '#fff', borderColor: 'rgba(255,255,255,0.12)', paddingLeft: '1.75rem', paddingTop: '0.25rem', paddingBottom: '0.25rem' }}
                />
              </div>
            </div>
          </div>

          <div className="p-3 h-[460px] overflow-y-auto font-mono text-xs space-y-1.5">
            {visibleTelemetry.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500">
                <Terminal size={24} className="mb-2 opacity-40" />
                <span>{telemetry.length === 0 ? 'Waiting for pipeline execution…' : 'No log entries match your active filters.'}</span>
              </div>
            ) : (
              visibleTelemetry.map((log, i) => {
                const msg = log.message || log.detail || '';
                const lvl = getLogLevel(msg);
                const style = LEVEL_STYLES[lvl];
                const preview = formatDataPreview(log.data);
                return (
                  <div key={i} className="px-2.5 py-1.5 rounded-md hover:bg-white/[0.04] border border-transparent hover:border-white/5 flex flex-col gap-0.5">
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {log.timestamp ? new Date(log.timestamp).toLocaleTimeString([], { hour12: false }) : '--:--:--'}
                      </span>
                      <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold border shrink-0 ${style.badge}`}>
                        {style.label}
                      </span>
                      <span className="text-blue-400 font-semibold shrink-0">{log.agent || 'SYS'}</span>
                      <ArrowRight size={10} className="text-slate-600 shrink-0 self-center" />
                      <span className={style.text}>{msg}</span>
                    </div>
                    {preview && (
                      <div className="text-[11px] text-slate-400 pl-20 break-words">
                        {preview}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={consoleEndRef} />
          </div>
        </div>
      </div>

      {/* ── Executive Audit Summary: Good vs Problem Verification ── */}
      {summary ? (
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Target size={18} className="text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">Audit Execution Summary — Good vs. Error Breakdown</h2>
            </div>
            <span className="text-xs text-slate-400 flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-emerald-600" />
              Verified at {summary.timestamp ? new Date(summary.timestamp).toLocaleTimeString() : 'Just now'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Audited</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.total_contracts}</div>
              <div className="text-xs text-slate-500 mt-0.5">Processed batch</div>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Good (Clean)</div>
              <div className="text-2xl font-extrabold text-emerald-600 mt-1">{summary.good_total ?? summary.ok_count ?? 0}</div>
              <div className="text-xs text-emerald-700/80 mt-0.5">Zero issues found</div>
            </div>
            <div className="p-4 rounded-xl bg-red-50/70 border border-red-200/80">
              <div className="text-[11px] font-bold uppercase tracking-wider text-red-700">Has Problem</div>
              <div className="text-2xl font-extrabold text-red-600 mt-1">{summary.error_total ?? (summary.error_contracts?.length || 0)}</div>
              <div className="text-xs text-red-700/80 mt-0.5">Needs attention</div>
            </div>
            <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200/70">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Revenue at Risk</div>
              <div className="text-2xl font-extrabold text-amber-600 mt-1">₹{(summary.total_leakage || 0).toLocaleString()}</div>
              <div className="text-xs text-amber-700/80 mt-0.5">Underpaid + overpaid</div>
            </div>
            <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200/70">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Success Rate</div>
              <div className="text-2xl font-extrabold text-blue-600 mt-1">{summary.success_rate}%</div>
              <div className="text-xs text-blue-700/80 mt-0.5">Healthy compliance</div>
            </div>
          </div>

          {/* Side-by-Side Good vs Problem Section */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* GOOD / COMPLIANT */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/20 overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span className="text-sm font-bold text-emerald-950">Good Contracts (Verified Clean)</span>
                </div>
                <span className="badge badge-green">
                  {summary.good_total ?? summary.ok_count ?? 0} Good
                </span>
              </div>

              <div className="p-3 space-y-2 max-h-[340px] overflow-y-auto">
                {(summary.good_contracts || []).length > 0 ? (
                  summary.good_contracts.map((item) => (
                    <div
                      key={item.contract_id}
                      className="p-3 rounded-lg bg-white border border-emerald-100 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 font-mono">{item.contract_id}</span>
                          <span className="text-xs font-semibold text-slate-700 truncate">{item.content_id}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.studio} · {item.total_plays?.toLocaleString()} plays · Paid ₹{item.paid?.toLocaleString()}
                        </div>
                      </div>
                      <span className="badge badge-green shrink-0">GOOD</span>
                    </div>
                  ))
                ) : (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No clean contracts in this audited batch.
                  </div>
                )}
              </div>
            </div>

            {/* HAS PROBLEM / ERRORS */}
            <div className="rounded-xl border border-red-200 bg-red-50/20 overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-red-50 border-b border-red-200/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={16} className="text-red-600" />
                  <span className="text-sm font-bold text-red-950">Contracts With Problems / Errors</span>
                </div>
                <span className="badge badge-red">
                  {summary.error_total ?? (summary.error_contracts?.length || 0)} Errors
                </span>
              </div>

              <div className="p-3 space-y-2 max-h-[340px] overflow-y-auto">
                {(summary.error_contracts || summary.anomalies || []).length > 0 ? (
                  (summary.error_contracts || summary.anomalies).map((item) => (
                    <div
                      key={item.contract_id}
                      className="p-3 rounded-lg bg-white border border-red-100 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-slate-900 font-mono">{item.contract_id}</span>
                          <span className="text-xs font-semibold text-slate-700 truncate">{item.content_id}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-xs font-bold ${item.difference < 0 ? 'text-red' : 'text-amber'}`}>
                            {item.difference > 0 ? '+' : ''}₹{item.difference?.toLocaleString()}
                          </span>
                          <span className={`badge ${item.status === 'UNDERPAID' ? 'badge-red' : 'badge-amber'}`}>
                            {item.status}
                          </span>
                        </div>
                      </div>
                      {Array.isArray(item.violations) && item.violations.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {item.violations.map((v, idx) => (
                            <span key={idx} className="text-[11px] px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200/70">
                              {v}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="py-10 text-center text-xs text-emerald-700 font-medium">
                    All audited contracts passed with zero errors!
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-sm text-slate-500">
          Complete a trace run (through <strong>ReporterAgent</strong>) to see the Good vs. Error contract verification breakdown.
        </div>
      )}
    </div>
  );
}
