import { useState, useEffect, useRef } from 'react';
import { HiX, HiChevronLeft, HiChevronRight } from 'react-icons/hi';

const CATEGORIES = ['All', 'Hostel Buildings', 'Interiors & Common Areas', 'Gardens & Corridors', 'Historical Archive'];

export default function CampusGallery({ items = [] }) {
  const [category, setCategory] = useState('All');
  const [activeIndex, setActiveIndex] = useState(null);
  const touchStartX = useRef(null);

  const visibleItems = items.filter(i => Boolean(i.imageUrl));
  const filtered = category === 'All' ? visibleItems : visibleItems.filter(i => i.category === category);

  const openAt = (idx) => setActiveIndex(idx);
  const close = () => setActiveIndex(null);
  const prev = () => setActiveIndex(i => (i > 0 ? i - 1 : filtered.length - 1));
  const next = () => setActiveIndex(i => (i < filtered.length - 1 ? i + 1 : 0));

  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, filtered.length]);

  const currentItem = activeIndex !== null ? filtered[activeIndex] : null;

  return (
    <div>
      <div className="filters" style={{ marginBottom: 18 }}>
        {CATEGORIES.map(c => (
          <button
            key={c}
            type="button"
            className={`btn btn-sm ${category === c ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => { setCategory(c); setActiveIndex(null); }}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Mobile-style square photo grid */}
      <div className="mobile-gallery-grid">
        {filtered.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            className="mobile-gallery-tile"
            onClick={() => openAt(idx)}
            aria-label={item.title}
          >
            <img src={item.imageUrl} alt={item.title} loading="lazy" />
            <div className="mobile-gallery-tile-overlay">
              <span>{item.title}</span>
            </div>
          </button>
        ))}
      </div>

      {/* Full-screen mobile-style lightbox viewer with swipe & arrow controls */}
      {currentItem && (
        <div
          className="mobile-lightbox"
          onClick={close}
          onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchStartX.current;
            if (dx > 45) prev();
            else if (dx < -45) next();
            touchStartX.current = null;
          }}
        >
          <div className="mobile-lightbox-topbar" onClick={e => e.stopPropagation()}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#f4f5f0' }}>
              {activeIndex + 1} / {filtered.length} · <span style={{ color: '#c5f467' }}>{currentItem.category}</span>
            </span>
            <button type="button" className="modal-close" onClick={close} aria-label="Close gallery">
              <HiX />
            </button>
          </div>

          <div className="mobile-lightbox-stage" onClick={e => e.stopPropagation()}>
            <button type="button" className="mobile-lightbox-nav left" onClick={prev} aria-label="Previous photo">
              <HiChevronLeft size={26} />
            </button>
            <img src={currentItem.imageUrl} alt={currentItem.title} className="mobile-lightbox-img" />
            <button type="button" className="mobile-lightbox-nav right" onClick={next} aria-label="Next photo">
              <HiChevronRight size={26} />
            </button>
          </div>

          <div className="mobile-lightbox-caption" onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight: 700, fontSize: 15, color: '#f4f5f0' }}>{currentItem.title}</div>
            <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2 }}>
              {currentItem.caption} {currentItem.source ? `· Source: ${currentItem.source}` : ''}
            </div>
            <div className="mobile-lightbox-strip">
              {filtered.map((thumb, idx) => (
                <button
                  key={thumb.id}
                  type="button"
                  className={`mobile-lightbox-thumb ${idx === activeIndex ? 'active' : ''}`}
                  onClick={() => setActiveIndex(idx)}
                >
                  <img src={thumb.imageUrl} alt={thumb.title} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
