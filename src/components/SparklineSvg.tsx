interface SparklineSvgProps {
  prices?: number[];
  positive?: boolean;
  width?: number;
  height?: number;
}

export function SparklineSvg({
  prices,
  positive = true,
  width = 88,
  height = 28,
}: SparklineSvgProps) {
  if (!prices || prices.length < 2) {
    return (
      <div
        style={{ width, height }}
        className="flex items-center justify-center text-xs text-slate-600 font-mono"
      >
        —
      </div>
    );
  }

  // Sample down to ~28 points for crisp path rendering
  const step = Math.max(1, Math.floor(prices.length / 28));
  const sampled: number[] = [];
  for (let i = 0; i < prices.length; i += step) {
    sampled.push(prices[i]);
  }
  if (sampled[sampled.length - 1] !== prices[prices.length - 1]) {
    sampled.push(prices[prices.length - 1]);
  }

  const min = Math.min(...sampled);
  const max = Math.max(...sampled);
  const range = max - min || min * 0.01 || 1;
  const padY = 3;

  const coords = sampled.map((val, idx) => {
    const x = (idx / (sampled.length - 1)) * width;
    const y = padY + (1 - (val - min) / range) * (height - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const strokeColor = positive ? '#10B981' : '#F43F5E';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
    </svg>
  );
}
