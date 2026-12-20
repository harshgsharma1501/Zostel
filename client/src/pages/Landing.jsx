import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HiOfficeBuilding,
  HiSparkles,
  HiWifi,
  HiShieldCheck,
  HiKey,
  HiCurrencyRupee,
  HiCog,
  HiBell,
  HiArrowRight,
  HiLogin,
} from 'react-icons/hi';
import api from '../utils/api';
import { CAMPUS_BUILDINGS, CAMPUS_FALLBACK_ANNOUNCEMENTS, CAMPUS_HISTORY, GALLERY_SLOTS } from '../data/campusBuildings';
import BuildingDetailPanel from '../components/campus/BuildingDetailPanel';
import CampusGallery from '../components/campus/CampusGallery';
import BrandLogo from '../components/BrandLogo';

const HostelCampus3D = lazy(() => import('../components/campus/HostelCampus3D'));

const FACILITIES = [
  { icon: HiSparkles, title: 'Smart Roommate Matching', desc: 'Compatibility scoring across sleep schedule, study style, goals, and strict dealbreakers with DPDP Act 2023 consent.' },
  { icon: HiWifi, title: 'Campus Wi-Fi & Study Halls', desc: 'High-speed institutional connectivity across residential blocks with dedicated quiet reading spaces.' },
  { icon: HiKey, title: 'Digital Room & Bed Allocation', desc: 'Live floor-by-floor room status, transparent occupancy tracking, and warden-verified bed assignments.' },
  { icon: HiCurrencyRupee, title: 'Fee Ledger & Printable Receipts', desc: 'Clear semester fee breakdown, payment history, transaction references, and instant receipt printing.' },
  { icon: HiCog, title: 'Maintenance & Complaints', desc: 'Category-wise maintenance requests and open complaint tracking with real-time resolution notes.' },
  { icon: HiShieldCheck, title: 'Institutional @vjti.ac.in Security', desc: 'OTP-verified VJTI student registration, role-based access control, and 24/7 campus hostel supervision.' },
];

export default function Landing() {
  const [campusData, setCampusData] = useState(null);
  const [selectedCode, setSelectedCode] = useState(null);
  const [show3D, setShow3D] = useState(false);

  useEffect(() => {
    api.get('/public/campus')
      .then(r => setCampusData(r.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const els = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('revealed'));
      return;
    }
    const obs = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    els.forEach(el => obs.observe(el));
    return () => obs.disconnect();
  }, [campusData]);

  const hostelStatsByName = useMemo(() => {
    const map = new Map();
    for (const h of campusData?.hostels || []) {
      map.set(h.name, h);
    }
    return map;
  }, [campusData]);

  const handleSelectBuilding = useCallback((code) => {
    setSelectedCode(code);
  }, []);

  const handleOpen3D = useCallback((code = null) => {
    if (code) setSelectedCode(code);
    setShow3D(true);
  }, []);

  const scrollToSection = useCallback((e, id) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.querySelectorAll('.reveal').forEach(node => node.classList.add('revealed'));
    }
  }, []);

  const selectedBuilding = CAMPUS_BUILDINGS.find(b => b.code === selectedCode) || null;
  const selectedDbStats = selectedBuilding?.dbName ? hostelStatsByName.get(selectedBuilding.dbName) : null;

  const fallbackRooms = CAMPUS_BUILDINGS.reduce((s, b) => s + (b.demoRooms || 0), 0);
  const fallbackCapacity = CAMPUS_BUILDINGS.reduce((s, b) => s + (b.demoCapacity || 0), 0);
  const fallbackOccupied = CAMPUS_BUILDINGS.reduce((s, b) => s + (b.demoOccupied || 0), 0);

  const totalDbRooms = (campusData?.hostels || []).reduce((s, h) => s + (h.room_count || 0), 0);
  const totalDbCapacity = (campusData?.hostels || []).reduce((s, h) => s + (h.total_capacity || 0), 0);
  const totalDbOccupied = (campusData?.hostels || []).reduce((s, h) => s + (h.active_occupants || 0), 0);

  const displayHostelCount = campusData?.hostels?.length || CAMPUS_BUILDINGS.length;
  const displayRooms = totalDbRooms || fallbackRooms;
  const displayCapacity = totalDbCapacity || fallbackCapacity;
  const displayOccupied = totalDbOccupied || fallbackOccupied;
  const displayAnnouncements = (campusData?.announcements || []).length > 0
    ? campusData.announcements
    : CAMPUS_FALLBACK_ANNOUNCEMENTS;

  return (
    <div className="landing-shell">
      {/* Sticky Cinematic Navbar */}
      <nav className="landing-nav">
        <div className="landing-container landing-nav-inner">
          <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 12, color: '#FAF8F3' }}>
            <BrandLogo size={38} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 16, lineHeight: 1.1 }}>VJTI FAM</div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>Facilities &amp; Accommodation Management</div>
            </div>
          </Link>
          <div className="landing-links">
            <a href="#campus-3d" onClick={e => scrollToSection(e, 'campus-3d')}>3D Campus</a>
            <a href="#buildings" onClick={e => scrollToSection(e, 'buildings')}>Hostels</a>
            <a href="#history" onClick={e => scrollToSection(e, 'history')}>History</a>
            <a href="#facilities" onClick={e => scrollToSection(e, 'facilities')}>Facilities</a>
            <a href="#gallery" onClick={e => scrollToSection(e, 'gallery')}>Gallery</a>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Link to="/login" className="btn btn-primary btn-sm">
              <HiLogin /> Student / Admin Login
            </Link>
            <Link to="/register" className="btn btn-outline btn-sm" style={{ color: '#F4F5F0', borderColor: 'rgba(244,245,240,0.25)' }}>
              Sign Up
            </Link>
          </div>
        </div>
      </nav>

      {/* Full-Screen Interactive 3D Campus Hero */}
      <section id="campus-3d" className="campus-hero-section">
        <div className="landing-container">
          <div className="campus-hero-top fade-in">
            <div>
              <div className="landing-pill">
                <HiOfficeBuilding /> {campusData?.institution || 'Veermata Jijabai Technological Institute (VJTI)'}
              </div>
              <h1 className="landing-title" style={{ marginBottom: 10 }}>
                Managing Spaces. <span>Building Community.</span>
              </h1>
              <p className="landing-lead" style={{ marginBottom: 16, maxWidth: 680 }}>
                <strong>VJTI FAM (Facilities &amp; Accommodation Management)</strong> — Explore an interactive 3D miniature of the VJTI residential campus. Click any hostel block (<strong>A, B, C, D, E, or PG</strong>) to inspect capacities, maintenance logs, timelines, and campus life.
              </p>
            </div>

            {/* Quick Navigation Pills to All 6 Hostels */}
            <div className="campus-quick-nav" aria-label="Quick navigation to hostels">
              <span style={{ fontSize: 12, color: '#94a3b8', marginRight: 4 }}>Jump to Building:</span>
              {CAMPUS_BUILDINGS.map(b => (
                <button
                  key={b.code}
                  type="button"
                  className={`btn btn-sm ${selectedCode === b.code ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => handleSelectBuilding(selectedCode === b.code ? null : b.code)}
                >
                  {b.code === 'PG' ? 'PG Hostel' : `Block ${b.code}`}
                </button>
              ))}
            </div>
          </div>

          <div className="campus-stage-grid">
            <div className="campus-stage-box">
              {show3D ? (
                <Suspense
                  fallback={
                    <div className="loading" style={{ minHeight: 520 }}>
                      <div className="spinner"></div>
                    </div>
                  }
                >
                  <HostelCampus3D
                    buildings={CAMPUS_BUILDINGS}
                    selectedCode={selectedCode}
                    onSelectBuilding={handleSelectBuilding}
                    hostelStatsByName={hostelStatsByName}
                  />
                </Suspense>
              ) : (
                <div className="campus-fallback">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16, color: '#f4f5f0' }}>Interactive Campus Map — 6 Hostel Wings</div>
                      <div style={{ fontSize: 12.5, color: '#94a3b8' }}>Select any block below to inspect capacities &amp; history, or launch the full 3D WebGL model.</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleOpen3D(selectedCode)}
                    >
                      <HiSparkles /> Launch Interactive 3D View
                    </button>
                  </div>
                  <div className="grid-3">
                    {CAMPUS_BUILDINGS.map(b => {
                      const db = b.dbName ? hostelStatsByName.get(b.dbName) : null;
                      return (
                        <button
                          key={b.code}
                          type="button"
                          className={`campus-fallback-card ${selectedCode === b.code ? 'active' : ''}`}
                          onClick={() => handleSelectBuilding(b.code)}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <strong style={{ fontSize: 16, color: '#f4f5f0' }}>{b.title}</strong>
                            <span className="badge badge-purple">Block {b.code}</span>
                          </div>
                          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{b.subtitle}</div>
                          <div style={{ fontSize: 12, color: '#c5f467', marginTop: 10 }}>
                            {db ? `${db.room_count} rooms • ${db.total_capacity} capacity` : `${b.demoRooms} rooms • ${b.demoCapacity} capacity`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {selectedBuilding && (
              <BuildingDetailPanel
                building={selectedBuilding}
                dbStats={selectedDbStats}
                gallerySlots={GALLERY_SLOTS}
                onClose={() => setSelectedCode(null)}
              />
            )}
          </div>
        </div>
      </section>

      {/* Verified Database Statistics Strip */}
      <section className="landing-section" style={{ paddingTop: 32, paddingBottom: 40 }}>
        <div className="landing-container">
          <div className="kpi-grid reveal" style={{ marginBottom: 0 }}>
            <div className="kpi-card">
              <div className="kpi-icon purple"><HiOfficeBuilding /></div>
              <div>
                <div className="kpi-value">{displayHostelCount}</div>
                <div className="kpi-label">Hostel Wings (A–E, PG)</div>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-icon blue"><HiKey /></div>
              <div>
                <div className="kpi-value">{displayRooms}</div>
                <div className="kpi-label">{totalDbRooms ? 'Verified MIS Rooms' : 'Total Campus Rooms'}</div>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-icon green"><HiSparkles /></div>
              <div>
                <div className="kpi-value">{displayCapacity}</div>
                <div className="kpi-label">Total Bed Capacity</div>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-icon yellow"><HiShieldCheck /></div>
              <div>
                <div className="kpi-value">{displayOccupied}</div>
                <div className="kpi-label">Active Allocated Beds</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Directory of All 6 Hostels & Campus History */}
      <section id="buildings" className="landing-section" style={{ paddingTop: 24 }}>
        <div className="landing-container">
          <div className="reveal" style={{ marginBottom: 28 }}>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.2, color: '#C5F467', marginBottom: 6 }}>
              Six Residential Wings
            </div>
            <h2 style={{ fontSize: 'clamp(24px, 3vw, 34px)', fontWeight: 800 }}>VJTI Hostel Blocks (A–E & PG)</h2>
          </div>

          <div className="grid-3">
            {CAMPUS_BUILDINGS.map(b => {
              const db = b.dbName ? hostelStatsByName.get(b.dbName) : null;
              return (
                <div key={b.code} className="landing-feature-card reveal" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <span className="badge badge-purple">Block {b.code}</span>
                      <span style={{ fontSize: 12, color: '#c5f467', fontWeight: 600 }}>{b.designation}</span>
                    </div>
                    <h3 style={{ fontSize: 18, fontWeight: 700, color: '#F4F5F0', marginBottom: 6 }}>{b.title}</h3>
                    <p style={{ fontSize: 13, color: '#94a3b8', marginBottom: 10 }}>{b.historySummary}</p>
                    <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.6 }}>
                      <div><strong>Capacity:</strong> {b.historicalCapacity}</div>
                      {db ? (
                        <div><strong>MIS Active / Rooms:</strong> {db.active_occupants} / {db.room_count} rooms</div>
                      ) : (
                        <div><strong>Estimated Rooms:</strong> {b.demoRooms} rooms · {b.demoOccupied} active</div>
                      )}
                      {b.documentedMaintenance?.length > 0 && (
                        <div><strong>Maintenance Records:</strong> {b.documentedMaintenance.length} documented works</div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      handleOpen3D(b.code);
                      document.getElementById('campus-3d')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    Inspect in 3D <HiArrowRight />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Campus & Hostel History */}
      <section id="history" className="landing-section" style={{ paddingTop: 20 }}>
        <div className="landing-container">
          <div className="reveal" style={{ padding: 32, borderRadius: 20, background: 'rgba(19, 28, 46, 0.72)', border: '1px solid rgba(197, 244, 103, 0.2)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.2, color: '#C5F467', marginBottom: 8 }}>
              Campus & Hostel History (1887–2024)
            </div>
            <h2 style={{ fontSize: 26, fontWeight: 800, marginBottom: 12 }}>VJTI Residential Campus Timeline</h2>
            <p style={{ fontSize: 13.5, color: '#94a3b8', maxWidth: 820, marginBottom: 22 }}>
              Key milestones from VJTI institutional reports, convocation records, and hostel development archives spanning from the 1887 founding to the 2024 Postgraduate Hostel specifications.
            </p>
            <div className="grid-3" style={{ gap: 14 }}>
              {CAMPUS_HISTORY.map(h => (
                <div key={h.year} style={{ padding: 16, borderRadius: 14, background: 'rgba(16,24,32,0.75)', border: '1px solid rgba(244,245,240,0.1)' }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#C5F467', marginBottom: 4 }}>{h.year}</div>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: '#F4F5F0', marginBottom: 4 }}>{h.title}</div>
                  <div style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.5 }}>{h.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Off-white Facilities & Amenities Section */}
      <section id="facilities" className="landing-section landing-section-light">
        <div className="landing-container">
          <div className="reveal" style={{ maxWidth: 640, marginBottom: 32 }}>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.2, color: '#65a30d', marginBottom: 8 }}>
              Facilities & Digital Services
            </div>
            <h2 style={{ fontSize: 'clamp(26px, 3vw, 36px)', fontWeight: 800, letterSpacing: -0.6, marginBottom: 10 }}>
              Built for Residents, Wardens & Hostel Administration.
            </h2>
          </div>

          <div className="grid-3">
            {FACILITIES.map(f => (
              <div className="landing-feature-card reveal" key={f.title}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(197, 244, 103, 0.22)', color: '#3f6212', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, marginBottom: 14 }}>
                  <f.icon />
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 8 }}>{f.title}</h3>
                <p style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.6 }}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Authentic Campus Photo Gallery */}
      <section id="gallery" className="landing-section landing-section-light" style={{ paddingTop: 12 }}>
        <div className="landing-container">
          <div className="reveal" style={{ marginBottom: 28 }}>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.2, color: '#65a30d', marginBottom: 8 }}>
              Dedicated Hostel Gallery
            </div>
            <h2 style={{ fontSize: 'clamp(24px, 3vw, 34px)', fontWeight: 800, marginBottom: 8 }}>Campus & Hostel Photographs</h2>
            <p style={{ fontSize: 14, color: '#475569' }}>
              Explore authentic photographs of VJTI hostel buildings, dining halls, study rooms, and the Matunga campus. Tap any photo to open the full-screen viewer.
            </p>
          </div>
          <CampusGallery items={GALLERY_SLOTS} />
        </div>
      </section>

      {/* Public Campus Announcements (Verified DB Broadcasts) */}
      <section className="landing-section">
        <div className="landing-container">
          <div className="reveal" style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.2, color: '#C5F467', marginBottom: 6 }}>
                Live Hostel Notices
              </div>
              <h2 style={{ fontSize: 26, fontWeight: 800 }}>Public Announcements</h2>
            </div>
            <Link to="/login" className="btn btn-primary">
              <HiLogin /> Student / Admin Login
            </Link>
          </div>

          <div className="grid-2">
            {displayAnnouncements.map(a => (
              <div className="landing-feature-card fade-in" key={a.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong style={{ fontSize: 15, color: '#F4F5F0', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <HiBell style={{ color: '#C5F467' }} /> {a.title}
                  </strong>
                  <span className="badge badge-purple">{a.type}</span>
                </div>
                <p style={{ fontSize: 13.5, color: '#cbd5e1', marginBottom: 8 }}>{a.message}</p>
                <div style={{ fontSize: 11.5, color: '#94a3b8' }}>{a.created_at}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer style={{ borderTop: '1px solid rgba(148,163,184,0.14)', padding: '28px 0', fontSize: 13, color: '#94a3b8' }}>
        <div className="landing-container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>© {new Date().getFullYear()} VJTI FAM — Facilities &amp; Accommodation Management · {campusData?.contact || 'VJTI, Matunga, Mumbai'}</div>
          <div style={{ display: 'flex', gap: 20 }}>
            <Link to="/login" style={{ color: '#cbd5e1' }}>Student / Admin Login</Link>
            <Link to="/register" style={{ color: '#cbd5e1' }}>Student Registration</Link>
            <Link to="/forgot-password" style={{ color: '#cbd5e1' }}>Password Recovery</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
