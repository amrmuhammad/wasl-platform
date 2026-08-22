// splitters.js - مقابض السحب
function initVerticalSplitter() {
    const splitter = document.getElementById('sidebarSplitter');
    let isDragging = false;
    splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isDragging = true;
        splitter.classList.add('active');
        document.body.style.userSelect = 'none';
    });
    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const containerRect = document.querySelector('.container').getBoundingClientRect();
        let newWidth = e.clientX - containerRect.left;
        newWidth = Math.min(500, Math.max(150, newWidth));
        document.getElementById('sidebar').style.width = newWidth + 'px';
    });
    window.addEventListener('mouseup', () => {
        isDragging = false;
        splitter.classList.remove('active');
        document.body.style.userSelect = '';
    });
}

function initBottomSplitter() {
    const splitter = document.getElementById('bottomSplitter');
    let isDragging = false;
    splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isDragging = true;
        splitter.classList.add('active');
        document.body.style.userSelect = 'none';
    });
    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const editorRect = document.querySelector('.editor-pane').getBoundingClientRect();
        let newHeight = editorRect.bottom - e.clientY - splitter.offsetHeight;
        newHeight = Math.max(100, newHeight);
        document.getElementById('bottomPanel').style.height = newHeight + 'px';
    });
    window.addEventListener('mouseup', () => {
        isDragging = false;
        splitter.classList.remove('active');
        document.body.style.userSelect = '';
    });
}

function initResultsWaveSplitter() {
    const splitter = document.getElementById('resultsWaveSplitter');
    const resultsDiv = document.getElementById('results');
    let isDragging = false;
    let startY, startHeight;
    splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isDragging = true;
        splitter.classList.add('active');
        startY = e.clientY;
        startHeight = resultsDiv.offsetHeight;
        document.body.style.userSelect = 'none';
    });
    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const deltaY = e.clientY - startY;
        let newHeight = startHeight + deltaY;
        const panelRect = document.getElementById('bottomPanel').getBoundingClientRect();
        const runBarHeight = document.querySelector('.run-bar').offsetHeight;
        const minWaveformHeight = 100;
        const maxResultsHeight = panelRect.height - runBarHeight - minWaveformHeight - splitter.offsetHeight;
        newHeight = Math.min(maxResultsHeight, Math.max(50, newHeight));
        resultsDiv.style.height = newHeight + 'px';
    });
    window.addEventListener('mouseup', () => {
        isDragging = false;
        splitter.classList.remove('active');
        document.body.style.userSelect = '';
    });
}

// تعريض الدوال
window.initVerticalSplitter = initVerticalSplitter;
window.initBottomSplitter = initBottomSplitter;
window.initResultsWaveSplitter = initResultsWaveSplitter;
