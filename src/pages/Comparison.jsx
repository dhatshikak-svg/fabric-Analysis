import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import ComparisonTable from '../components/ComparisonTable.jsx';

export default function Comparison() {
  return <div className="page-wrap comparison-page"><div className="page-intro"><div><span className="eyebrow">REFERENCE / 03 MATERIALS</span><h1>Fibre comparison</h1><p>Typical visual and tactile tendencies across banana, hemp and jute fabrics.</p></div><Link className="button button-primary" to="/scanner">Scan a sample <ArrowRight size={16} /></Link></div><ComparisonTable /><div className="limitation-note"><strong>Use as reference, not as evidence</strong><p>These descriptions are general tendencies. They are not definitive rules for identifying a fibre and should not be used to claim verified material composition.</p></div></div>;
}
