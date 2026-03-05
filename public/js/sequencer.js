export class Sequencer {
    constructor() {
        this.bpm = 170;
        this.totalBars = 2;
        this.barStart = 0;      // selected bar range start (bar index)
        this.barCount = 2;      // how many bars in current window
        this.mode = 'eighth';   // 'eighth', 'sextuplet', 'mixed'
        this.ratio = 1.0;       // for mixed mode (1.0 = all eighth, 0.0 = all sextuplet)
        this.slices = [];       // Array of {index, startSec, endSec}
        this.pattern = [];      // pattern[stepIndex] = original slice index
        this.duration = 0;      // total sample duration in seconds
        this.sliceMethod = 'grid';      // 'grid' | 'transient'
        this.transientOnsets = [];      // onset times from transient detection
        this.sensitivity = 0.5;         // transient detection sensitivity
        this.patternRepeat = 1;         // 1, 2, or 4
    }

    // Configure from sample metadata
    configure(bpm, totalBars, duration) {
        this.bpm = bpm;
        this.totalBars = totalBars;
        this.duration = duration;
        this.barStart = 0;
        this.barCount = Math.min(2, totalBars);
        this.computeSlices();
    }

    // Set bar range for multi-bar samples
    setBarRange(start, count) {
        this.barStart = start;
        this.barCount = count;
        this.computeSlices();
    }

    setMode(mode) {
        this.mode = mode;
        if (this.sliceMethod === 'transient') {
            // Slices stay the same, only pattern step count changes
            this.resetPattern();
        } else {
            this.computeSlices();
        }
    }

    setRatio(ratio) {
        this.ratio = ratio;
        if (this.mode === 'mixed') {
            if (this.sliceMethod === 'transient') {
                this.resetPattern();
            } else {
                this.computeSlices();
            }
        }
    }

    setSliceMethod(method) {
        this.sliceMethod = method;
        this.computeSlices();
    }

    setTransientSlices(onsets) {
        this.transientOnsets = onsets;
        if (this.sliceMethod === 'transient') {
            this.computeSlices();
        }
    }

    setSensitivity(value) {
        this.sensitivity = value;
    }

    setPatternRepeat(repeat) {
        this.patternRepeat = repeat;
        this.resetPattern();
    }

    // Set a single pattern step to a specific original slice index
    setPatternValue(stepIndex, originalIndex) {
        if (stepIndex >= 0 && stepIndex < this.pattern.length &&
            originalIndex >= 0 && originalIndex < this.slices.length) {
            this.pattern[stepIndex] = originalIndex;
        }
    }

    // Core slice computation
    computeSlices() {
        if (this.sliceMethod === 'transient') {
            this._computeTransientSlices();
        } else {
            this._computeGridSlices();
        }
        this.resetPattern();
    }

    _computeGridSlices() {
        this.slices = [];
        const barDuration = (4 * 60) / this.bpm;
        const windowStart = this.barStart * barDuration;

        if (this.mode === 'eighth') {
            const slicesPerBar = 8;
            let idx = 0;
            for (let bar = 0; bar < this.barCount; bar++) {
                const barStartSec = windowStart + bar * barDuration;
                for (let i = 0; i < slicesPerBar; i++) {
                    const startSec = barStartSec + (i / slicesPerBar) * barDuration;
                    const endSec = barStartSec + ((i + 1) / slicesPerBar) * barDuration;
                    this.slices.push({ index: idx, startSec, endSec });
                    idx++;
                }
            }
        } else if (this.mode === 'sextuplet') {
            const slicesPerBar = 6;
            let idx = 0;
            for (let bar = 0; bar < this.barCount; bar++) {
                const barStartSec = windowStart + bar * barDuration;
                for (let i = 0; i < slicesPerBar; i++) {
                    const startSec = barStartSec + (i / slicesPerBar) * barDuration;
                    const endSec = barStartSec + ((i + 1) / slicesPerBar) * barDuration;
                    this.slices.push({ index: idx, startSec, endSec });
                    idx++;
                }
            }
        } else if (this.mode === 'mixed') {
            // Beat-level polyrhythm: each beat is either 2-slice (8th) or 3-slice (triplet)
            // Alternating distribution order [0,2,1,3] for interesting rhythmic patterns
            // ratio=1.0 → all 8th, ratio=0.5 → [8th,trip,8th,trip], ratio=0.0 → all triplet
            let idx = 0;
            const beatsPerBar = 4;
            const beatDuration = barDuration / beatsPerBar;
            const beatOrder = [0, 2, 1, 3]; // alternating distribution

            for (let bar = 0; bar < this.barCount; bar++) {
                const barStartSec = windowStart + bar * barDuration;
                const numEighthBeats = Math.round(this.ratio * beatsPerBar);

                const isEighth = new Array(beatsPerBar).fill(false);
                for (let b = 0; b < numEighthBeats; b++) {
                    isEighth[beatOrder[b]] = true;
                }

                for (let beat = 0; beat < beatsPerBar; beat++) {
                    const beatStart = barStartSec + beat * beatDuration;
                    const subdiv = isEighth[beat] ? 2 : 3;
                    for (let s = 0; s < subdiv; s++) {
                        const startSec = beatStart + (s / subdiv) * beatDuration;
                        const endSec = beatStart + ((s + 1) / subdiv) * beatDuration;
                        this.slices.push({ index: idx, startSec, endSec });
                        idx++;
                    }
                }
            }
        }
    }

    _computeTransientSlices() {
        this.slices = [];
        if (this.transientOnsets.length === 0) return;

        const barDuration = (4 * 60) / this.bpm;
        const windowStart = this.barStart * barDuration;
        const windowEnd = windowStart + this.barCount * barDuration;

        const sorted = [...this.transientOnsets].sort((a, b) => a - b);
        for (let i = 0; i < sorted.length; i++) {
            const startSec = sorted[i];
            const endSec = i < sorted.length - 1 ? sorted[i + 1] : windowEnd;
            this.slices.push({ index: i, startSec, endSec });
        }
    }

    // Beat subdivision map for mixed mode
    _getMixedBeatMap() {
        const beatsPerBar = 4;
        const beatOrder = [0, 2, 1, 3];
        const numEighthBeats = Math.round(this.ratio * beatsPerBar);
        const isEighth = new Array(beatsPerBar).fill(false);
        for (let b = 0; b < numEighthBeats; b++) {
            isEighth[beatOrder[b]] = true;
        }
        return isEighth;
    }

    // Musical grid step count (always based on mode, independent of slice count)
    _getMusicalStepCount() {
        if (this.mode === 'eighth') return 8 * this.barCount;
        if (this.mode === 'sextuplet') return 6 * this.barCount;
        // mixed: beat-level polyrhythm
        const isEighth = this._getMixedBeatMap();
        const stepsPerBar = isEighth.reduce((sum, e) => sum + (e ? 2 : 3), 0);
        return stepsPerBar * this.barCount;
    }

    // Base step count (before repeat)
    get _baseStepCount() {
        if (this.sliceMethod === 'grid') return this.slices.length;
        return this._getMusicalStepCount();
    }

    // Total pattern steps (with repeat)
    get stepCount() {
        return this._baseStepCount * this.patternRepeat;
    }

    // Musical step duration for a given step index (used by Transport)
    getStepDuration(stepIndex) {
        if (this.sliceMethod === 'grid') {
            const slice = this.getPatternSlice(stepIndex);
            return slice ? slice.endSec - slice.startSec : 0;
        }
        const barDuration = (4 * 60) / this.bpm;
        if (this.mode === 'eighth') return barDuration / 8;
        if (this.mode === 'sextuplet') return barDuration / 6;
        // mixed: wrap by base count for repeat support
        const baseCount = this._getMusicalStepCount();
        const baseIndex = stepIndex % baseCount;
        const beatDuration = barDuration / 4;
        const isEighth = this._getMixedBeatMap();
        let accumulated = 0;
        for (let bar = 0; bar < this.barCount; bar++) {
            for (let beat = 0; beat < 4; beat++) {
                const subdiv = isEighth[beat] ? 2 : 3;
                if (baseIndex < accumulated + subdiv) {
                    return beatDuration / subdiv;
                }
                accumulated += subdiv;
            }
        }
        return barDuration / 8;
    }

    resetPattern() {
        const steps = this.stepCount;
        const n = this.slices.length;
        this.pattern = [];
        for (let i = 0; i < steps; i++) {
            this.pattern[i] = n > 0 ? i % n : 0;
        }
    }

    randomizePattern() {
        const steps = this.stepCount;
        const n = this.slices.length;
        if (this.sliceMethod === 'grid') {
            // Fisher-Yates shuffle
            this.pattern = this.slices.map((_, i) => i);
            for (let i = this.pattern.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [this.pattern[i], this.pattern[j]] = [this.pattern[j], this.pattern[i]];
            }
        } else {
            // Random selection from available transient slices
            this.pattern = [];
            for (let i = 0; i < steps; i++) {
                this.pattern[i] = Math.floor(Math.random() * n);
            }
        }
    }

    // Swap two positions in the pattern
    swapPattern(indexA, indexB) {
        [this.pattern[indexA], this.pattern[indexB]] = [this.pattern[indexB], this.pattern[indexA]];
    }

    // Get the slice data for a pattern step
    getPatternSlice(stepIndex) {
        const originalIndex = this.pattern[stepIndex];
        return this.slices[originalIndex];
    }

    // Get all pattern slices in order (for playback/export)
    getPatternSlices() {
        return this.pattern.map(origIdx => this.slices[origIdx]);
    }

    // Get total pattern duration
    getPatternDuration() {
        let sum = 0;
        for (let i = 0; i < this.pattern.length; i++) {
            sum += this.getStepDuration(i);
        }
        return sum;
    }

    // Get available bar ranges for samples > 2 bars
    getBarRangeOptions() {
        if (this.totalBars <= 2) return [];
        const options = [];
        for (let start = 0; start <= this.totalBars - 2; start++) {
            options.push({ start, count: 2, label: `Bars ${start + 1}-${start + 2}` });
        }
        return options;
    }

    get sliceCount() {
        return this.slices.length;
    }
}
