export class TransientDetector {
    /**
     * Detect transient onsets in an audio buffer region.
     * @param {AudioBuffer} audioBuffer
     * @param {number} startSec - analysis start time
     * @param {number} endSec - analysis end time
     * @param {number} sensitivity - 0.0 (few onsets) to 1.0 (many onsets)
     * @param {number} minIntervalSec - minimum interval between onsets in seconds
     * @returns {number[]} array of onset times in seconds
     */
    detect(audioBuffer, startSec, endSec, sensitivity, minIntervalSec = 0.03) {
        const sampleRate = audioBuffer.sampleRate;
        const startSample = Math.floor(startSec * sampleRate);
        const endSample = Math.min(Math.floor(endSec * sampleRate), audioBuffer.length);
        const length = endSample - startSample;

        if (length <= 0) return [startSec];

        // Extract mono signal from analysis range
        const mono = new Float32Array(length);
        const numChannels = audioBuffer.numberOfChannels;
        for (let ch = 0; ch < numChannels; ch++) {
            const channelData = audioBuffer.getChannelData(ch);
            for (let i = 0; i < length; i++) {
                mono[i] += channelData[startSample + i];
            }
        }
        if (numChannels > 1) {
            for (let i = 0; i < length; i++) {
                mono[i] /= numChannels;
            }
        }

        // Compute RMS energy envelope
        const windowSize = 512;
        const hopSize = 256;
        const numFrames = Math.floor((length - windowSize) / hopSize) + 1;
        if (numFrames < 2) return [startSec];

        const energy = new Float32Array(numFrames);
        for (let f = 0; f < numFrames; f++) {
            const offset = f * hopSize;
            let sum = 0;
            for (let i = 0; i < windowSize; i++) {
                const v = mono[offset + i];
                sum += v * v;
            }
            energy[f] = Math.sqrt(sum / windowSize);
        }

        // Half-wave rectified spectral flux (only energy increases)
        const flux = new Float32Array(numFrames);
        for (let f = 1; f < numFrames; f++) {
            const diff = energy[f] - energy[f - 1];
            flux[f] = diff > 0 ? diff : 0;
        }

        // Adaptive threshold with local mean
        const localWindowHalf = 10;
        const thresholdMultiplier = 3.0 - sensitivity * 2.5;
        const minThreshold = 0.001;
        const threshold = new Float32Array(numFrames);
        for (let f = 0; f < numFrames; f++) {
            const lo = Math.max(0, f - localWindowHalf);
            const hi = Math.min(numFrames, f + localWindowHalf + 1);
            let sum = 0;
            for (let j = lo; j < hi; j++) {
                sum += flux[j];
            }
            const localMean = sum / (hi - lo);
            threshold[f] = localMean * thresholdMultiplier + minThreshold;
        }

        // Peak picking with minimum interval
        const minIntervalSamples = Math.floor(minIntervalSec * sampleRate);
        const minIntervalFrames = Math.floor(minIntervalSamples / hopSize);
        const onsets = [startSec]; // always include start boundary
        let lastOnsetFrame = -minIntervalFrames - 1;

        for (let f = 1; f < numFrames; f++) {
            if (flux[f] > threshold[f] && (f - lastOnsetFrame) >= minIntervalFrames) {
                const timeSec = startSec + (f * hopSize) / sampleRate;
                if (timeSec > startSec + 0.01) { // skip if too close to start
                    onsets.push(timeSec);
                    lastOnsetFrame = f;
                }
            }
        }

        return onsets;
    }
}
