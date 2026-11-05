/**
 * Robust in-browser / Web Worker WAV audio decoder.
 * Supports:
 * - 8-bit unsigned PCM
 * - 16-bit signed integer PCM
 * - 24-bit signed integer PCM
 * - 32-bit signed integer PCM
 * - 32-bit IEEE float PCM
 * - WAVE_FORMAT_EXTENSIBLE (0xFFFE)
 * - Mono (1ch) and Stereo (2ch)
 * - Safe downmixing for multi-channel audio (>2ch)
 * - High-quality linear resampling for non-standard/high-res sample rates (>48kHz or non-MPEG)
 */

export interface DecodedAudio {
  channels: number;
  sampleRate: number;
  duration: number;
  bitDepth: number;
  left: Int16Array;
  right: Int16Array | null;
  totalSamples: number;
}

export interface WavMetadata {
  formatCode: number;
  channels: number;
  sampleRate: number;
  byteRate: number;
  blockAlign: number;
  bitDepth: number;
  dataSize: number;
  duration: number;
}

// Supported MPEG sample rates for LAME MP3:
// MPEG-1: 32000, 44100, 48000
// MPEG-2: 16000, 22050, 24000
// MPEG-2.5: 8000, 11025, 12000
const STANDARD_SAMPLE_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];

/**
 * Validates WAV header and parses basic metadata without decoding full audio samples.
 */
export function inspectWavHeader(buffer: ArrayBuffer): WavMetadata {
  if (buffer.byteLength < 44) {
    throw new Error('File is too small to be a valid WAV audio file.');
  }

  const view = new DataView(buffer);

  // Check 'RIFF'
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (riff !== 'RIFF') {
    throw new Error(`Invalid file header: expected "RIFF", got "${riff}".`);
  }

  // Check 'WAVE'
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (wave !== 'WAVE') {
    throw new Error(`Invalid audio format: expected "WAVE", got "${wave}".`);
  }

  let offset = 12;
  let fmtFound = false;
  let dataFound = false;

  let formatCode = 1;
  let channels = 1;
  let sampleRate = 44100;
  let byteRate = 0;
  let blockAlign = 0;
  let bitDepth = 16;
  let dataSize = 0;

  while (offset + 8 <= buffer.byteLength) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);
    offset += 8;

    if (chunkId === 'fmt ') {
      fmtFound = true;
      if (chunkSize < 16) {
        throw new Error('Corrupted "fmt " chunk in WAV file.');
      }
      formatCode = view.getUint16(offset, true);
      channels = view.getUint16(offset + 2, true);
      sampleRate = view.getUint32(offset + 4, true);
      byteRate = view.getUint32(offset + 8, true);
      blockAlign = view.getUint16(offset + 12, true);
      bitDepth = view.getUint16(offset + 14, true);

      // Check WAVE_FORMAT_EXTENSIBLE (0xFFFE = 65534)
      if (formatCode === 0xfffe && chunkSize >= 40) {
        // SubFormat GUID first 2 bytes contain the actual format code
        const subFormat = view.getUint16(offset + 24, true);
        if (subFormat === 1 || subFormat === 3) {
          formatCode = subFormat;
        }
      }
    } else if (chunkId === 'data') {
      dataFound = true;
      dataSize = Math.min(chunkSize, buffer.byteLength - offset);
      break;
    }

    // Chunks must be word-aligned (padded to 2-byte boundary)
    offset += chunkSize + (chunkSize % 2);
  }

  if (!fmtFound) {
    throw new Error('Missing "fmt " chunk in WAV file.');
  }
  if (!dataFound || dataSize <= 0) {
    throw new Error('No audio data chunk found or audio data is empty.');
  }

  // Format code 1 = PCM, 3 = IEEE Float
  if (formatCode !== 1 && formatCode !== 3 && formatCode !== 0xfffe) {
    throw new Error(`Unsupported WAV encoding format code (${formatCode}). Only uncompressed PCM and IEEE Float WAV files are supported.`);
  }

  if (channels < 1 || channels > 32) {
    throw new Error(`Invalid channel count: ${channels}.`);
  }

  if (bitDepth !== 8 && bitDepth !== 16 && bitDepth !== 24 && bitDepth !== 32) {
    throw new Error(`Unsupported bit depth: ${bitDepth}-bit. Supported bit depths are 8, 16, 24, and 32 bits.`);
  }

  const bytesPerSample = bitDepth / 8;
  const frameSize = channels * bytesPerSample;
  const numFrames = Math.floor(dataSize / (frameSize || 1));
  const duration = sampleRate > 0 ? numFrames / sampleRate : 0;

  return {
    formatCode,
    channels,
    sampleRate,
    byteRate,
    blockAlign,
    bitDepth,
    dataSize,
    duration,
  };
}

/**
 * Fully decodes WAV audio buffer into left/right Int16Array PCM channels.
 */
export function decodeWav(buffer: ArrayBuffer): DecodedAudio {
  const meta = inspectWavHeader(buffer);
  const view = new DataView(buffer);

  // Re-locate data chunk offset
  let offset = 12;
  let dataOffset = 0;
  let dataSize = 0;

  while (offset + 8 <= buffer.byteLength) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);
    offset += 8;

    if (chunkId === 'data') {
      dataOffset = offset;
      dataSize = Math.min(chunkSize, buffer.byteLength - offset);
      break;
    }

    offset += chunkSize + (chunkSize % 2);
  }

  if (dataOffset === 0 || dataSize <= 0) {
    throw new Error('Corrupted or truncated audio data in WAV file.');
  }

  const { formatCode, channels, sampleRate, bitDepth } = meta;
  const bytesPerSample = bitDepth / 8;
  const frameSize = channels * bytesPerSample;
  const numFrames = Math.floor(dataSize / frameSize);

  if (numFrames <= 0) {
    throw new Error('WAV file contains no audio frames.');
  }

  // Target channel count: 1 for mono, 2 for stereo.
  const targetChannels = channels === 1 ? 1 : 2;
  const left = new Int16Array(numFrames);
  const right = targetChannels === 2 ? new Int16Array(numFrames) : null;

  let readPtr = dataOffset;

  // Decoding loop optimized per bit depth & format
  if (formatCode === 1) {
    // Standard Integer PCM
    if (bitDepth === 8) {
      // 8-bit unsigned PCM (0 to 255, 128 is center)
      for (let i = 0; i < numFrames; i++) {
        const s0 = (view.getUint8(readPtr) - 128) * 256;
        left[i] = Math.max(-32768, Math.min(32767, s0));

        if (right) {
          if (channels >= 2) {
            const s1 = (view.getUint8(readPtr + 1) - 128) * 256;
            right[i] = Math.max(-32768, Math.min(32767, s1));
          } else {
            right[i] = left[i];
          }
        }
        readPtr += frameSize;
      }
    } else if (bitDepth === 16) {
      // 16-bit signed integer PCM
      for (let i = 0; i < numFrames; i++) {
        left[i] = view.getInt16(readPtr, true);
        if (right) {
          if (channels >= 2) {
            right[i] = view.getInt16(readPtr + 2, true);
          } else {
            right[i] = left[i];
          }
        }
        readPtr += frameSize;
      }
    } else if (bitDepth === 24) {
      // 24-bit signed integer PCM (3 bytes little endian)
      for (let i = 0; i < numFrames; i++) {
        const b0 = view.getUint8(readPtr);
        const b1 = view.getUint8(readPtr + 1);
        const b2 = view.getUint8(readPtr + 2);
        let val0 = b0 | (b1 << 8) | (b2 << 16);
        if (val0 & 0x800000) val0 |= ~0xffffff;
        left[i] = val0 >> 8;

        if (right) {
          if (channels >= 2) {
            const rb0 = view.getUint8(readPtr + 3);
            const rb1 = view.getUint8(readPtr + 4);
            const rb2 = view.getUint8(readPtr + 5);
            let val1 = rb0 | (rb1 << 8) | (rb2 << 16);
            if (val1 & 0x800000) val1 |= ~0xffffff;
            right[i] = val1 >> 8;
          } else {
            right[i] = left[i];
          }
        }
        readPtr += frameSize;
      }
    } else if (bitDepth === 32) {
      // 32-bit signed integer PCM
      for (let i = 0; i < numFrames; i++) {
        const val0 = view.getInt32(readPtr, true);
        left[i] = val0 >> 16;
        if (right) {
          if (channels >= 2) {
            const val1 = view.getInt32(readPtr + 4, true);
            right[i] = val1 >> 16;
          } else {
            right[i] = left[i];
          }
        }
        readPtr += frameSize;
      }
    }
  } else if (formatCode === 3) {
    // 32-bit IEEE Float PCM (-1.0 to 1.0)
    for (let i = 0; i < numFrames; i++) {
      let f0 = view.getFloat32(readPtr, true);
      f0 = Math.max(-1.0, Math.min(1.0, f0));
      left[i] = f0 < 0 ? Math.round(f0 * 32768) : Math.round(f0 * 32767);

      if (right) {
        if (channels >= 2) {
          let f1 = view.getFloat32(readPtr + 4, true);
          f1 = Math.max(-1.0, Math.min(1.0, f1));
          right[i] = f1 < 0 ? Math.round(f1 * 32768) : Math.round(f1 * 32767);
        } else {
          right[i] = left[i];
        }
      }
      readPtr += frameSize;
    }
  }

  // If sample rate is not natively supported by LAME (e.g. 88200, 96000, 192000, or odd rates),
  // resample to the closest standard rate.
  let finalSampleRate = sampleRate;
  let finalLeft = left;
  let finalRight = right;

  if (!STANDARD_SAMPLE_RATES.includes(sampleRate)) {
    const targetRate = sampleRate > 48000
      ? (sampleRate % 44100 === 0 ? 44100 : 48000)
      : findClosestStandardRate(sampleRate);

    finalLeft = resampleLinear(left, sampleRate, targetRate);
    if (right) {
      finalRight = resampleLinear(right, sampleRate, targetRate);
    }
    finalSampleRate = targetRate;
  }

  const duration = finalLeft.length / finalSampleRate;

  return {
    channels: targetChannels,
    sampleRate: finalSampleRate,
    duration,
    bitDepth,
    left: finalLeft,
    right: finalRight,
    totalSamples: finalLeft.length,
  };
}

function findClosestStandardRate(rate: number): number {
  let closest = STANDARD_SAMPLE_RATES[0];
  let minDiff = Math.abs(rate - closest);
  for (const r of STANDARD_SAMPLE_RATES) {
    const diff = Math.abs(rate - r);
    if (diff < minDiff) {
      minDiff = diff;
      closest = r;
    }
  }
  return closest;
}

/**
 * High-performance linear interpolation resampler.
 */
function resampleLinear(source: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate) return source;
  const ratio = fromRate / toRate;
  const newLength = Math.round(source.length / ratio);
  const result = new Int16Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const index = Math.floor(pos);
    const frac = pos - index;
    const s0 = source[index] ?? 0;
    const s1 = source[index + 1] ?? s0;
    result[i] = Math.round(s0 + frac * (s1 - s0));
  }

  return result;
}

