import type { SupportedBitrate } from '../lib/mp3-encoder';

export type ConversionStatus = 'waiting' | 'processing' | 'completed' | 'failed';

export interface AudioItem {
  id: string;
  file: File;
  name: string;
  size: number;
  status: ConversionStatus;
  progress: number;
  duration?: number;
  channels?: number;
  sampleRate?: number;
  bitDepth?: number;
  encodedBitrate?: SupportedBitrate;
  error?: string;
  wavUrl?: string;
  mp3Blob?: Blob;
  mp3Url?: string;
  mp3Size?: number;
}
