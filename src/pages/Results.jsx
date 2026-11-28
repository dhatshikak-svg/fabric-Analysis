import { useState } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, Download, FilePlus2, ScanLine } from 'lucide-react';
import { Link } from 'react-router-dom';

const physicalLabels = [
  ['hand_feel', 'Hand feel'],
  ['weight', 'Weight appearance'],
  ['flexibility', 'Flexibility'],
  ['surface_texture', 'Surface texture'],
];

export default function Results({
  result, imageUrl, onSaveSample, savedId, onDownloadReport, onDownloadAnalysisReport, onNewScan,
}) {
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [notice, setNotice] = useState('');
  if (!result) return <div className="page-wrap empty-state"><ScanLine size={24} /><h1>No analysis to show</h1><p>Capture or upload a fabric image to get started.</p><Link className="button button-primary" to="/scanner">Open scanner</Link></div>;

  const probabilities = result.probabilities && Object.entries(result.probabilities)
    .filter(([, value]) => Number.isFinite(value))
    .sort(([, first], [, second]) => second - first);
  const hasScores = ['ready', 'uncertain'].includes(result.status) && Boolean(probabilities?.length);
  const ready = result.status === 'ready' && hasScores;
  const profile = result.material_profile;
  const reportAvailable = Boolean(savedId || result.analysis_id);

  async function saveSample() {
    setSaving(true);
    try { const sample = await onSaveSample(); setNotice(`Sample ${sample.sample_id} saved.`); }
    catch (error) { setNotice(error.message); }
    finally { setSaving(false); }
  }

  async function downloadReport() {
    if (!reportAvailable || downloading) return;
    setDownloading(true);
    try {
      const blob = savedId
        ? await onDownloadReport(savedId)
        : await onDownloadAnalysisReport(result.analysis_id);
      const link = document.createElement('a');
      const reportUrl = URL.createObjectURL(blob);
      link.href = reportUrl;
      link.download = `fabric-report-${savedId || result.analysis_id}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(reportUrl), 1000);
    } catch (error) { setNotice(error.message); }
    finally { setDownloading(false); }
  }

  return (
    <div className="page-wrap results-page">
      <Link to="/scanner" className="back-link"><ArrowLeft size={15} />Back to scanner</Link>
      <div className="page-intro"><div><span className="eyebrow">ANALYSIS / {result.sample_id || `RECORD ${result.analysis_id || ''}`}</span><h1>Identification report</h1><p>AI classification, visible image observations, general material references and composition verification are reported separately.</p></div><span className={`result-state ${hasScores ? 'state-ready' : ''}`}><i />{ready ? 'MODEL RESULT' : result.status === 'uncertain' ? 'LOW CONFIDENCE' : 'MODEL UNAVAILABLE'}</span></div>
      <section className="result-overview">
        <div className="result-image-wrap">{imageUrl && <img src={imageUrl} alt="Analysed fabric surface" />}<span>01 / IMAGE INPUT</span></div>
        <div className="result-summary">
          <span className="eyebrow">02 / IDENTIFICATION</span>
          {ready ? <><span className="result-label">PREDICTED FABRIC</span><h2>{result.predicted_class}</h2><p className="result-confidence">Model confidence <strong>{(result.confidence * 100).toFixed(1)}%</strong></p><p className="result-caveat">This is an AI prediction from the trained categories, not confirmation of fibre composition.</p></> : result.status === 'uncertain' ? <><span className="result-label">LOW-CONFIDENCE MODEL OUTPUT</span><h2 className="untrained-heading">Unable to confidently identify this fabric.</h2><p className="result-confidence">Highest model score <strong>{(result.confidence * 100).toFixed(1)}%</strong></p><p className="result-caveat">{result.message || 'The model output is uncertain; a photograph cannot confirm composition.'}</p></> : <><h2 className="untrained-heading">AI model is not yet trained.</h2><p className="result-caveat">{result.message || 'No fabric classification has been generated. Register verified, labelled swatches and train a model first.'}</p><Link className="text-link" to="/dataset">Configure dataset <ArrowRight size={15} /></Link></>}
          <div className="verification-row"><BadgeCheck size={17} /><div><strong>COMPOSITION UNVERIFIED</strong><span>Exact fibre percentages require supplier records or suitable laboratory testing.</span></div></div>
        </div>
      </section>

      {hasScores && <section className="report-section probability-section"><div className="report-heading"><div><span className="eyebrow">03 / MODEL OUTPUT</span><h2>Class probabilities</h2></div><span className="data-tag">ACTUAL MODEL SCORES</span></div><p className="section-note">Scores are produced by the installed model for its trained categories. They are not calibrated proof that a material belongs to a class or a detector for untrained materials.</p><div className="probability-list">{probabilities.map(([name, probability]) => <div className="probability-row" key={name}><span>{name}</span><div className="probability-track"><i style={{ width: `${Math.min(100, Math.max(0, probability * 100)).toFixed(2)}%` }} /></div><strong>{(probability * 100).toFixed(1)}%</strong></div>)}</div></section>}

      <section className="report-section"><div className="report-heading"><div><span className="eyebrow">04 / IMAGE MEASUREMENTS</span><h2>Visible observations</h2></div><span className="data-tag">COMPUTED FROM IMAGE</span></div><p className="section-note">The current pipeline measures image dimensions and pixel appearance only. It does not confirm fibre ends, yarn, weave, knit or composition.</p><div className="observation-grid">{(result.observations || []).filter((item) => item.source !== 'user').map((item) => <div className="observation-item" key={item.label}><span>{item.label}</span><strong>{item.value}</strong></div>)}</div></section>

      <section className="report-section"><div className="report-heading"><div><span className="eyebrow">05 / MATERIAL REFERENCE</span><h2>{profile ? `${profile.name}: reference profile` : 'Material reference unavailable'}</h2></div></div>{profile ? <><p className="section-note">General material information only; these properties have not been verified from the uploaded photograph.</p><div className="profile-grid">
        <div className="observation-item"><span>Fibre category</span><strong>{profile.fibre_category}</strong></div>
        <div className="observation-item"><span>Origin</span><strong>{profile.origin}</strong></div>
        <div className="observation-item"><span>Fibre source</span><strong>{profile.source}</strong></div>
        <div className="observation-item"><span>Fibre composition</span><strong>Not established from image; no percentages inferred</strong></div>
        <div className="observation-item"><span>Typical appearance</span><strong>{profile.typical_appearance}</strong></div>
        <div className="observation-item"><span>Typical texture</span><strong>{profile.typical_texture}</strong></div>
        <div className="observation-item"><span>Typical yarn appearance</span><strong>{profile.typical_yarn}</strong></div>
        <div className="observation-item"><span>Weave / knit structure</span><strong>Not identified by the current image-measurement pipeline</strong></div>
        <div className="observation-item"><span>Common applications</span><strong>{profile.common_applications.join(', ')}</strong></div>
        <div className="observation-item"><span>Sustainability context</span><strong>{profile.sustainability_context}</strong></div>
        <div className="observation-item"><span>Similar materials</span><strong>{profile.visually_similar.join(', ')}</strong></div>
        <div className="observation-item"><span>Tests to confirm</span><strong>{profile.confirmation_tests.join('; ')}</strong></div>
      </div></> : <p className="section-note">A material profile is available only when the model produces a mapped category.</p>}</section>

      <section className="report-section"><div className="report-heading"><div><span className="eyebrow">06 / USER INPUT</span><h2>Physical fabric characteristics</h2></div><span className="data-tag">USER-REPORTED</span></div><p className="section-note">These are manual observations, not measurements inferred by AI. A photograph cannot assess softness, stiffness, flexibility, thickness, weight or drapability.</p><div className="observation-grid">{physicalLabels.map(([key, label]) => <div className="observation-item" key={key}><span>{label}</span><strong>{result.physical_observations?.[key] || 'Not reported'}</strong></div>)}</div></section>

      <div className="limitation-note"><strong>Composition and structure limitations</strong><p>Visual similarity does not confirm material identity. Exact fibre percentages, construction and physical properties require supplier information, direct examination or appropriate laboratory testing. The model has no out-of-distribution detector; a high softmax score alone does not establish a correct identification.</p></div>
      <div className="result-actions"><div>{notice && <span className="inline-notice">{notice}</span>}</div><div className="action-group"><button className="button button-quiet" onClick={saveSample} disabled={saving || Boolean(savedId)}><FilePlus2 size={16} />{savedId ? 'SAMPLE SAVED' : saving ? 'SAVING…' : 'SAVE SAMPLE'}</button><button className="button button-quiet" onClick={downloadReport} disabled={!reportAvailable || downloading}><Download size={16} />{downloading ? 'CREATING…' : 'DOWNLOAD REPORT'}</button><Link className="button button-primary" to="/scanner" onClick={onNewScan}><ScanLine size={16} />SCAN ANOTHER</Link></div></div>
    </div>
  );
}
