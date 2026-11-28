import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Aperture, ScanLine } from 'lucide-react';
import naturalFibreWeave from '../assets/natural-fibre-weave.svg';

const fibres = [
  { name: 'Banana', tag: 'PLANTAIN / ABACA', visual: 'fibre-banana', number: '01' },
  { name: 'Hemp', tag: 'BAST FIBRE', visual: 'fibre-hemp', number: '02' },
  { name: 'Jute', tag: 'GOLDEN FIBRE', visual: 'fibre-jute', number: '03' },
];

export default function Home() {
  return (
    <div className="home-page">
      <section className="home-hero">
        <div className="hero-copy">
          <span className="eyebrow">PROJECT / NATURAL FIBRE LAB</span>
          <h1>Fieldwork<br /><em>Natural Fibre Lab.</em></h1>
          <p>AI-assisted identification of natural textile materials. Reading the language of banana, hemp and jute begins with careful observation.</p>
          <div className="hero-actions"><Link className="button button-primary" to="/scanner"><Aperture size={17} />Start scanning</Link><a className="text-link" href="#method">Explore the method <ArrowDownRight size={16} /></a></div>
        </div>
        <div className="hero-visual">
          <img className="hero-image" src={naturalFibreWeave} alt="Illustration of an AI scanner inspecting a natural fibre fabric sample" />
          <span className="hero-image-label">FIBRE / FORM / EVIDENCE</span>
          <div className="hero-index"><span>01—03</span><span>Natural fibres</span><ArrowUpRight size={16} /></div>
        </div>
        <div className="hero-caption"><span>AN OPEN RESEARCH TOOL</span><span>DESIGNED FOR MATERIAL INQUIRY</span></div>
      </section>

      <section className="section-block fibre-section">
        <div className="section-heading"><div><span className="eyebrow">MATERIALS IN SCOPE</span><h2>Three fibres. One closer look.</h2></div><p>Surface cues can guide an identification. They cannot replace physical or laboratory verification.</p></div>
        <div className="fibre-grid">{fibres.map((fibre) => <Link className="fibre-card" key={fibre.name} to={`/library/${fibre.name.toLowerCase()}`}>
          <div className={`fibre-art ${fibre.visual}`}><span className="fibre-number">{fibre.number}</span><span className="fibre-stamp">{fibre.tag}</span></div>
          <div className="fibre-card-caption"><div><span className="eyebrow">NATURAL MATERIAL</span><h3>{fibre.name} fabric</h3></div><ArrowUpRight size={19} /></div>
        </Link>)}</div>
      </section>

        <section className="aim-section">
          <div><span className="eyebrow">PROJECT INTENT</span><h2>A careful first pass,<br /><em>not a material verdict.</em></h2></div>
          <p className="aim-statement"><strong>Aim</strong> Explore whether visible textile surface characteristics can support AI-assisted differentiation of banana, hemp and jute fabrics.</p>
          <div className="aim-objectives"><span className="eyebrow">OBJECTIVES</span><p><b>01</b> Build a consistent camera and image-upload workflow.</p><p><b>02</b> Evaluate a classifier on verified, swatch-separated examples.</p><p><b>03</b> Keep image observations, model predictions and composition evidence distinct.</p></div>
        </section>

      <section className="method-band" id="method">
        <div className="method-number">01 <span>/ 03</span></div>
        <div className="method-content"><span className="eyebrow">IDENTIFICATION METHODOLOGY</span><h2>Observe first.<br />Classify with care.</h2><p>The scanner standardizes image input and sends it to a trained image model when one is available. The project keeps model output separate from visible image measurements and material verification.</p></div>
        <div className="method-steps"><div><ScanLine size={17} /><span>01</span><strong>Capture a clear surface</strong></div><div><Aperture size={17} /><span>02</span><strong>Review actual model output</strong></div><div><ArrowUpRight size={17} /><span>03</span><strong>Verify composition separately</strong></div></div>
      </section>
    </div>
  );
}
