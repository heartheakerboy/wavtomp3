import { decodeWav } from '../lib/wav-decoder';
import { encodePcmToMp3, type SupportedBitrate } from '../lib/mp3-encoder';

export type WorkerInMessage = {
  type: 'CONVERT';
  id: string;
  fileBuffer: ArrayBuffer;
  bitrate: SupportedBitrate;
};

export type WorkerOutMessage =
  | {
      type: 'PROGRESS';
      id: string;
      progress: number;
    }
  | {
      type: 'SUCCESS';
      id: string;
      mp3Buffer: ArrayBuffer;
      duration: number;
      channels: number;
      sampleRate: number;
      originalSize: number;
      mp3Size: number;
      bitDepth: number;
    }
  | {
      type: 'ERROR';
      id: string;
      error: string;
    };

self.onmessage = (e: MessageEvent<WorkerInMessage>) => {
  const { type, id, fileBuffer, bitrate } = e.data;

  if (type === 'CONVERT') {
    try {
      const originalSize = fileBuffer.byteLength;

      // 1. Decode WAV binary
      const decoded = decodeWav(fileBuffer);

      // 2. Encode to MP3 with progress reporting
      const mp3Array = encodePcmToMp3(decoded, bitrate, (progress) => {
        const msg: WorkerOutMessage = {
          type: 'PROGRESS',
          id,
          progress,
        };
        self.postMessage(msg);
      });

      // 3. Post SUCCESS with transferred buffer
      const mp3Buffer = mp3Array.buffer.slice(
        mp3Array.byteOffset,
        mp3Array.byteOffset + mp3Array.byteLength
      );

      const successMsg: WorkerOutMessage = {
        type: 'SUCCESS',
        id,
        mp3Buffer,
        duration: decoded.duration,
        channels: decoded.channels,
        sampleRate: decoded.sampleRate,
        originalSize,
        mp3Size: mp3Buffer.byteLength,
        bitDepth: decoded.bitDepth,
      };

      self.postMessage(successMsg, [mp3Buffer]);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'An unknown audio encoding error occurred.';
      const msg: WorkerOutMessage = {
        type: 'ERROR',
        id,
        error: errorMsg,
      };
      self.postMessage(msg);
    }
  }
};

