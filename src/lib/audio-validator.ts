import { inspectWavHeader, type WavMetadata } from './wav-decoder';

export const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB
export const MAX_BATCH_SIZE = 10;

export interface ValidationResult {
  isValid: boolean;
  error?: string;
  metadata?: WavMetadata;
}

/**
 * Validates a file before conversion.
 * Checks file size, MIME/extension, and reads the first 4KB to validate actual WAV RIFF header.
 */
export async function validateWavFile(file: File): Promise<ValidationResult> {
  if (file.size === 0) {
    return {
      isValid: false,
      error: 'The selected file is empty (0 bytes).',
    };
  }

  if (file.size > MAX_FILE_SIZE) {
    return {
      isValid: false,
      error: `File size exceeds the 100 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
    };
  }

  // Check extension or type
  const lowerName = file.name.toLowerCase();
  const hasWavExt = lowerName.endsWith('.wav') || lowerName.endsWith('.wave');
  if (!hasWavExt && file.type && !file.type.includes('audio/wav') && !file.type.includes('audio/wave') && !file.type.includes('audio/x-wav')) {
    return {
      isValid: false,
      error: 'File does not appear to be a WAV audio file.',
    };
  }

  // Read the header slice (up to 64KB to cover extra header chunks like BEXT or LIST)
  try {
    const sliceSize = Math.min(file.size, 65536);
    const headerBuffer = await file.slice(0, sliceSize).arrayBuffer();
    const metadata = inspectWavHeader(headerBuffer);

    return {
      isValid: true,
      metadata,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Invalid WAV audio file header.';
    return {
      isValid: false,
      error: msg,
    };
  }
}

