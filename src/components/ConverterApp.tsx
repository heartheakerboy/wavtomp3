import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { AudioItem } from '../types/converter';
import type { SupportedBitrate } from '../lib/mp3-encoder';
import { MAX_BATCH_SIZE, validateWavFile } from '../lib/audio-validator';
import { AudioUploader } from './AudioUploader';
import { BitrateSelector } from './BitrateSelector';
import { AudioFileList } from './AudioFileList';
import { ConversionProgress } from './ConversionProgress';
import { DownloadManager } from './DownloadManager';
import { AlertTriangle, Info } from 'lucide-react';
import type { WorkerInMessage, WorkerOutMessage } from '../workers/audio-converter.worker';

// Analytics helper (safe GA4 / window.gtag dispatcher without transmitting user file names or audio)
function trackEvent(eventName: string, params: Record<string, unknown> = {}) {
  try {
    if (typeof window !== 'undefined' && typeof (window as any).gtag === 'function') {
      (window as any).gtag('event', eventName, params);
    }
  } catch {
    // Ignore analytics errors
  }
}

const MAX_CONCURRENT_WORKERS = 2;
const LARGE_FILE_WARNING_BYTES = 30 * 1024 * 1024; // 30 MB
const LARGE_BATCH_WARNING_BYTES = 100 * 1024 * 1024; // 100 MB

export const ConverterApp: React.FC = () => {
  const [items, setItems] = useState<AudioItem[]>([]);
  const [bitrate, setBitrate] = useState<SupportedBitrate>(192);
  const [isConvertingBatch, setIsConvertingBatch] = useState(false);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const [browserError, setBrowserError] = useState<string | null>(null);

  const activeWorkersRef = useRef<Map<string, Worker>>(new Map());
  const itemsRef = useRef<AudioItem[]>([]);
  itemsRef.current = items;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Check browser capabilities and track initial open
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      (typeof Worker === 'undefined' ||
        typeof Blob === 'undefined' ||
        typeof DataView === 'undefined')
    ) {
      setBrowserError(
        'Your browser lacks Web Workers or File API support required for local audio conversion. Please update to a modern version of Chrome, Firefox, Safari, or Edge.'
      );
    }
    trackEvent('converter_opened');
  }, []);

  // Cleanup all blob URLs and workers on unmount
  useEffect(() => {
    return () => {
      activeWorkersRef.current.forEach((worker) => worker.terminate());
      activeWorkersRef.current.clear();

      itemsRef.current.forEach((item) => {
        if (item.wavUrl) URL.revokeObjectURL(item.wavUrl);
        if (item.mp3Url) URL.revokeObjectURL(item.mp3Url);
      });
    };
  }, []);

  // Handle adding new files with duplicate filtering and header validation
  const handleFilesSelected = async (newFiles: File[]) => {
    setDuplicateNotice(null);

    const existingSignatures = new Set(
      itemsRef.current.map((i) => `${i.name}:${i.size}:${i.file.lastModified}`)
    );

    const uniqueFiles: File[] = [];
    let skippedDuplicates = 0;

    for (const file of newFiles) {
      const sig = `${file.name}:${file.size}:${file.lastModified}`;
      if (existingSignatures.has(sig)) {
        skippedDuplicates++;
      } else {
        existingSignatures.add(sig);
        uniqueFiles.push(file);
      }
    }

    if (skippedDuplicates > 0) {
      setDuplicateNotice(
        `Skipped ${skippedDuplicates} duplicate ${skippedDuplicates === 1 ? 'file' : 'files'} already in the queue.`
      );
    }

    if (uniqueFiles.length === 0) return;

    trackEvent('file_selected', { count: uniqueFiles.length });

    const newItems: AudioItem[] = [];

    for (const file of uniqueFiles) {
      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const validation = await validateWavFile(file);
      const wavUrl = URL.createObjectURL(file);

      if (!validation.isValid) {
        newItems.push({
          id,
          file,
          name: file.name,
          size: file.size,
          status: 'failed',
          progress: 0,
          error: validation.error || 'Invalid audio file.',
          wavUrl,
        });
      } else {
        const meta = validation.metadata;
        newItems.push({
          id,
          file,
          name: file.name,
          size: file.size,
          status: 'waiting',
          progress: 0,
          duration: meta?.duration,
          channels: meta?.channels,
          sampleRate: meta?.sampleRate,
          bitDepth: meta?.bitDepth,
          wavUrl,
        });
      }
    }

    setItems((prev) => [...prev, ...newItems]);
  };

  // Remove a single file and clean up its memory
  const handleRemoveItem = useCallback((id: string) => {
    const itemToRemove = itemsRef.current.find((i) => i.id === id);
    if (itemToRemove) {
      if (itemToRemove.wavUrl) URL.revokeObjectURL(itemToRemove.wavUrl);
      if (itemToRemove.mp3Url) URL.revokeObjectURL(itemToRemove.mp3Url);

      const activeWorker = activeWorkersRef.current.get(id);
      if (activeWorker) {
        activeWorker.terminate();
        activeWorkersRef.current.delete(id);
      }
    }

    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  // Clear all files and revoke all URLs
  const handleClearAll = useCallback(() => {
    activeWorkersRef.current.forEach((w) => w.terminate());
    activeWorkersRef.current.clear();

    itemsRef.current.forEach((item) => {
      if (item.wavUrl) URL.revokeObjectURL(item.wavUrl);
      if (item.mp3Url) URL.revokeObjectURL(item.mp3Url);
    });

    setItems([]);
    setDuplicateNotice(null);
    setIsConvertingBatch(false);
  }, []);

  // Start conversion for a specific item using a Web Worker
  const processConversion = useCallback((itemId: string, targetBitrate: SupportedBitrate) => {
    // Prevent duplicate workers for the same item
    if (activeWorkersRef.current.has(itemId)) return;

    const item = itemsRef.current.find((i) => i.id === itemId);
    if (!item || !item.file) return;

    // Revoke previous converted MP3 URL if re-converting at a new bitrate
    if (item.mp3Url) {
      URL.revokeObjectURL(item.mp3Url);
    }

    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'processing',
              progress: 0,
              error: undefined,
              mp3Blob: undefined,
              mp3Url: undefined,
              mp3Size: undefined,
            }
          : i
      )
    );

    trackEvent('conversion_started', { bitrate: targetBitrate });

    const worker = new Worker(
      new URL('../workers/audio-converter.worker.ts', import.meta.url),
      { type: 'module' }
    );
    activeWorkersRef.current.set(itemId, worker);

    worker.onmessage = (e: MessageEvent<WorkerOutMessage>) => {
      const msg = e.data;
      if (msg.id !== itemId) return;

      if (msg.type === 'PROGRESS') {
        setItems((prev) =>
          prev.map((i) => (i.id === itemId ? { ...i, progress: msg.progress } : i))
        );
      } else if (msg.type === 'SUCCESS') {
        const mp3Blob = new Blob([msg.mp3Buffer], { type: 'audio/mpeg' });
        const mp3Url = URL.createObjectURL(mp3Blob);

        setItems((prev) =>
          prev.map((i) =>
            i.id === itemId
              ? {
                  ...i,
                  status: 'completed',
                  progress: 100,
                  mp3Blob,
                  mp3Url,
                  mp3Size: msg.mp3Size,
                  duration: msg.duration,
                  channels: msg.channels,
                  sampleRate: msg.sampleRate,
                  bitDepth: msg.bitDepth,
                  encodedBitrate: targetBitrate,
                }
              : i
          )
        );

        trackEvent('conversion_completed', {
          bitrate: targetBitrate,
          originalSize: msg.originalSize,
          mp3Size: msg.mp3Size,
        });

        worker.terminate();
        activeWorkersRef.current.delete(itemId);
      } else if (msg.type === 'ERROR') {
        setItems((prev) =>
          prev.map((i) =>
            i.id === itemId ? { ...i, status: 'failed', error: msg.error } : i
          )
        );

        trackEvent('conversion_failed', { reason: 'worker_encode_error' });

        worker.terminate();
        activeWorkersRef.current.delete(itemId);
      }
    };

    worker.onerror = (err) => {
      console.error('Worker error:', err);
      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId
            ? {
                ...i,
                status: 'failed',
                error: 'Internal audio worker failure (memory allocation or decoding error).',
              }
            : i
        )
      );
      trackEvent('conversion_failed', { reason: 'worker_crash' });
      worker.terminate();
      activeWorkersRef.current.delete(itemId);
    };

    item.file
      .arrayBuffer()
      .then((fileBuffer) => {
        const startMsg: WorkerInMessage = {
          type: 'CONVERT',
          id: itemId,
          fileBuffer,
          bitrate: targetBitrate,
        };
        worker.postMessage(startMsg, [fileBuffer]);
      })
      .catch(() => {
        setItems((prev) =>
          prev.map((i) =>
            i.id === itemId
              ? { ...i, status: 'failed', error: 'Failed to read file from device storage.' }
              : i
          )
        );
        worker.terminate();
        activeWorkersRef.current.delete(itemId);
      });
  }, []);

  // Queue scheduler that honors MAX_CONCURRENT_WORKERS
  useEffect(() => {
    if (!isConvertingBatch) return;

    const activeCount = activeWorkersRef.current.size;
    if (activeCount < MAX_CONCURRENT_WORKERS) {
      const nextWaiting = items.find((i) => i.status === 'waiting');
      if (nextWaiting) {
        processConversion(nextWaiting.id, bitrate);
        return;
      }
    }

    const hasActiveOrWaiting = items.some(
      (i) => i.status === 'processing' || i.status === 'waiting'
    );
    if (!hasActiveOrWaiting) {
      setIsConvertingBatch(false);
    }
  }, [items, isConvertingBatch, bitrate, processConversion]);

  // Convert single file
  const handleConvertSingle = (id: string) => {
    processConversion(id, bitrate);
  };

  // Convert all waiting and failed files
  const handleConvertAll = () => {
    setIsConvertingBatch(true);
    setItems((prev) =>
      prev.map((i) => (i.status === 'failed' ? { ...i, status: 'waiting', error: undefined } : i))
    );
  };

  const handleConvertAnother = () => {
    if (itemsRef.current.length >= MAX_BATCH_SIZE) {
      handleClearAll();
    }
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 0);
  };

  const completedCount = items.filter((i) => i.status === 'completed').length;
  const processingCount = items.filter((i) => i.status === 'processing').length;
  const failedCount = items.filter((i) => i.status === 'failed').length;

  const totalSize = items.reduce((acc, i) => acc + i.size, 0);
  const hasLargeAudio =
    items.some((i) => i.size >= LARGE_FILE_WARNING_BYTES) ||
    totalSize >= LARGE_BATCH_WARNING_BYTES;

  return (
    <div className="w-full max-w-4xl mx-auto space-y-5">
      {browserError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-sm"
        >
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <span>{browserError}</span>
        </div>
      )}

      {/* File Upload Area */}
      <AudioUploader
        onFilesSelected={handleFilesSelected}
        currentCount={items.length}
        disabled={Boolean(browserError) || (isConvertingBatch && items.length >= MAX_BATCH_SIZE)}
        externalRef={fileInputRef}
      />

      {duplicateNotice && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-xs">
          <Info className="w-4 h-4 flex-shrink-0" />
          <span>{duplicateNotice}</span>
        </div>
      )}

      {hasLargeAudio && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 text-amber-800 dark:text-amber-200 text-xs">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>
            <strong>Large audio file detected:</strong> All encoding runs locally in your browser, so memory requirements depend on your device capabilities.
          </span>
        </div>
      )}

      {/* Conversion Settings: Fixed Output Format + Bitrate Selector */}
      {items.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Output Format
            </span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200">
              MP3 (MPEG-1 Audio Layer III)
            </span>
          </div>

          <BitrateSelector
            value={bitrate}
            onChange={setBitrate}
            disabled={processingCount > 0}
          />
        </div>
      )}

      {/* Batch Conversion Overall Progress Bar */}
      {items.length > 1 && (
        <ConversionProgress
          total={items.length}
          completed={completedCount}
          processing={processingCount}
          failed={failedCount}
        />
      )}

      {/* File List */}
      <AudioFileList
        items={items}
        currentBitrate={bitrate}
        onRemoveItem={handleRemoveItem}
        onConvertSingle={handleConvertSingle}
        onDownloadSingle={() => trackEvent('download_completed', { type: 'single', count: 1 })}
        isProcessingBatch={isConvertingBatch}
      />

      {/* Download & Action Controls */}
      <DownloadManager
        items={items}
        onConvertAll={handleConvertAll}
        onClearAll={handleClearAll}
        onConvertAnother={handleConvertAnother}
        onDownloadZip={(count) => trackEvent('download_completed', { type: 'zip', count })}
        isConverting={processingCount > 0}
      />
    </div>
  );
};
