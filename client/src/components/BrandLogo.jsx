export default function BrandLogo({ size = 44, style = {} }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        background: 'linear-gradient(145deg, #0B192C 0%, #142B4A 100%)',
        border: '1.5px solid rgba(212, 175, 55, 0.55)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        boxShadow: '0 8px 22px rgba(11, 25, 44, 0.35)',
        ...style,
      }}
      aria-label="VJTI FAM Logo"
    >
      <svg
        width={Math.round(size * 0.64)}
        height={Math.round(size * 0.64)}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M7 33V15L20 7L33 15V33H7Z"
          stroke="#FAF8F3"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path
          d="M15 33V23H25V33"
          stroke="#D4AF37"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <rect x="11.5" y="16.5" width="4" height="4" rx="0.8" fill="#D4AF37" />
        <rect x="24.5" y="16.5" width="4" height="4" rx="0.8" fill="#D4AF37" />
        <circle cx="20" cy="7" r="2.6" fill="#D4AF37" />
        <circle cx="7" cy="15" r="2.1" fill="#FAF8F3" />
        <circle cx="33" cy="15" r="2.1" fill="#FAF8F3" />
      </svg>
    </div>
  );
}
