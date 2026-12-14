import { execFile } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import { promisify } from 'util';
import { UnrecoverableError } from 'bullmq';
import { MediaProbeResult } from './abr-ladder';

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

  return {
    width: Number(videoStream.width),
    height: Number(videoStream.height),
    durationSeconds,
    fps: parseFps(videoStream.avg_frame_rate || videoStream.r_frame_rate),
    hasAudio: Boolean(audioStream),
    codecName: String(videoStream.codec_name || 'unknown'),
    rotationDegrees,
  };
}

export async function generateVisualPreviews(params: {
  inputPath: string;
  outputDir: string;
  durationSeconds: number;
  ffmpegBin: string;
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

  // Generate 5-column storyboard sprite + WebVTT cues for videos >= 8s
  if (params.durationSeconds < 8) {
    return { posterPath };
  }

  const intervalSeconds = Math.max(5, Math.ceil(params.durationSeconds / 25));
  const cols = 5;
  const thumbW = 160;
  const thumbH = 90;
  const count = Math.max(1, Math.min(25, Math.floor(params.durationSeconds / intervalSeconds)));
  const rows = Math.max(1, Math.ceil(count / cols));

  const storyboardPath = path.join(params.outputDir, 'storyboard.jpg');
  const thumbnailVttPath = path.join(params.outputDir, 'thumbnails.vtt');

  try {
    await execFileAsync(params.ffmpegBin, [
      '-y',
      '-i',
      params.inputPath,
      '-vf',
      `fps=1/${intervalSeconds},scale=${thumbW}:${thumbH}:force_original_aspect_ratio=decrease,pad=${thumbW}:${thumbH}:(ow-iw)/2:(oh-ih)/2,tile=${cols}x${rows}`,
      '-frames:v',
      '1',
      '-q:v',
      '5',
      storyboardPath,
    ]);

    if (await fs.pathExists(storyboardPath)) {
      const cues: string[] = ['WEBVTT', ''];
      for (let idx = 0; idx < count; idx++) {
        const start = idx * intervalSeconds;
        const end = Math.min(params.durationSeconds, (idx + 1) * intervalSeconds);
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        cues.push(
          `${formatVttTimestamp(start)} --> ${formatVttTimestamp(end)}`,
          `storyboard.jpg#xywh=${col * thumbW},${row * thumbH},${thumbW},${thumbH}`,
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
