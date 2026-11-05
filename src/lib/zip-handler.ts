import JSZip from 'jszip';

export interface ConvertedFileItem {
  filename: string;
  blob: Blob;
}

/**
 * Compresses multiple converted MP3 blobs into a single ZIP archive.
 */
export async function createZipFromMp3s(
  files: ConvertedFileItem[],
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const zip = new JSZip();

  files.forEach((file) => {
    zip.file(file.filename, file.blob);
  });

  const zipBlob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    },
    (metadata) => {
      if (onProgress) {
        onProgress(Math.round(metadata.percent));
      }
    }
  );

  return zipBlob;
}

