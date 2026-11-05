import React from 'react';
import type { SupportedBitrate } from '../lib/mp3-encoder';

interface BitrateOption {
  value: SupportedBitrate;
  label: string;
  desc: string;
  tag?: string;
}

const BITRATE_OPTIONS: BitrateOption[] = [
  {
    value: 128,
    label: '128 kbps',
    desc: 'Smaller file size',
  },
  {
    value: 192,
    label: '192 kbps',
    desc: 'Balanced quality & size',
    tag: 'Recommended',
  },
  {
    value: 256,
    label: '256 kbps',
    desc: 'High quality',
  },
  {
    value: 320,
    label: '320 kbps',
    desc: 'Maximum MP3 bitrate',
    tag: 'Studio',
  },
];

interface BitrateSelectorProps {
  value: SupportedBitrate;
  onChange: (val: SupportedBitrate) => void;
  disabled?: boolean;
}

export const BitrateSelector: React.FC<BitrateSelectorProps> = ({
  value,
  onChange,
  disabled = false,
}) => {
  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-3">
        <label className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          Output MP3 Bitrate
        </label>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Constant Bitrate (CBR)
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {BITRATE_OPTIONS.map((opt) => {
          const isSelected = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              className={`relative flex flex-col p-3 rounded-xl text-left border transition-all text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                isSelected
                  ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 text-blue-950 dark:text-blue-100 ring-1 ring-blue-500'
                  : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              {opt.tag && (
                <span className={`absolute top-2 right-2 px-1.5 py-0.5 rounded text-[10px] font-medium leading-none ${
                  isSelected
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}>
                  {opt.tag}
                </span>
              )}
              <span className="font-bold text-sm tracking-tight mb-0.5">
                {opt.label}
              </span>
              <span className={`text-[11px] leading-tight ${
                isSelected ? 'text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'
              }`}>
                {opt.desc}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

