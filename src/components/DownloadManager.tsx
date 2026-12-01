import React, { useState } from 'react';
import type { AudioItem } from '../types/converter';
import {
  formatBytes,
  calculateSizeReduction,
  downloadBlob,
  getMp3Filename,
} from '../lib/file-utils';
import {
  Trash2,
  Play,
  Archive,
  Loader2,
  Sparkles,
  AlertCircle,
  Plus,
} from 'lucide-react';

interface DownloadManagerProps {
  items: AudioItem[];
  onConvertAll: () => void;
  onClearAll: () => void;
  onConvertAnother?: () => void;
  onDownloadZip?: (count: number) => void;
  isConverting: boolean;
}

/**
 * Ensures unique filenames inside a ZIP archive when multiple selected files share a basename.
 */
function buildUniqueZipEntries(completedItems: AudioItem[]) {
  const seen = new Map<string, number>();
  return completedItems.map((item) => {
    const base = getMp3Filename(item.name);
    const count = seen.get(base.toLowerCase()) || 0;
    seen.set(base.toLowerCase(), count + 1);
    const filename =
      count === 0 ? base : base.replace(/\.mp3$/i, ` (${count + 1}).mp3`);
    return {
      filename,
      blob: item.mp3Blob!,
    };
  });
}

export const DownloadManager: React.FC<DownloadManagerProps> = ({
  items,
  onConvertAll,
  onClearAll,
  onConvertAnother,
  onDownloadZip,
  isConverting,
}) => {
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState(0);
  const [zipError, setZipError] = useState<string | null>(null);

  if (items.length === 0) return null;

  const waitingItems = items.filter((i) => i.status === 'waiting' || i.status === 'failed');
  const completedItems = items.filter((i) => i.status === 'completed' && i.mp3Blob);
  const allCompleted = items.length > 0 && waitingItems.length === 0 && !isConverting;

  const totalOriginalBytes = items.reduce((acc, i) => acc + i.size, 0);
  const completedOriginalBytes = completedItems.reduce((acc, i) => acc + i.size, 0);
  const totalConvertedBytes = completedItems.reduce((acc, i) => acc + (i.mp3Size || 0), 0);
  const overallReduction = calculateSizeReduction(completedOriginalBytes, totalConvertedBytes);

  const handleDownloadZip = async () => {
    if (completedItems.length === 0 || isZipping) return;

    try {
      setIsZipping(true);
      setZipProgress(0);
      setZipError(null);

      // Dynamically load JSZip only when user requests a ZIP archive
      const { createZipFromMp3s } = await import('../lib/zip-handler');
      const filesForZip = buildUniqueZipEntries(completedItems);

      const zipBlob = await createZipFromMp3s(filesForZip, (pct) => {
        setZipProgress(pct);
      });

      downloadBlob(zipBlob, `converted-mp3s-${Date.now()}.zip`);
      onDownloadZip?.(completedItems.length);
    } catch (err) {
      console.error('ZIP creation failed:', err);
      setZipError('Failed to generate ZIP archive. Try downloading files individually.');
    } finally {
      setIsZipping(false);
      setZipProgress(0);
    }
  };

  return (
    <div className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      {/* Top summary stats */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800 text-xs">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {items.length} {items.length === 1 ? 'file' : 'files'} selected
          </span>
          <span className="text-slate-400" aria-hidden="true">•</span>
          <span className="text-slate-500 dark:text-slate-400">
            Total WAV: {formatBytes(totalOriginalBytes)}
          </span>
        </div>

        {completedItems.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">
              MP3 Total:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {formatBytes(totalConvertedBytes)}
              </strong>
            </span>
            {overallReduction > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <Sparkles className="w-3 h-3" />
                <span>{overallReduction}% saved</span>
              </span>
            )}
          </div>
        )}
      </div>

      {zipError && (
        <div
          role="alert"
          className="flex items-center gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs"
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{zipError}</span>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {waitingItems.length > 0 && (
            <button
              type="button"
              onClick={onConvertAll}
              disabled={isConverting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm shadow-blue-500/25 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isConverting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Converting...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-white" />
                  <span>
                    Convert {waitingItems.length === 1 ? 'File' : `All (${waitingItems.length})`} to MP3
                  </span>
                </>
              )}
            </button>
          )}

          {completedItems.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isZipping}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 font-semibold text-sm transition-all focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:opacity-50"
            >
              {isZipping ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating ZIP ({zipProgress}%)...</span>
                </>
              ) : (
                <>
                  <Archive className="w-4 h-4" />
                  <span>
                    Download All as ZIP {completedItems.length > 1 ? `(${completedItems.length})` : ''}
                  </span>
                </>
              )}
            </button>
          )}

          {allCompleted && onConvertAnother && (
            <button
              type="button"
              onClick={onConvertAnother}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <Plus className="w-4 h-4" />
              <span>Convert Another File</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onClearAll}
          disabled={isConverting}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40"
        >
          <Trash2 className="w-4 h-4" />
          <span>Clear All Files</span>
        </button>
      </div>
    </div>
  );
};
