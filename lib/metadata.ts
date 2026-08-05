import * as mm from 'music-metadata';
import type { IAudioMetadata } from 'music-metadata';

export interface ExtractedMetadata {
  title?: string;
  artist?: string;
  album?: string;
  duration_seconds?: number;
  track_number?: number;
}

export async function extractMp3Metadata(buffer: Buffer): Promise<ExtractedMetadata> {
  try {
    const metadata: IAudioMetadata = await mm.parseBuffer(buffer, { mimeType: 'audio/mpeg' }, { duration: true });
    const common = metadata.common;
    const format = metadata.format;
    return {
      title: common.title || undefined,
      artist: common.artist || undefined,
      album: common.album || undefined,
      duration_seconds: format.duration ? Math.round(format.duration) : undefined,
      track_number: common.track?.no || undefined,
    };
  } catch (e) {
    console.warn('metadata extract failed', e);
    return {};
  }
}

export function sanitizeFilename(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

export function generateObjectPath(bucket: string, id: string, ext: string): string {
  return `${bucket}/${id}${ext}`;
}
