import { execFile } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import { promisify } from 'util';
import { UnrecoverableError } from 'bullmq';
import {
  computeStoryboardSpec,
  type MediaProbeResult,
  type StoryboardSpec,
} from './abr-ladder';

const execFileAsync = promisify(execFile);

function parseFps(rate?: string): number {
  if (!rate) return 30;
  const [numStr, denStr] = rate.split('/');
  const num = Number(numStr);
  const den = Number(denStr || 1);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
    return 30;
  }
  const fps = num / den;
  return fps > 0 && fps <= 120 ? Math.round(fps * 100) / 100 : 30;
}

function formatVttTimestamp(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  const ms = Math.round((totalSeconds - Math.floor(totalSeconds)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export async function probeMediaFile(params: {
  inputPath: string;
  ffprobeBin: string;
  maxDurationSeconds: number;
}): Promise<MediaProbeResult> {
  let stdout: string;
  try {
    const result = await execFileAsync(
      params.ffprobeBin,
      [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        params.inputPath,
      ],
      { maxBuffer: 4 * 1024 * 1024 },
    );
    stdout = result.stdout;
  } catch (err) {
    throw new UnrecoverableError(
      `Failed to inspect uploaded video file: ${err instanceof Error ? err.message : 'invalid media container'}`,
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new UnrecoverableError('Invalid ffprobe metadata output');
  }

  const streams: any[] = Array.isArray(parsed?.streams) ? parsed.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new UnrecoverableError(
      'Uploaded file does not contain a valid video stream',
    );
  }

  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const durationSeconds = Number(
    parsed?.format?.duration || videoStream.duration || 0,
  );
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new UnrecoverableError(
      'Video duration is missing or zero; file appears corrupted',
    );
  }
  if (durationSeconds > params.maxDurationSeconds) {
    throw new UnrecoverableError(
      `Video duration (${Math.round(durationSeconds)}s) exceeds the ${params.maxDurationSeconds}s workspace limit`,
    );
  }

  let rotationDegrees = Number(videoStream.tags?.rotate || 0);
  if (!rotationDegrees && Array.isArray(videoStream.side_data_list)) {
    const displayMatrix = videoStream.side_data_list.find(
      (sd: any) => typeof sd.rotation === 'number',
    );
    if (displayMatrix) {
      rotationDegrees = Number(displayMatrix.rotation || 0);
    }
  }

  const videoBitrateRaw = Number(
    videoStream.bit_rate || parsed?.format?.bit_rate || 0,
  );
  const audioBitrateRaw = Number(audioStream?.bit_rate || 0);
  const pixFmt = String(videoStream.pix_fmt || '').toLowerCase() || undefined;
  const codecName = String(videoStream.codec_name || 'unknown');

  // Inspect keyframe spacing on the first 30s (packet-level, no frame decode, <20ms)
  // so we only stream-copy H.264 top rungs when HLS segment boundaries stay crisp.
  let maxKeyframeGapSeconds: number | undefined;
  if (
    codecName.toLowerCase() === 'h264' &&
    pixFmt === 'yuv420p' &&
    durationSeconds > 10
  ) {
    maxKeyframeGapSeconds = await probeMaxKeyframeGapSeconds({
      inputPath: params.inputPath,
      ffprobeBin: params.ffprobeBin,
    });
  }

  return {
    width: Number(videoStream.width),
    height: Number(videoStream.height),
    durationSeconds,
    fps: parseFps(videoStream.avg_frame_rate || videoStream.r_frame_rate),
    hasAudio: Boolean(audioStream),
    codecName,
    rotationDegrees,
    pixFmt,
    ...(maxKeyframeGapSeconds !== undefined ? { maxKeyframeGapSeconds } : {}),
    ...(audioStream
      ? {
          audioCodec: String(audioStream.codec_name || '').toLowerCase(),
          audioSampleRate: Number(audioStream.sample_rate || 0) || undefined,
          audioChannels: Number(audioStream.channels || 0) || undefined,
          audioBitrateKbps:
            audioBitrateRaw > 0
              ? Math.round(audioBitrateRaw / 1000)
              : undefined,
        }
      : {}),
    ...(videoBitrateRaw > 0
      ? { videoBitrateKbps: Math.round(videoBitrateRaw / 1000) }
      : {}),
  };
}

async function probeMaxKeyframeGapSeconds(params: {
  inputPath: string;
  ffprobeBin: string;
}): Promise<number | undefined> {
  try {
    const { stdout } = await execFileAsync(
      params.ffprobeBin,
      [
        '-v',
        'quiet',
        '-select_streams',
        'v:0',
        '-read_intervals',
        '%+30',
        '-show_entries',
        'packet=pts_time,flags',
        '-of',
        'csv=p=0',
        params.inputPath,
      ],
      { maxBuffer: 2 * 1024 * 1024 },
    );

    const keyframeTimes: number[] = [];
    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const [ptsStr, flags = ''] = line.split(',');
      if (!flags.includes('K')) continue;
      const pts = Number(ptsStr);
      if (Number.isFinite(pts) && pts >= 0) {
        keyframeTimes.push(pts);
      }
    }

    if (keyframeTimes.length < 2) {
      return undefined;
    }

    keyframeTimes.sort((a, b) => a - b);
    let maxGap = 0;
    for (let i = 1; i < keyframeTimes.length; i += 1) {
      maxGap = Math.max(maxGap, keyframeTimes[i] - keyframeTimes[i - 1]);
    }
    return Math.round(maxGap * 100) / 100;
  } catch {
    return undefined;
  }
}

export async function generateVisualPreviews(params: {
  inputPath: string;
  outputDir: string;
  durationSeconds: number;
  ffmpegBin: string;
  storyboardSpec?: StoryboardSpec | null;
}): Promise<{
  posterPath: string;
  storyboardPath?: string;
  thumbnailVttPath?: string;
}> {
  const posterPath = path.join(params.outputDir, 'poster.jpg');
  const posterTimestamp = Math.max(
    0,
    Math.min(params.durationSeconds * 0.1, 3),
  );

  await execFileAsync(params.ffmpegBin, [
    '-y',
    '-ss',
    posterTimestamp.toFixed(2),
    '-i',
    params.inputPath,
    '-frames:v',
    '1',
    '-vf',
    'scale=w=1280:h=-2:force_original_aspect_ratio=decrease',
    '-q:v',
    '4',
    posterPath,
  ]);

  const spec =
    params.storyboardSpec !== undefined
      ? params.storyboardSpec
      : computeStoryboardSpec(params.durationSeconds);

  if (!spec) {
    return { posterPath };
  }

  const storyboardPath = path.join(params.outputDir, 'storyboard.jpg');
  const thumbnailVttPath = path.join(params.outputDir, 'thumbnails.vtt');

  try {
    // Prefer storyboard already emitted in the single-pass HLS encode (zero second decode)
    if (!(await fs.pathExists(storyboardPath))) {
      // Fallback: keyframe-only decode skips P/B frames for ~10x faster sprite generation
      await execFileAsync(params.ffmpegBin, [
        '-y',
        '-skip_frame',
        'nokey',
        '-i',
        params.inputPath,
        '-vf',
        `fps=1/${spec.intervalSeconds},scale=${spec.thumbW}:${spec.thumbH}:force_original_aspect_ratio=decrease,pad=${spec.thumbW}:${spec.thumbH}:(ow-iw)/2:(oh-ih)/2,tile=${spec.cols}x${spec.rows}`,
        '-frames:v',
        '1',
        '-q:v',
        '5',
        '-update',
        '1',
        storyboardPath,
      ]);
    }

    if (await fs.pathExists(storyboardPath)) {
      const cues: string[] = ['WEBVTT', ''];
      for (let idx = 0; idx < spec.count; idx++) {
        const start = idx * spec.intervalSeconds;
        const end = Math.min(
          params.durationSeconds,
          (idx + 1) * spec.intervalSeconds,
        );
        const col = idx % spec.cols;
        const row = Math.floor(idx / spec.cols);
        cues.push(
          `${formatVttTimestamp(start)} --> ${formatVttTimestamp(end)}`,
          `storyboard.jpg#xywh=${col * spec.thumbW},${row * spec.thumbH},${spec.thumbW},${spec.thumbH}`,
          '',
        );
      }
      await fs.writeFile(thumbnailVttPath, cues.join('\n'), 'utf8');
      return { posterPath, storyboardPath, thumbnailVttPath };
    }
  } catch {
    // Storyboard previews are best-effort and must not fail video publication
  }

  return { posterPath };
}
