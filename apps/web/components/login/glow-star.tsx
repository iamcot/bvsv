const STAR_POINTS = '50,4 61,38 97,38 68,60 79,95 50,73 21,95 32,60 3,38 39,38';

/** Ngôi sao vàng viền sáng, có vệt sáng chạy quanh viền (trang trí). */
export function GlowStar({ className, strong = false }: { className?: string; strong?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className={`star-glow overflow-visible ${className ?? ''}`}>
      <polygon
        points={STAR_POINTS}
        fill={strong ? 'rgb(232 180 35 / 0.05)' : 'rgb(232 180 35 / 0.035)'}
        stroke="#e8b423"
        strokeOpacity={strong ? 0.7 : 0.55}
        strokeWidth={strong ? 0.5 : 0.35}
        strokeLinejoin="round"
      />
      <polygon
        points={STAR_POINTS}
        fill="none"
        stroke="#fff3c4"
        strokeWidth={strong ? 0.9 : 0.6}
        strokeLinejoin="round"
        pathLength={400}
        className="star-trace"
      />
    </svg>
  );
}
