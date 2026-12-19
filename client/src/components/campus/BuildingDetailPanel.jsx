import { useState } from 'react';
import { HiX, HiArrowLeft, HiClock, HiCog, HiPhotograph, HiOfficeBuilding } from 'react-icons/hi';

export default function BuildingDetailPanel({ building, dbStats, gallerySlots, onClose }) {
  const [tab, setTab] = useState('overview');
  if (!building) return null;

  const recentMaint = dbStats?.recent_maintenance || [];
  const docMaint = building.documentedMaintenance || [];
  const timelineEvents = [
    ...(building.milestones || []),
    ...recentMaint.map(m => ({
      date: m.submitted_at?.split(' ')[0] || 'MIS Log',
      title: `MIS Request: ${m.category} (${m.status})`,
      note: m.resolved_at ? `Resolved on ${m.resolved_at.split(' ')[0]}` : `Priority: ${m.priority}`,
      type: 'maintenance',
    })),
  ];

  const matchedPhotos = (gallerySlots || []).filter(
    g => g.title.toLowerCase().includes(building.code === 'PG' ? 'pg' : `block ${building.code.toLowerCase()}`) ||
      g.title.toLowerCase().includes('blocks')
  );
  const buildingPhotos = matchedPhotos.length > 0
    ? matchedPhotos
    : (gallerySlots || []).filter(g => g.id === 'g-1' || g.id === 'g-5' || g.id === 'g-8');

  const specs = building.architecturalSpecs;

  return (
    <div className="building-panel fade-in" role="dialog" aria-label={building.title}>
      <div className="building-panel-header">
        <div>
          <span className="badge badge-purple" style={{ marginBottom: 6 }}>Building {building.code} · {building.designation}</span>
          <h2 style={{ fontSize: 19, fontWeight: 800, color: '#f4f5f0' }}>{building.title}</h2>
          <p style={{ fontSize: 12, color: '#94a3b8' }}>{building.subtitle}</p>
        </div>
        <button type="button" className="modal-close" onClick={onClose} title="Return to full campus">
          <HiX />
        </button>
      </div>

      <div className="filters" style={{ marginBottom: 14 }}>
        {[
          { id: 'overview', label: 'Overview', icon: HiOfficeBuilding },
          { id: 'timeline', label: 'Timeline', icon: HiClock },
          { id: 'maintenance', label: 'Maintenance', icon: HiCog },
          { id: 'gallery', label: 'Gallery', icon: HiPhotograph },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            className={`btn btn-sm ${tab === t.id ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setTab(t.id)}
          >
            <t.icon /> {t.label}
          </button>
        ))}
      </div>

      <div className="building-panel-body">
        {tab === 'overview' && (
          <div>
            <div className="kpi-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              <div className="building-stat-box">
                <div className="building-stat-val">{dbStats ? dbStats.room_count : building.demoRooms}</div>
                <div className="building-stat-lbl">{dbStats ? 'MIS Rooms' : 'Estimated Rooms'}</div>
              </div>
              <div className="building-stat-box">
                <div className="building-stat-val">{dbStats ? dbStats.total_capacity : building.demoCapacity}</div>
                <div className="building-stat-lbl">{dbStats ? 'MIS Bed Capacity' : 'Estimated Capacity'}</div>
              </div>
            </div>

            <div className="building-meta-card">
              <div><strong>Designation (2026–27):</strong> <span>{building.designation}</span></div>
              <div><strong>Documented Capacity:</strong> <span>{building.historicalCapacity}</span></div>
              <div><strong>Published Room Count:</strong> <span>{building.publishedRoomCount}</span></div>
              <div><strong>Construction Year:</strong> <span>{building.yearBuilt}</span></div>
              <div><strong>Inauguration Date / By:</strong> <span>{building.inaugurationDate} / {building.inauguratedBy}</span></div>
            </div>

            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: '#c5f467', marginBottom: 6 }}>
                Background & Status
              </div>
              <p style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.6 }}>{building.historySummary}</p>
            </div>

            {specs && (
              <div className="building-meta-card" style={{ marginTop: 14, borderColor: 'rgba(197,244,103,0.28)' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: '#c5f467', marginBottom: 6 }}>
                  Architectural & Furniture Specs (8 Jan 2024)
                </div>
                <div><strong>Architect:</strong> {specs.architect}</div>
                <div><strong>Structural:</strong> {specs.structuralEngineer}</div>
                <div><strong>MEP / Municipal:</strong> {specs.mepConsultant} · {specs.municipalConsultant}</div>
                <div><strong>Kitchen:</strong> {specs.kitchenConsultant}</div>
                <div><strong>Room Types:</strong> {specs.roomTypes}</div>
                <div><strong>Study Desk:</strong> {specs.studyDesk}</div>
                <ul style={{ paddingLeft: 18, marginTop: 6, color: '#94a3b8' }}>
                  {specs.layoutFeatures.map((lf, i) => <li key={i}>{lf}</li>)}
                </ul>
              </div>
            )}

            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: '#c5f467', marginBottom: 8 }}>
                Facilities & Amenities
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {building.facilities.map((f, i) => (
                  <span key={i} className="badge badge-muted" style={{ fontSize: 11 }}>{f}</span>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'timeline' && (
          <div className="campus-timeline">
            {timelineEvents.map((ev, idx) => (
              <div key={idx} className="campus-timeline-item slide-in" style={{ animationDelay: `${idx * 60}ms` }}>
                <div className="campus-timeline-dot" />
                <div className="campus-timeline-content">
                  <div style={{ fontSize: 11, color: '#c5f467', fontWeight: 700 }}>{ev.date}</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f4f5f0', marginTop: 2 }}>{ev.title}</div>
                  <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 3 }}>{ev.note}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'maintenance' && (
          <div>
            {docMaint.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#c5f467', marginBottom: 8 }}>
                  VJTI Tender & Maintenance Archive
                </div>
                {docMaint.map((dm, idx) => (
                  <div key={idx} className="building-meta-card" style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong>{dm.period}</strong>
                      <span className="badge badge-info" style={{ fontSize: 10 }}>{dm.status}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#f4f5f0', marginTop: 3 }}>{dm.work}</div>
                  </div>
                ))}
              </div>
            )}

            {dbStats ? (
              <>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1', marginBottom: 8 }}>Live MIS Maintenance Log</div>
                <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                  <div className="building-stat-box">
                    <div className="building-stat-val" style={{ color: '#10b981', fontSize: 16 }}>{dbStats.maintenance_completed}</div>
                    <div className="building-stat-lbl">Completed</div>
                  </div>
                  <div className="building-stat-box">
                    <div className="building-stat-val" style={{ color: '#f59e0b', fontSize: 16 }}>{dbStats.maintenance_pending}</div>
                    <div className="building-stat-lbl">Pending</div>
                  </div>
                  <div className="building-stat-box">
                    <div className="building-stat-val" style={{ color: '#94a3b8', fontSize: 16 }}>{dbStats.rooms_under_maintenance}</div>
                    <div className="building-stat-lbl">Blocked</div>
                  </div>
                </div>
                {recentMaint.length === 0 ? (
                  <p style={{ fontSize: 12.5, color: '#94a3b8' }}>No live MIS maintenance requests recorded.</p>
                ) : (
                  recentMaint.map(m => (
                    <div key={m.id} className="building-meta-card" style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>#{m.id} · {m.category}</strong>
                        <span className={`badge badge-${m.status === 'Resolved' || m.status === 'Closed' ? 'success' : 'warning'}`}>{m.status}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                        Priority: {m.priority} · Submitted: {m.submitted_at?.split(' ')[0]}
                      </div>
                    </div>
                  ))
                )}
              </>
            ) : (
              docMaint.length === 0 && <p style={{ fontSize: 13, color: '#94a3b8' }}>Maintenance records not yet available for this building.</p>
            )}
          </div>
        )}

        {tab === 'gallery' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {buildingPhotos.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8' }}>No dedicated building photo available yet.</p>
            ) : (
              buildingPhotos.map(p => (
                <div key={p.id} className="gallery-placeholder-card" style={{ padding: 10, borderStyle: 'solid' }}>
                  {p.imageUrl && (
                    <img src={p.imageUrl} alt={p.title} style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 8, marginBottom: 6 }} />
                  )}
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#f4f5f0' }}>{p.title}</div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8' }}>{p.caption}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="building-panel-footer">
        <button type="button" className="btn btn-outline btn-sm" style={{ width: '100%' }} onClick={onClose}>
          <HiArrowLeft /> Back to Full 3D Campus
        </button>
      </div>
    </div>
  );
}
