// simulation.js - المحاكاة والموجات

const runBtn = document.getElementById('runBtn');
const resultsEl = document.getElementById('results');
const statusMessageEl = document.getElementById('statusMessage');
const waveformContainer = document.getElementById('waveformContainer');
const waveformDiv = document.getElementById('waveform');

async function runSimulation() {
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) {
        alert('افتح مشروعًا أولاً');
        return;
    }
    saveCurrentFile();
    const project = window.state.openProjects[window.state.currentProjectId];
    resultsEl.textContent = 'جارٍ التشغيل...';
    resultsEl.classList.remove('error');
    statusMessageEl.textContent = '';
    waveformContainer.style.display = 'none';
    waveformDiv.innerHTML = '';

    const requestData = {
        files: project.files.map(f => ({ name: f.name, content: f.content }))
    };

    try {
        const response = await fetch('/api/simulate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestData)
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || 'خطأ في الطلب');

        let output = '';
        if (data.stdout) output += '=== STDOUT ===\n' + data.stdout + '\n';
        if (data.stderr) output += '=== STDERR ===\n' + data.stderr + '\n';
        if (data.vcd_size) output += `\nتم إنشاء ملف موجات VCD بحجم ${data.vcd_size} بايت.`;

        resultsEl.textContent = output || 'لا توجد نتائج.';
        if (!data.success) resultsEl.classList.add('error');

        if (data.vcd_data) {
            waveformContainer.style.display = 'none'; // نعتمد على عارض الموجات الحالي
            drawWaveforms(data.vcd_data);
            // حفظ بيانات VCD لاستخدامها في لوحة Animation
            window.state.lastVcdData = data.vcd_data;
            console.log('[Simulation] تم حفظ بيانات VCD للحركة');
        } else {
            window.state.lastVcdData = null;
        }
    } catch (err) {
        resultsEl.textContent = 'فشلت المحاكاة: ' + err.message;
        resultsEl.classList.add('error');
    }
}

function drawWaveforms(vcdData) {
    if (!vcdData || !vcdData.signals || vcdData.signals.length === 0) {
        waveformContainer.style.display = 'none';
        waveformDiv.innerHTML = '';
        return;
    }
    waveformContainer.style.display = 'block';
    waveformDiv.innerHTML = '';

    const maxTime = vcdData.max_time || 1;
    const signals = vcdData.signals;
    const binarySignals = signals.filter(s => s.width === 1);
    const multiSignals = signals.filter(s => s.width > 1);
    const orderedSignals = [...binarySignals, ...multiSignals];

    orderedSignals.forEach(sig => {
        const row = document.createElement('div');
        row.className = 'waveform-row';
        const nameDiv = document.createElement('div');
        nameDiv.className = 'waveform-name';
        nameDiv.textContent = sig.name;
        row.appendChild(nameDiv);

        const trackDiv = document.createElement('div');
        trackDiv.className = 'waveform-track';
        row.appendChild(trackDiv);

        const values = sig.values;
        if (values.length === 0) { waveformDiv.appendChild(row); return; }

        const isBinary = (sig.width === 1);
        const mergedValues = [];
        for (const [t, v] of values) {
            if (mergedValues.length > 0 && mergedValues[mergedValues.length - 1][0] === t) {
                mergedValues[mergedValues.length - 1] = [t, v];
            } else {
                mergedValues.push([t, v]);
            }
        }

        for (let i = 0; i < mergedValues.length; i++) {
            const [startTime, startValue] = mergedValues[i];
            const endTime = (i + 1 < mergedValues.length) ? mergedValues[i + 1][0] : maxTime;
            if (endTime <= startTime) continue;
            const leftPercent = (startTime / maxTime) * 100;
            const widthPercent = ((endTime - startTime) / maxTime) * 100;

            const segment = document.createElement('div');
            segment.className = 'waveform-segment';
            if (isBinary) {
                if (startValue === '1') segment.classList.add('high');
                else if (startValue === '0') segment.classList.add('low');
                else segment.classList.add('xz');
                segment.textContent = startValue;
            } else {
                segment.classList.add('multibit');
                segment.textContent = startValue;
            }
            segment.style.left = leftPercent + '%';
            segment.style.width = widthPercent + '%';
            segment.title = `${sig.name} = ${startValue} (${startTime} - ${endTime})`;
            trackDiv.appendChild(segment);
        }
        waveformDiv.appendChild(row);
    });

    const axisDiv = document.createElement('div');
    axisDiv.className = 'waveform-time-axis';
    const ticks = 10;
    for (let i = 0; i <= ticks; i++) {
        const tick = document.createElement('span');
        const timeVal = (i / ticks) * maxTime;
        tick.textContent = timeVal.toFixed(0);
        axisDiv.appendChild(tick);
    }
    waveformDiv.appendChild(axisDiv);
}

// تعريض الدوال
window.runSimulation = runSimulation;
window.drawWaveforms = drawWaveforms;
