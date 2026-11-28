import { useEffect, useState } from 'react';
import { Edit3, FilePlus2, Search, Trash2, X } from 'lucide-react';
import { api, API_ORIGIN } from '../services/api.js';

const emptySample = { sample_id: '', fabric_category: 'Unknown', declared_composition: '', supplier_name: '', source: '', fabric_construction: '', weave_structure: '', colour: '', surface_texture: '', yarn_appearance: '', hand_feel: '', thickness: '', drape: '', verification_evidence: '', additional_notes: '' };
const fields = [
  ['sample_id', 'Sample ID'], ['fabric_category', 'Fabric category'], ['declared_composition', 'Declared composition'], ['supplier_name', 'Supplier name'], ['source', 'Source'], ['fabric_construction', 'Fabric construction'], ['weave_structure', 'Weave structure'], ['colour', 'Colour'], ['surface_texture', 'Surface texture'], ['yarn_appearance', 'Yarn appearance'], ['hand_feel', 'Hand feel'], ['thickness', 'Thickness'], ['drape', 'Drape'], ['verification_evidence', 'Verification evidence'], ['additional_notes', 'Additional notes'],
];

export default function Samples() {
  const [samples, setSamples] = useState([]);
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState(emptySample);
  const [editing, setEditing] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() { try { const [sampleRows, historyRows] = await Promise.all([api.getSamples(), api.getHistory()]); setSamples(sampleRows); setHistory(historyRows); setError(''); } catch (failure) { setError(failure.message); } }
  useEffect(() => { load(); }, []);

  function startEdit(sample = emptySample) {
    setEditing(sample.id || null);
    setModalOpen(true);
    setForm(Object.fromEntries(fields.map(([key]) => [key, sample[key] ?? ''])));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (editing) await api.updateSample(editing, form);
      else await api.createSample(form);
      await load();
      setForm(emptySample); setEditing(null); setModalOpen(false);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function remove(sample) {
    if (!window.confirm(`Delete sample ${sample.sample_id}?`)) return;
    try { await api.deleteSample(sample.id); await load(); } catch (failure) { setError(failure.message); }
  }

  const visible = samples.filter((sample) => {
    const matchesText = Object.values(sample).join(' ').toLowerCase().includes(query.toLowerCase());
    return matchesText && (filter === 'All' || sample.fabric_category === filter);
  });

  return <div className="page-wrap samples-page"><div className="page-intro"><div><span className="eyebrow">RECORDS / SPECIMEN LOG</span><h1>Sample register</h1><p>Keep material declarations and evidence alongside each sample record.</p></div><button className="button button-primary" onClick={() => startEdit()}><FilePlus2 size={16} />Add sample</button></div>
    {error && <div className="error-message" role="alert">{error}</div>}
    <div className="sample-toolbar"><label className="search-box"><Search size={16} /><input placeholder="Search samples" value={query} onChange={(event) => setQuery(event.target.value)} /></label><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter by fabric category"><option>All</option>{['Banana', 'Hemp', 'Jute', 'Unknown'].map((name) => <option key={name}>{name}</option>)}</select><span>{visible.length} records</span></div>
    <div className="sample-table-wrap"><table className="sample-table"><thead><tr><th>Sample ID</th><th>Category</th><th>Declared composition</th><th>Supplier</th><th>Verification</th><th>Saved</th><th aria-label="Actions" /></tr></thead><tbody>{visible.map((sample) => <tr key={sample.id}><td><strong>{sample.sample_id}</strong><small>{sample.predicted_class ? `Model: ${sample.predicted_class}` : 'Manual record'}</small></td><td>{sample.fabric_category || 'Unknown'}</td><td>{sample.declared_composition || '—'}</td><td>{sample.supplier_name || '—'}</td><td><span className={sample.verification_status === 'Composition verified' ? 'verified-tag' : 'unverified-tag'}>{sample.verification_status || 'Composition unverified'}</span></td><td>{sample.created_at ? new Date(sample.created_at).toLocaleDateString() : '—'}</td><td><div className="table-actions"><button className="icon-button" onClick={() => startEdit(sample)} aria-label={`Edit ${sample.sample_id}`}><Edit3 size={15} /></button><button className="icon-button" onClick={() => remove(sample)} aria-label={`Delete ${sample.sample_id}`}><Trash2 size={15} /></button></div></td></tr>)}</tbody></table>{!visible.length && <div className="table-empty">No matching samples. Add a record to begin the register.</div>}</div>
    <section className="history-section"><div className="list-heading"><div><span className="eyebrow">ANALYSIS HISTORY</span><h2>Previous scans</h2></div><span>{history.length} analyses</span></div>{history.length ? <div className="history-list">{history.map((entry) => <article className="history-row" key={entry.id}><img src={`${API_ORIGIN}${entry.image_url}`} alt="Previously analysed fabric" /><div><strong>Analysis #{entry.id}</strong><span>{entry.created_at ? new Date(entry.created_at).toLocaleString() : 'Date not recorded'}</span></div><div className="history-result"><strong>{entry.predicted_class || (entry.status === 'model_unavailable' ? 'Model not trained' : 'Uncertain result')}</strong><span>{entry.confidence !== null && entry.confidence !== undefined ? `Model score ${(entry.confidence * 100).toFixed(1)}%` : 'No model prediction'}</span></div><span className={entry.status === 'ready' ? 'verified-tag' : 'unverified-tag'}>{entry.status === 'ready' ? 'Model result' : entry.status === 'uncertain' ? 'Low confidence' : 'No model'}</span></article>)}</div> : <div className="table-empty">No previous analyses are recorded.</div>}</section>
    {modalOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModalOpen(false); setEditing(null); setForm(emptySample); } }}><section className="sample-modal" role="dialog" aria-modal="true" aria-labelledby="sample-form-title"><div className="modal-heading"><div><span className="eyebrow">SPECIMEN METADATA</span><h2 id="sample-form-title">{editing ? 'Edit sample' : 'New sample'}</h2></div><button className="icon-button" aria-label="Close" onClick={() => { setModalOpen(false); setEditing(null); setForm(emptySample); }}><X size={18} /></button></div><form onSubmit={submit}><div className="sample-form-grid">{fields.map(([key, label]) => <label key={key} className={['additional_notes', 'verification_evidence'].includes(key) ? 'wide-field' : ''}>{label}{key === 'fabric_category' ? <select value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })}>{['Unknown', 'Banana', 'Hemp', 'Jute'].map((value) => <option key={value}>{value}</option>)}</select> : <input required={key === 'sample_id'} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />}</label>)}</div><p className="form-hint">Composition remains unverified until supported by documentation or laboratory evidence.</p><div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => { setModalOpen(false); setEditing(null); setForm(emptySample); }}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'SAVING…' : editing ? 'SAVE CHANGES' : 'CREATE SAMPLE'}</button></div></form></section></div>}
  </div>;
}
