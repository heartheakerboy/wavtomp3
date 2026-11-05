import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { AudioItem, ConversionStatus } from '../types/converter';
import type { SupportedBitrate } from '../lib/mp3-encoder';
import { validateWavFile } from '../lib/audio-validator';
import { AudioUploader } from './AudioUploader';
import { BitrateSelector } from './BitrateSelector';
import { AudioFileList } from './AudioFileList';
import { ConversionProgress } from './ConversionProgress';
import { DownloadManager } from './DownloadManager';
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

export const ConverterApp: React.FC = () => {
  const [items, setItems] = useState<AudioItem[]>([]);
  const [bitrate, setBitrate] = useState<SupportedBitrate>(192);
  const [isConvertingBatch, setIsConvertingBatch] = useState(false);

  // References to keep track of active Web Workers and current items without re-triggering effects
  const activeWorkersRef = useRef<Map<string, Worker>>(new Map());
  const itemsRef = useRef<AudioItem[]>([]);
  itemsRef.current = items;

  // Track initial open
  useEffect(() => {
    trackEvent('converter_opened');
  }, []);

  // Cleanup all blob URLs and workers on unmount
  useEffect(() => {
    return () => {
      // Terminate any active workers
      activeWorkersRef.current.forEach((worker) => worker.terminate());
      activeWorkersRef.current.clear();

      // Revoke all created URLs
      itemsRef.current.forEach((item) => {
        if (item.wavUrl) URL.revokeObjectURL(item.wavUrl);
        if (item.mp3Url) URL.revokeObjectURL(item.mp3Url);
      });
    };
  }, []);

  // Handle adding new files
  const handleFilesSelected = async (newFiles: File[]) => {
    trackEvent('file_selected', { count: newFiles.length });

    const newItems: AudioItem[] = [];

    for (const file of newFiles) {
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

      // Terminate worker if it's currently encoding this item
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
    setIsConvertingBatch(false);
  }, []);

  // Start conversion for a specific item using a Web Worker
  const processConversion = useCallback((itemId: string, targetBitrate: SupportedBitrate) => {
    const item = itemsRef.current.find((i) => i.id === itemId);
    if (!item || !item.file) return;

    // Mark as processing
    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? { ...i, status: 'processing', progress: 0, error: undefined }
          : i
      )
    );

    trackEvent('conversion_started', { bitrate: targetBitrate });

    // Spawn a dedicated module Web Worker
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

        trackEvent('conversion_failed', { error: msg.error });

        worker.terminate();
        activeWorkersRef.current.delete(itemId);
      }
    };

    worker.onerror = (err) => {
      console.error('Worker error:', err);
      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId
            ? { ...i, status: 'failed', error: 'Internal audio worker failure.' }
            : i
        )
      );
      worker.terminate();
      activeWorkersRef.current.delete(itemId);
    };

    // Read file buffer and transfer to worker
    item.file.arrayBuffer().then((fileBuffer) => {
      const startMsg: WorkerInMessage = {
        type: 'CONVERT',
        id: itemId,
        fileBuffer,
        bitrate: targetBitrate,
      };
      // Transfer buffer to avoid duplicate memory
      worker.postMessage(startMsg, [fileBuffer]);
    }).catch((err) => {
      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId
            ? { ...i, status: 'failed', error: 'Failed to read file from disk.' }
            : i
        )
      );
      worker.terminate();
      activeWorkersRef.current.delete(itemId);
    });
  }, []);

  // Queue scheduler that honors MAX_CONCURRENT_WORKERS
  useEffect(() => {
    const activeCount = activeWorkersRef.current.size;
    if (activeCount >= MAX_CONCURRENT_WORKERS) return;

    // Check if there are waiting files
    const nextWaiting = items.find((i) => i.status === 'waiting');
    if (nextWaiting && isConvertingBatch) {
      processConversion(nextWaiting.id, bitrate);
    }

    // If batch conversion is active and no more files are waiting or processing, turn off isConvertingBatch
    const hasActiveOrWaiting = items.some(
      (i) => i.status === 'processing' || i.status === 'waiting'
    );
    if (isConvertingBatch && !hasActiveOrWaiting) {
      setIsConvertingBatch(false);
    }
  }, [items, isConvertingBatch, bitrate, processConversion]);

  // Convert single file
  const handleConvertSingle = (id: string) => {
    processConversion(id, bitrate);
  };

  // Convert all waiting files
  const handleConvertAll = () => {
    setIsConvertingBatch(true);
    // Find waiting items and process up to MAX_CONCURRENT_WORKERS immediately; rest will follow via queue effect
    const waitingItems = itemsRef.current.filter(
      (i) => i.status === 'waiting' || i.status === 'failed'
    );
    const slotsAvailable = MAX_CONCURRENT_WORKERS - activeWorkersRef.current.size;
    const toStart = waitingItems.slice(0, Math.max(1, slotsAvailable));

    toStart.forEach((item) => {
      processConversion(item.id, bitrate);
    });
  };

  const completedCount = items.filter((i) => i.status === 'completed').length;
  const processingCount = items.filter((i) => i.status === 'processing').length;
  const failedCount = items.filter((i) => i.status === 'failed').length;

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6">
      {/* File Upload Area */}
      <AudioUploader
        onFilesSelected={handleFilesSelected}
        currentCount={items.length}
        disabled={isConvertingBatch && items.length >= 10}
      />

      {/* Bitrate Selector Settings */}
      {items.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs">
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
        onRemoveItem={handleRemoveItem}
        onConvertSingle={handleConvertSingle}
        isProcessingBatch={isConvertingBatch}
      />

      {/* Download & Action Controls */}
      <DownloadManager
        items={items}
        onConvertAll={handleConvertAll}
        onClearAll={handleClearAll}
        isConverting={processingCount > 0}
      />
    </div>
  );
};

