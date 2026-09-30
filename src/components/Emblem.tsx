/** The forget-me-not emblem (DESIGN.md): five blue petals, white ring, yellow eye. */
export function Emblem({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <g fill="var(--line-kj)">
        <circle cx="16" cy="8.2" r="6" />
        <circle cx="23.4" cy="13.6" r="6" />
        <circle cx="20.6" cy="22.3" r="6" />
        <circle cx="11.4" cy="22.3" r="6" />
        <circle cx="8.6" cy="13.6" r="6" />
      </g>
      <g fill="none" stroke="var(--ground)" strokeWidth="1.1" strokeLinecap="round" opacity="0.55">
        <path d="M16 11.2V5.4M20.6 14.6l5.3-1.8M18.8 20l3.3 4.6M13.2 20l-3.3 4.6M11.4 14.6l-5.3-1.8" />
      </g>
      <circle cx="16" cy="16" r="4.2" fill="#fff" />
      <circle cx="16" cy="16" r="2.4" fill="#ffc629" />
    </svg>
  );
}
