export class Transport {
    constructor(audioEngine, sequencer) {
        this.audioEngine = audioEngine;
        this.sequencer = sequencer;
        this.isPlaying = false;
        this.isLooping = true;
        this.schedulerTimer = null;
        this.nextStepTime = 0;
        this.currentStep = 0;
        this.scheduleAheadTime = 0.1;  // seconds
        this.schedulerInterval = 25;    // ms
        this.fadeMs = 3;
        this.onStep = null;    // callback(stepIndex, time)
        this.onStop = null;    // callback()
    }

    setFade(ms) {
        this.fadeMs = ms;
    }

    play() {
        if (this.isPlaying) return;
        if (!this.audioEngine.currentBuffer) return;

        this.isPlaying = true;
        this.currentStep = 0;
        this.nextStepTime = this.audioEngine.currentTime + 0.05;

        this.scheduler();
    }

    stop() {
        this.isPlaying = false;
        if (this.schedulerTimer) {
            clearTimeout(this.schedulerTimer);
            this.schedulerTimer = null;
        }
        this.audioEngine.stopAll();
        this.currentStep = 0;
        if (this.onStop) this.onStop();
    }

    scheduler() {
        if (!this.isPlaying) return;

        const patternSlices = this.sequencer.getPatternSlices();
        if (patternSlices.length === 0) {
            this.stop();
            return;
        }

        while (this.nextStepTime < this.audioEngine.currentTime + this.scheduleAheadTime) {
            const slice = patternSlices[this.currentStep];
            const stepDuration = this.sequencer.getStepDuration(this.currentStep);

            this.audioEngine.scheduleSlice(
                slice.startSec,
                slice.startSec + stepDuration,
                this.nextStepTime,
                this.fadeMs
            );

            if (this.onStep) {
                // Schedule the visual callback
                const step = this.currentStep;
                const time = this.nextStepTime;
                const delay = (time - this.audioEngine.currentTime) * 1000;
                setTimeout(() => {
                    if (this.isPlaying && this.onStep) {
                        this.onStep(step, time);
                    }
                }, Math.max(0, delay));
            }

            this.nextStepTime += stepDuration;
            this.currentStep++;

            if (this.currentStep >= patternSlices.length) {
                if (this.isLooping) {
                    this.currentStep = 0;
                    // Re-anchor to prevent float drift
                    // nextStepTime is already correct from accumulation
                } else {
                    // Schedule stop after last slice plays
                    const stopDelay = (this.nextStepTime - this.audioEngine.currentTime) * 1000;
                    setTimeout(() => this.stop(), Math.max(0, stopDelay));
                    return;
                }
            }
        }

        this.schedulerTimer = setTimeout(() => this.scheduler(), this.schedulerInterval);
    }
}
