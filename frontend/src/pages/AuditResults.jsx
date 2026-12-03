import { useState, useEffect } from 'react';
import { Download, Eye, RotateCw, X } from 'lucide-react';
import api from '../api';
import { formatDate } from '../utils';

const statusBadge = (s) => {
  if (s === 'UNDERPAID') return <span className="badge badge-red">Underpaid</span>;
  if (s === 'OVERPAID')  return <span className="badge badge-amber">Overpaid</span>;
  return <span className="badge badge-green">Clean</span>;
};

export default function AuditResults() {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [skip, setSkip] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedResult, setSelectedResult] = useState(null);
  const [rerunningId, setRerunningId] = useState(null);
  const pageSize = 100;

  const fetchResults = (currentSkip, query = '') => {
    api.get(`/audit/results?limit=${pageSize}&skip=${currentSkip}&q=${encodeURIComponent(query)}`).then(r => {
      const data = r.data.data || r.data || [];
      setHasMore(data.length >= pageSize);

      if (currentSkip === 0) {
        setResults(data);
      } else {
        setResults(prev => [...prev, ...data]);
      }
      setLoading(false);
    }).catch(err => {
      console.error("Failed to fetch audit results", err);
      setLoading(false);
    });
  };

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      fetchResults(0, search);
    }, 400);
    return () => clearTimeout(delayDebounceFn);
  }, [search]);

  const handleSearchChange = (value) => {
    setLoading(true);
    setSkip(0);
    setHasMore(true);
    setSearch(value);
  };

  const loadMore = () => {
    const nextSkip = skip + pageSize;
    setSkip(nextSkip);
    fetchResults(nextSkip, search);
  };

  const handleExport = () =>
    window.open(`${api.defaults.baseURL}/export/audit_results.csv`, '_blank');

  const handleReaudit = async (contractId) => {
    setRerunningId(contractId);
    try {
      await api.post('/audit/run', { filters: { contract_id: contractId } });
      fetchResults(0, search);
    } catch (err) {
      alert('Failed to re-audit contract: ' + (err.response?.data?.detail || err.message));
    } finally {
      setRerunningId(null);
    }
  };

  return (
    <div className="animate-in delay-1">
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">Audit Results</h1>
          <p className="page-subtitle">Detailed financial comparison across all contracts</p>
        </div>
        <div className="flex items-center gap-4">
          <input 
            id="audit-results-search"
            name="auditSearch"
            aria-label="Search audit results"
            type="text" 
            placeholder="Search Content/Contract..." 
            className="search-input"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            style={{ maxWidth: '400px', width: '100%', flex: 1 }}
          />
          <button className="btn btn-outline" onClick={handleExport}>
            <Download size={14} /> Export CSV
          </button>
          <span className="badge badge-purple">{results.length} visible</span>
        </div>
      </div>

      {loading && skip === 0 ? (
        <div className="loading-wrap" style={{ minHeight: '300px' }}><div className="spinner"/><span>Loading audit data…</span></div>
      ) : (
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Contract</th><th>Content</th><th>Plays</th>
              <th>Expected</th><th>Paid</th><th>Difference</th>
              <th>Date</th><th>Status</th><th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {results.length === 0 ? (
              <tr><td colSpan={9} className="text-center py-10 text-muted text-sm">No results found matching your search.</td></tr>
            ) : results.map((r, i) => (
              <tr key={r.id || i}>
                <td className="text-sm font-semibold">{r.contract_id}</td>
                <td className="text-sm">{r.content_id}</td>
                <td className="text-sm font-semibold">{r.total_plays?.toLocaleString()}</td>
                <td className="text-sm">₹{r.expected?.toLocaleString()}</td>
                <td className="text-sm">₹{r.paid?.toLocaleString()}</td>
                <td className={`text-sm font-bold ${r.difference < 0 ? 'text-red' : r.difference > 0 ? 'text-amber' : 'text-green'}`}>
                  {r.difference > 0 ? '+' : ''}₹{r.difference?.toLocaleString()}
                </td>
                <td className="text-sm text-muted">{formatDate(r.timestamp)}</td>
                <td className="text-sm">{statusBadge(r.status)}</td>
                <td className="text-right">
                  <div className="flex gap-2 items-center justify-end">
                    <button
                      className="action-btn action-btn-edit"
                      title="View Details"
                      onClick={() => setSelectedResult(r)}
                    >
                      <Eye size={14}/>
                    </button>
                    <button
                      className="action-btn action-btn-delete"
                      title="Re-run Audit"
                      disabled={rerunningId === r.contract_id}
                      onClick={() => handleReaudit(r.contract_id)}
                    >
                      <RotateCw size={14} className={rerunningId === r.contract_id ? 'animate-spin' : ''}/>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {hasMore && !loading && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '2rem' }}>
          <button className="btn btn-outline" onClick={loadMore}>
            Load More Results
          </button>
        </div>
      )}

      {selectedResult && (
        <div className="modal-overlay" onClick={() => setSelectedResult(null)}>
          <div className="modal-content" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header flex items-center justify-between">
              <h3 className="modal-title">Audit Details — {selectedResult.contract_id}</h3>
              <button className="icon-btn" onClick={() => setSelectedResult(null)}><X size={18} /></button>
            </div>
            <div className="modal-body space-y-3">
              <div className="flex justify-between text-sm"><span>Content</span><strong>{selectedResult.content_id}</strong></div>
              <div className="flex justify-between text-sm"><span>Studio</span><strong>{selectedResult.studio || 'Unknown'}</strong></div>
              <div className="flex justify-between text-sm"><span>Total Valid Plays</span><strong>{selectedResult.total_plays?.toLocaleString()}</strong></div>
              <div className="flex justify-between text-sm"><span>Expected Royalty</span><strong>₹{selectedResult.expected?.toLocaleString()}</strong></div>
              <div className="flex justify-between text-sm"><span>Amount Paid</span><strong>₹{selectedResult.paid?.toLocaleString()}</strong></div>
              <div className="flex justify-between text-sm"><span>Variance</span><strong>{selectedResult.difference > 0 ? '+' : ''}₹{selectedResult.difference?.toLocaleString()}</strong></div>
              <div className="flex justify-between text-sm items-center"><span>Status</span>{statusBadge(selectedResult.status)}</div>
              <div>
                <div className="text-xs font-semibold text-muted uppercase mb-2">Detected Violations</div>
                {selectedResult.violations?.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedResult.violations.map((v, idx) => (
                      <span key={idx} className="badge badge-red">{v}</span>
                    ))}
                  </div>
                ) : (
                  <span className="text-sm text-green">No compliance violations detected.</span>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setSelectedResult(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
