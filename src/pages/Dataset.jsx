import { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Pencil, ShieldAlert, Trash2 } from 'lucide-react';
import { api, API_ORIGIN } from '../services/api.js';

export default function Dataset() {
  const fileRef = useRef(null);
  const [images, setImages] = useState([]);
  const [file, setFile] = useState(null);
  const [editing, setEditing] = useState(null);
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState('cotton');
  const [sampleId, setSampleId] = useState('');
  const [composition, setComposition] = useState('');
  const [source, setSource] = useState('');
  const [verified, setVerified] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [registeredImages, availableCategories] = await Promise.all([api.getDatasetImages(), api.getFabricCategories()]);
      setImages(registeredImages);
      setCategories(availableCategories);
    } catch (failure) { setError(failure.message); }
  }
  useEffect(() => { load(); }, []);

  async function submit(event) {
    event.preventDefault();
    if (!editing && !file) { setError('Select a JPG or PNG image.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      if (editing) {
        await api.updateDatasetImage(editing, { category, sample_id: sampleId, declared_composition: composition, verification_source: source, verified });
      } else {
    const body = new FormData();
    body.append('file', file); body.append('category', category); body.append('sample_id', sampleId);
    body.append('declared_composition', composition); body.append('verification_source', source); body.append('verified', String(verified));
        await api.addDatasetImage(body);
      }
      setFile(null); setEditing(null); setCategory(categories[0]?.id || 'cotton'); setSampleId(''); setComposition(''); setSource(''); setVerified(false); event.target.reset(); await load();
      setMessage(editing ? 'Dataset label updated.' : verified ? 'Image added as a verified candidate training label.' : 'Image recorded as unverified. It will be excluded from model training.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function editImage(image) {
    setEditing(image.id); setFile(null); setCategory(image.category_id || image.category); setSampleId(image.sample_id);
    setComposition(image.declared_composition || ''); setSource(image.verification_source || ''); setVerified(image.verified);
    setMessage(''); setError('');
  }

  function resetForm() {
    setEditing(null); setFile(null); setCategory(categories[0]?.id || 'cotton'); setSampleId(''); setComposition(''); setSource(''); setVerified(false);
  }

  async function remove(id) {
    if (!window.confirm('Remove this dataset image?')) return;
    try { await api.deleteDatasetImage(id); await load(); } catch (failure) { setError(failure.message); }
  }

  return <div className="page-wrap dataset-page"><div className="page-intro"><div><span className="eyebrow">DATASET / LABEL MANAGEMENT</span><h1>Dataset register</h1><p>Images are training candidates only when labels have verification evidence and are grouped by physical swatch.</p></div><div className="dataset-count"><strong>{images.length}</strong><span>IMAGES REGISTERED</span></div></div>
    <div className="dataset-notice"><ShieldAlert size={18} /><p><strong>Prevent data leakage.</strong> Keep every image of the same physical swatch in one split. Only evidence-backed labels are eligible for training; unknown and unverified samples remain excluded.</p></div>
    <div className="dataset-layout"><form className="dataset-form" onSubmit={submit}><span className="eyebrow">{editing ? 'EDIT DATASET LABEL' : 'ADD LABELLED IMAGE'}</span><h2>{editing ? 'Update label' : 'Register an image'}</h2>{!editing && <button type="button" className="dataset-file" onClick={() => fileRef.current?.click()}><ImagePlus size={19} /><span>{file?.name || 'Choose a JPG or PNG image'}</span><input ref={fileRef} hidden type="file" accept="image/jpeg,image/png" onChange={(event) => setFile(event.target.files[0] || null)} /></button>}<label>Fabric category<select value={category} onChange={(event) => setCategory(event.target.value)} required>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Sample ID<input required value={sampleId} onChange={(event) => setSampleId(event.target.value)} /></label><label>Declared composition<input value={composition} onChange={(event) => setComposition(event.target.value)} placeholder="e.g. 100% hemp, supplier declaration" /></label><label>Verification source<input value={source} onChange={(event) => setSource(event.target.value)} placeholder="Lab report or traceable supplier document" /></label><label className="checkbox-row"><input type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} /><span><strong>Evidence reviewed</strong><small>Check only when the source above supports this label.</small></span></label>{error && <p className="form-error">{error}</p>}{message && <p className="form-success">{message}</p>}<button className="button button-primary" disabled={busy || !categories.length}>{busy ? 'SAVING…' : editing ? 'SAVE LABEL' : 'ADD TO DATASET'}</button>{editing && <button type="button" className="button button-quiet" onClick={resetForm}>CANCEL EDIT</button>}</form>
      <section className="dataset-list"><div className="list-heading"><div><span className="eyebrow">REGISTERED IMAGES</span><h2>Label inventory</h2></div><span>{images.length} total</span></div>{images.length ? <div className="dataset-rows">{images.map((image) => <article className="dataset-row" key={image.id}><div className="dataset-thumb"><img src={`${API_ORIGIN}${image.image_url}`} alt="Dataset fabric sample" /></div><div className="dataset-row-info"><strong>{image.filename}</strong><span>{image.category} · Sample {image.sample_id || 'not linked'}</span><small>{image.declared_composition || 'No declared composition'}</small></div><span className={image.verified ? 'verified-tag' : 'unverified-tag'}>{image.verified ? <><Check size={12} /> Verified</> : 'Unverified'}</span><button className="icon-button" onClick={() => editImage(image)} aria-label="Edit label"><Pencil size={15} /></button><button className="icon-button" onClick={() => remove(image.id)} aria-label="Remove image"><Trash2 size={15} /></button></article>)}</div> : <div className="table-empty">No labelled images have been registered.</div>}<p className="footnote">CSV metadata is maintained by the backend. Model training uses only verified labels and splits by sample ID.</p></section></div>
  </div>;
}
