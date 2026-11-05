import { Mp3Encoder } from '@breezystack/lamejs';
import type { DecodedAudio } from './wav-decoder';

export type SupportedBitrate = 128 | 192 | 256 | 320;

export interface EncodeProgressCallback {
  (progress: number): void;
}

/**
 * Encodes decoded PCM audio channels to MP3 format using LAME.
 * Processes audio in chunks and reports progress.
 */
export function encodePcmToMp3(
  audio: DecodedAudio,
  bitrate: SupportedBitrate,
  onProgress?: EncodeProgressCallback
): Uint8Array {
  const { channels, sampleRate, left, right, totalSamples } = audio;

  const encoder = new Mp3Encoder(channels, sampleRate, bitrate);
  const mp3Chunks: Uint8Array[] = [];

  // LAME processes frames of 1152 samples.
  // Using a chunk size that is a multiple of 1152 (e.g., 1152 * 10 = 11520 samples)
  // provides optimal encoding performance and smooth progress reporting.
  const chunkSize = 11520;
  let offset = 0;

  while (offset < totalSamples) {
    const end = Math.min(offset + chunkSize, totalSamples);
    const leftChunk = left.subarray(offset, end);

    let mp3Chunk: Int8Array | Uint8Array;
    if (channels === 2 && right) {
      const rightChunk = right.subarray(offset, end);
      mp3Chunk = encoder.encodeBuffer(leftChunk, rightChunk);
    } else {
      mp3Chunk = encoder.encodeBuffer(leftChunk);
    }

    if (mp3Chunk.length > 0) {
      mp3Chunks.push(new Uint8Array(mp3Chunk.buffer, mp3Chunk.byteOffset, mp3Chunk.length));
    }

    offset = end;
    if (onProgress && totalSamples > 0) {
      const pct = Math.min(99, Math.round((offset / totalSamples) * 100));
      onProgress(pct);
    }
  }

  // Flush remaining buffer in LAME
  const flushChunk = encoder.flush();
  if (flushChunk.length > 0) {
    mp3Chunks.push(new Uint8Array(flushChunk.buffer, flushChunk.byteOffset, flushChunk.length));
  }

  if (onProgress) {
    onProgress(100);
  }

  // Calculate total byte size and merge into single Uint8Array
  const totalLength = mp3Chunks.reduce((acc, chunk) => acc + chunk.length, 0);
  const finalMp3 = new Uint8Array(totalLength);
  let writeOffset = 0;

  for (const chunk of mp3Chunks) {
    finalMp3.set(chunk, writeOffset);
    writeOffset += chunk.length;
  }

  return finalMp3;
}

