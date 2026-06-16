import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { columns, initialInstitutions } from './data/institutions.js';
import './styles.css';

const STORAGE_KEY = 'institution-connectivity-data-v1';
const PAGES = [
  ['dashboard', 'Dashboard'],
  ['institutions', 'Institutions'],
  ['manage', 'Add / Edit'],
  ['connectivity', 'Connectivity'],
  ['geography', 'Geography'],
  ['map', 'Map View'],
  ['quality', 'Data Quality'],
];

function cleanNumber(value) {
  if (!value) return null;
  const m = String(value).replace(/,/g, ' ').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function getUsableCoords(row) {
  let a = cleanNumber(row.Latitude);
  let b = cleanNumber(row.Longitude);
  if (a == null || b == null) return null;
  // Kenya-like coordinates: lat around -5 to 6, lon around 33 to 42. Swap where needed.
  if (Math.abs(a) > 10 && Math.abs(b) <= 10) [a, b] = [b, a];
  if (a < -5 || a > 6 || b < 33 || b > 42) return null;
  return { lat: a, lon: b };
}

function statusText(row) {
  return [row['Connectivity Status'], row.Connected, row.Scheduled, row['Not Connected'], row['Any other comments']]
    .filter(Boolean)
    .join(' | ') || 'Blank / Not specified';
}

function statusGroup(row) {
  const text = statusText(row).toLowerCase();
  if (text.includes('giga')) return 'Connected / GIGA';
  if (text.includes('earttdfp')) return 'Connected / EARTTDFP';
  if (text.includes('scheduled')) return 'Scheduled';
  if (text.includes('planned')) return 'Planned';
  if (text.includes('leo')) return 'Proposed LEO Rural';
  if (text.includes('isp')) return 'Proposed ISP Urban/Peri-Urban';
  if (text.includes('not connected')) return 'Not Connected';
  return 'Blank / Not specified';
}

function countBy(rows, fieldOrFn) {
  return rows.reduce((acc, r) => {
    const key = typeof fieldOrFn === 'function' ? fieldOrFn(r) : (r[fieldOrFn] || 'Blank');
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function topEntries(obj, limit = 10) {
  return Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, limit);
}

function downloadFile(filename, content, type = 'text/plain') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function toCsv(rows) {
  const esc = (v) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  return [columns.map(esc).join(','), ...rows.map(r => columns.map(c => esc(r[c])).join(','))].join('\n');
}

function useInstitutionData() {
  const [rows, setRows] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : initialInstitutions;
    } catch {
      return initialInstitutions;
    }
  });
  const saveRows = (next) => {
    setRows(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };
  return [rows, saveRows];
}

function Layout({ page, setPage, children, rows }) {
  return <div className="app">
    <aside className="sidebar">
      <div className="brand">
        <div className="logo">NR</div>
        <div>
          <strong>Institution Data Manager</strong>
          <span>North Rift JSS Connectivity</span>
        </div>
      </div>
      <nav>
        {PAGES.map(([id, label]) => <button key={id} onClick={() => setPage(id)} className={page === id ? 'active' : ''}>{label}</button>)}
      </nav>
      <div className="sideCard">
        <span>Total records</span>
        <strong>{rows.length.toLocaleString()}</strong>
      </div>
    </aside>
    <main>
      <header className="topbar">
        <div>
          <p className="eyebrow">Excel-powered institution management site</p>
          <h1>{PAGES.find(p => p[0] === page)?.[1]}</h1>
        </div>
        <button className="primary" onClick={() => downloadFile('institution-data-export.csv', toCsv(rows), 'text/csv')}>Export CSV</button>
      </header>
      {children}
    </main>
  </div>
}

function StatCard({ label, value, note }) {
  return <div className="stat"><span>{label}</span><strong>{value}</strong><small>{note}</small></div>
}

function MiniBars({ data }) {
  const max = Math.max(1, ...data.map(([, v]) => v));
  return <div className="bars">{data.map(([k, v]) => <div className="barRow" key={k}><span>{k}</span><div><i style={{ width: `${(v / max) * 100}%` }} /></div><b>{v}</b></div>)}</div>
}

function Dashboard({ rows }) {
  const withCoords = rows.filter(getUsableCoords).length;
  const county = countBy(rows, 'County_Name');
  const status = countBy(rows, statusGroup);
  const types = countBy(rows, 'Institution_Type');
  return <section className="grid gap">
    <div className="stats">
      <StatCard label="Institutions" value={rows.length.toLocaleString()} note="Loaded from Excel" />
      <StatCard label="Counties" value={Object.keys(county).length} note="Available in file" />
      <StatCard label="Mapped records" value={withCoords.toLocaleString()} note="Valid latitude and longitude" />
      <StatCard label="Institution types" value={Object.keys(types).length} note="Public/private/category" />
    </div>
    <div className="panel wide"><h2>Connectivity summary</h2><MiniBars data={topEntries(status, 8)} /></div>
    <div className="panel"><h2>Top counties</h2><MiniBars data={topEntries(county, 8)} /></div>
    <div className="panel"><h2>Institution types</h2><MiniBars data={topEntries(types, 8)} /></div>
  </section>
}

function FilterBox({ query, setQuery, county, setCounty, counties }) {
  return <div className="filters">
    <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search institution, NEMIS, county, sub-county, zone..." />
    <select value={county} onChange={e => setCounty(e.target.value)}>
      <option value="">All counties</option>
      {counties.map(c => <option key={c}>{c}</option>)}
    </select>
  </div>
}

function Institutions({ rows }) {
  const [query, setQuery] = useState('');
  const [county, setCounty] = useState('');
  const counties = useMemo(() => [...new Set(rows.map(r => r.County_Name).filter(Boolean))].sort(), [rows]);
  const filtered = useMemo(() => rows.filter(r => {
    const q = query.toLowerCase();
    const matchQ = !q || columns.some(c => String(r[c] || '').toLowerCase().includes(q));
    const matchCounty = !county || r.County_Name === county;
    return matchQ && matchCounty;
  }), [rows, query, county]);
  return <section className="panel"><FilterBox query={query} setQuery={setQuery} county={county} setCounty={setCounty} counties={counties}/><p className="muted">Showing {filtered.length.toLocaleString()} of {rows.length.toLocaleString()} institutions.</p><DataTable rows={filtered.slice(0, 350)} /><p className="muted">Table preview shows the first 350 matching records for browser performance. Export keeps all filtered records from the main app export.</p></section>
}

function DataTable({ rows }) {
  return <div className="tableWrap"><table><thead><tr>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((r, idx) => <tr key={`${r['S/No.']}-${idx}`}>{columns.map(c => <td key={c}>{r[c]}</td>)}</tr>)}</tbody></table></div>
}

function Manage({ rows, saveRows }) {
  const blank = Object.fromEntries(columns.map(c => [c, '']));
  const [form, setForm] = useState(blank);
  const [search, setSearch] = useState('');
  const [editingIndex, setEditingIndex] = useState(null);
  const matches = rows.filter(r => !search || [r.Institution_Name, r.Institution_NEMIS_Code, r.County_Name].join(' ').toLowerCase().includes(search.toLowerCase())).slice(0, 15);
  function submit(e) {
    e.preventDefault();
    const clean = Object.fromEntries(columns.map(c => [c, form[c] ?? '']));
    if (editingIndex === null) saveRows([...rows, clean]);
    else saveRows(rows.map((r, i) => i === editingIndex ? clean : r));
    setForm(blank); setEditingIndex(null);
  }
  function edit(row) { const idx = rows.indexOf(row); setEditingIndex(idx); setForm({ ...blank, ...row }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  function remove(row) { if (confirm('Delete this institution record?')) saveRows(rows.filter(r => r !== row)); }
  return <section className="grid two gap">
    <div className="panel"><h2>{editingIndex === null ? 'Add institution' : 'Edit institution'}</h2><form onSubmit={submit} className="formGrid">{columns.map(c => <label key={c}>{c}<input value={form[c] || ''} onChange={e => setForm({ ...form, [c]: e.target.value })} /></label>)}<button className="primary">{editingIndex === null ? 'Add record' : 'Save changes'}</button><button type="button" onClick={() => { setForm(blank); setEditingIndex(null); }}>Clear</button></form></div>
    <div className="panel"><h2>Find records to edit</h2><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, NEMIS or county" />{matches.map((r, i) => <div className="result" key={i}><div><strong>{r.Institution_Name || 'Unnamed'}</strong><span>{r.Institution_NEMIS_Code} • {r.County_Name} • {r.Sub_County_Name}</span></div><button onClick={() => edit(r)}>Edit</button><button onClick={() => remove(r)} className="danger">Delete</button></div>)}</div>
  </section>
}

function Connectivity({ rows }) {
  const status = countBy(rows, statusGroup);
  const byCounty = Object.entries(rows.reduce((acc, r) => {
    const county = r.County_Name || 'Blank';
    acc[county] ||= {};
    const s = statusGroup(r);
    acc[county][s] = (acc[county][s] || 0) + 1;
    return acc;
  }, {})).sort((a,b)=> Object.values(b[1]).reduce((x,y)=>x+y,0)-Object.values(a[1]).reduce((x,y)=>x+y,0));
  return <section className="grid gap"><div className="panel wide"><h2>Status distribution</h2><MiniBars data={topEntries(status, 12)} /></div><div className="panel wide"><h2>Connectivity by county</h2><div className="tableWrap"><table><thead><tr><th>County</th><th>Total</th><th>Top status</th><th>Details</th></tr></thead><tbody>{byCounty.map(([county, obj]) => { const top = topEntries(obj,1)[0]; return <tr key={county}><td>{county}</td><td>{Object.values(obj).reduce((a,b)=>a+b,0)}</td><td>{top?.[0]}</td><td>{Object.entries(obj).map(([k,v])=>`${k}: ${v}`).join(' | ')}</td></tr>})}</tbody></table></div></div></section>
}

function Geography({ rows }) {
  const county = countBy(rows, 'County_Name');
  const subCounty = countBy(rows, 'Sub_County_Name');
  const zone = countBy(rows, 'Zone_Name');
  return <section className="grid gap"><div className="panel"><h2>County coverage</h2><MiniBars data={topEntries(county, 12)} /></div><div className="panel"><h2>Sub-county coverage</h2><MiniBars data={topEntries(subCounty, 12)} /></div><div className="panel wide"><h2>Zone coverage</h2><MiniBars data={topEntries(zone, 18)} /></div></section>
}

function MapView({ rows }) {
  const mapped = rows.map(r => ({ row: r, coord: getUsableCoords(r) })).filter(x => x.coord);
  const lats = mapped.map(x => x.coord.lat), lons = mapped.map(x => x.coord.lon);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const [selected, setSelected] = useState(mapped[0]);
  return <section className="grid two gap"><div className="panel mapPanel"><h2>Institution coordinate map</h2><div className="fakeMap">{mapped.map((m, i) => { const left = ((m.coord.lon - minLon)/(maxLon-minLon || 1))*94 + 3; const top = 97 - (((m.coord.lat - minLat)/(maxLat-minLat || 1))*94 + 3); return <button key={i} className="pin" title={m.row.Institution_Name} style={{ left:`${left}%`, top:`${top}%` }} onClick={() => setSelected(m)} /> })}</div><p className="muted">This uses the Excel latitude/longitude values and auto-fixes obvious swapped coordinate pairs for display only.</p></div><div className="panel"><h2>Selected institution</h2>{selected && columns.map(c => <div className="detail" key={c}><span>{c}</span><strong>{selected.row[c] || '—'}</strong></div>)}</div></section>
}

function Quality({ rows, saveRows }) {
  const missingCoords = rows.filter(r => !getUsableCoords(r));
  const blankStatus = rows.filter(r => statusGroup(r) === 'Blank / Not specified');
  const codes = countBy(rows, 'Institution_NEMIS_Code');
  const duplicates = Object.entries(codes).filter(([k,v]) => k && v > 1);
  function resetData() { if (confirm('Reset local edits and reload the original Excel data?')) { localStorage.removeItem(STORAGE_KEY); saveRows(initialInstitutions); } }
  return <section className="grid gap"><div className="stats"><StatCard label="Missing/invalid coordinates" value={missingCoords.length} note="Needs GIS review" /><StatCard label="Blank status" value={blankStatus.length} note="Needs follow-up" /><StatCard label="Duplicate NEMIS codes" value={duplicates.length} note="Potential duplicates" /><StatCard label="Columns" value={columns.length} note="Exact Excel columns" /></div><div className="panel"><h2>Data management</h2><button className="primary" onClick={() => downloadFile('institution-data-export.csv', toCsv(rows), 'text/csv')}>Export current data</button><button onClick={resetData}>Reset to uploaded Excel data</button></div><div className="panel wide"><h2>Duplicate NEMIS code check</h2><MiniBars data={duplicates.slice(0, 20)} /></div></section>
}

function App() {
  const [page, setPage] = useState('dashboard');
  const [rows, saveRows] = useInstitutionData();
  const props = { rows, saveRows };
  return <Layout page={page} setPage={setPage} rows={rows}>
    {page === 'dashboard' && <Dashboard {...props} />}
    {page === 'institutions' && <Institutions {...props} />}
    {page === 'manage' && <Manage {...props} />}
    {page === 'connectivity' && <Connectivity {...props} />}
    {page === 'geography' && <Geography {...props} />}
    {page === 'map' && <MapView {...props} />}
    {page === 'quality' && <Quality {...props} />}
  </Layout>
}

createRoot(document.getElementById('root')).render(<App />);
