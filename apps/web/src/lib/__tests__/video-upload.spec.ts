import { describe, expect, it } from 'vitest';
import { VideoProcessingStatus } from '@openlms/types';
import {
  formatByteSize,
  formatDurationClock,
  formatVideoProcessingStage,
  getVideoStatusLabel,
  isSupportedVideoFile,
  isVideoProcessingActive,
  isWithinVideoSizeLimit,
  isWithinVideoStorageQuota,
  planVideoUploadBatch,
} from '../client/video-upload';

describe('Video upload and status helpers', () => {
  it('formats durations and byte sizes accurately', () => {
    expect(formatDurationClock(0)).toBe('0:00');
    expect(formatDurationClock(125)).toBe('2:05');
    expect(formatDurationClock(3661)).toBe('1:01:01');
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatByteSize(2 * 1024 ** 3)).toBe('2.00 GB');
    expect(formatByteSize(1024 ** 4)).toBe('1.00 TB');
  });

  it('classifies active background video processing states accurately', () => {
    expect(isVideoProcessingActive(VideoProcessingStatus.QUEUED)).toBe(true);
    expect(isVideoProcessingActive(VideoProcessingStatus.TRANSCODING)).toBe(
      true,
    );
    expect(isVideoProcessingActive(VideoProcessingStatus.READY)).toBe(false);
    expect(isVideoProcessingActive(VideoProcessingStatus.FAILED)).toBe(false);
    expect(getVideoStatusLabel(VideoProcessingStatus.READY)).toBe('Ready (HLS)');
    expect(
      formatVideoProcessingStage(
        VideoProcessingStatus.QUEUED,
        'Queued for adaptive HLS transcoding',
      ),
    ).toBe('Waiting to process');
    expect(
      formatVideoProcessingStage(
        VideoProcessingStatus.TRANSCODING,
        'Encoding HLS bitrates (54%)',
      ),
    ).toBe('Optimizing video for streaming');
    expect(
      formatVideoProcessingStage(
        VideoProcessingStatus.PACKAGING,
        'Generating poster thumbnails and uploading HLS segments',
      ),
    ).toBe('Creating thumbnail & finishing up');
  });

  it('checks the total academy video storage quota before upload initiation', () => {
    expect(isWithinVideoSizeLimit(500 * 1024 * 1024, 500 * 1024 * 1024)).toBe(
      true,
    );
    expect(isWithinVideoSizeLimit(500 * 1024 * 1024 + 1, 500 * 1024 * 1024)).toBe(
      false,
    );
    expect(isWithinVideoSizeLimit(6 * 1024 * 1024)).toBe(true);

    const GiB = 1024 ** 3;
    expect(isWithinVideoStorageQuota(2 * GiB, 18 * GiB, 20 * GiB)).toBe(true);
    expect(isWithinVideoStorageQuota(2 * GiB + 1, 18 * GiB, 20 * GiB)).toBe(
      false,
    );
    expect(isWithinVideoStorageQuota(50 * GiB, 100 * GiB, null)).toBe(true);
  });

  it('validates supported video files and plans multi-file batches cumulatively', () => {
    const GiB = 1024 ** 3;
    const makeMockFile = (
      name: string,
      size: number,
      type: string,
      lastModified = 100,
    ) =>
      ({ name, size, type, lastModified }) as unknown as File;

    expect(isSupportedVideoFile(makeMockFile('lecture.mp4', 100, 'video/mp4'))).toBe(
      true,
    );
    expect(
      isSupportedVideoFile(
        makeMockFile('recording.mkv', 100, 'application/octet-stream'),
      ),
    ).toBe(true);
    expect(isSupportedVideoFile(makeMockFile('notes.pdf', 100, 'application/pdf'))).toBe(
      false,
    );

    const twentySmall = Array.from({ length: 20 }, (_, idx) =>
      makeMockFile(`lesson-${idx + 1}.mp4`, 500 * 1024 * 1024, 'video/mp4', idx),
    );
    const allFit = planVideoUploadBatch(twentySmall, {
      enforced: true,
      usedBytes: 0,
      reservedQueueBytes: 0,
      maxStorageBytes: 20 * GiB,
    });
    expect(allFit.accepted).toHaveLength(20);
    expect(allFit.skipped).toHaveLength(0);

    const twentyOneGb = Array.from({ length: 20 }, (_, idx) =>
      makeMockFile(`module_${idx + 1}.mp4`, GiB, 'video/mp4', idx),
    );
    const partial = planVideoUploadBatch(twentyOneGb, {
      enforced: true,
      usedBytes: 5 * GiB,
      reservedQueueBytes: 0,
      maxStorageBytes: 20 * GiB,
    });
    expect(partial.accepted).toHaveLength(15);
    expect(partial.skipped).toHaveLength(5);
    expect(partial.skipped[0].reason).toMatch(/Storage full|Exceeds remaining/);

    const mixed = [
      makeMockFile('intro.mp4', GiB, 'video/mp4', 1),
      makeMockFile('intro.mp4', GiB, 'video/mp4', 1),
      makeMockFile('slides.pdf', 1024, 'application/pdf', 2),
      makeMockFile('part_2.mov', GiB, 'video/quicktime', 3),
    ];
    const mixedPlan = planVideoUploadBatch(mixed, {
      enforced: true,
      usedBytes: 0,
      reservedQueueBytes: 0,
      maxStorageBytes: 20 * GiB,
    });
    expect(mixedPlan.accepted.map((a) => a.title)).toEqual(['intro', 'part 2']);
    expect(mixedPlan.skipped).toHaveLength(2);
    expect(mixedPlan.skipped[0].reason).toContain('Already in the upload queue');
    expect(mixedPlan.skipped[1].reason).toContain('Unsupported format');

    const ossPlan = planVideoUploadBatch(twentyOneGb, {
      enforced: false,
      usedBytes: 500 * GiB,
      reservedQueueBytes: 0,
      maxStorageBytes: GiB,
    });
    expect(ossPlan.accepted).toHaveLength(20);
    expect(ossPlan.skipped).toHaveLength(0);
  });
});
