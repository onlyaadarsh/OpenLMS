import { describe, expect, it } from 'vitest';
import { VideoProcessingStatus, type VideoAssetSummary } from '@openlms/types';
import {
  createSseEventParser,
  mergeVideoProgressSnapshot,
  nextProgressPollDelayMs,
} from '../client/video-progress';

const baseVideo: VideoAssetSummary = {
  id: 'vid-1',
  tenantId: 'ten-1',
  title: 'Module 1 Intro',
  originalFileName: 'intro.mp4',
  mimeType: 'video/mp4',
  sourceKey: 'tenants/ten-1/videos/vid-1/source/intro.mp4',
  sourceSizeBytes: 5000,
  posterUrl: 'https://oci.example.com/poster-stable.jpg',
  durationSeconds: 0,
  status: VideoProcessingStatus.QUEUED,
  progressPercent: 2,
  processingStage: 'Queued',
  retryCount: 0,
  processingVersion: 1,
  renditions: [],
  captions: [],
  createdBy: 'user-1',
};

describe('video-progress helpers', () => {
  it('parses chunked SSE frames and ignores keepalive comments', () => {
    const events: Array<{ eventName: string; data: string }> = [];
    const parser = createSseEventParser((eventName, data) => {
      events.push({ eventName, data });
    });

    parser.push(': keepalive\n\nevent: snapshot\ndata: [{"videoId":"vid-1"}');
    parser.push(']\n\nevent: progress\ndata: {"videoId":"vid-1","progressPercent":45}\n\n');
    parser.flush();

    expect(events).toEqual([
      { eventName: 'snapshot', data: '[{"videoId":"vid-1"}]' },
      { eventName: 'progress', data: '{"videoId":"vid-1","progressPercent":45}' },
    ]);
  });

  it('merges live progress in place while preserving existing posterUrl and detecting READY transition', () => {
    const step1 = mergeVideoProgressSnapshot([baseVideo], {
      videoId: 'vid-1',
      tenantId: 'ten-1',
      processingVersion: 1,
      status: VideoProcessingStatus.TRANSCODING,
      progressPercent: 50,
      processingStage: 'Encoding HLS bitrates (50%)',
      updatedAt: '2026-12-16T18:30:00.000Z',
    });

    expect(step1.changed).toBe(true);
    expect(step1.newlyReadyIds).toEqual([]);
    expect(step1.nextVideos[0]).toMatchObject({
      status: VideoProcessingStatus.TRANSCODING,
      progressPercent: 50,
      posterUrl: 'https://oci.example.com/poster-stable.jpg',
    });

    const step2 = mergeVideoProgressSnapshot(step1.nextVideos, {
      videoId: 'vid-1',
      tenantId: 'ten-1',
      processingVersion: 1,
      status: VideoProcessingStatus.READY,
      progressPercent: 100,
      processingStage: 'Adaptive HLS stream ready',
      updatedAt: '2026-12-16T18:31:00.000Z',
    });

    expect(step2.changed).toBe(true);
    expect(step2.newlyReadyIds).toEqual(['vid-1']);
  });

  it('uses bounded fallback poll intervals', () => {
    expect(nextProgressPollDelayMs(0)).toBe(4000);
    expect(nextProgressPollDelayMs(1)).toBe(6000);
    expect(nextProgressPollDelayMs(2)).toBe(10000);
    expect(nextProgressPollDelayMs(10)).toBe(10000);
  });
});
