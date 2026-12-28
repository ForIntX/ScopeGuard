export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand">
      <svg
        width="34"
        height="38"
        viewBox="0 0 34 38"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="m17 2 14 6v11c0 8-9 14-14 17C12 33 3 27 3 19V8l14-6Z"
          fill="#2563EB"
        />
        <path
          d="m11 19 5 5 8-11"
          stroke="white"
          strokeWidth="2.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span>
          Scope<span className="brand-light">Guard</span>
          <small>DEVELOPMENT INTELLIGENCE</small>
        </span>
      )}
    </span>
  );
}
