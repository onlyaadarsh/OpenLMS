export interface MediaProbeResult {
  width: number;
  height: number;
  durationSeconds: number;
  fps: number;
  hasAudio: boolean;
  codecName: string;
  rotationDegrees: number;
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

const DEFAULT_LADDER: AbrRungSpec[] = [
  {
    name: '1080p',
    targetHeight: 1080,
    videoBitrateKbps: 5000,
    maxrateKbps: 5350,
    bufsizeKbps: 7500,
    audioBitrateKbps: 192,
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
    audioBitrateKbps: 96,
    profile: 'baseline',
  },
];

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
export function selectAbrLadder(probe: MediaProbeResult): AbrRungSpec[] {
  const display = getDisplayDimensions(probe);
  const referenceHeight = Math.min(display.width, display.height) === display.width
    ? // Portrait mobile video: constrain by horizontal minor axis vs 720/1080p equivalent
      display.width
    : display.height;

  const matched = DEFAULT_LADDER.filter(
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
      audioBitrateKbps: 96,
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
}): {
  args: string[];
  renditionsMeta: Array<{
    name: string;
    width: number;
    height: number;
    bandwidthBps: number;
    codecs: string;
    playlistRelPath: string;
  }>;
} {
  const { inputPath, outputDir, probe, ladder, threads, hlsSegmentDurationSeconds } =
    params;
  const display = getDisplayDimensions(probe);
  const fps = Math.max(15, Math.min(60, Math.round(probe.fps || 30)));
  const gopSize = fps * 2; // Keyframe every 2 seconds for smooth ABR switching

  const splitOutputs = ladder.map((_, idx) => `[v${idx}]`).join('');
  const scaleFilters = ladder.map((rung, idx) => {
    const dims = computeOutputDimensions(
      display.width,
      display.height,
      rung.targetHeight,
    );
    return `[v${idx}]scale=w=${dims.width}:h=${dims.height}:flags=lanczos,format=yuv420p[vout${idx}]`;
  });

  const filterComplex = `[0:v]split=${ladder.length}${splitOutputs};${scaleFilters.join(';')}`;

  const args: string[] = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-progress',
    'pipe:1',
    '-nostats',
  ];

  if (threads > 0) {
    args.push('-threads', String(threads));
  }

  args.push('-i', inputPath, '-filter_complex', filterComplex);

  const renditionsMeta: Array<{
    name: string;
    width: number;
    height: number;
    bandwidthBps: number;
    codecs: string;
    playlistRelPath: string;
  }> = [];

  const varStreamMapEntries: string[] = [];

  ladder.forEach((rung, idx) => {
    const dims = computeOutputDimensions(
      display.width,
      display.height,
      rung.targetHeight,
    );

    args.push('-map', `[vout${idx}]`);
    args.push(
      `-c:v:${idx}`,
      'libx264',
      `-profile:v:${idx}`,
      rung.profile,
      `-preset:v:${idx}`,
      'veryfast',
      `-b:v:${idx}`,
      `${rung.videoBitrateKbps}k`,
      `-maxrate:v:${idx}`,
      `${rung.maxrateKbps}k`,
      `-bufsize:v:${idx}`,
      `${rung.bufsizeKbps}k`,
      `-g:v:${idx}`,
      String(gopSize),
      `-keyint_min:v:${idx}`,
      String(gopSize),
      `-sc_threshold:v:${idx}`,
      '0',
      `-force_key_frames:v:${idx}`,
      'expr:gte(t,n_forced*2)',
    );

    if (probe.hasAudio) {
      args.push('-map', '0:a:0');
      args.push(
        `-c:a:${idx}`,
        'aac',
        `-b:a:${idx}`,
        `${rung.audioBitrateKbps}k`,
        `-ar:a:${idx}`,
        '48000',
        `-ac:a:${idx}`,
        '2',
      );
      varStreamMapEntries.push(`v:${idx},a:${idx},name:v${idx}`);
    } else {
      varStreamMapEntries.push(`v:${idx},name:v${idx}`);
    }

    const totalBitrateBps =
      (rung.videoBitrateKbps + (probe.hasAudio ? rung.audioBitrateKbps : 0)) *
      1000;

    renditionsMeta.push({
      name: rung.name,
      width: dims.width,
      height: dims.height,
      bandwidthBps: totalBitrateBps,
      codecs: probe.hasAudio ? 'avc1.640028,mp4a.40.2' : 'avc1.640028',
      playlistRelPath: `v${idx}/index.m3u8`,
    });
  });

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

  return { args, renditionsMeta };
}
