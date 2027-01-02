import type {
  AbrLadderMode,
  FfmpegPreset,
  FfmpegScaleFlags,
} from '../config';

export interface MediaProbeResult {
  width: number;
  height: number;
  durationSeconds: number;
  fps: number;
  hasAudio: boolean;
  codecName: string;
  rotationDegrees: number;
  audioCodec?: string;
  audioSampleRate?: number;
  audioChannels?: number;
  audioBitrateKbps?: number;
  videoBitrateKbps?: number;
  pixFmt?: string;
  maxKeyframeGapSeconds?: number;
}

export interface StoryboardSpec {
  intervalSeconds: number;
  cols: number;
  rows: number;
  count: number;
  thumbW: number;
  thumbH: number;
}

export interface AbrRungSpec {
  name: '1080p' | '720p' | '480p' | '360p' | 'source';
  targetHeight: number;
  videoBitrateKbps: number;
  maxrateKbps: number;
  bufsizeKbps: number;
  audioBitrateKbps: number;
  profile: 'high' | 'main' | 'baseline';
}

const FULL_LADDER: AbrRungSpec[] = [
  {
    name: '1080p',
    targetHeight: 1080,
    videoBitrateKbps: 5000,
    maxrateKbps: 5350,
    bufsizeKbps: 7500,
    audioBitrateKbps: 128,
    profile: 'high',
  },
  {
    name: '720p',
    targetHeight: 720,
    videoBitrateKbps: 2800,
    maxrateKbps: 2996,
    bufsizeKbps: 4200,
    audioBitrateKbps: 128,
    profile: 'main',
  },
  {
    name: '480p',
    targetHeight: 480,
    videoBitrateKbps: 1400,
    maxrateKbps: 1498,
    bufsizeKbps: 2100,
    audioBitrateKbps: 128,
    profile: 'main',
  },
  {
    name: '360p',
    targetHeight: 360,
    videoBitrateKbps: 800,
    maxrateKbps: 856,
    bufsizeKbps: 1200,
    audioBitrateKbps: 128,
    profile: 'baseline',
  },
];

const COMPACT_LADDER: AbrRungSpec[] = FULL_LADDER.filter(
  (rung) => rung.name !== '480p',
);

export function computeStoryboardSpec(
  durationSeconds: number,
): StoryboardSpec | null {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 8) {
    return null;
  }
  const intervalSeconds = Math.max(5, Math.ceil(durationSeconds / 25));
  const cols = 5;
  const thumbW = 160;
  const thumbH = 90;
  const count = Math.max(
    1,
    Math.min(25, Math.floor(durationSeconds / intervalSeconds)),
  );
  const rows = Math.max(1, Math.ceil(count / cols));
  return { intervalSeconds, cols, rows, count, thumbW, thumbH };
}

export function canStreamCopyAudio(probe: MediaProbeResult): boolean {
  if (!probe.hasAudio) return false;
  const codec = (probe.audioCodec || '').toLowerCase();
  const sampleRate = Number(probe.audioSampleRate || 0);
  const channels = Number(probe.audioChannels || 0);
  return (
    codec === 'aac' &&
    (sampleRate === 48000 || sampleRate === 44100) &&
    channels >= 1 &&
    channels <= 2
  );
}

/**
 * Returns true when the source video itself is already safe to serve directly as
 * the top HLS fMP4 rendition via `-c:v:0 copy` (no re-encode of 1080p/720p).
 */
export function canPassthroughTopRung(
  probe: MediaProbeResult,
  topRung: AbrRungSpec,
): boolean {
  if ((probe.codecName || '').toLowerCase() !== 'h264') return false;
  if ((probe.pixFmt || '').toLowerCase() !== 'yuv420p') return false;
  if (Math.abs(probe.rotationDegrees || 0) % 180 !== 0) return false;

  const display = getDisplayDimensions(probe);
  const isPortrait = display.height > display.width;
  const maxWidth = isPortrait ? 1080 : 1920;
  const maxHeight = isPortrait ? 1920 : 1080;
  if (display.width > maxWidth || display.height > maxHeight) return false;

  // Ensure the source actually matches the top rung resolution cleanly (avoiding e.g. 1600x900 mismatch)
  const minorOrHeight = isPortrait ? display.width : display.height;
  if (topRung.name !== 'source' && minorOrHeight !== topRung.targetHeight) {
    return false;
  }

  // Reject bloated raw camera uploads so learners don't stream huge files
  if (
    probe.videoBitrateKbps &&
    probe.videoBitrateKbps > Math.round(topRung.maxrateKbps * 1.25)
  ) {
    return false;
  }

  // Require reasonable GOP spacing so HLS segment boundaries cut cleanly
  if (
    probe.durationSeconds > 10 &&
    (probe.maxKeyframeGapSeconds === undefined ||
      probe.maxKeyframeGapSeconds > 8)
  ) {
    return false;
  }

  return true;
}

export function getDisplayDimensions(probe: {
  width: number;
  height: number;
  rotationDegrees?: number;
}): { width: number; height: number } {
  const rot = Math.abs(probe.rotationDegrees || 0) % 180;
  if (rot === 90) {
    return { width: probe.height, height: probe.width };
  }
  return { width: probe.width, height: probe.height };
}

/**
 * Selects an adaptive bitrate ladder without upscaling above the source resolution.
 */
export function selectAbrLadder(
  probe: MediaProbeResult,
  mode: AbrLadderMode = 'compact',
): AbrRungSpec[] {
  const display = getDisplayDimensions(probe);
  const referenceHeight =
    Math.min(display.width, display.height) === display.width
      ? // Portrait mobile video: constrain by horizontal minor axis vs 720/1080p equivalent
        display.width
      : display.height;

  const baseLadder = mode === 'full' ? FULL_LADDER : COMPACT_LADDER;
  const matched = baseLadder.filter(
    (rung) => rung.targetHeight <= referenceHeight,
  );

  if (matched.length > 0) {
    return matched;
  }

  // Fallback for sub-360p screen captures: preserve even height cleanly
  const safeHeight = Math.max(144, Math.floor(display.height / 2) * 2);
  return [
    {
      name: 'source',
      targetHeight: safeHeight,
      videoBitrateKbps: 600,
      maxrateKbps: 642,
      bufsizeKbps: 900,
      audioBitrateKbps: 128,
      profile: 'baseline',
    },
  ];
}

export function computeOutputDimensions(
  displayWidth: number,
  displayHeight: number,
  targetMinorOrHeight: number,
): { width: number; height: number } {
  const isPortrait = displayHeight > displayWidth;
  if (isPortrait) {
    const outW = Math.max(2, Math.floor(targetMinorOrHeight / 2) * 2);
    const outH = Math.max(
      2,
      Math.floor(((outW * displayHeight) / displayWidth) / 2) * 2,
    );
    return { width: outW, height: outH };
  }

  const outH = Math.max(2, Math.floor(targetMinorOrHeight / 2) * 2);
  const outW = Math.max(
    2,
    Math.floor(((outH * displayWidth) / displayHeight) / 2) * 2,
  );
  return { width: outW, height: outH };
}

export function buildFfmpegHlsArgs(params: {
  inputPath: string;
  outputDir: string;
  probe: MediaProbeResult;
  ladder: AbrRungSpec[];
  threads: number;
  hlsSegmentDurationSeconds: number;
  preset?: FfmpegPreset;
  scaleFlags?: FfmpegScaleFlags;
  crf?: number;
  allowVideoPassthrough?: boolean;
  storyboard?: StoryboardSpec | null;
}): {
  args: string[];
  videoMode: 'passthrough_top' | 'encode_all';
  audioMode: 'none' | 'copy' | 'encode_shared';
  storyboardOutputPath?: string;
  renditionsMeta: Array<{
    name: string;
    width: number;
    height: number;
    bandwidthBps: number;
    codecs: string;
    playlistRelPath: string;
  }>;
} {
  const {
    inputPath,
    outputDir,
    probe,
    ladder,
    threads,
    hlsSegmentDurationSeconds,
    preset = 'veryfast',
    scaleFlags = 'bilinear',
    crf = 24,
    allowVideoPassthrough = false,
    storyboard = null,
  } = params;
  const display = getDisplayDimensions(probe);
  const fps = Math.max(15, Math.min(60, Math.round(probe.fps || 30)));
  const keyframeSeconds = Math.max(2, Math.min(6, hlsSegmentDurationSeconds));
  const gopSize = Math.max(fps * 2, Math.round(fps * keyframeSeconds));

  // Cascade downscaling: scale source once to highest *encoded* rung, then step down
  const sortedLadder = [...ladder].sort(
    (a, b) => b.targetHeight - a.targetHeight,
  );
  const passthroughTop =
    allowVideoPassthrough && canPassthroughTopRung(probe, sortedLadder[0]);
  const videoMode: 'passthrough_top' | 'encode_all' = passthroughTop
    ? 'passthrough_top'
    : 'encode_all';

  const dimsByIndex = sortedLadder.map((rung, idx) =>
    idx === 0 && passthroughTop
      ? { width: display.width, height: display.height }
      : computeOutputDimensions(display.width, display.height, rung.targetHeight),
  );

  const encodeStartIndex = passthroughTop ? 1 : 0;
  const filterParts: string[] = [];

  if (encodeStartIndex < sortedLadder.length) {
    const firstEncodeDims = dimsByIndex[encodeStartIndex];
    if (
      display.width === firstEncodeDims.width &&
      display.height === firstEncodeDims.height
    ) {
      filterParts.push(`[0:v]format=yuv420p[base${encodeStartIndex}]`);
    } else {
      filterParts.push(
        `[0:v]scale=w=${firstEncodeDims.width}:h=${firstEncodeDims.height}:flags=${scaleFlags},format=yuv420p[base${encodeStartIndex}]`,
      );
    }

    for (let idx = encodeStartIndex; idx < sortedLadder.length; idx += 1) {
      const hasLowerRung = idx < sortedLadder.length - 1;
      if (hasLowerRung) {
        filterParts.push(`[base${idx}]split=2[vout${idx}][next${idx}]`);
        const nextDims = dimsByIndex[idx + 1];
        filterParts.push(
          `[next${idx}]scale=w=${nextDims.width}:h=${nextDims.height}:flags=${scaleFlags}[base${idx + 1}]`,
        );
      } else {
        filterParts.push(`[base${idx}]null[vout${idx}]`);
      }
    }
  }

  const filterComplex = filterParts.join(';');

  const args: string[] = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-progress',
    'pipe:1',
    '-nostats',
  ];

  if (threads > 0 && encodeStartIndex < sortedLadder.length) {
    args.push('-threads', String(threads));
  }

  args.push('-i', inputPath);
  if (filterComplex) {
    args.push('-filter_complex', filterComplex);
  }

  const renditionsMeta: Array<{
    name: string;
    width: number;
    height: number;
    bandwidthBps: number;
    codecs: string;
    playlistRelPath: string;
  }> = [];

  const varStreamMapEntries: string[] = [];
  const copyAudio = canStreamCopyAudio(probe);
  const audioMode: 'none' | 'copy' | 'encode_shared' = !probe.hasAudio
    ? 'none'
    : copyAudio
      ? 'copy'
      : 'encode_shared';
  const sharedAudioBitrateKbps = !probe.hasAudio
    ? 0
    : copyAudio
      ? Math.max(64, Math.min(256, Math.round(probe.audioBitrateKbps || 128)))
      : 128;

  sortedLadder.forEach((rung, idx) => {
    const dims = dimsByIndex[idx];
    const effectiveMaxrateKbps =
      probe.videoBitrateKbps && probe.videoBitrateKbps > 0
        ? Math.min(
            rung.maxrateKbps,
            Math.max(400, Math.round(probe.videoBitrateKbps * 1.25)),
          )
        : rung.maxrateKbps;
    const effectiveBufsizeKbps = Math.max(
      effectiveMaxrateKbps,
      Math.round(effectiveMaxrateKbps * 1.5),
    );

    if (idx === 0 && passthroughTop) {
      args.push('-map', '0:v:0', `-c:v:${idx}`, 'copy');
    } else {
      args.push('-map', `[vout${idx}]`);
      args.push(
        `-c:v:${idx}`,
        'libx264',
        `-profile:v:${idx}`,
        rung.profile,
        `-preset:v:${idx}`,
        preset,
        `-crf:v:${idx}`,
        String(crf),
        `-maxrate:v:${idx}`,
        `${effectiveMaxrateKbps}k`,
        `-bufsize:v:${idx}`,
        `${effectiveBufsizeKbps}k`,
        `-g:v:${idx}`,
        String(gopSize),
        `-keyint_min:v:${idx}`,
        String(gopSize),
        `-sc_threshold:v:${idx}`,
        '0',
        `-force_key_frames:v:${idx}`,
        `expr:gte(t,n_forced*${keyframeSeconds})`,
      );
    }

    if (probe.hasAudio) {
      varStreamMapEntries.push(`v:${idx},agroup:audio,name:v${idx}`);
    } else {
      varStreamMapEntries.push(`v:${idx},name:v${idx}`);
    }

    const videoBpsKbps =
      idx === 0 && passthroughTop
        ? Math.max(400, Math.round(probe.videoBitrateKbps || rung.videoBitrateKbps))
        : Math.min(rung.videoBitrateKbps, effectiveMaxrateKbps);
    const totalBitrateBps = (videoBpsKbps + sharedAudioBitrateKbps) * 1000;

    renditionsMeta.push({
      name: rung.name,
      width: dims.width,
      height: dims.height,
      bandwidthBps: totalBitrateBps,
      codecs: probe.hasAudio ? 'avc1.640028,mp4a.40.2' : 'avc1.640028',
      playlistRelPath: `v${idx}/index.m3u8`,
    });
  });

  // Single shared HLS audio rendition (cuts audio encoding CPU by 75% vs encoding per rung)
  if (probe.hasAudio) {
    args.push('-map', '0:a:0');
    if (copyAudio) {
      args.push('-c:a:0', 'copy');
    } else {
      args.push(
        '-c:a:0',
        'aac',
        '-b:a:0',
        '128k',
        '-ar:a:0',
        '48000',
        '-ac:a:0',
        '2',
      );
    }
    varStreamMapEntries.push('a:0,agroup:audio,default:yes,name:audio');
  }

  args.push(
    '-f',
    'hls',
    '-hls_time',
    String(hlsSegmentDurationSeconds),
    '-hls_playlist_type',
    'vod',
    '-hls_flags',
    'independent_segments',
    '-hls_segment_type',
    'fmp4',
    '-hls_fmp4_init_filename',
    'init.mp4',
    '-hls_segment_filename',
    `${outputDir}/%v/seg_%05d.m4s`,
    '-master_pl_name',
    'master.m3u8',
    '-var_stream_map',
    varStreamMapEntries.join(' '),
    `${outputDir}/%v/index.m3u8`,
  );

  // Note: storyboard.jpg is generated separately with `-skip_frame nokey` to prevent
  // FFmpeg `split + tile=5x5` backpressure deadlocks on long videos.
  void storyboard;
  return { args, videoMode, audioMode, renditionsMeta };
}
