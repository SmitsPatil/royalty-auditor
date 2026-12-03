import { useState, useEffect } from 'react';
import { Edit, Trash2, X, Check, AlertTriangle, Upload, AlertCircle } from 'lucide-react';
import api from '../api';
import { formatDate } from '../utils';
import Papa from 'papaparse';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Worker configuration for PDF.js (bundled locally with Vite)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// ─── Delete Confirmation Drawer Component ──────────────────────────
const DeleteDrawer = ({ isOpen, onCancel, onConfirm, contractId, retentionDays, setRetentionDays, isDeleting }) => {
  return (
    <RightIngestionDrawer
      isOpen={isOpen}
      onClose={onCancel}
      title="Remove Contract"
      footer={
        <div className="flex gap-4 w-full">
          <button className="btn btn-ghost flex-1" onClick={onCancel} disabled={isDeleting}>Cancel</button>
          <button 
            className="btn btn-red flex-1" 
            onClick={onConfirm} 
            disabled={isDeleting}
          >
            {isDeleting ? <div className="spinner" style={{width: 16, height: 16, borderTopColor: 'white'}} /> : 'Delete Contract'}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-6 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center text-red-500">
            <AlertTriangle size={32} />
          </div>
          <div>
            <h3 className="text-white font-black text-xl mb-2">Confirm Removal</h3>
            <p className="text-slate-400 text-sm leading-relaxed">
              Are you sure you want to remove contract <span className="text-white font-bold">{contractId}</span>? 
              This action will flag all associated royalties as "missing license" in the next audit.
            </p>
          </div>
        </div>

        <div className="bg-white/5 border border-white/5 rounded-2xl p-6">
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-[0.15em] mb-4">
            Data Retention Strategy
          </label>
          <div className="space-y-3">
            {[
              { val: 7, label: "7 Days", desc: "Immediate Clean-up" },
              { val: 30, label: "30 Days", desc: "Standard Compliance" },
              { val: 180, label: "180 Days", desc: "Extended Archive" }
            ].map(opt => (
              <div 
                key={opt.val}
                className={`p-4 rounded-xl border cursor-pointer transition-all ${retentionDays === opt.val ? 'bg-blue-600/10 border-blue-500/50' : 'bg-white/5 border-transparent hover:border-white/10'}`}
                onClick={() => setRetentionDays(opt.val)}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-white font-bold text-sm">{opt.label}</p>
                    <p className="text-slate-500 text-[10px] font-bold uppercase tracking-wider">{opt.desc}</p>
                  </div>
                  {retentionDays === opt.val && <Check size={16} className="text-blue-500" />}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </RightIngestionDrawer>
  );
};

/* ─── Inbound Verify Drawer (Right-Side, Full Height) ─────────────── */
const RightIngestionDrawer = ({ isOpen, onClose, title, children, footer }) => {
  const [active, setActive] = useState(false);

  // Entrance animation trigger
  useEffect(() => {
    const timer = setTimeout(() => setActive(isOpen), 10);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // Disable background scroll when drawer is active
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => { document.body.style.overflow = 'unset'; };
  }, [isOpen]);

  return (
    <>
      {/* Drawer Overlay */}
      <div 
        style={{
          position: 'fixed', inset: 0, 
          zIndex: 9998, background: 'rgba(0,0,0,0.5)', 
          backdropFilter: 'blur(4px)',
          opacity: active ? 1 : 0, 
          pointerEvents: active ? 'auto' : 'none',
          transition: 'opacity 0.3s ease'
        }}
        onClick={onClose}
      />
      
      {/* Drawer Panel */}
      <div 
          style={{ 
              position: 'fixed', top: 0, right: 0, 
              width: '420px', height: '100vh', 
              background: '#0f172a', color: 'white',
              boxShadow: '-10px 0 30px rgba(0,0,0,0.4)',
              borderLeft: '1px solid rgba(255,255,255,0.08)',
              display: 'flex', flexDirection: 'column',
              zIndex: 9999, 
              overflowY: 'auto',
              opacity: active ? 1 : 0,
              pointerEvents: active ? 'auto' : 'none',
              transition: 'transform 0.3s ease, opacity 0.3s ease',
              transform: active ? 'translateX(0)' : 'translateX(100%)'
          }}
          onClick={e => e.stopPropagation()}
      >
          {/* Header */}
          <div style={{ padding: '24px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#0f172a', position: 'sticky', top: 0, zIndex: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <h2 style={{ fontSize: '20px', fontWeight: '900', color: 'white', margin: 0, letterSpacing: '-0.02em' }}>{title}</h2>
                  <p style={{ fontSize: '10px', color: '#60a5fa', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.15em', marginTop: '6px' }}>Secure Ingestion Internal</p>
              </div>
              <button 
                  style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(255,255,255,0.05)', border: 'none', color: '#94a3b8', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }}
                  onClick={onClose}
                  onMouseOver={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
                  onMouseOut={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
              >
                  <X size={20} />
              </button>
          </div>
          
          {/* Main Body */}
          <div style={{ flex: 1, padding: '24px', display: 'flex', flexDirection: 'column', gap: '32px' }} className="custom-scrollbar-dark">
              {children}
          </div>

          {/* Footer Persistence */}
          {footer && (
              <div style={{ padding: '24px', borderTop: '1px solid rgba(255,255,255,0.05)', background: 'rgba(0,0,0,0.2)', position: 'sticky', bottom: 0 }}>
                  {footer}
              </div>
          )}
      </div>

      <style>{`
          .custom-scrollbar-dark::-webkit-scrollbar { width: 4px; }
          .custom-scrollbar-dark::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 10px; }
          .custom-scrollbar-dark::-webkit-scrollbar-track { background: transparent; }
      `}</style>
    </>
  );
};

export default function ContractsTable() {
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [skip, setSkip] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [search, setSearch] = useState('');
  
  const [removingId, setRemovingId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [fadingRows, setFadingRows] = useState({});

  // Inline editing state
  const [editingContractId, setEditingContractId] = useState(null);
  const [editingDraft, setEditingDraft] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [retentionDays, setRetentionDays] = useState(30);
  const [isDeleting, setIsDeleting] = useState(false);

  /* ─── Upload Feature State ─────────────── */
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadStep, setUploadStep] = useState('select'); // 'select' | 'preview'
  const [previewData, setPreviewData] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [errors, setErrors] = useState([]);

  // New Feedback State
  const [uploadingFile, setUploadingFile] = useState(null); // { name, size, type }
  const [uploadProgress, setUploadProgress] = useState(0); 
  const [uploadStatus, setUploadStatus] = useState('idle'); // 'idle' | 'processing' | 'success' | 'error'

  const fetchContracts = (currentSkip, query = '') => {
    setLoading(true);
    api.get(`/contracts?limit=100&skip=${currentSkip}&q=${query}`).then(r => {
      const data = r.data.data || r.data || [];
      if (data.length < 100) setHasMore(false);
      
      if (currentSkip === 0) {
        setContracts(data);
      } else {
        setContracts(prev => [...prev, ...data]);
      }
      setLoading(false);
    }).catch(err => {
      console.error("Failed to fetch contracts", err);
      setLoading(false);
    });
  };

  useEffect(() => {
    setLoading(true);
    setSkip(0);
    setHasMore(true);
    const delayDebounceFn = setTimeout(() => fetchContracts(0, search), 400);
    return () => clearTimeout(delayDebounceFn);
  }, [search]);

  const loadMore = () => {
    const nextSkip = skip + 100;
    setSkip(nextSkip);
    fetchContracts(nextSkip, search);
  };

  const handleDeleteClick = (id) => {
    setRemovingId(id);
    setIsModalOpen(true);
  };

  const submitRemove = async () => {
    const id = removingId;
    setIsDeleting(true);
    try {
      await api.delete(`/contracts/${id}?retention_days=${retentionDays}`);
      setIsModalOpen(false);
      setRemovingId(null);
      setFadingRows(prev => ({...prev, [id]: true}));
      setTimeout(() => {
        setContracts(prev => prev.filter(c => c.contract_id !== id));
      }, 800);
    } catch (e) {
      alert("FAILED TO REMOVE CONTRACT: " + (e.response?.data?.detail || e.message));
    } finally {
      setIsDeleting(false);
    }
  };

  const startEdit = (c) => {
    setEditingContractId(c.contract_id);
    setEditingDraft({...c});
  };

  const cancelEdit = () => {
    setEditingContractId(null);
    setEditingDraft(null);
  };

  const submitEdit = async () => {
    setSavingEdit(true);
    try {
      await api.put(`/contracts/${editingContractId}`, editingDraft);
      setContracts(prev => prev.map(c => c.contract_id === editingContractId ? { ...c, ...editingDraft } : c));
      cancelEdit();
    } catch (err) {
      const msg = err.response?.data?.detail || err.response?.data || err.message;
      alert("Failed to update contract: " + JSON.stringify(msg));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDownloadSample = () => {
    const headers = ['contract_id', 'content_id', 'studio', 'royalty_rate', 'rate_per_play', 'tier_rate', 'tier_threshold', 'territory', 'start_date', 'end_date'];
    const sample = 'CTR-SAMPLE,CID-101,Sample Studio,12.5,0.05,0.08,5000,"US,UK,IN",2024-01-01,2025-12-31';
    const blob = new Blob([headers.join(',') + '\n' + sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "sample_contracts.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const validateData = (data) => {
    const errs = [];
    data.forEach((row, idx) => {
      if (!row.contract_id) errs.push(`Row ${idx + 1}: Missing Contract ID`);
      if (!row.content_id) errs.push(`Row ${idx + 1}: Missing Content ID`);
    });
    return errs;
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;

    // Reset and start feedback
    setUploadingFile({ name: file.name, size: (file.size / 1024).toFixed(1) + ' KB' });
    setUploadStatus('processing');
    setUploadProgress(10);

    const simulateProgress = () => {
        let p = 10;
        const interval = setInterval(() => {
            p += Math.floor(Math.random() * 15) + 5;
            if (p >= 90) {
                clearInterval(interval);
                setUploadProgress(95);
            } else {
                setUploadProgress(p);
            }
        }, 100);
        return interval;
    };

    const progressInterval = simulateProgress();

    // Fuzzy header matcher
    const getVal = (row, variants) => {
        const keys = Object.keys(row);
        for (const v of variants) {
            const match = keys.find(k => k.toLowerCase().replace(/[\s_-]/g, '') === v.toLowerCase().replace(/[\s_-]/g, ''));
            if (match) return row[match];
        }
        return null;
    };

    try {
        if (file.name.toLowerCase().endsWith('.csv')) {
            Papa.parse(file, {
                header: true,
                skipEmptyLines: true,
                complete: (results) => {
                    clearInterval(progressInterval);
                    setUploadProgress(100);
                    
                    const cleaned = results.data.map(row => {
                        const cid = getVal(row, ['contract_id', 'contractid', 'id', 'contract']);
                        const contId = getVal(row, ['content_id', 'contentid', 'cid', 'asset_id']);
                        
                        if (!cid && !contId) return null; // Skip truly empty or invalid row

                        return {
                            contract_id: cid || '',
                            content_id: contId || '',
                            studio: getVal(row, ['studio', 'studioname', 'label']) || 'Unknown',
                            rate_per_play: parseFloat(getVal(row, ['rate_per_play', 'rate', 'rpp']) || 0),
                            tier_rate: parseFloat(getVal(row, ['tier_rate', 'tierrate', 'tr']) || 0),
                            tier_threshold: parseInt(getVal(row, ['tier_threshold', 'threshold', 'tt']) || 0),
                            territory: getVal(row, ['territory', 'region']) || 'Global',
                            start_date: getVal(row, ['start_date', 'startdate', 'from']) || new Date().toISOString().split('T')[0],
                            end_date: getVal(row, ['end_date', 'enddate', 'to']) || '2030-12-31'
                        };
                    }).filter(r => r !== null);

                    setTimeout(() => {
                        if (cleaned.length === 0) {
                            setErrors(["COLUMN MISMATCH: Could not find mandatory headers 'contract_id' or 'content_id'. Please check your file."]);
                            setPreviewData([]);
                            setUploadStep('preview');
                        } else {
                            setPreviewData(cleaned);
                            setErrors(validateData(cleaned));
                            setUploadStep('preview');
                        }
                        setUploadStatus('idle');
                    }, 400);
                }
            });
        } else if (file.name.toLowerCase().endsWith('.pdf')) {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            let text = '';
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const content = await page.getTextContent();
                text += content.items.map(item => item.str).join(' ') + ' ';
            }
            clearInterval(progressInterval);
            setUploadProgress(100);
            const idMatch = text.match(/(?:contract\s*id|id)\W*([a-z0-9-]+)/i);
            const extracted = [{
                contract_id: idMatch ? idMatch[1] : `PDF-${Date.now()}`,
                content_id: 'CID-EXTRACTED',
                studio: 'PDF Upload',
                rate_per_play: 0.15,
                tier_rate: 0.2,
                tier_threshold: 1000,
                territory: 'US,UK',
                start_date: new Date().toISOString().split('T')[0],
                end_date: '2029-12-31'
            }];
            setTimeout(() => {
                setPreviewData(extracted);
                setErrors(validateData(extracted));
                setUploadStep('preview');
                setUploadStatus('idle');
            }, 400);
        }
    } catch (err) {
        clearInterval(progressInterval);
        setErrors([`PARSE ERROR: ${err.message || 'Unable to parse selected file.'}`]);
        setPreviewData([]);
        setUploadStep('preview');
        setUploadStatus('idle');
    }
  };

  const confirmUpload = async () => {
    setIsUploading(true);
    try {
      const res = await api.post('/contracts/upload-batch', { contracts: previewData });
      if (res.data?.status === 'success') {
          alert(`SUCCESS: ${res.data.count} contracts successfully committed.`);
          setIsUploadModalOpen(false);
          setUploadStep('select');
          setPreviewData([]);
          setUploadingFile(null);
          // Trigger forced refresh
          setContracts([]);
          setSkip(0);
          fetchContracts(0, search);
      }
    } catch (err) {
      alert("INGESTION FAILED: " + (err.response?.data?.detail || err.message));
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="animate-in delay-1 overflow-visible" style={{ overflowX: 'hidden' }}>
      {/* ─── Page Header ─── */}
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">Contract Repository</h1>
          <p className="page-subtitle">Historical digital licensing agreements</p>
        </div>
        <div className="flex items-center gap-4">
          <input 
            id="contracts-search"
            name="contractsSearch"
            aria-label="Search contracts"
            type="text" 
            placeholder="Search Title/Contract/Studio..." 
            className="search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '300px' }}
          />
          <button 
            className="btn btn-blue flex items-center gap-2" 
            onClick={() => { setIsUploadModalOpen(true); setUploadStep('select'); }}
            style={{ padding: '0.6rem 1.25rem' }}
          >
            <Upload size={18} />
            <span>Manage Imports</span>
          </button>
          <span className="badge badge-blue">{contracts.length} visible</span>
        </div>
      </div>
      
      {loading && skip === 0 ? (
        <div className="loading-wrap" style={{ minHeight: '300px' }}><div className="spinner"/><span>Loading records…</span></div>
      ) : (
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Contract ID</th><th>Content</th><th>Studio</th>
              <th>Rate/Play</th><th>Tier Rate</th><th>Threshold</th>
              <th>Territory</th><th>Valid From</th><th>Valid To</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {contracts.length === 0 ? (
              <tr><td colSpan={10} className="text-center py-10 text-muted">No contracts found.</td></tr>
            ) : contracts.map(c => {
              const isEditing = editingContractId === c.contract_id;

              return (
              <tr key={c.contract_id} style={{ 
                transition: 'opacity 0.4s ease, transform 0.4s ease', 
                opacity: fadingRows[c.contract_id] ? 0 : 1, 
                background: isEditing ? 'rgba(59, 130, 246, 0.05)' : undefined,
                transform: fadingRows[c.contract_id] ? 'translateX(10px)' : 'none'
              }}>
                <td className="font-bold whitespace-nowrap">{c.contract_id}</td>
                {isEditing ? (
                  <>
                    <td>{c.content_id}</td>
                    <td><input className="search-input text-xs py-1 px-2" value={editingDraft.studio || ''} onChange={e => setEditingDraft({...editingDraft, studio: e.target.value})} /></td>
                    <td><input type="number" step="0.01" className="search-input text-xs py-1 px-2" value={editingDraft.rate_per_play} onChange={e => setEditingDraft({...editingDraft, rate_per_play: Number(e.target.value)})} /></td>
                    <td><input type="number" step="0.01" className="search-input text-xs py-1 px-2" value={editingDraft.tier_rate} onChange={e => setEditingDraft({...editingDraft, tier_rate: Number(e.target.value)})} /></td>
                    <td><input type="number" className="search-input text-xs py-1 px-2" value={editingDraft.tier_threshold} onChange={e => setEditingDraft({...editingDraft, tier_threshold: Number(e.target.value)})} /></td>
                    <td><input className="search-input text-xs py-1 px-2" value={editingDraft.territory || ''} onChange={e => setEditingDraft({...editingDraft, territory: e.target.value})} /></td>
                    <td><input type="date" className="search-input text-xs py-1 px-1" value={editingDraft.start_date || ''} onChange={e => setEditingDraft({...editingDraft, start_date: e.target.value})} /></td>
                    <td><input type="date" className="search-input text-xs py-1 px-1" value={editingDraft.end_date || ''} onChange={e => setEditingDraft({...editingDraft, end_date: e.target.value})} /></td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="flex gap-2 justify-end">
                        <button className="icon-btn icon-btn-edit" onClick={submitEdit} disabled={savingEdit} title="Save Changes">
                          {savingEdit ? <div className="spinner" style={{width: 14, height: 14}}/> : <Check size={16}/>}
                        </button>
                        <button className="icon-btn" onClick={cancelEdit} disabled={savingEdit} title="Cancel Editing">
                          <X size={16}/>
                        </button>
                      </div>
                    </td>
                  </>
                ) : (
                  <>
                    <td>{c.content_id}</td>
                    <td>{c.studio}</td>
                    <td className="font-semibold">₹{c.rate_per_play}</td>
                    <td className="font-semibold">₹{c.tier_rate}</td>
                    <td>{c.tier_threshold?.toLocaleString()}</td>
                    <td><span className="badge badge-gray">{c.territory || 'Global'}</span></td>
                    <td className="text-muted">{formatDate(c.start_date)}</td>
                    <td className="text-muted">{formatDate(c.end_date)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="actions-cell">
                        <button className="icon-btn icon-btn-edit" onClick={() => startEdit(c)} title="Edit Contract"><Edit size={16}/></button>
                        <button className="icon-btn icon-btn-delete" onClick={() => handleDeleteClick(c.contract_id)} title="Remove Contract"><Trash2 size={16}/></button>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            )})}
          </tbody>
        </table>
      </div>
      )}
      
      {hasMore && !loading && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '2rem' }}>
          <button className="btn btn-outline" onClick={loadMore}>Load More Contracts</button>
        </div>
      )}
      
      {isUploadModalOpen && (
        <RightIngestionDrawer
          isOpen={isUploadModalOpen}
          onClose={() => setIsUploadModalOpen(false)}
          title={uploadStep === 'preview' ? "Verify Ingestion" : "Inbound Verify"}
          footer={
              uploadStep === 'preview' ? (
                  <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
                      <button 
                          style={{ flex: 1, padding: '12px', background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '10px', color: '#cbd5e1', fontSize: '12px', fontWeight: '800', cursor: 'pointer', textTransform: 'uppercase' }}
                          onClick={() => { setUploadStep('select'); setPreviewData([]); setUploadingFile(null); }}
                      >
                          Reset
                      </button>
                      <button 
                          style={{ flex: 1.5, padding: '12px', background: '#3b82f6', border: 'none', borderRadius: '10px', color: 'white', fontSize: '12px', fontWeight: '800', cursor: 'pointer', textTransform: 'uppercase', opacity: (errors.length > 0 || isUploading) ? 0.5 : 1 }}
                          disabled={errors.length > 0 || isUploading}
                          onClick={confirmUpload}
                      >
                          {isUploading ? 'Committing...' : 'Commit Batch'}
                      </button>
                  </div>
              ) : null
          }
        >
          {/* Dynamic Feedback Area (In-Flight Status) */}
          {uploadStep === 'select' && uploadStatus !== 'idle' && (
              <div style={{ background: 'rgba(59, 130, 246, 0.05)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{ width: '32px', height: '32px', background: '#3b82f6', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                              <Check size={16} />
                          </div>
                          <div>
                              <p style={{ fontSize: '13px', fontWeight: '800', color: 'white', margin: 0 }}>{uploadingFile?.name}</p>
                              <p style={{ fontSize: '10px', color: '#94a3b8', margin: 0 }}>{uploadingFile?.size} • Analyzing schema...</p>
                          </div>
                      </div>
                  </div>
                  <div style={{ height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', overflow: 'hidden' }}>
                      <div style={{ width: `${uploadProgress}%`, height: '100%', background: '#3b82f6', transition: 'width 0.3s ease' }} />
                  </div>
              </div>
          )}

          {/* Home View: Horizontal Compact Layout */}
          {uploadStep === 'select' && uploadStatus === 'idle' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  {/* 01. Full Width Gateway */}
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <h4 style={{ fontSize: '16px', fontWeight: '900', color: 'white', marginBottom: '14px' }}>01. Primary Gateway</h4>
                      <div 
                          style={{ border: '1px dashed rgba(255,255,255,0.2)', borderRadius: '14px', padding: '40px', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', background: 'rgba(255,255,255,0.02)' }}
                          onClick={() => document.getElementById('final-upload-input').click()}
                          onMouseOver={e => { e.currentTarget.style.borderColor = '#3b82f6'; e.currentTarget.style.background = 'rgba(59, 130, 246, 0.05)'; }}
                          onMouseOut={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)'; e.currentTarget.style.background = 'rgba(255,255,255,0.02)'; }}
                      >
                          <Upload size={28} style={{ color: '#60a5fa', marginBottom: '16px' }} />
                          <p style={{ fontSize: '14px', fontWeight: '800', color: 'white', margin: 0 }}>Ingest Contract Bundle</p>
                          <p style={{ fontSize: '11px', color: '#94a3b8', marginTop: '8px' }}>XLSX / CSV / PDF Text Extract</p>
                      </div>
                  </div>

                  {/* Horizontal Split: Disk & Template */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <label style={{ fontSize: '11px', fontWeight: '800', color: '#cbd5e1', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '10px' }}>Local Storage</label>
                          <input type="file" id="final-upload-input" accept=".csv,.pdf" style={{ display: 'none' }} onChange={handleFileSelect} />
                          <button 
                              style={{ width: '100%', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', padding: '12px', borderRadius: '10px', color: 'white', fontSize: '12px', fontWeight: '700', cursor: 'pointer', transition: 'all 0.2s' }}
                              onClick={() => document.getElementById('final-upload-input').click()}
                              onMouseOver={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
                              onMouseOut={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                          >
                              Browse File
                          </button>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <label style={{ fontSize: '11px', fontWeight: '800', color: '#cbd5e1', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '10px' }}>Resources</label>
                          <button 
                              style={{ width: '100%', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', padding: '12px', borderRadius: '10px', color: 'white', fontSize: '12px', fontWeight: '700', cursor: 'pointer', transition: 'all 0.2s' }}
                              onClick={handleDownloadSample}
                              onMouseOver={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
                              onMouseOut={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                          >
                              Template
                          </button>
                      </div>
                  </div>

                  {/* 03. Format Guide (Brighter / Tighter) */}
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <label style={{ fontSize: '11px', fontWeight: '800', color: '#cbd5e1', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '12px' }}>Schema Integrity</label>
                      <div style={{ background: 'rgba(0,0,0,0.3)', borderRadius: '14px', padding: '18px', border: '1px solid rgba(255,255,255,0.05)' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '10px' }}>
                                  <code style={{ color: '#60a5fa', fontSize: '13px', fontWeight: '800' }}>contract_id*</code>
                                  <span style={{ color: '#cbd5e1', fontSize: '10px', fontWeight: '700', textTransform: 'uppercase' }}>Unique PKey</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '10px' }}>
                                  <code style={{ color: '#60a5fa', fontSize: '13px', fontWeight: '800' }}>content_id*</code>
                                  <span style={{ color: '#cbd5e1', fontSize: '10px', fontWeight: '700', textTransform: 'uppercase' }}>Asset Link</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <code style={{ color: '#94a3b8', fontSize: '13px' }}>studio</code>
                                  <span style={{ color: '#64748b', fontSize: '10px', fontWeight: '700', textTransform: 'uppercase' }}>Meta Label</span>
                              </div>
                          </div>
                      </div>
                  </div>
              </div>
          )}

          {/* Preview View: Space Efficient */}
          {uploadStep === 'preview' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  {errors.length > 0 && (
                      <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '14px', padding: '18px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#f87171', fontSize: '13px', fontWeight: '900', marginBottom: '10px' }}>
                              <AlertCircle size={18} />
                              <span style={{ letterSpacing: '0.05em' }}>BATCH VALIDATION FAILED</span>
                          </div>
                          <ul style={{ paddingLeft: '18px', color: '#fca5a5', fontSize: '11px', gap: '6px', display: 'flex', flexDirection: 'column', fontWeight: '500' }}>
                              {errors.slice(0, 4).map((e, i) => <li key={i}>{e}</li>)}
                          </ul>
                      </div>
                  )}
                  
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h4 style={{ fontSize: '16px', fontWeight: '900', color: 'white', margin: 0 }}>Lineage Preview</h4>
                      <span style={{ fontSize: '10px', background: '#3b82f6', color: 'white', padding: '4px 10px', borderRadius: '6px', fontWeight: '900', letterSpacing: '0.05em' }}>{previewData.length} DETECTED</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '55vh', overflowY: 'auto', paddingRight: '6px' }} className="custom-scrollbar-dark">
                      {previewData.map((p, i) => (
                          <div key={i} style={{ padding: '14px', borderRadius: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', transition: 'all 0.2s' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                                  <span style={{ fontSize: '13px', fontWeight: '800', color: p.contract_id ? 'white' : '#f87171', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.contract_id || 'UID_NOT_FOUND'}</span>
                                  <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: '500' }}>{p.studio} • {p.content_id}</span>
                              </div>
                              <div style={{ fontSize: '10px', fontWeight: '800', color: '#cbd5e1', textTransform: 'uppercase', background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.05)' }}>{p.territory}</div>
                          </div>
                      ))}
                  </div>
              </div>
          )}
        </RightIngestionDrawer>
      )}

      {/* ─── Delete Confirmation Drawer ─── */}
      <DeleteDrawer 
        isOpen={isModalOpen}
        onCancel={() => { if(!isDeleting) { setIsModalOpen(false); setRemovingId(null); } }}
        onConfirm={submitRemove}
        contractId={removingId}
        retentionDays={retentionDays}
        setRetentionDays={setRetentionDays}
        isDeleting={isDeleting}
      />
    </div>
  );
}
