import { parseFmtChunk, readFourCC, type WavMetadata } from './wav-decoder';

export const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB
export const MAX_BATCH_SIZE = 10;

export interface ValidationResult {
  isValid: boolean;
  error?: string;
  metadata?: WavMetadata;
}

/**
 * Walks RIFF chunks across a File without loading the entire audio payload into memory.
 * Accurately handles files larger than 64 KB and files with large metadata chunks before 'data'.
 */
async function inspectWavFileChunks(file: File): Promise<WavMetadata> {
  if (file.size < 44) {
    throw new Error('File is too small to be a valid WAV audio file.');
  }

  const headBuffer = await file.slice(0, 12).arrayBuffer();
  const headView = new DataView(headBuffer);

  const riff = readFourCC(headView, 0);
  if (riff !== 'RIFF') {
    throw new Error(`Invalid file header: expected "RIFF", got "${riff}".`);
  }

  const wave = readFourCC(headView, 8);
  if (wave !== 'WAVE') {
    throw new Error(`Invalid audio format: expected "WAVE", got "${wave}".`);
  }

  let offset = 12;
  let fmtInfo: Omit<WavMetadata, 'dataSize' | 'duration'> | null = null;
  let dataFound = false;
  let dataSize = 0;
  let chunksScanned = 0;

  while (offset + 8 <= file.size && chunksScanned < 256) {
    chunksScanned++;
    const chunkHeaderBuf = await file.slice(offset, offset + 8).arrayBuffer();
    if (chunkHeaderBuf.byteLength < 8) break;

    const headerView = new DataView(chunkHeaderBuf);
    const chunkId = readFourCC(headerView, 0);
    const chunkSize = headerView.getUint32(4, true);
    offset += 8;

    if (chunkId === 'fmt ') {
      const fmtLen = Math.min(chunkSize, file.size - offset, 128);
      const fmtBuf = await file.slice(offset, offset + fmtLen).arrayBuffer();
      fmtInfo = parseFmtChunk(new DataView(fmtBuf), 0, chunkSize);
    } else if (chunkId === 'data') {
      dataFound = true;
      dataSize = Math.min(chunkSize, Math.max(0, file.size - offset));
      if (fmtInfo) break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize === 0 && chunkId === '\0\0\0\0') break;
    if (offset + paddedSize <= offset) break;
    offset += paddedSize;
  }

  if (!fmtInfo) {
    throw new Error('Missing "fmt " chunk in WAV file.');
  }
  if (!dataFound || dataSize <= 0) {
    throw new Error('No audio data chunk found or audio data is empty.');
  }

  const bytesPerSample = fmtInfo.bitDepth / 8;
  const frameSize = fmtInfo.channels * bytesPerSample;
  const numFrames = Math.floor(dataSize / (frameSize || 1));
  const duration = fmtInfo.sampleRate > 0 ? numFrames / fmtInfo.sampleRate : 0;

  return {
    ...fmtInfo,
    dataSize,
    duration,
  };
}

/**
 * Validates a file before conversion.
 * Checks file size, MIME/extension, and walks the RIFF/WAVE header structure.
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

  // Check extension or MIME type
  const lowerName = file.name.toLowerCase();
  const hasWavExt = lowerName.endsWith('.wav') || lowerName.endsWith('.wave');
  const allowedMimeTypes = ['audio/wav', 'audio/wave', 'audio/x-wav', 'audio/vnd.wave'];
  if (!hasWavExt && file.type && !allowedMimeTypes.some((m) => file.type.includes(m))) {
    return {
      isValid: false,
      error: 'File does not appear to be a WAV audio file.',
    };
  }

  try {
    const metadata = await inspectWavFileChunks(file);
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
