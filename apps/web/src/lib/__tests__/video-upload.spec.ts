import { describe, expect, it } from 'vitest';
import { VideoProcessingStatus } from '@openlms/types';
import {
  formatByteSize,
  formatDurationClock,
  getVideoStatusLabel,
  isVideoProcessingActive,
  isWithinVideoSizeLimit,
} from '../client/video-upload';

describe('Video upload and status helpers', () => {
  it('formats durations and byte sizes accurately', () => {
    expect(formatDurationClock(0)).toBe('0:00');
    expect(formatDurationClock(125)).toBe('2:05');
    expect(formatDurationClock(3661)).toBe('1:01:01');
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('classifies active background video processing states accurately', () => {
    expect(isVideoProcessingActive(VideoProcessingStatus.QUEUED)).toBe(true);
    expect(isVideoProcessingActive(VideoProcessingStatus.TRANSCODING)).toBe(
      true,
    );
    expect(isVideoProcessingActive(VideoProcessingStatus.READY)).toBe(false);
    expect(isVideoProcessingActive(VideoProcessingStatus.FAILED)).toBe(false);
    expect(getVideoStatusLabel(VideoProcessingStatus.READY)).toBe('Ready (HLS)');
  });

  it('checks the per-video size limit before upload initiation', () => {
    expect(isWithinVideoSizeLimit(500 * 1024 * 1024, 500 * 1024 * 1024)).toBe(
      true,
    );
    expect(isWithinVideoSizeLimit(500 * 1024 * 1024 + 1, 500 * 1024 * 1024)).toBe(
      false,
    );
    expect(isWithinVideoSizeLimit(6 * 1024 * 1024)).toBe(true);
  });
});
