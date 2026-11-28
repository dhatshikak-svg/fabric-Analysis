import { NavLink } from 'react-router-dom';
import { Aperture, BookOpen, ChartNoAxesCombined, Database, Layers3, Menu, X } from 'lucide-react';
import { useState } from 'react';

const links = [
  { to: '/scanner', label: 'Scanner', icon: Aperture },
  { to: '/library', label: 'Field guide', icon: BookOpen },
  { to: '/comparison', label: 'Compare', icon: Layers3 },
  { to: '/samples', label: 'Samples', icon: Database },
  { to: '/dataset', label: 'Dataset', icon: Database },
  { to: '/dashboard', label: 'Model', icon: ChartNoAxesCombined },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  return (
    <header className="topbar">
      <NavLink to="/" className="brand" onClick={() => setOpen(false)}>
        <span className="brand-mark"><Layers3 size={18} /></span>
        <span>FIELDWORK<small>TEXTILE RESEARCH LAB</small></span>
      </NavLink>
      <button className="icon-button menu-toggle" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
        {open ? <X size={20} /> : <Menu size={20} />}
      </button>
      <nav className={open ? 'nav-links nav-open' : 'nav-links'}>
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} onClick={() => setOpen(false)} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
            <Icon size={15} strokeWidth={1.8} /><span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
