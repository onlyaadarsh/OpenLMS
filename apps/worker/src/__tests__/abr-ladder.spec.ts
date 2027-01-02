import { execFile } from 'child_process';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { describe, expect, it } from 'vitest';
import {
  buildFfmpegHlsArgs,
  canPassthroughTopRung,
  canStreamCopyAudio,
  computeOutputDimensions,
  computeStoryboardSpec,
  getDisplayDimensions,
  selectAbrLadder,
} from '../ffmpeg/abr-ladder';
import {
  generateVisualPreviews,
  probeMediaFile,
} from '../ffmpeg/media-probe';

const execFileAsync = promisify(execFile);

describe('ABR ladder and FFmpeg HLS pipeline', () => {
  it('selects non-upscaling rungs cleanly in compact (default) and full modes', () => {
    const fullHdCompact = selectAbrLadder({
      width: 1920,
      height: 1080,
      durationSeconds: 120,
      fps: 30,
      hasAudio: true,
      codecName: 'h264',
      rotationDegrees: 0,
    });
    expect(fullHdCompact.map((r) => r.name)).toEqual(['1080p', '720p', '360p']);

    const fullHdFull = selectAbrLadder(
      {
        width: 1920,
        height: 1080,
        durationSeconds: 120,
        fps: 30,
        hasAudio: true,
        codecName: 'h264',
        rotationDegrees: 0,
      },
      'full',
    );
    expect(fullHdFull.map((r) => r.name)).toEqual([
      '1080p',
      '720p',
      '480p',
      '360p',
    ]);

    const hd720 = selectAbrLadder({
      width: 1280,
      height: 720,
      durationSeconds: 120,
      fps: 30,
      hasAudio: false,
      codecName: 'h264',
      rotationDegrees: 0,
    });
    expect(hd720.map((r) => r.name)).toEqual(['720p', '360p']);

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

  it('builds cascade bilinear CRF-capped args with single shared audio and no blocking tile branch', () => {
    const aacProbe = {
      width: 1920,
      height: 1080,
      durationSeconds: 120,
      fps: 30,
      hasAudio: true,
      codecName: 'h264',
      rotationDegrees: 0,
      audioCodec: 'aac',
      audioSampleRate: 48000,
      audioChannels: 2,
      videoBitrateKbps: 1000,
    };
    expect(canStreamCopyAudio(aacProbe)).toBe(true);

    const storyboard = computeStoryboardSpec(120);
    expect(storyboard).not.toBeNull();

    const { args, audioMode, renditionsMeta } =
      buildFfmpegHlsArgs({
        inputPath: '/tmp/in.mp4',
        outputDir: '/tmp/out',
        probe: aacProbe,
        ladder: selectAbrLadder(aacProbe),
        threads: 0,
        hlsSegmentDurationSeconds: 6,
        storyboard,
      });

    expect(args).not.toContain('-threads');
    expect(args).toContain('-hls_segment_type');
    expect(args).toContain('fmp4');
    expect(args).toContain('-c:a:0');
    expect(args).toContain('copy');
    expect(args).toContain('-crf:v:0');
    expect(args.join(' ')).toContain('flags=bilinear');
    expect(args.join(' ')).not.toContain('flags=lanczos');
    expect(args.join(' ')).toContain('agroup:audio,default:yes,name:audio');
    expect(args.join(' ')).not.toContain('[storyboard]');
    expect(audioMode).toBe('copy');
    expect(renditionsMeta).toHaveLength(3);
    expect(renditionsMeta[0].playlistRelPath).toBe('v0/index.m3u8');

    // Audio-optional video omits 0:a:0
    const silent = buildFfmpegHlsArgs({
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
      threads: 0,
      hlsSegmentDurationSeconds: 6,
    });
    expect(silent.audioMode).toBe('none');
    expect(silent.args).not.toContain('0:a:0');
    expect(silent.renditionsMeta).toHaveLength(2);
  });

  it('transcodes a synthetic 10s FFmpeg video in one pass with shared audio and storyboard sprite', async () => {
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
      // Generate a 10-second 720p test video with 48kHz stereo AAC audio
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=10:size=1280x720:rate=30',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:sample_rate=48000:duration=10',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-ac',
        '2',
        '-ar',
        '48000',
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
      expect(probe.audioCodec).toBe('aac');
      expect(probe.audioSampleRate).toBe(48000);
      expect(probe.audioChannels).toBe(2);

      const ladder = selectAbrLadder(probe, 'compact');
      const storyboardSpec = computeStoryboardSpec(probe.durationSeconds);
      const { args, audioMode } = buildFfmpegHlsArgs({
        inputPath,
        outputDir: outDir,
        probe,
        ladder,
        threads: 0,
        hlsSegmentDurationSeconds: 4,
        storyboard: storyboardSpec,
      });
      expect(audioMode).toBe('copy');

      await execFileAsync('ffmpeg', args);
      const previews = await generateVisualPreviews({
        inputPath,
        outputDir: outDir,
        durationSeconds: probe.durationSeconds,
        ffmpegBin: 'ffmpeg',
        storyboardSpec,
      });

      expect(await fs.pathExists(path.join(outDir, 'master.m3u8'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'v0/index.m3u8'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'v1/index.m3u8'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'audio/index.m3u8'))).toBe(true);
      expect(
        (await fs.pathExists(path.join(outDir, 'v0/init_0.mp4'))) ||
          (await fs.pathExists(path.join(outDir, 'v0/init.mp4'))),
      ).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'v0/seg_00000.m4s'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'audio/seg_00000.m4s'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'poster.jpg'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'storyboard.jpg'))).toBe(true);
      expect(previews.thumbnailVttPath).toBeTruthy();
      expect(await fs.pathExists(path.join(outDir, 'thumbnails.vtt'))).toBe(true);

      const masterContent = await fs.readFile(
        path.join(outDir, 'master.m3u8'),
        'utf8',
      );
      expect(masterContent).toContain('#EXTM3U');
      expect(masterContent).toContain('#EXT-X-MEDIA:TYPE=AUDIO');
      expect(masterContent).toContain('audio/index.m3u8');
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

  it('enables safe top-rung H.264 passthrough and rejects unsafe sources', async () => {
    const ladder = selectAbrLadder(
      {
        width: 1920,
        height: 1080,
        durationSeconds: 300,
        fps: 30,
        hasAudio: true,
        codecName: 'h264',
        rotationDegrees: 0,
      },
      'compact',
    );
    const validSource = {
      width: 1920,
      height: 1080,
      durationSeconds: 300,
      fps: 30,
      hasAudio: true,
      codecName: 'h264',
      pixFmt: 'yuv420p',
      rotationDegrees: 0,
      videoBitrateKbps: 1200,
      maxKeyframeGapSeconds: 2,
      audioCodec: 'aac',
      audioSampleRate: 48000,
      audioChannels: 2,
    };

    expect(canPassthroughTopRung(validSource, ladder[0])).toBe(true);
    expect(canPassthroughTopRung({ ...validSource, pixFmt: 'yuv420p10le' }, ladder[0])).toBe(false);
    expect(canPassthroughTopRung({ ...validSource, codecName: 'hevc' }, ladder[0])).toBe(false);
    expect(canPassthroughTopRung({ ...validSource, rotationDegrees: 90 }, ladder[0])).toBe(false);
    expect(canPassthroughTopRung({ ...validSource, videoBitrateKbps: 12000 }, ladder[0])).toBe(false);
    expect(canPassthroughTopRung({ ...validSource, maxKeyframeGapSeconds: 15 }, ladder[0])).toBe(false);
    expect(canPassthroughTopRung({ ...validSource, width: 3360, height: 2100 }, ladder[0])).toBe(false);

    const built = buildFfmpegHlsArgs({
      inputPath: '/tmp/in.mp4',
      outputDir: '/tmp/out',
      probe: validSource,
      ladder,
      threads: 0,
      hlsSegmentDurationSeconds: 6,
      allowVideoPassthrough: true,
    });
    expect(built.videoMode).toBe('passthrough_top');
    expect(built.args).toContain('-c:v:0');
    expect(built.args).toContain('copy');
    expect(built.args).toContain('-c:v:1');
    expect(built.args).toContain('libx264');
    expect(built.args.join(' ')).not.toContain('1920:h=1080');

    let hasFfmpeg = true;
    try {
      await execFileAsync('ffmpeg', ['-version']);
    } catch {
      hasFfmpeg = false;
    }
    if (!hasFfmpeg) {
      return;
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openlms-pt-test-'));
    const inputPath = path.join(tmpDir, 'source1080.mp4');
    const outDir = path.join(tmpDir, 'hls');
    await fs.ensureDir(outDir);

    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=12:size=1920x1080:rate=30',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:sample_rate=48000:duration=12',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-g',
        '60',
        '-keyint_min',
        '60',
        '-sc_threshold',
        '0',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-ac',
        '2',
        '-ar',
        '48000',
        inputPath,
      ]);

      const probe = await probeMediaFile({
        inputPath,
        ffprobeBin: 'ffprobe',
        maxDurationSeconds: 300,
      });
      expect(probe.pixFmt).toBe('yuv420p');
      expect(probe.maxKeyframeGapSeconds).toBeLessThanOrEqual(4);

      const ptLadder = selectAbrLadder(probe, 'compact');
      const ptBuilt = buildFfmpegHlsArgs({
        inputPath,
        outputDir: outDir,
        probe,
        ladder: ptLadder,
        threads: 0,
        hlsSegmentDurationSeconds: 4,
        allowVideoPassthrough: true,
      });
      expect(ptBuilt.videoMode).toBe('passthrough_top');
      expect(ptBuilt.audioMode).toBe('copy');

      await execFileAsync('ffmpeg', ptBuilt.args);

      expect(await fs.pathExists(path.join(outDir, 'master.m3u8'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'v0/index.m3u8'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'v1/index.m3u8'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'v2/index.m3u8'))).toBe(true);
      expect(await fs.pathExists(path.join(outDir, 'audio/index.m3u8'))).toBe(true);
    } finally {
      await fs.remove(tmpDir);
    }
  }, 30_000);
});
