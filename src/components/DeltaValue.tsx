import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { formatPercent } from '../utils/formatters';

interface DeltaValueProps {
  value: number | null | undefined;
  className?: string;
}

export function DeltaValue({ value, className = '' }: DeltaValueProps) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return <span className={`font-mono tabular-nums text-slate-500 ${className}`}>—</span>;
  }

  const isPositive = value > 0.005;
  const isNegative = value < -0.005;

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono tabular-nums font-medium ${
        isPositive
          ? 'text-emerald-400'
          : isNegative
            ? 'text-rose-400'
            : 'text-slate-400'
      } ${className}`}
    >
      {isPositive ? (
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : isNegative ? (
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{formatPercent(value)}</span>
    </span>
  );
}
