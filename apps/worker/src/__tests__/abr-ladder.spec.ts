import { execFile } from 'child_process';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { describe, expect, it } from 'vitest';
import {
  buildFfmpegHlsArgs,
  computeOutputDimensions,
  getDisplayDimensions,
  selectAbrLadder,
} from '../ffmpeg/abr-ladder';
import {
  generateVisualPreviews,
  probeMediaFile,
} from '../ffmpeg/media-probe';

const execFileAsync = promisify(execFile);

describe('ABR ladder and FFmpeg HLS pipeline', () => {
  it('selects non-upscaling rungs cleanly for 1080p, 720p, and small sources', () => {
    const fullHd = selectAbrLadder({
      width: 1920,
      height: 1080,
      durationSeconds: 120,
      fps: 30,
      hasAudio: true,
      codecName: 'h264',
      rotationDegrees: 0,
    });
    expect(fullHd.map((r) => r.name)).toEqual(['1080p', '720p', '480p', '360p']);

    const hd720 = selectAbrLadder({
      width: 1280,
      height: 720,
      durationSeconds: 120,
      fps: 30,
      hasAudio: false,
      codecName: 'h264',
      rotationDegrees: 0,
    });
    expect(hd720.map((r) => r.name)).toEqual(['720p', '480p', '360p']);

    const tiny = selectAbrLadder({
      width: 426,
      height: 240,
      durationSeconds: 10,
      fps: 24,
      hasAudio: true,
      codecName: 'vp9',
      rotationDegrees: 0,
    });
    expect(tiny.map((r) => r.name)).toEqual(['source']);
    expect(tiny[0].targetHeight).toBe(240);
  });

  it('respects mobile portrait rotation metadata when computing display dimensions', () => {
    const display = getDisplayDimensions({
      width: 1920,
      height: 1080,
      rotationDegrees: 90,
    });
    expect(display).toEqual({ width: 1080, height: 1920 });

    const scaled = computeOutputDimensions(1080, 1920, 720);
    expect(scaled).toEqual({ width: 720, height: 1280 });
  });

  it('builds audio-optional fMP4 FFmpeg arguments cleanly', () => {
    const { args, renditionsMeta } = buildFfmpegHlsArgs({
      inputPath: '/tmp/in.mp4',
      outputDir: '/tmp/out',
      probe: {
        width: 1280,
        height: 720,
        durationSeconds: 45,
        fps: 30,
        hasAudio: false,
        codecName: 'h264',
        rotationDegrees: 0,
      },
      ladder: selectAbrLadder({
        width: 1280,
        height: 720,
        durationSeconds: 45,
        fps: 30,
        hasAudio: false,
        codecName: 'h264',
        rotationDegrees: 0,
      }),
      threads: 2,
      hlsSegmentDurationSeconds: 6,
    });

    expect(args).toContain('-hls_segment_type');
    expect(args).toContain('fmp4');
    expect(args).not.toContain('0:a:0');
    expect(renditionsMeta).toHaveLength(3);
    expect(renditionsMeta[0].playlistRelPath).toBe('v0/index.m3u8');
  });

  it('transcodes a synthetic FFmpeg video into playable fMP4 HLS segments and poster image', async () => {
    let hasFfmpeg = true;
    try {
      await execFileAsync('ffmpeg', ['-version']);
    } catch {
      hasFfmpeg = false;
    }
    if (!hasFfmpeg) {
      return;
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openlms-ffmpeg-test-'));
    const inputPath = path.join(tmpDir, 'synthetic.mp4');
    const outDir = path.join(tmpDir, 'hls');
    await fs.ensureDir(outDir);

    try {
      // Generate a 2-second 720p test video with sine-wave audio
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=2:size=1280x720:rate=30',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=2',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        inputPath,
      ]);

      const probe = await probeMediaFile({
        inputPath,
        ffprobeBin: 'ffprobe',
        maxDurationSeconds: 300,
      });
      expect(probe.width).toBe(1280);
      expect(probe.height).toBe(720);
      expect(probe.hasAudio).toBe(true);

      const ladder = selectAbrLadder(probe);
      const { args } = buildFfmpegHlsArgs({
        inputPath,
        outputDir: outDir,
        probe,
        ladder,
        threads: 1,
        hlsSegmentDurationSeconds: 2,
      });

      await execFileAsync('ffmpeg', args);
      await generateVisualPreviews({
        inputPath,
        outputDir: outDir,
        durationSeconds: probe.durationSeconds,
        ffmpegBin: 'ffmpeg',
      });

      expect(await fs.pathExists(path.join(outDir, 'master.m3u8'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'v0/index.m3u8'))).toBe(true);
      expect(
        (await fs.pathExists(path.join(outDir, 'v0/init_0.mp4'))) ||
          (await fs.pathExists(path.join(outDir, 'v0/init.mp4'))),
      ).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'v0/seg_00000.m4s'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'poster.jpg'))).toBe(true);

      const masterContent = await fs.readFile(
        path.join(outDir, 'master.m3u8'),
        'utf8',
      );
      expect(masterContent).toContain('#EXTM3U');
      expect(masterContent).toContain('v0/index.m3u8');

      const variantContent = await fs.readFile(
        path.join(outDir, 'v0/index.m3u8'),
        'utf8',
      );
      expect(variantContent).toContain('#EXT-X-MAP:URI="');
    } finally {
      await fs.remove(tmpDir);
    }
  }, 30_000);
});
