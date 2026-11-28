import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, CircleAlert } from 'lucide-react';
import { api } from '../services/api.js';

const metricLabels = [['train_accuracy', 'Training accuracy'], ['validation_accuracy', 'Validation accuracy'], ['test_accuracy', 'Test accuracy'], ['precision', 'Precision'], ['recall', 'Recall'], ['f1_score', 'F1 score']];

export default function Dashboard() {
  const [status, setStatus] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { Promise.all([api.getModelStatus(), api.getMetrics()]).then(([model, data]) => { setStatus(model); setMetrics(data); }).catch((failure) => setError(failure.message)); }, []);
  const available = metrics?.available === true;
  const loss = (metrics?.history || []).map((item) => ({ epoch: item.epoch, Training: item.loss, Validation: item.val_loss }));
  const matrix = metrics?.confusion_matrix;

  return <div className="page-wrap dashboard-page"><div className="page-intro"><div><span className="eyebrow">MODEL / PERFORMANCE</span><h1>Evaluation dashboard</h1><p>Only persisted training and test measurements are shown.</p></div><div className={`model-badge ${status?.ready ? 'model-ready' : ''}`}><Activity size={17} />{status?.ready ? 'MODEL READY' : 'NO TRAINED MODEL'}</div></div>{error && <div className="error-message">{error}</div>}
    {!available && <div className="empty-metrics"><CircleAlert size={20} /><div><strong>Evaluation data is not available</strong><p>Training and test metrics will appear here after a model has been trained and evaluated on a verified, swatch-grouped dataset. No placeholder scores are displayed.</p></div></div>}
    <div className="metric-grid">{metricLabels.map(([key, label]) => <div className="metric-card" key={key}><span>{label}</span><strong>{available && Number.isFinite(metrics[key]) ? `${(metrics[key] * 100).toFixed(1)}%` : '—'}</strong><small>{available ? 'Evaluated metric' : 'Not yet measured'}</small></div>)}</div>
    <div className="charts-grid"><section className="chart-panel"><div className="panel-heading"><div><span className="eyebrow">TRAINING HISTORY</span><h2>Loss by epoch</h2></div></div>{loss.length ? <div className="chart-area"><ResponsiveContainer width="100%" height="100%"><BarChart data={loss}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="epoch" /><YAxis /><Tooltip /><Bar dataKey="Training" fill="#70452f" radius={[2, 2, 0, 0]} /><Bar dataKey="Validation" fill="#b88b55" radius={[2, 2, 0, 0]} /></BarChart></ResponsiveContainer></div> : <div className="chart-empty">No training history recorded.</div>}</section>
      <section className="chart-panel"><div className="panel-heading"><div><span className="eyebrow">HELD-OUT TEST SET</span><h2>Confusion matrix</h2></div></div>{matrix?.length ? <div className="matrix-wrap"><div className="matrix-axis-label">PREDICTED</div><table className="matrix-table"><thead><tr><th>ACTUAL ↓</th>{(metrics.classes || []).map((name) => <th key={name}>{name}</th>)}</tr></thead><tbody>{matrix.map((row, i) => <tr key={i}><th>{metrics.classes?.[i] || `Class ${i + 1}`}</th>{row.map((value, j) => <td className={i === j ? 'matrix-correct' : ''} key={j}>{value}</td>)}</tr>)}</tbody></table></div> : <div className="chart-empty">No held-out test results recorded.</div>}</section></div>
    {available && <p className="metric-source">Evaluation timestamp: {metrics.generated_at ? new Date(metrics.generated_at).toLocaleString() : 'Not recorded'} · Test split grouped by sample ID.</p>}
  </div>;
}
