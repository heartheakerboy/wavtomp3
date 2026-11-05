import React from 'react';
import { Loader2, CheckCircle2 } from 'lucide-react';

interface ConversionProgressProps {
  total: number;
  completed: number;
  processing: number;
  failed: number;
}

export const ConversionProgress: React.FC<ConversionProgressProps> = ({
  total,
  completed,
  processing,
  failed,
}) => {
  if (total === 0 || (completed === 0 && processing === 0 && failed === 0)) {
    return null;
  }

  const finishedCount = completed + failed;
  const overallPercentage = total > 0 ? Math.round((finishedCount / total) * 100) : 0;
  const isDone = finishedCount === total;

  return (
    <div className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
      <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
        <div className="flex items-center gap-2">
          {!isDone ? (
            <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          )}
          <span>
            {isDone
              ? 'Batch Conversion Finished'
              : `Converting Batch: ${finishedCount} of ${total} files processed`}
          </span>
        </div>
        <span className="font-mono">{overallPercentage}%</span>
      </div>

      <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
        <div
          className={`h-2 rounded-full transition-all duration-300 ${
            isDone ? 'bg-emerald-600' : 'bg-blue-600'
          }`}
          style={{ width: `${overallPercentage}%` }}
        />
      </div>

      <div className="flex items-center gap-4 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Completed: {completed}</span>
        {processing > 0 && <span className="text-blue-600 dark:text-blue-400">In Progress: {processing}</span>}
        {failed > 0 && <span className="text-red-600 dark:text-red-400">Failed: {failed}</span>}
      </div>
    </div>
  );
};

