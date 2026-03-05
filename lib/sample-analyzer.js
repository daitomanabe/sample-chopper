import { readdir, open } from 'fs/promises';
import path from 'path';

/**
 * Parse WAV header from the first 44 bytes of a file.
 * Returns: { sampleRate, channels, bitsPerSample, dataChunkSize, totalSamples, duration }
 */
function parseWavHeader(buffer) {
  const numChannels = buffer.readUInt16LE(22);
  const sampleRate = buffer.readUInt32LE(24);
  const bitsPerSample = buffer.readUInt16LE(34);
  const dataChunkSize = buffer.readUInt32LE(40);
  const totalSamples = dataChunkSize / (numChannels * bitsPerSample / 8);
  const duration = totalSamples / sampleRate;

  return { sampleRate, channels: numChannels, bitsPerSample, dataChunkSize, totalSamples, duration };
}

/**
 * Detect BPM from a filename.
 * - RJE3 series: match `_173bpm_` -> BPM=173
 * - RJE series: match `_170BPM_` -> BPM=170
 * - RJE2 series: no BPM in filename, detect from duration (8-bar loops)
 */
function detectBpm(filename, duration) {
  // Try to match BPM pattern in filename (case-insensitive)
  const bpmMatch = filename.match(/_(\d+)[Bb][Pp][Mm]_/);
  if (bpmMatch) {
    return parseInt(bpmMatch[1], 10);
  }

  // RJE2 files: no BPM in filename, detect from duration
  // Try all candidate BPMs and bar counts, pick the combination with smallest error
  const candidateBpms = [170, 173, 175];
  let bestBpm = candidateBpms[0];
  let bestDiff = Infinity;

  for (const bpm of candidateBpms) {
    const barDuration = 4 * 60 / bpm;
    const estimatedBars = Math.round(duration / barDuration);
    if (estimatedBars < 1) continue;
    const expectedDuration = estimatedBars * barDuration;
    const diff = Math.abs(duration - expectedDuration);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestBpm = bpm;
    }
  }

  return bestBpm;
}

/**
 * Extract the series name from a filename (RJE, RJE2, RJE3).
 */
function extractSeries(filename) {
  const match = filename.match(/^(RJE\d*)/i);
  return match ? match[1].toUpperCase() : 'UNKNOWN';
}

/**
 * Extract the trailing number from a filename for sorting, e.g. "...01.wav" -> 1
 */
function extractNumber(filename) {
  const match = filename.match(/(\d+)\.wav$/i);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * Analyze all .wav files in the given samples directory.
 * Returns an array of objects sorted by series then by number:
 *   { filename, series, bpm, bars, duration, sampleRate, channels }
 */
export async function analyzeSamples(samplesDir) {
  const resolvedDir = path.resolve(samplesDir);
  const files = await readdir(resolvedDir);
  const wavFiles = files.filter(f => f.toLowerCase().endsWith('.wav'));

  const results = [];

  for (const filename of wavFiles) {
    const filePath = path.join(resolvedDir, filename);
    const fileHandle = await open(filePath, 'r');

    try {
      const headerBuffer = Buffer.alloc(44);
      await fileHandle.read(headerBuffer, 0, 44, 0);

      const { sampleRate, channels, duration } = parseWavHeader(headerBuffer);
      const bpm = detectBpm(filename, duration);
      const bars = Math.round(duration / (4 * 60 / bpm));
      const series = extractSeries(filename);

      results.push({
        filename,
        series,
        bpm,
        bars,
        duration,
        sampleRate,
        channels,
      });
    } finally {
      await fileHandle.close();
    }
  }

  // Sort by series name, then by trailing number in filename
  results.sort((a, b) => {
    const seriesCompare = a.series.localeCompare(b.series);
    if (seriesCompare !== 0) return seriesCompare;
    return extractNumber(a.filename) - extractNumber(b.filename);
  });

  return results;
}
