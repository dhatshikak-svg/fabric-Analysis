import { useRef, useState } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';

export default function ImageUploader({ onSelect, imageUrl }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  function accept(file) {
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setError('Choose a JPG, JPEG or PNG image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image must be 10 MB or smaller.');
      return;
    }
    onSelect(file);
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <section className="upload-section">
      <div className="upload-title"><span className="eyebrow">02 / IMAGE INPUT</span><h2>Upload fabric image</h2></div>
      {imageUrl ? <div className="upload-preview-row">
        <img src={imageUrl} alt="Selected fabric sample" />
        <div className="upload-preview-info"><strong>Image ready for analysis</strong><span>Camera and uploaded images use the same analysis pipeline.</span></div>
        <button className="icon-button remove-button" aria-label="Remove image" onClick={() => onSelect(null)}><X size={17} /></button>
      </div> : <button
        type="button"
        className={`drop-zone ${dragging ? 'is-dragging' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); accept(event.dataTransfer.files[0]); }}
      >
        <span className="upload-icon"><ImagePlus size={21} /></span>
        <strong>Drop an image here or browse</strong>
        <span>JPG or PNG · up to 10 MB</span>
        <input ref={inputRef} type="file" accept="image/jpeg,image/png" hidden onChange={(event) => accept(event.target.files[0])} />
      </button>}
      {error && <p className="form-error">{error}</p>}
      {!imageUrl && <p className="upload-footnote"><Upload size={13} /> Camera access is optional. Images stay on this device until you submit them.</p>}
    </section>
  );
}
