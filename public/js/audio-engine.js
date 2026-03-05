export class AudioEngine {
    constructor() {
        this.ctx = null; // AudioContext - lazy init on user gesture
        this.currentBuffer = null; // decoded AudioBuffer
        this.activeNodes = []; // currently playing source nodes
    }

    // Initialize AudioContext on first user interaction
    async init() {
        if (!this.ctx) {
            this.ctx = new AudioContext();
        }
        if (this.ctx.state === 'suspended') {
            await this.ctx.resume();
        }
    }

    // Load and decode a WAV file from URL
    async loadSample(url) {
        await this.init();
        const response = await fetch(url);
        const arrayBuffer = await response.arrayBuffer();
        this.currentBuffer = await this.ctx.decodeAudioData(arrayBuffer);
        return this.currentBuffer;
    }

    // Schedule a slice for playback at a specific time
    // startSec/endSec: slice boundaries in the source buffer
    // when: AudioContext time to start playing
    // fadeMs: crossfade duration in milliseconds
    scheduleSlice(startSec, endSec, when, fadeMs = 3) {
        const source = this.ctx.createBufferSource();
        const gain = this.ctx.createGain();

        source.buffer = this.currentBuffer;
        source.connect(gain);
        gain.connect(this.ctx.destination);

        const duration = endSec - startSec;
        const fadeSec = fadeMs / 1000;

        // Micro-fade in
        if (fadeSec > 0 && fadeSec < duration) {
            gain.gain.setValueAtTime(0, when);
            gain.gain.linearRampToValueAtTime(1, when + fadeSec);
        }
        // Micro-fade out
        if (fadeSec > 0 && fadeSec < duration) {
            gain.gain.setValueAtTime(1, when + duration - fadeSec);
            gain.gain.linearRampToValueAtTime(0, when + duration);
        }

        source.start(when, startSec, duration);
        source.stop(when + duration);

        this.activeNodes.push(source);
        source.onended = () => {
            const idx = this.activeNodes.indexOf(source);
            if (idx >= 0) this.activeNodes.splice(idx, 1);
        };

        return source;
    }

    // Play a single slice immediately for preview
    playSlice(startSec, endSec, fadeMs = 3) {
        return this.scheduleSlice(startSec, endSec, this.ctx.currentTime, fadeMs);
    }

    // Stop all currently playing sources
    stopAll() {
        this.activeNodes.forEach(node => {
            try { node.stop(); } catch(e) {}
        });
        this.activeNodes = [];
    }

    // Build an offline buffer from pattern (array of {startSec, endSec} slices)
    // Apply micro-fades directly to sample data
    async buildExportBuffer(slices, fadeMs = 3) {
        const sampleRate = this.currentBuffer.sampleRate;
        const channels = this.currentBuffer.numberOfChannels;

        // Calculate total length
        let totalSamples = 0;
        for (const slice of slices) {
            totalSamples += Math.round((slice.endSec - slice.startSec) * sampleRate);
        }

        const exportBuffer = this.ctx.createBuffer(channels, totalSamples, sampleRate);

        let writeOffset = 0;
        const fadeSamples = Math.round((fadeMs / 1000) * sampleRate);

        for (const slice of slices) {
            const startSample = Math.round(slice.startSec * sampleRate);
            const sliceSamples = Math.round((slice.endSec - slice.startSec) * sampleRate);

            for (let ch = 0; ch < channels; ch++) {
                const sourceData = this.currentBuffer.getChannelData(ch);
                const destData = exportBuffer.getChannelData(ch);

                for (let i = 0; i < sliceSamples; i++) {
                    let sample = sourceData[startSample + i] || 0;

                    // Apply fade in
                    if (i < fadeSamples) {
                        sample *= i / fadeSamples;
                    }
                    // Apply fade out
                    if (i >= sliceSamples - fadeSamples) {
                        sample *= (sliceSamples - 1 - i) / fadeSamples;
                    }

                    destData[writeOffset + i] = sample;
                }
            }
            writeOffset += sliceSamples;
        }

        return exportBuffer;
    }

    get currentTime() {
        return this.ctx ? this.ctx.currentTime : 0;
    }

    get sampleRate() {
        return this.currentBuffer ? this.currentBuffer.sampleRate : 44100;
    }
}
