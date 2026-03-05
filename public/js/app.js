import { AudioEngine } from './audio-engine.js';
import { Sequencer } from './sequencer.js';
import { WaveformRenderer } from './waveform-renderer.js';
import { SliceGrid } from './slice-grid.js';
import { Transport } from './transport.js';
import { Exporter } from './exporter.js';
import { TransientDetector } from './transient-detector.js';

// Initialize modules
const audioEngine = new AudioEngine();
const sequencer = new Sequencer();
const waveformRenderer = new WaveformRenderer(document.getElementById('waveform-canvas'));
const sliceGrid = new SliceGrid(
    document.getElementById('original-grid'),
    document.getElementById('pattern-grid')
);
const transport = new Transport(audioEngine, sequencer);
const transientDetector = new TransientDetector();

// State
let samples = [];
let currentSample = null;

// --- Load sample list ---
async function loadSampleList() {
    const resp = await fetch('/api/samples');
    samples = await resp.json();

    const select = document.getElementById('sample-select');
    // Group by series
    const series = {};
    samples.forEach(s => {
        if (!series[s.series]) series[s.series] = [];
        series[s.series].push(s);
    });

    for (const [name, items] of Object.entries(series)) {
        const group = document.createElement('optgroup');
        group.label = name;
        items.forEach(item => {
            const opt = document.createElement('option');
            opt.value = item.filename;
            opt.textContent = `${item.filename} (${item.bpm}bpm, ${item.bars}bars)`;
            group.appendChild(opt);
        });
        select.appendChild(group);
    }
}

// --- Load a sample ---
async function loadSample(filename) {
    const sample = samples.find(s => s.filename === filename);
    if (!sample) return;

    currentSample = sample;

    // Update info bar
    document.getElementById('info-series').textContent = sample.series;
    document.getElementById('info-bpm').textContent = `${sample.bpm}bpm`;
    document.getElementById('info-bars').textContent = `${sample.bars}bar`;
    document.getElementById('info-duration').textContent = `${sample.duration.toFixed(2)}s`;
    document.getElementById('transport-bpm').textContent = `${sample.bpm} BPM`;

    // Load audio
    const url = `/api/samples/${encodeURIComponent(filename)}`;
    const buffer = await audioEngine.loadSample(url);

    // Configure sequencer
    sequencer.configure(sample.bpm, sample.bars, sample.duration);

    // Setup bar range selector for multi-bar samples
    const barRangeContainer = document.getElementById('bar-range-container');
    const barRangeSelect = document.getElementById('bar-range-select');
    const rangeOptions = sequencer.getBarRangeOptions();

    const barRangeSep = document.getElementById('bar-range-sep');
    if (rangeOptions.length > 0) {
        barRangeContainer.style.display = 'flex';
        barRangeSep.style.display = '';
        barRangeSelect.innerHTML = '';
        rangeOptions.forEach(opt => {
            const el = document.createElement('option');
            el.value = `${opt.start},${opt.count}`;
            el.textContent = opt.label;
            barRangeSelect.appendChild(el);
        });
    } else {
        barRangeContainer.style.display = 'none';
        barRangeSep.style.display = 'none';
    }

    // Run transient detection if in transient mode
    if (sequencer.sliceMethod === 'transient') {
        runTransientDetection();
    }

    // Update waveform
    waveformRenderer.setBuffer(buffer);
    waveformRenderer.setSlices(sequencer.slices);

    // Update grid
    sliceGrid.render(sequencer.sliceCount, sequencer.pattern);
}

// --- Transient detection helper ---
function runTransientDetection() {
    if (!audioEngine.currentBuffer || sequencer.sliceMethod !== 'transient') return;

    const barDuration = (4 * 60) / sequencer.bpm;
    const windowStart = sequencer.barStart * barDuration;
    const windowEnd = windowStart + sequencer.barCount * barDuration;
    const minInterval = barDuration / 24; // minimum slice = 1/24 note

    const onsets = transientDetector.detect(
        audioEngine.currentBuffer, windowStart, windowEnd, sequencer.sensitivity, minInterval
    );
    sequencer.setTransientSlices(onsets);
}

// --- Update UI after slice changes ---
function updateSliceUI() {
    waveformRenderer.setSlices(sequencer.slices);
    sliceGrid.render(sequencer.sliceCount, sequencer.pattern);
}

// --- Event listeners ---

// Sample select
document.getElementById('sample-select').addEventListener('change', (e) => {
    if (e.target.value) {
        transport.stop();
        loadSample(e.target.value);
    }
});

// Bar range select
document.getElementById('bar-range-select').addEventListener('change', (e) => {
    const [start, count] = e.target.value.split(',').map(Number);
    sequencer.setBarRange(start, count);
    if (sequencer.sliceMethod === 'transient') {
        runTransientDetection();
    }
    updateSliceUI();
});

// Slicing method toggle
document.querySelectorAll('.method-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.method-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const method = btn.dataset.method;
        sequencer.setSliceMethod(method);

        // Show/hide sensitivity slider
        document.getElementById('sensitivity-group').style.display =
            method === 'transient' ? 'flex' : 'none';

        if (method === 'transient') {
            runTransientDetection();
        }

        updateSliceUI();
    });
});

// Sensitivity slider
document.getElementById('sensitivity-slider').addEventListener('input', (e) => {
    const sensitivity = parseFloat(e.target.value);
    document.getElementById('sensitivity-value').textContent = sensitivity.toFixed(2);
    sequencer.setSensitivity(sensitivity);
    runTransientDetection();
    updateSliceUI();
});

// Mode buttons
document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const mode = btn.dataset.mode;
        sequencer.setMode(mode);

        // Show/hide ratio slider
        document.getElementById('ratio-group').style.display = mode === 'mixed' ? 'flex' : 'none';

        updateSliceUI();
    });
});

// Ratio slider - show beat pattern label
function getRatioLabel(ratio) {
    const beatOrder = [0, 2, 1, 3];
    const numEighth = Math.round(ratio * 4);
    const isEighth = [false, false, false, false];
    for (let b = 0; b < numEighth; b++) isEighth[beatOrder[b]] = true;
    return isEighth.map(e => e ? '8' : '3').join(':');
}

document.getElementById('ratio-slider').addEventListener('input', (e) => {
    const ratio = parseFloat(e.target.value);
    document.getElementById('ratio-value').textContent = getRatioLabel(ratio);
    sequencer.setRatio(ratio);
    updateSliceUI();
});

// Length buttons
document.querySelectorAll('.length-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.length-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const repeat = parseInt(btn.dataset.repeat);
        sequencer.setPatternRepeat(repeat);
        updateSliceUI();
    });
});

// Fade slider
document.getElementById('fade-slider').addEventListener('input', (e) => {
    const fade = parseInt(e.target.value);
    document.getElementById('fade-value').textContent = fade;
    transport.setFade(fade);
});

// Randomize / Reset
document.getElementById('randomize-btn').addEventListener('click', () => {
    sequencer.randomizePattern();
    sliceGrid.render(sequencer.sliceCount, sequencer.pattern);
});

document.getElementById('reset-btn').addEventListener('click', () => {
    sequencer.resetPattern();
    sliceGrid.render(sequencer.sliceCount, sequencer.pattern);
});

// Slice grid callbacks
sliceGrid.onSwap = (fromIndex, toIndex) => {
    sequencer.swapPattern(fromIndex, toIndex);
    sliceGrid.render(sequencer.sliceCount, sequencer.pattern);
};

sliceGrid.onSliceClick = (originalSliceIndex) => {
    const slice = sequencer.slices[originalSliceIndex];
    if (slice) {
        audioEngine.playSlice(slice.startSec, slice.endSec, transport.fadeMs);
        waveformRenderer.setActiveSlice(originalSliceIndex);
        setTimeout(() => waveformRenderer.setActiveSlice(-1), 300);
    }
};

sliceGrid.onCellIncrement = (patternIndex, newOriginalIndex) => {
    sequencer.setPatternValue(patternIndex, newOriginalIndex);
    sliceGrid.render(sequencer.sliceCount, sequencer.pattern);

    // Preview the new slice
    const slice = sequencer.slices[newOriginalIndex];
    if (slice) {
        audioEngine.playSlice(slice.startSec, slice.endSec, transport.fadeMs);
        waveformRenderer.setActiveSlice(newOriginalIndex);
        setTimeout(() => waveformRenderer.setActiveSlice(-1), 300);
    }
};

sliceGrid.onCellDecrement = (patternIndex, newOriginalIndex) => {
    sequencer.setPatternValue(patternIndex, newOriginalIndex);
    sliceGrid.render(sequencer.sliceCount, sequencer.pattern);

    // Preview the new slice
    const slice = sequencer.slices[newOriginalIndex];
    if (slice) {
        audioEngine.playSlice(slice.startSec, slice.endSec, transport.fadeMs);
        waveformRenderer.setActiveSlice(newOriginalIndex);
        setTimeout(() => waveformRenderer.setActiveSlice(-1), 300);
    }
};

// Transport
document.getElementById('play-btn').addEventListener('click', () => {
    transport.play();
});

document.getElementById('stop-btn').addEventListener('click', () => {
    transport.stop();
    sliceGrid.clearActive();
    waveformRenderer.setActiveSlice(-1);
    waveformRenderer.setPlayhead(-1);
});

// Transport callbacks
transport.onStep = (stepIndex) => {
    sliceGrid.setActiveStep(stepIndex);

    // Update waveform active slice and playhead
    const origIdx = sequencer.pattern[stepIndex];
    waveformRenderer.setActiveSlice(origIdx);
};

transport.onStop = () => {
    sliceGrid.clearActive();
    waveformRenderer.setActiveSlice(-1);
    waveformRenderer.setPlayhead(-1);
};

// Export
document.getElementById('export-btn').addEventListener('click', async () => {
    if (!audioEngine.currentBuffer) return;

    const fadeMs = parseInt(document.getElementById('fade-slider').value);
    const patternSlices = sequencer.getPatternSlices();
    const exportBuffer = await audioEngine.buildExportBuffer(patternSlices, fadeMs);
    const blob = Exporter.encodeWAV(exportBuffer);

    const name = currentSample ? currentSample.filename.replace('.wav', '_chopped.wav') : 'export.wav';
    Exporter.download(blob, name);
});

// Waveform click to preview
document.getElementById('waveform-canvas').addEventListener('click', (e) => {
    const sliceIdx = waveformRenderer.getSliceAtX(e.clientX);
    if (sliceIdx >= 0) {
        const slice = sequencer.slices[sliceIdx];
        audioEngine.playSlice(slice.startSec, slice.endSec, transport.fadeMs);
        waveformRenderer.setActiveSlice(sliceIdx);
        setTimeout(() => waveformRenderer.setActiveSlice(-1), 300);
    }
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

    switch(e.code) {
        case 'Space':
            e.preventDefault();
            if (transport.isPlaying) {
                transport.stop();
                sliceGrid.clearActive();
                waveformRenderer.setActiveSlice(-1);
                waveformRenderer.setPlayhead(-1);
            } else {
                transport.play();
            }
            break;
        case 'KeyR':
            if (!e.metaKey && !e.ctrlKey) {
                sequencer.randomizePattern();
                sliceGrid.render(sequencer.sliceCount, sequencer.pattern);
            }
            break;
        case 'Escape':
            sequencer.resetPattern();
            sliceGrid.render(sequencer.sliceCount, sequencer.pattern);
            break;
    }
});

// Window resize handler for waveform
window.addEventListener('resize', () => {
    waveformRenderer.draw();
});

// Initialize
loadSampleList();
