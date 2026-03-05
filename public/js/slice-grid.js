export class SliceGrid {
    constructor(originalContainer, patternContainer) {
        this.originalEl = originalContainer;
        this.patternEl = patternContainer;
        this.sliceCount = 0;
        this.pattern = [];
        this.onSwap = null;            // callback(indexA, indexB)
        this.onSliceClick = null;      // callback(originalSliceIndex)
        this.onCellIncrement = null;   // callback(patternIndex, newOriginalIndex) - forward
        this.onCellDecrement = null;   // callback(patternIndex, newOriginalIndex) - backward
        this.activeIndex = -1;
        this.dragSourceIndex = -1;
        this._justDragged = false;
    }

    // Generate HSL color for a slice index
    getColor(index, total) {
        const hue = (index * 360 / total) % 360;
        return `hsl(${hue}, 65%, 55%)`;
    }

    getDarkColor(index, total) {
        const hue = (index * 360 / total) % 360;
        return `hsl(${hue}, 65%, 20%)`;
    }

    // Render both grids
    render(sliceCount, pattern) {
        this.sliceCount = sliceCount;
        this.pattern = [...pattern];

        // Update labels with counts
        const origLabel = document.getElementById('original-label');
        const patLabel = document.getElementById('pattern-label');
        if (origLabel) origLabel.innerHTML = `Original <span class="grid-count">${sliceCount}</span>`;
        if (patLabel) patLabel.innerHTML = `Pattern <span class="grid-count">${pattern.length}</span>`;

        // Original grid (reference, non-draggable)
        this.originalEl.innerHTML = '';
        for (let i = 0; i < sliceCount; i++) {
            const cell = document.createElement('div');
            cell.className = 'slice-cell';
            cell.textContent = i + 1;
            cell.style.background = this.getColor(i, sliceCount);
            cell.style.color = '#1a1a2e';
            cell.dataset.originalIndex = i;

            cell.addEventListener('click', () => {
                if (this.onSliceClick) this.onSliceClick(i);
            });

            this.originalEl.appendChild(cell);
        }

        // Pattern grid (draggable)
        this.patternEl.innerHTML = '';
        for (let i = 0; i < pattern.length; i++) {
            const origIdx = pattern[i];
            const cell = document.createElement('div');
            cell.className = 'slice-cell';
            cell.textContent = origIdx + 1;
            cell.style.background = this.getColor(origIdx, sliceCount);
            cell.style.color = '#1a1a2e';
            cell.draggable = true;
            cell.dataset.patternIndex = i;

            // Drag events
            cell.addEventListener('dragstart', (e) => {
                this.dragSourceIndex = i;
                cell.classList.add('dragging');
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(i));
            });

            cell.addEventListener('dragend', () => {
                cell.classList.remove('dragging');
                this.dragSourceIndex = -1;
                this._justDragged = true;
                setTimeout(() => { this._justDragged = false; }, 0);
                // Remove all drag-over styles
                this.patternEl.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
            });

            cell.addEventListener('dragover', (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                cell.classList.add('drag-over');
            });

            cell.addEventListener('dragleave', () => {
                cell.classList.remove('drag-over');
            });

            cell.addEventListener('drop', (e) => {
                e.preventDefault();
                cell.classList.remove('drag-over');
                const fromIndex = parseInt(e.dataTransfer.getData('text/plain'));
                const toIndex = i;
                if (fromIndex !== toIndex && this.onSwap) {
                    this.onSwap(fromIndex, toIndex);
                }
            });

            cell.addEventListener('click', () => {
                if (this._justDragged) return;
                if (this.onCellIncrement) {
                    const currentOrigIdx = this.pattern[i];
                    const nextOrigIdx = (currentOrigIdx + 1) % this.sliceCount;
                    this.onCellIncrement(i, nextOrigIdx);
                }
            });

            // Right-click to decrement
            cell.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                if (this.onCellDecrement) {
                    const currentOrigIdx = this.pattern[i];
                    const prevOrigIdx = (currentOrigIdx - 1 + this.sliceCount) % this.sliceCount;
                    this.onCellDecrement(i, prevOrigIdx);
                }
            });

            // Scroll wheel to increment/decrement
            cell.addEventListener('wheel', (e) => {
                e.preventDefault();
                const currentOrigIdx = this.pattern[i];
                if (e.deltaY > 0) {
                    // Scroll down = next
                    if (this.onCellIncrement) {
                        const nextOrigIdx = (currentOrigIdx + 1) % this.sliceCount;
                        this.onCellIncrement(i, nextOrigIdx);
                    }
                } else if (e.deltaY < 0) {
                    // Scroll up = previous
                    if (this.onCellDecrement) {
                        const prevOrigIdx = (currentOrigIdx - 1 + this.sliceCount) % this.sliceCount;
                        this.onCellDecrement(i, prevOrigIdx);
                    }
                }
            });

            this.patternEl.appendChild(cell);
        }
    }

    // Highlight the currently playing step
    setActiveStep(stepIndex) {
        this.activeIndex = stepIndex;
        const cells = this.patternEl.querySelectorAll('.slice-cell');
        cells.forEach((cell, i) => {
            cell.classList.toggle('active', i === stepIndex);
        });
    }

    clearActive() {
        this.activeIndex = -1;
        this.patternEl.querySelectorAll('.slice-cell').forEach(cell => {
            cell.classList.remove('active');
        });
    }
}
