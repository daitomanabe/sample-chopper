export class WaveformRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.peaks = null;       // cached peak data
        this.buffer = null;
        this.slices = [];
        this.activeSliceIndex = -1;
        this.playheadPosition = -1; // 0-1 normalized position, -1 = hidden
    }

    setBuffer(audioBuffer) {
        this.buffer = audioBuffer;
        this.peaks = null; // invalidate cache
        this.buildPeakCache();
    }

    buildPeakCache() {
        if (!this.buffer) return;

        // Compute peaks at a resolution of ~2000 points
        const channelData = this.buffer.getChannelData(0);
        const targetPoints = 2000;
        const blockSize = Math.max(1, Math.floor(channelData.length / targetPoints));
        const peakCount = Math.ceil(channelData.length / blockSize);

        this.peaks = new Float32Array(peakCount * 2); // min and max pairs

        for (let i = 0; i < peakCount; i++) {
            let min = 1, max = -1;
            const start = i * blockSize;
            const end = Math.min(start + blockSize, channelData.length);

            for (let j = start; j < end; j++) {
                const val = channelData[j];
                if (val < min) min = val;
                if (val > max) max = val;
            }

            this.peaks[i * 2] = min;
            this.peaks[i * 2 + 1] = max;
        }
    }

    setSlices(slices) {
        this.slices = slices;
        this.draw();
    }

    setActiveSlice(index) {
        this.activeSliceIndex = index;
        this.draw();
    }

    setPlayhead(normalizedPosition) {
        this.playheadPosition = normalizedPosition;
        this.draw();
    }

    draw() {
        const { canvas, ctx, peaks, buffer, slices } = this;

        // Handle high-DPI displays
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.scale(dpr, dpr);

        const w = rect.width;
        const h = rect.height;

        // Clear
        ctx.fillStyle = '#0d1117';
        ctx.fillRect(0, 0, w, h);

        if (!peaks || !buffer) return;

        // Determine draw range based on slices
        let drawStart = 0, drawEnd = buffer.duration;
        if (slices.length > 0) {
            drawStart = slices[0].startSec;
            drawEnd = slices[slices.length - 1].endSec;
        }
        const drawDuration = drawEnd - drawStart;
        if (drawDuration <= 0) return;

        // Draw active slice highlight
        if (this.activeSliceIndex >= 0 && this.activeSliceIndex < slices.length) {
            const s = slices[this.activeSliceIndex];
            const x1 = ((s.startSec - drawStart) / drawDuration) * w;
            const x2 = ((s.endSec - drawStart) / drawDuration) * w;
            ctx.fillStyle = 'rgba(0, 212, 255, 0.1)';
            ctx.fillRect(x1, 0, x2 - x1, h);
        }

        // Draw waveform
        const peakCount = this.peaks.length / 2;
        const totalDuration = buffer.duration;
        const centerY = h / 2;
        const amplitude = h / 2 - 4;

        ctx.beginPath();
        ctx.strokeStyle = '#00d4ff';
        ctx.lineWidth = 1;

        for (let x = 0; x < w; x++) {
            // Map pixel x to time
            const time = drawStart + (x / w) * drawDuration;
            // Map time to peak index
            const peakIdx = Math.floor((time / totalDuration) * peakCount);

            if (peakIdx >= 0 && peakIdx < peakCount) {
                const min = this.peaks[peakIdx * 2];
                const max = this.peaks[peakIdx * 2 + 1];

                const y1 = centerY - max * amplitude;
                const y2 = centerY - min * amplitude;

                ctx.moveTo(x, y1);
                ctx.lineTo(x, y2);
            }
        }
        ctx.stroke();

        // Draw slice boundaries
        ctx.strokeStyle = 'rgba(255, 107, 53, 0.6)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);

        for (let i = 0; i < slices.length; i++) {
            const x = ((slices[i].startSec - drawStart) / drawDuration) * w;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }
        // Draw last boundary
        if (slices.length > 0) {
            const x = ((slices[slices.length - 1].endSec - drawStart) / drawDuration) * w;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }
        ctx.setLineDash([]);

        // Draw slice numbers
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.font = '10px Courier New';
        ctx.textAlign = 'center';

        for (let i = 0; i < slices.length; i++) {
            const s = slices[i];
            const cx = ((((s.startSec + s.endSec) / 2) - drawStart) / drawDuration) * w;
            ctx.fillText(String(i + 1), cx, 12);
        }

        // Draw playhead
        if (this.playheadPosition >= 0 && this.playheadPosition <= 1) {
            const x = this.playheadPosition * w;
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }
    }

    // Handle click on waveform to preview slice
    getSliceAtX(clientX) {
        const rect = this.canvas.getBoundingClientRect();
        const x = clientX - rect.left;
        const w = rect.width;

        if (this.slices.length === 0) return -1;

        const drawStart = this.slices[0].startSec;
        const drawEnd = this.slices[this.slices.length - 1].endSec;
        const drawDuration = drawEnd - drawStart;

        const time = drawStart + (x / w) * drawDuration;

        for (let i = 0; i < this.slices.length; i++) {
            if (time >= this.slices[i].startSec && time < this.slices[i].endSec) {
                return i;
            }
        }
        return -1;
    }
}
