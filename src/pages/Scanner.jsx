import { useEffect, useState } from 'react';
import { ArrowRight, LoaderCircle, ScanLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import CameraScanner from '../components/CameraScanner.jsx';
import ImageUploader from '../components/ImageUploader.jsx';
import { api } from '../services/api.js';
import naturalFibreWeave from '../assets/natural-fibre-weave.svg';

const physicalFields = [
  ['hand_feel', 'Hand feel', ['Soft', 'Medium', 'Rough']],
  ['weight', 'Weight appearance', ['Lightweight', 'Medium Weight', 'Heavyweight']],
  ['flexibility', 'Flexibility', ['Flexible', 'Semi-Stiff', 'Stiff']],
  ['surface_texture', 'Surface texture', ['Smooth', 'Textured', 'Coarse']],
];

export default function Scanner({ imageFile, imageUrl, result, physicalObservations, onPhysicalObservationsChange, onSelectImage, onAnalyse }) {
  const [analysing, setAnalysing] = useState(false);
  const [error, setError] = useState('');
  const [modelStatus, setModelStatus] = useState(null);

  useEffect(() => {
    api.getModelStatus().then(setModelStatus).catch((failure) => {
      setModelStatus({ ready: false, message: failure.message });
    });
  }, []);

  async function analyse() {
    if (!imageFile || analysing) return;
    setError('');
    setAnalysing(true);
    try { await onAnalyse(imageFile); } catch (failure) { setError(failure.message); } finally { setAnalysing(false); }
  }

  return (
    <div className="page-wrap scanner-page">
      <section className="scanner-project-hero">
        <div className="scanner-project-copy">
          <span className="eyebrow">NATURAL MATERIALS / FIELDWORK</span>
          <h1>FiberLens</h1>
          <h2>Digital Fabric Identification &amp; Validation</h2>
          <p>Explore natural fibres through careful image capture, evidence-led analysis and responsible validation.</p>
        </div>
        <img className="scanner-project-image" src={naturalFibreWeave} alt="Illustration of an AI scanner inspecting a natural fibre fabric sample" />
      </section>
      <div className="page-intro scanner-intro"><div><span className="eyebrow">MATERIAL LAB / SCANNER</span><h2>Fabric scanner</h2><p>Capture the surface as it is. The classifier compares it with labelled reference images; composition still requires independent confirmation.</p></div><div className="scan-protocol"><span>INPUT</span><strong>Camera or image</strong><span>MAX 10 MB · JPG / PNG</span></div></div>
      <div className="scanner-layout">
        <div className="scanner-main">
          <CameraScanner onCapture={onSelectImage} capturedUrl={imageUrl} />
          <ImageUploader onSelect={onSelectImage} imageUrl={imageUrl} />
        </div>
        <section className="physical-inputs">
          <div><span className="eyebrow">OPTIONAL / USER-REPORTED</span><h2>Physical fabric characteristics</h2><p>A photograph cannot reveal hand feel. These observations are supplied by you and are kept separate from image-derived measurements.</p></div>
          <div className="physical-input-grid">{physicalFields.map(([key, label, options]) => <label key={key}>{label}<select value={physicalObservations[key]} onChange={(event) => onPhysicalObservationsChange({ ...physicalObservations, [key]: event.target.value })}><option value="">Not reported</option>{options.map((option) => <option key={option}>{option}</option>)}</select></label>)}</div>
        </section>
        <aside className="scanner-aside">
          <div className="aside-card"><span className="eyebrow">CAPTURE NOTES</span><h3>Before you begin</h3><ul><li>Keep the fabric flat and inside the frame.</li><li>Use even, natural or neutral lighting.</li><li>Fill the frame with the textile surface.</li><li>Avoid deep shadows and glare.</li></ul></div>
          <div className="model-state"><div className="model-state-top"><span className={`status-dot ${modelStatus?.ready ? 'status-ready' : ''}`} /><span>MODEL STATUS</span></div><strong>{modelStatus?.ready ? 'Classifier ready' : 'Training data required'}</strong><p>{modelStatus?.ready ? `Trained categories: ${(modelStatus.classes || []).join(', ')}. Results are limited to these classes.` : modelStatus?.message || 'Place labelled images in the banana, hemp, and jute folders, then train the model.'}</p><Link to="/dashboard">Model details <ArrowRight size={14} /></Link></div>
        </aside>
      </div>
      {error && <div className="error-message analysis-error" role="alert">{error}</div>}
      {analysing && <div className="analysis-progress" role="status"><LoaderCircle className="spin" size={19} /><div><strong>Analysing your fabric...</strong><span>Validating and processing the image</span><div className="progress-track"><i /></div></div></div>}
      <div className="analyse-bar"><div><ScanLine size={17} /><span>{imageFile ? imageFile.name : 'No image selected'}</span></div><button className="button button-primary" onClick={analyse} disabled={!imageFile || analysing}>{analysing ? 'ANALYSING…' : 'ANALYSE FABRIC'}<ArrowRight size={16} /></button></div>
      {result && <section className="scanner-result" aria-live="polite">
        <div>
          <span className="eyebrow">FIBRE IDENTIFICATION RESULT</span>
          {result.status === 'ready' ? <>
            <h2>{result.predicted_class} fibre predicted</h2>
            {Number.isFinite(result.confidence) && <p>Model confidence: <strong>{(result.confidence * 100).toFixed(1)}%</strong></p>}
            <p className="scanner-result-note">This is a model prediction, not verification of the fabric’s actual composition.</p>
          </> : result.status === 'uncertain' ? <>
            <h2>Unable to identify with confidence</h2>
            <p>Try a clearer image or verify the fibre composition separately.</p>
          </> : <>
            <h2>Fibre type is not available yet</h2>
            <p>No trained model is installed, so no fibre classification or prediction scores are available yet.</p>
          </>}
        </div>
        <Link className="button button-quiet" to="/results">View detailed analysis <ArrowRight size={15} /></Link>
      </section>}
    </div>
  );
}
