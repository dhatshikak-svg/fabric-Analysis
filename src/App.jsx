import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { ArrowUpRight, Layers3 } from 'lucide-react';
import Navbar from './components/Navbar.jsx';
import Home from './pages/Home.jsx';
import Scanner from './pages/Scanner.jsx';
import Results from './pages/Results.jsx';
import Library from './pages/Library.jsx';
import Comparison from './pages/Comparison.jsx';
import Samples from './pages/Samples.jsx';
import Dataset from './pages/Dataset.jsx';
import About from './pages/About.jsx';
import { api } from './services/api.js';

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));

export default function App() {
  const [imageFile, setImageFile] = useState(null);
  const [imageUrl, setImageUrl] = useState('');
  const [result, setResult] = useState(null);
  const [savedSample, setSavedSample] = useState(null);
  const [physicalObservations, setPhysicalObservations] = useState({
    hand_feel: '', weight: '', flexibility: '', surface_texture: '',
  });

  useEffect(() => {
    if (!imageFile) { setImageUrl(''); return undefined; }
    const url = URL.createObjectURL(imageFile);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  async function analyse(file) {
    const response = await api.analyse(file, physicalObservations);
    setResult(response);
    setSavedSample(null);
    return response;
  }

  function selectImage(file) {
    setImageFile(file);
    setResult(null);
    setSavedSample(null);
  }

  async function saveSample() {
    const category = result?.status === 'ready' ? result.predicted_class : 'Unknown';
    const sample = await api.createSample({
      sample_id: result?.sample_id || `FW-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${Date.now().toString().slice(-4)}`,
      fabric_category: category,
      declared_composition: '',
      verification_evidence: '',
      analysis_id: result?.analysis_id,
      predicted_class: result?.predicted_class,
      confidence: result?.confidence,
      probabilities: result?.probabilities,
    }, imageFile);
    setSavedSample(sample);
    return sample;
  }

  function startNewScan() {
    setImageFile(null);
    setResult(null);
    setSavedSample(null);
    setPhysicalObservations({ hand_feel: '', weight: '', flexibility: '', surface_texture: '' });
  }

  return <div className="site-shell">
    <Navbar />
    <main><Routes>
      <Route path="/" element={<Home />} />
      <Route path="/scanner" element={<Scanner imageFile={imageFile} imageUrl={imageUrl} result={result} physicalObservations={physicalObservations} onPhysicalObservationsChange={setPhysicalObservations} onSelectImage={selectImage} onAnalyse={analyse} />} />
      <Route path="/results" element={<Results result={result} imageUrl={imageUrl} onSaveSample={saveSample} savedId={savedSample?.id} onDownloadReport={api.downloadReport} onDownloadAnalysisReport={api.downloadAnalysisReport} onNewScan={startNewScan} />} />
      <Route path="/library" element={<Library />} />
      <Route path="/library/:fibre" element={<Library />} />
      <Route path="/comparison" element={<Comparison />} />
      <Route path="/samples" element={<Samples />} />
      <Route path="/dataset" element={<Dataset />} />
      <Route path="/dashboard" element={<Suspense fallback={<div className="page-wrap">Loading model metrics…</div>}><Dashboard /></Suspense>} />
      <Route path="/about" element={<About />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes></main>
    <footer className="site-footer"><Link to="/" className="footer-brand"><Layers3 size={16} />FIELDWORK</Link><span>FABRIC IDENTIFICATION & VALIDATION MODULE</span><div className="footer-actions"><Link className="text-link" to="/about">ABOUT <ArrowUpRight size={14} /></Link><button className="text-link" onClick={startNewScan}>RESET SESSION <ArrowUpRight size={14} /></button></div></footer>
  </div>;
}
