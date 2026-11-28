import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

interface ScoreGaugeProps {
  value: number;
  max?: number;
  label: string;
  sublabel?: string;
  tone?: 'primary' | 'success' | 'warning' | 'danger';
  size?: number;
  suffix?: string;
}

const TONE_COLORS: Record<NonNullable<ScoreGaugeProps['tone']>, { stroke: string; text: string; bg: string }> = {
  primary: { stroke: '#6BA8A0', text: '#2D3B45', bg: '#E3EBEF' },
  success: { stroke: '#7FC8A9', text: '#2D3B45', bg: '#E3EBEF' },
  warning: { stroke: '#F0CB84', text: '#2D3B45', bg: '#E3EBEF' },
  danger: { stroke: '#E89A9A', text: '#2D3B45', bg: '#E3EBEF' },
};

export function AnimatedCounter({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const start = 0;
    const duration = 650;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + (value - start) * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value]);

  return (
    <span>
      {display}
      {suffix}
    </span>
  );
}

export function ScoreGauge({
  value,
  max = 100,
  label,
  sublabel,
  tone = 'primary',
  size = 128,
  suffix = '',
}: ScoreGaugeProps) {
  const clamped = Math.max(0, Math.min(max, value));
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progressRatio = clamped / max;
  const dashOffset = circumference * (1 - progressRatio);
  const palette = TONE_COLORS[tone];

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-label={`${label}: ${clamped}${suffix}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={palette.bg}
            strokeWidth={strokeWidth}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={palette.stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-semibold tracking-tight text-[#2D3B45]">
            <AnimatedCounter value={clamped} suffix={suffix} />
          </span>
          {sublabel && <span className="text-[11px] font-medium text-[#6B7C88]">{sublabel}</span>}
        </div>
      </div>
      <span className="mt-2 text-xs font-medium text-[#6B7C88]">{label}</span>
    </div>
  );
}
