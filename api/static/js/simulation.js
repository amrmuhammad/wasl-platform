// simulation.js - المحاكاة والموجات (مُحدّث لدعم القيم المتوقعة وسجلات VCD)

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
        files: project.files.map(f => ({ name: f.name, content: f.content })),
        project_id: window.state.currentProjectId || null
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

        // ============================================================
        // حفظ بيانات VCD والقيم المتوقعة
        // ============================================================
        if (data.vcd_data) {
            waveformContainer.style.display = 'none';
            drawWaveforms(data.vcd_data);
            
            // حفظ بيانات VCD
            window.state.lastVcdData = data.vcd_data;
            
            // ✅ تسجيل بيانات VCD للتشخيص (كامل)
            debugFullVcdData(data.vcd_data);
            
            // ============================================================
            // ✅ سجلات تشخيصية: عرض أول 5 عينات من الإشارات المستهدفة
            // ============================================================
            if (data.vcd_data && data.vcd_data.signals) {
                const pcReg = data.vcd_data.signals.find(s => s.name === 'pc_reg');
                const pc = data.vcd_data.signals.find(s => s.name === 'pc');
                const instr = data.vcd_data.signals.find(s => s.name === 'instruction');
                const alu = data.vcd_data.signals.find(s => s.name === 'alu_result');
                const write = data.vcd_data.signals.find(s => s.name === 'write_data');
                console.log('[Simulation] 🔍 عينات pc (أول 5):', pc ? pc.values.slice(0, 5) : 'غير موجود');
                console.log('[Simulation] 🔍 عينات pc_reg (أول 5):', pcReg ? pcReg.values.slice(0, 5) : 'غير موجود');
                console.log('[Simulation] 🔍 عينات instruction (أول 5):', instr ? instr.values.slice(0, 5) : 'غير موجود');
                console.log('[Simulation] 🔍 عينات alu_result (أول 5):', alu ? alu.values.slice(0, 5) : 'غير موجود');
                console.log('[Simulation] 🔍 عينات write_data (أول 5):', write ? write.values.slice(0, 5) : 'غير موجود');
                
                // تحقق إضافي: هل توجد أي قيمة غير صفرية في pc؟
                if (pc) {
                    const hasNonZero = pc.values.some(([t, v]) => {
                        const val = typeof v === 'string' ? v.trim() : v;
                        return val !== '0' && val !== 0 && val !== '0' && val !== '';
                    });
                    console.log(`[Simulation] pc تحتوي على قيم غير صفرية؟ ${hasNonZero ? '✅ نعم' : '❌ لا'}`);
                    if (hasNonZero) {
                        const nonZero = pc.values.find(([t, v]) => {
                            const val = typeof v === 'string' ? v.trim() : v;
                            return val !== '0' && val !== 0 && val !== '0' && val !== '';
                        });
                        console.log('[Simulation] أول قيمة غير صفرية في pc:', nonZero);
                    }
                }
                if (pcReg) {
                    const hasNonZero = pcReg.values.some(([t, v]) => {
                        const val = typeof v === 'string' ? v.trim() : v;
                        return val !== '0' && val !== 0 && val !== '0' && val !== '';
                    });
                    console.log(`[Simulation] pc_reg تحتوي على قيم غير صفرية؟ ${hasNonZero ? '✅ نعم' : '❌ لا'}`);
                }
            }
            
            // استخراج القيم المتوقعة من مخرجات المحاكاة (data.stdout)
            const expectedValues = extractExpectedValuesFromStdout(data.stdout);
            window.state.lastVcdData.expected = expectedValues;
            
            // حفظ حالة PASS/FAIL
            window.state.lastVcdData.pass = data.stdout.includes('PASS: All tests completed successfully!');
            
            console.log('[Simulation] تم حفظ بيانات VCD للحركة مع القيم المتوقعة:', expectedValues);
        } else {
            window.state.lastVcdData = null;
        }
    } catch (err) {
        resultsEl.textContent = 'فشلت المحاكاة: ' + err.message;
        resultsEl.classList.add('error');
    }
}

/**
 * استخراج القيم المتوقعة من مخرجات stdout (سطر PASS/FAIL)
 * مثال: r1=10 r2=5 r3=15 ...
 */
function extractExpectedValuesFromStdout(stdout) {
    const expected = {
        registers: {},
        memory: {}
    };
    if (!stdout) return expected;
    
    // البحث عن السطر الذي يحتوي على القيم بعد PASS أو FAIL
    const lines = stdout.split('\n');
    let valuesLine = null;
    for (const line of lines) {
        if (line.includes('r1=') && (line.includes('PASS') || line.includes('FAIL'))) {
            valuesLine = line;
            break;
        }
    }
    if (!valuesLine) return expected;
    
    // استخراج rX=value
    const regMatches = valuesLine.match(/r(\d+)=([0-9a-fA-FxX]+)/g);
    if (regMatches) {
        for (const match of regMatches) {
            const parts = match.split('=');
            const regNum = parseInt(parts[0].replace('r', ''), 10);
            const val = parts[1];
            let numVal;
            if (val.startsWith('0x') || val.startsWith('0X')) {
                numVal = parseInt(val, 16);
            } else {
                numVal = parseInt(val, 10);
            }
            if (!isNaN(numVal)) {
                expected.registers[regNum] = numVal;
            }
        }
    }
    
    // استخراج Mem[addr]=value
    const memMatches = valuesLine.match(/Mem\[(\d+)\]=([0-9a-fA-FxX]+)/g);
    if (memMatches) {
        for (const match of memMatches) {
            const parts = match.match(/Mem\[(\d+)\]=([0-9a-fA-FxX]+)/);
            if (parts) {
                const addr = parseInt(parts[1], 10);
                const val = parts[2];
                let numVal;
                if (val.startsWith('0x') || val.startsWith('0X')) {
                    numVal = parseInt(val, 16);
                } else {
                    numVal = parseInt(val, 10);
                }
                if (!isNaN(numVal)) {
                    expected.memory[addr] = numVal;
                }
            }
        }
    }
    
    return expected;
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

// ============================================================
// ✅ دالة تسجيل تفصيلية لبيانات VCD (للتشخيص)
// ============================================================
/**
 * تطبع جميع الإشارات مع عيناتها، مع تفصيل كامل للإشارات المستهدفة
 */
function debugFullVcdData(vcdData) {
    if (!vcdData || !vcdData.signals) {
        console.warn('[VCD Debug] لا توجد بيانات VCD للتسجيل');
        return;
    }

    console.group('📋 [VCD Debug] تفاصيل كاملة لبيانات VCD المستلمة');
    console.log(`📌 عدد الإشارات الكلي: ${vcdData.signals.length}`);
    console.log(`📌 أقصى زمن: ${vcdData.max_time || 'غير محدد'}`);

    // الإشارات المستهدفة التي نريد تفاصيلها الكاملة
    const targetSignals = ['pc', 'pc_reg', 'instruction', 'alu_result', 'write_data', 'reg_write', 'mem_read_data'];
    const allSignalNames = vcdData.signals.map(s => s.name);

    // 1. طباعة أسماء الإشارات للرجوع السريع
    console.log(`📌 جميع أسماء الإشارات (${allSignalNames.length}):`, allSignalNames);

    // 2. طباعة تفاصيل كل إشارة
    vcdData.signals.forEach((sig, index) => {
        const isTarget = targetSignals.includes(sig.name);
        const valuesCount = sig.values ? sig.values.length : 0;
        
        // نطبع اسم الإشارة وعرضها وعدد العينات
        console.log(`[${index + 1}] ${sig.name} (width: ${sig.width}, عينات: ${valuesCount})`);

        if (valuesCount === 0) {
            console.log(`   ⚠️ لا توجد عينات لهذه الإشارة`);
            return;
        }

        // إذا كانت الإشارة مستهدفة، نطبع جميع العينات كاملة
        if (isTarget) {
            console.log(`   📊 جميع العينات (${valuesCount}):`);
            sig.values.forEach(([time, value], idx) => {
                console.log(`      [${idx}] t=${time}, value="${value}" (نوع: ${typeof value})`);
            });
        } else {
            // للإشارات الأخرى، نطبع فقط أول 3 عينات لتجنب الإغراق
            const sampleCount = Math.min(3, valuesCount);
            console.log(`   📊 أول ${sampleCount} عينات (من ${valuesCount}):`);
            for (let i = 0; i < sampleCount; i++) {
                const [time, value] = sig.values[i];
                console.log(`      [${i}] t=${time}, value="${value}"`);
            }
            if (valuesCount > sampleCount) {
                console.log(`      ... و ${valuesCount - sampleCount} عينة أخرى`);
            }
        }
    });

    // 3. طباعة الكائن كاملاً كـ JSON (قد يكون كبيراً، لكنه مفيد للتشخيص العميق)
    try {
        // نحول الكائن إلى JSON مع اختصار المصفوفات الكبيرة لتجنب تجاوز الحد
        const jsonString = JSON.stringify(vcdData, (key, value) => {
            // نختصر المصفوفات الكبيرة جداً (أكثر من 100 عنصر) لتجنب إغراق الكونسول
            if (key === 'values' && Array.isArray(value) && value.length > 100) {
                return `[مصفوفة بطول ${value.length}، تم اختصارها]`;
            }
            return value;
        }, 2);
        console.log('📌 الكائن كاملاً (JSON مختصر):', jsonString);
    } catch (e) {
        console.warn('⚠️ تعذر تحويل VCD إلى JSON:', e.message);
    }

    console.groupEnd();
}

// تعريض الدوال
window.runSimulation = runSimulation;
window.drawWaveforms = drawWaveforms;
window.extractExpectedValuesFromStdout = extractExpectedValuesFromStdout;
window.debugFullVcdData = debugFullVcdData;

console.log('[Simulation] ✅ تم تحميل simulation.js (مع سجلات VCD التفصيلية)');
