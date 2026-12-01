import React, { useState } from 'react';
import type { AudioItem } from '../types/converter';
import type { SupportedBitrate } from '../lib/mp3-encoder';
import {
  formatBytes,
  formatDuration,
  calculateSizeReduction,
  downloadBlob,
  getMp3Filename,
} from '../lib/file-utils';
import { AudioPreview } from './AudioPreview';
import {
  FileAudio,
  Trash2,
  Download,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Volume2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';

interface AudioFileListProps {
  items: AudioItem[];
  currentBitrate: SupportedBitrate;
  onRemoveItem: (id: string) => void;
  onConvertSingle: (id: string) => void;
  onDownloadSingle?: () => void;
  isProcessingBatch: boolean;
}

const STATUS_BADGE: Record<
  AudioItem['status'],
  { label: string; className: string }
> = {
  waiting: {
    label: 'Waiting',
    className:
      'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
  processing: {
    label: 'Processing',
    className:
      'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  },
  completed: {
    label: 'Completed',
    className:
      'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  failed: {
    label: 'Failed',
    className:
      'bg-red-50 dark:bg-red-950/70 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800',
  },
};

export const AudioFileList: React.FC<AudioFileListProps> = ({
  items,
  currentBitrate,
  onRemoveItem,
  onConvertSingle,
  onDownloadSingle,
  isProcessingBatch,
}) => {
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<Record<string, 'wav' | 'mp3'>>({});

  if (items.length === 0) return null;

  return (
    <div className="w-full space-y-3">
      {items.map((item) => {
        const isPreviewActive = activePreviewId === item.id;
        const currentMode = previewMode[item.id] || (item.status === 'completed' ? 'mp3' : 'wav');
        const reduction = item.mp3Size ? calculateSizeReduction(item.size, item.mp3Size) : 0;
        const badge = STATUS_BADGE[item.status];
        const bitrateChanged =
          item.status === 'completed' &&
          item.encodedBitrate !== undefined &&
          item.encodedBitrate !== currentBitrate;

        return (
          <div
            key={item.id}
            className={`border rounded-2xl p-4 sm:p-5 transition-all bg-white dark:bg-slate-900 shadow-xs ${
              item.status === 'failed'
                ? 'border-red-200 dark:border-red-900/60 bg-red-50/20 dark:bg-red-950/10'
                : item.status === 'completed'
                ? 'border-emerald-200 dark:border-emerald-900/50 hover:border-emerald-300 dark:hover:border-emerald-800'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            {/* Top row: File Icon, Name, Specs, Actions */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex-shrink-0 flex items-center justify-center transition-colors ${
                    item.status === 'completed'
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
                      : item.status === 'failed'
                      ? 'bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-400'
                      : item.status === 'processing'
                      ? 'bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <FileAudio className="w-5 h-5" />
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4
                      className="font-semibold text-sm text-slate-900 dark:text-white truncate max-w-[240px] sm:max-w-sm"
                      title={item.name}
                    >
                      {item.name}
                    </h4>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {/* Metadata specs badge list */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {formatBytes(item.size)}
                    </span>
                    {item.duration !== undefined && (
                      <>
                        <span aria-hidden="true">•</span>
                        <span>{formatDuration(item.duration)}</span>
                      </>
                    )}
                    {item.sampleRate && (
                      <>
                        <span aria-hidden="true">•</span>
                        <span>{(item.sampleRate / 1000).toFixed(1)} kHz</span>
                      </>
                    )}
                    {item.channels && (
                      <>
                        <span aria-hidden="true">•</span>
                        <span>
                          {item.channels === 1
                            ? 'Mono'
                            : item.channels === 2
                            ? 'Stereo'
                            : `${item.channels}ch`}
                        </span>
                      </>
                    )}
                    {item.bitDepth && (
                      <>
                        <span aria-hidden="true">•</span>
                        <span>{item.bitDepth}-bit</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Status and Action Buttons */}
              <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-start">
                {item.status === 'waiting' && (
                  <button
                    type="button"
                    onClick={() => onConvertSingle(item.id)}
                    disabled={isProcessingBatch}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors disabled:opacity-50"
                  >
                    <span>Convert</span>
                  </button>
                )}

                {bitrateChanged && (
                  <button
                    type="button"
                    onClick={() => onConvertSingle(item.id)}
                    disabled={isProcessingBatch}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors disabled:opacity-50"
                    title={`Re-encode at ${currentBitrate} kbps`}
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{currentBitrate} kbps</span>
                  </button>
                )}

                {item.status === 'completed' && item.mp3Blob && (
                  <button
                    type="button"
                    onClick={() => {
                      downloadBlob(item.mp3Blob!, getMp3Filename(item.name));
                      onDownloadSingle?.();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP3</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onRemoveItem(item.id)}
                  disabled={item.status === 'processing'}
                  className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-30"
                  title="Remove file"
                  aria-label={`Remove ${item.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Processing Progress Bar */}
            {item.status === 'processing' && (
              <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Encoding PCM to MP3...</span>
                  </div>
                  <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                    {item.progress}%
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-150 ease-out"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Completed summary pill & size reduction */}
            {item.status === 'completed' && item.mp3Size && (
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Converted successfully</span>
                  </span>
                  <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">•</span>
                  <span className="text-slate-600 dark:text-slate-300 font-medium">
                    WAV: {formatBytes(item.size)} → MP3: {formatBytes(item.mp3Size)}
                  </span>
                  {item.encodedBitrate && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-mono">
                      {item.encodedBitrate} kbps
                    </span>
                  )}
                </div>

                {reduction > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    <Sparkles className="w-3 h-3" />
                    <span>{reduction}% smaller file</span>
                  </span>
                )}
              </div>
            )}

            {/* Error message */}
            {item.status === 'failed' && (
              <div className="mt-3 pt-3 border-t border-red-100 dark:border-red-950 flex items-start justify-between gap-2 text-xs text-red-600 dark:text-red-400">
                <div className="flex items-start gap-1.5">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{item.error || 'Failed to decode or encode audio file.'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onConvertSingle(item.id)}
                  disabled={isProcessingBatch}
                  className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-300 hover:underline flex-shrink-0"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {/* Audio Preview Section */}
            {(item.wavUrl || item.mp3Url) && (
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center justify-between mb-2">
                  <button
                    type="button"
                    onClick={() => setActivePreviewId(isPreviewActive ? null : item.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isPreviewActive ? 'Hide Audio Preview' : 'Preview Audio'}</span>
                  </button>

                  {/* Toggle between WAV and MP3 if both exist */}
                  {isPreviewActive && item.wavUrl && item.mp3Url && (
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium">
                      <button
                        type="button"
                        onClick={() => setPreviewMode((prev) => ({ ...prev, [item.id]: 'wav' }))}
                        className={`px-2 py-0.5 rounded-md transition-colors ${
                          currentMode === 'wav'
                            ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Original WAV
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode((prev) => ({ ...prev, [item.id]: 'mp3' }))}
                        className={`px-2 py-0.5 rounded-md transition-colors ${
                          currentMode === 'mp3'
                            ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Converted MP3
                      </button>
                    </div>
                  )}
                </div>

                {isPreviewActive && (
                  <div className="mt-2">
                    {currentMode === 'mp3' && item.mp3Url ? (
                      <AudioPreview
                        key={`preview-mp3-${item.id}`}
                        src={item.mp3Url}
                        label={`MP3 Preview: ${item.name}`}
                        duration={item.duration}
                      />
                    ) : item.wavUrl ? (
                      <AudioPreview
                        key={`preview-wav-${item.id}`}
                        src={item.wavUrl}
                        label={`Original WAV: ${item.name}`}
                        duration={item.duration}
                      />
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
