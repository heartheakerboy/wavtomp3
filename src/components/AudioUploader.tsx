import React, { useRef, useState } from 'react';
import { UploadCloud, FileAudio, AlertCircle, ShieldCheck } from 'lucide-react';
import { MAX_FILE_SIZE, MAX_BATCH_SIZE } from '../lib/audio-validator';

interface AudioUploaderProps {
  onFilesSelected: (files: File[]) => void;
  currentCount: number;
  disabled?: boolean;
}

export const AudioUploader: React.FC<AudioUploaderProps> = ({
  onFilesSelected,
  currentCount,
  disabled = false,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const processFileList = (fileList: FileList | null) => {
    setErrorMessage(null);
    if (!fileList || fileList.length === 0) return;

    const filesArray = Array.from(fileList);
    const remainingSlots = MAX_BATCH_SIZE - currentCount;

    if (remainingSlots <= 0) {
      setErrorMessage(`Maximum batch limit reached (${MAX_BATCH_SIZE} files). Please convert or clear existing files.`);
      return;
    }

    if (filesArray.length > remainingSlots) {
      setErrorMessage(`You can add up to ${remainingSlots} more file${remainingSlots === 1 ? '' : 's'} (max ${MAX_BATCH_SIZE} per batch). Extra files were skipped.`);
    }

    const acceptedFiles = filesArray.slice(0, remainingSlots);
    onFilesSelected(acceptedFiles);

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (disabled) return;

    processFileList(e.dataTransfer.files);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    processFileList(e.target.files);
  };

  const triggerBrowse = () => {
    if (!disabled && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  return (
    <div className="w-full">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={triggerBrowse}
        className={`relative border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center transition-all cursor-pointer select-none group ${
          isDragOver
            ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/30 ring-4 ring-blue-500/10'
            : 'border-slate-300 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 bg-slate-50/50 dark:bg-slate-900/50 hover:bg-slate-50 dark:hover:bg-slate-800/60'
        } ${disabled ? 'opacity-50 cursor-not-allowed pointer-events-none' : ''}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".wav,audio/wav,audio/x-wav,audio/wave"
          multiple
          onChange={handleInputChange}
          className="hidden"
          disabled={disabled}
          aria-label="Select WAV audio files"
        />

        <div className="flex flex-col items-center justify-center max-w-md mx-auto space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400 group-hover:scale-110 transition-transform">
            <UploadCloud className="w-8 h-8" />
          </div>

          <div>
            <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              Drag & drop your WAV files here
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              or click to browse from your device
            </p>
          </div>

          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm shadow-sm shadow-blue-500/25 transition-all">
            <FileAudio className="w-4 h-4" />
            <span>Select WAV Files</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-400 dark:text-slate-500 pt-2">
            <span>Supports 8/16/24/32-bit PCM</span>
            <span>•</span>
            <span>Up to 100 MB per file</span>
            <span>•</span>
            <span>Max 10 files per batch</span>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Privacy Guarantee Message */}
      <div className="mt-3.5 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 py-2 px-3 rounded-xl shadow-xs">
        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
        <span className="font-medium text-slate-700 dark:text-slate-300">
          Your files never leave your device.
        </span>
        <span className="hidden sm:inline">
          All audio conversion happens directly in your browser.
        </span>
      </div>
    </div>
  );
};

