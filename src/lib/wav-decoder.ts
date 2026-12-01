/**
 * Robust in-browser / Web Worker WAV audio decoder.
 * Supports:
 * - 8-bit unsigned PCM
 * - 16-bit signed integer PCM
 * - 24-bit signed integer PCM
 * - 32-bit signed integer PCM
 * - 32-bit and 64-bit IEEE float PCM
 * - WAVE_FORMAT_EXTENSIBLE (0xFFFE) with PCM or IEEE Float SubFormat
 * - Mono (1ch), Stereo (2ch), and normalized downmixing for multi-channel audio (>2ch)
 * - Linear interpolation resampling for non-MPEG sample rates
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

export function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

/**
 * Parses and validates an 'fmt ' chunk from a DataView at the given payload offset.
 */
export function parseFmtChunk(
  view: DataView,
  payloadOffset: number,
  chunkSize: number
): Omit<WavMetadata, 'dataSize' | 'duration'> {
  if (chunkSize < 16 || payloadOffset + 16 > view.byteLength) {
    throw new Error('Corrupted "fmt " chunk in WAV file.');
  }

  let formatCode = view.getUint16(payloadOffset, true);
  const channels = view.getUint16(payloadOffset + 2, true);
  const sampleRate = view.getUint32(payloadOffset + 4, true);
  const byteRate = view.getUint32(payloadOffset + 8, true);
  const blockAlign = view.getUint16(payloadOffset + 12, true);
  const bitDepth = view.getUint16(payloadOffset + 14, true);

  // Check WAVE_FORMAT_EXTENSIBLE (0xFFFE)
  if (formatCode === 0xfffe) {
    if (chunkSize >= 40 && payloadOffset + 26 <= view.byteLength) {
      const subFormat = view.getUint16(payloadOffset + 24, true);
      if (subFormat === 1 || subFormat === 3) {
        formatCode = subFormat;
      } else {
        throw new Error(`Unsupported extensible WAV sub-format (${subFormat}). Only PCM and IEEE Float are supported.`);
      }
    } else {
      throw new Error('Incomplete WAVE_FORMAT_EXTENSIBLE "fmt " chunk in WAV file.');
    }
  }

  if (formatCode !== 1 && formatCode !== 3) {
    throw new Error(
      `Unsupported WAV encoding format code (${formatCode}). Only uncompressed PCM and IEEE Float WAV files are supported.`
    );
  }

  if (channels < 1 || channels > 32) {
    throw new Error(`Invalid channel count: ${channels}.`);
  }

  if (sampleRate < 1000 || sampleRate > 384000) {
    throw new Error(`Unsupported or invalid sample rate: ${sampleRate} Hz.`);
  }

  const validBitDepths = formatCode === 3 ? [32, 64] : [8, 16, 24, 32];
  if (!validBitDepths.includes(bitDepth)) {
    throw new Error(
      `Unsupported ${formatCode === 3 ? 'IEEE Float' : 'PCM'} bit depth: ${bitDepth}-bit.`
    );
  }

  return { formatCode, channels, sampleRate, byteRate, blockAlign, bitDepth };
}

/**
 * Validates WAV header and parses metadata.
 * Accepts optional `totalFileSize` when inspecting only the leading slice of a larger File.
 */
export function inspectWavHeader(buffer: ArrayBuffer, totalFileSize?: number): WavMetadata {
  if (buffer.byteLength < 44) {
    throw new Error('File is too small to be a valid WAV audio file.');
  }

  const view = new DataView(buffer);
  const effectiveLength = totalFileSize ?? buffer.byteLength;

  const riff = readFourCC(view, 0);
  if (riff !== 'RIFF') {
    throw new Error(`Invalid file header: expected "RIFF", got "${riff}".`);
  }

  const wave = readFourCC(view, 8);
  if (wave !== 'WAVE') {
    throw new Error(`Invalid audio format: expected "WAVE", got "${wave}".`);
  }

  let offset = 12;
  let fmtInfo: Omit<WavMetadata, 'dataSize' | 'duration'> | null = null;
  let dataFound = false;
  let dataSize = 0;

  while (offset + 8 <= buffer.byteLength) {
    const chunkId = readFourCC(view, offset);
    const chunkSize = view.getUint32(offset + 4, true);
    offset += 8;

    if (chunkId === 'fmt ') {
      fmtInfo = parseFmtChunk(view, offset, chunkSize);
    } else if (chunkId === 'data') {
      dataFound = true;
      dataSize = Math.min(chunkSize, Math.max(0, effectiveLength - offset));
      if (fmtInfo) break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (offset + paddedSize < offset) break;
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
 * Reads a single PCM/Float sample from DataView and normalizes it to 16-bit signed integer [-32768, 32767].
 */
function readSampleAsInt16(
  view: DataView,
  byteOffset: number,
  formatCode: number,
  bitDepth: number
): number {
  if (formatCode === 1) {
    switch (bitDepth) {
      case 8: {
        const s = (view.getUint8(byteOffset) - 128) * 256;
        return s < -32768 ? -32768 : s > 32767 ? 32767 : s;
      }
      case 16:
        return view.getInt16(byteOffset, true);
      case 24: {
        const b0 = view.getUint8(byteOffset);
        const b1 = view.getUint8(byteOffset + 1);
        const b2 = view.getUint8(byteOffset + 2);
        let val = b0 | (b1 << 8) | (b2 << 16);
        if (val & 0x800000) val |= ~0xffffff;
        return val >> 8;
      }
      case 32:
        return view.getInt32(byteOffset, true) >> 16;
    }
  } else if (formatCode === 3) {
    const f = bitDepth === 64 ? view.getFloat64(byteOffset, true) : view.getFloat32(byteOffset, true);
    if (!Number.isFinite(f)) return 0;
    const clamped = f < -1.0 ? -1.0 : f > 1.0 ? 1.0 : f;
    return clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return 0;
}

/**
 * Fully decodes WAV audio buffer into left/right Int16Array PCM channels.
 */
export function decodeWav(buffer: ArrayBuffer): DecodedAudio {
  const meta = inspectWavHeader(buffer);
  const view = new DataView(buffer);

  // Locate data chunk offset
  let offset = 12;
  let dataOffset = 0;
  let dataSize = 0;

  while (offset + 8 <= buffer.byteLength) {
    const chunkId = readFourCC(view, offset);
    const chunkSize = view.getUint32(offset + 4, true);
    offset += 8;

    if (chunkId === 'data') {
      dataOffset = offset;
      dataSize = Math.min(chunkSize, buffer.byteLength - offset);
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (offset + paddedSize < offset) break;
    offset += paddedSize;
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

  const targetChannels = channels === 1 ? 1 : 2;
  const left = new Int16Array(numFrames);
  const right = targetChannels === 2 ? new Int16Array(numFrames) : null;

  let readPtr = dataOffset;

  if (channels <= 2) {
    // Fast path for mono & stereo
    if (formatCode === 1 && bitDepth === 16) {
      for (let i = 0; i < numFrames; i++) {
        left[i] = view.getInt16(readPtr, true);
        if (right) {
          right[i] = view.getInt16(readPtr + 2, true);
        }
        readPtr += frameSize;
      }
    } else {
      for (let i = 0; i < numFrames; i++) {
        left[i] = readSampleAsInt16(view, readPtr, formatCode, bitDepth);
        if (right) {
          right[i] = readSampleAsInt16(view, readPtr + bytesPerSample, formatCode, bitDepth);
        }
        readPtr += frameSize;
      }
    }
  } else {
    // Normalized multi-channel (>2ch, e.g., 5.1 / 7.1) stereo downmix
    const leftCount = Math.ceil(channels / 2);
    const rightCount = Math.floor(channels / 2);
    for (let i = 0; i < numFrames; i++) {
      let sumL = 0;
      let sumR = 0;
      for (let ch = 0; ch < channels; ch++) {
        const sample = readSampleAsInt16(view, readPtr + ch * bytesPerSample, formatCode, bitDepth);
        if (ch % 2 === 0) {
          sumL += sample;
        } else {
          sumR += sample;
        }
      }
      left[i] = Math.round(sumL / leftCount);
      if (right) {
        right[i] = Math.round(sumR / (rightCount || 1));
      }
      readPtr += frameSize;
    }
  }

  // Resample if sample rate is not natively supported by LAME
  let finalSampleRate = sampleRate;
  let finalLeft = left;
  let finalRight = right;

  if (!STANDARD_SAMPLE_RATES.includes(sampleRate)) {
    const targetRate =
      sampleRate > 48000
        ? sampleRate % 44100 === 0
          ? 44100
          : 48000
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
  const newLength = Math.max(1, Math.round(source.length / ratio));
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
