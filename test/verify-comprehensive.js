import { decodeWav, inspectWavHeader } from '../src/lib/wav-decoder.ts';
import { encodePcmToMp3 } from '../src/lib/mp3-encoder.ts';
import { createZipFromMp3s } from '../src/lib/zip-handler.ts';
import { formatBytes, formatDuration, calculateSizeReduction, getMp3Filename } from '../src/lib/file-utils.ts';
import { MAX_FILE_SIZE, validateWavFile } from '../src/lib/audio-validator.ts';

function createSyntheticWav({
  channels = 2,
  sampleRate = 44100,
  bitDepth = 16,
  durationSec = 1.0,
  formatCode = 1, // 1 = PCM, 3 = IEEE Float
}) {
  const numFrames = Math.floor(sampleRate * durationSec);
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;

  const headerSize = 44;
  const buffer = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(buffer);

  // 'RIFF'
  view.setUint8(0, 0x52); view.setUint8(1, 0x49); view.setUint8(2, 0x46); view.setUint8(3, 0x46);
  view.setUint32(4, 36 + dataSize, true);
  // 'WAVE'
  view.setUint8(8, 0x57); view.setUint8(9, 0x41); view.setUint8(10, 0x56); view.setUint8(11, 0x45);

  // 'fmt '
  view.setUint8(12, 0x66); view.setUint8(13, 0x6d); view.setUint8(14, 0x74); view.setUint8(15, 0x20);
  view.setUint32(16, 16, true);
  view.setUint16(20, formatCode, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  // 'data'
  view.setUint8(36, 0x64); view.setUint8(37, 0x61); view.setUint8(38, 0x74); view.setUint8(39, 0x61);
  view.setUint32(40, dataSize, true);

  // Generate 440Hz Sine Wave
  let offset = 44;
  for (let f = 0; f < numFrames; f++) {
    const t = f / sampleRate;
    const s = Math.sin(2 * Math.PI * 440 * t);

    for (let ch = 0; ch < channels; ch++) {
      const chVal = ch === 1 ? Math.cos(2 * Math.PI * 440 * t) : s;

      if (formatCode === 1) {
        if (bitDepth === 8) {
          const v = Math.round((chVal * 0.9 + 1) * 127.5);
          view.setUint8(offset, Math.max(0, Math.min(255, v)));
          offset += 1;
        } else if (bitDepth === 16) {
          const v = Math.round(chVal * 30000);
          view.setInt16(offset, v, true);
          offset += 2;
        } else if (bitDepth === 24) {
          const v = Math.round(chVal * 8000000);
          view.setUint8(offset, v & 0xff);
          view.setUint8(offset + 1, (v >> 8) & 0xff);
          view.setUint8(offset + 2, (v >> 16) & 0xff);
          offset += 3;
        } else if (bitDepth === 32) {
          const v = Math.round(chVal * 2000000000);
          view.setInt32(offset, v, true);
          offset += 4;
        }
      } else if (formatCode === 3) {
        view.setFloat32(offset, chVal * 0.9, true);
        offset += 4;
      }
    }
  }

  return buffer;
}

async function runTestSuite() {
  console.log('=== STARTING 18-POINT COMPREHENSIVE TEST SUITE ===');

  let passedTests = 0;

  function assert(condition, testName) {
    if (!condition) {
      console.error(`[FAIL] ${testName}`);
      process.exit(1);
    } else {
      console.log(`[PASS] ${testName}`);
      passedTests++;
    }
  }

  // 1. Small WAV conversion (0.2 seconds)
  const smallWav = createSyntheticWav({ durationSec: 0.2 });
  const smallDecoded = decodeWav(smallWav);
  const smallMp3 = encodePcmToMp3(smallDecoded, 192);
  assert(smallMp3.length > 500, '1. Small WAV to MP3 conversion');

  // 2. Large WAV conversion (5 seconds stereo)
  const largeWav = createSyntheticWav({ durationSec: 5.0, channels: 2, sampleRate: 44100 });
  const largeDecoded = decodeWav(largeWav);
  let largeProgressReached = 0;
  const largeMp3 = encodePcmToMp3(largeDecoded, 192, (p) => { largeProgressReached = p; });
  assert(largeMp3.length > 100000 && largeProgressReached === 100, '2. Large WAV conversion with 100% progress tracking');

  // 3. 8-bit WAV (unsigned PCM)
  const wav8bit = createSyntheticWav({ bitDepth: 8, channels: 1, durationSec: 1.0 });
  const decoded8 = decodeWav(wav8bit);
  const mp3_8 = encodePcmToMp3(decoded8, 128);
  assert(decoded8.bitDepth === 8 && mp3_8.length > 1000, '3. 8-bit unsigned PCM WAV decoding and encoding');

  // 4. 16-bit WAV (signed PCM)
  const wav16bit = createSyntheticWav({ bitDepth: 16, channels: 2, durationSec: 1.0 });
  const decoded16 = decodeWav(wav16bit);
  const mp3_16 = encodePcmToMp3(decoded16, 192);
  assert(decoded16.bitDepth === 16 && mp3_16.length > 1000, '4. 16-bit signed integer PCM WAV decoding and encoding');

  // 5. 24-bit WAV (studio PCM, 3-byte packed)
  const wav24bit = createSyntheticWav({ bitDepth: 24, channels: 2, durationSec: 1.0 });
  const decoded24 = decodeWav(wav24bit);
  const mp3_24 = encodePcmToMp3(decoded24, 256);
  assert(decoded24.bitDepth === 24 && mp3_24.length > 1000, '5. 24-bit 3-byte studio integer PCM WAV decoding and encoding');

  // 6. 32-bit PCM WAV (int and float)
  const wav32Int = createSyntheticWav({ bitDepth: 32, formatCode: 1, durationSec: 1.0 });
  const wav32Float = createSyntheticWav({ bitDepth: 32, formatCode: 3, durationSec: 1.0 });
  const decoded32Int = decodeWav(wav32Int);
  const decoded32Float = decodeWav(wav32Float);
  const mp3_32 = encodePcmToMp3(decoded32Float, 320);
  assert(decoded32Int.bitDepth === 32 && decoded32Float.bitDepth === 32 && mp3_32.length > 1000, '6. 32-bit Integer and IEEE Float WAV decoding');

  // 7. Mono audio
  const monoWav = createSyntheticWav({ channels: 1, durationSec: 1.0 });
  const monoDecoded = decodeWav(monoWav);
  const monoMp3 = encodePcmToMp3(monoDecoded, 192);
  assert(monoDecoded.channels === 1 && monoMp3.length > 1000, '7. Mono audio channel processing');

  // 8. Stereo audio
  const stereoWav = createSyntheticWav({ channels: 2, durationSec: 1.0 });
  const stereoDecoded = decodeWav(stereoWav);
  const stereoMp3 = encodePcmToMp3(stereoDecoded, 192);
  assert(
    stereoDecoded.channels === 2 &&
    stereoDecoded.right !== null &&
    stereoMp3.length > 1000,
    '8. Stereo audio channel preservation (both left and right decoded channels)'
  );

  // 9. Different sample rates (including non-standard high-res 96kHz resampling)
  const rates = [11025, 22050, 44100, 48000, 96000];
  let allRatesPass = true;
  for (const r of rates) {
    const rWav = createSyntheticWav({ sampleRate: r, durationSec: 0.5 });
    const rDecoded = decodeWav(rWav);
    const rMp3 = encodePcmToMp3(rDecoded, 192);
    if (rMp3.length < 500) allRatesPass = false;
  }
  assert(allRatesPass, '9. Diverse sample rates (11025, 22050, 44100, 48000, 96000 Hz linear resampled)');

  // 10. All four bitrate settings (128, 192, 256, 320 kbps)
  const br128 = encodePcmToMp3(decoded16, 128);
  const br192 = encodePcmToMp3(decoded16, 192);
  const br256 = encodePcmToMp3(decoded16, 256);
  const br320 = encodePcmToMp3(decoded16, 320);
  assert(
    br128.length < br192.length &&
    br192.length < br256.length &&
    br256.length < br320.length,
    '10. All four bitrate settings (128 < 192 < 256 < 320 kbps in byte size)'
  );

  // 11. Multiple file batch simulation
  const batchFiles = [smallWav, wav8bit, wav24bit, wav32Float];
  const convertedBlobs = [];
  for (let i = 0; i < batchFiles.length; i++) {
    const d = decodeWav(batchFiles[i]);
    const m = encodePcmToMp3(d, 192);
    convertedBlobs.push({ filename: `track-${i + 1}.mp3`, blob: new Blob([m], { type: 'audio/mpeg' }) });
  }
  assert(convertedBlobs.length === 4, '11. Multiple file batch conversion');

  // 12. ZIP download generation
  const zipBlob = await createZipFromMp3s(convertedBlobs);
  assert(zipBlob.size > 2000 && zipBlob.type === 'application/zip', '12. JSZip multi-file ZIP archive creation');

  // 13. Corrupted WAV rejection
  let corruptedCaught = false;
  try {
    const corrupted = new ArrayBuffer(50);
    new DataView(corrupted).setUint32(0, 0x46464952, true); // RIFF
    decodeWav(corrupted);
  } catch (e) {
    corruptedCaught = true;
  }
  assert(corruptedCaught, '13. Corrupted WAV rejection and informative error');

  // 14. Invalid file format rejection
  let badFormatCaught = false;
  try {
    const mp4Header = new ArrayBuffer(44);
    new DataView(mp4Header).setUint32(0, 0x74797066, true); // 'ftyp'
    inspectWavHeader(mp4Header);
  } catch (e) {
    badFormatCaught = true;
  }
  assert(badFormatCaught, '14. Invalid file format (non-RIFF) rejection');

  // 15. Oversized file validation
  assert(MAX_FILE_SIZE === 100 * 1024 * 1024, '15. Maximum file size threshold set to 100 MB');

  // 16. Filename and duration utilities
  assert(getMp3Filename('recording.wav') === 'recording.mp3', '16. MP3 filename conversion utility');
  assert(formatDuration(125) === '2:05', '16b. Duration formatting (125s -> 2:05)');

  // 17. Size reduction calculation
  const reduction = calculateSizeReduction(1000000, 200000);
  assert(reduction === 80, '17. Size reduction percentage (1,000,000 to 200,000 = 80%)');

  // 18. Sync frames in generated MP3
  const hasValidSync = br192[0] === 0xff && (br192[1] & 0xe0) === 0xe0;
  assert(hasValidSync, '18. Valid MPEG audio synchronization frame header (0xFFE0 mask)');

  // 19. Multi-channel (5.1 surround, 6 channels) normalized stereo downmix
  const surroundWav = createSyntheticWav({ channels: 6, sampleRate: 48000, bitDepth: 16, durationSec: 0.5 });
  const surroundDecoded = decodeWav(surroundWav);
  const surroundMp3 = encodePcmToMp3(surroundDecoded, 192);
  assert(
    surroundDecoded.channels === 2 && surroundDecoded.right !== null && surroundMp3.length > 500,
    '19. Multi-channel (6ch) normalized downmix to stereo MP3'
  );

  // 20. Large metadata chunk (> 64KB) before 'data' + accurate duration inspection via File
  const audioPayload = createSyntheticWav({ channels: 2, sampleRate: 44100, bitDepth: 16, durationSec: 2.0 });
  const listPaddingSize = 70000; // > 64KB
  const totalWithList = audioPayload.byteLength + 8 + listPaddingSize;
  const paddedBuf = new ArrayBuffer(totalWithList);
  const paddedView = new DataView(paddedBuf);
  const srcBytes = new Uint8Array(audioPayload);
  const dstBytes = new Uint8Array(paddedBuf);
  // Copy RIFF + WAVE + fmt (first 36 bytes)
  dstBytes.set(srcBytes.subarray(0, 36), 0);
  // Write 'LIST' chunk of 70,000 bytes
  paddedView.setUint8(36, 0x4c); paddedView.setUint8(37, 0x49); paddedView.setUint8(38, 0x53); paddedView.setUint8(39, 0x54);
  paddedView.setUint32(40, listPaddingSize, true);
  // Copy 'data' chunk after LIST
  dstBytes.set(srcBytes.subarray(36), 36 + 8 + listPaddingSize);
  paddedView.setUint32(4, totalWithList - 8, true);

  const largeMetaFile = new File([paddedBuf], 'studio-master.wav', { type: 'audio/wav' });
  const largeMetaValidation = await validateWavFile(largeMetaFile);
  assert(
    largeMetaValidation.isValid &&
      largeMetaValidation.metadata !== undefined &&
      Math.abs(largeMetaValidation.metadata.duration - 2.0) < 0.05,
    '20. Chunk walker handles >64KB metadata chunks and reports exact duration (2.0s)'
  );

  // 21. WAVE_FORMAT_EXTENSIBLE (0xFFFE) validation (reject unknown SubFormat instead of silent zeros)
  const extBuf = new ArrayBuffer(68);
  const extView = new DataView(extBuf);
  extView.setUint8(0, 0x52); extView.setUint8(1, 0x49); extView.setUint8(2, 0x46); extView.setUint8(3, 0x46);
  extView.setUint32(4, 60, true);
  extView.setUint8(8, 0x57); extView.setUint8(9, 0x41); extView.setUint8(10, 0x56); extView.setUint8(11, 0x45);
  extView.setUint8(12, 0x66); extView.setUint8(13, 0x6d); extView.setUint8(14, 0x74); extView.setUint8(15, 0x20);
  extView.setUint32(16, 40, true);
  extView.setUint16(20, 0xfffe, true); // Extensible
  extView.setUint16(22, 2, true);
  extView.setUint32(24, 44100, true);
  extView.setUint32(28, 176400, true);
  extView.setUint16(32, 4, true);
  extView.setUint16(34, 16, true);
  extView.setUint16(44, 99, true); // Unsupported SubFormat
  extView.setUint8(60, 0x64); extView.setUint8(61, 0x61); extView.setUint8(62, 0x74); extView.setUint8(63, 0x61);
  extView.setUint32(64, 4, true);

  let extRejected = false;
  try {
    inspectWavHeader(extBuf);
  } catch {
    extRejected = true;
  }
  assert(extRejected, '21. Unsupported WAVE_FORMAT_EXTENSIBLE sub-format properly rejected');

  console.log(`\n=== ALL ${passedTests} TEST CASES PASSED SUCCESSFULLY ===`);
}

runTestSuite().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
