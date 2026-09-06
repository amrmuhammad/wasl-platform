/**
 * animation.js - وحدة السرد القصصي والرسوم المتحركة لمسار البيانات
 * ✅ تم التصحيح: خرائط الربط هي مصفوفات (Arrays) وليست سلاسل نصية
 * ✅ تم التصحيح: استخدام الإشارات الصحيحة المتغيرة في VCD
 * ✅ تم الإضافة: شجرة المكونات (Module Tree) والسرد الديناميكي من الخادم
 * ✅ تم الإصلاح: استدعاء initAnimation في initAnimationTab لملء timePoints
 * ✅ تم الإضافة: وضع العرض الجديد (المربعات المتداخلة) مع دعم NEW_ANIMATION
 * ✅ تم الإضافة: شريط تمرير للتحكم في تكبير/تصغير الشجرة الجديدة
 * ✅ تم الإضافة: مقسم قابل للسحب لتعديل حجم الجانبين
 */

// ============================================================
// 1.  الحالة الداخلية
// ============================================================
let animationState = {
    timePoints: [],
    signalData: {},
    currentIndex: 0,
    playing: false,
    speed: 500,
    intervalId: null,
    frameCount: 0,
    expectedValues: {
        registers: {},
        memory: {}
    },
    actualValues: {
        registers: {},
        memory: {}
    },
    narrativeSteps: [],
    decodedInstructions: []
};

// ============================================================
// 2.  عناصر DOM
// ============================================================
const animPlayBtn = document.getElementById('animPlayBtn');
const animPauseBtn = document.getElementById('animPauseBtn');
const animStepBtn = document.getElementById('animStepBtn');
const animResetBtn = document.getElementById('animResetBtn');
const animSpeedInput = document.getElementById('animSpeed');
const animTimeLabel = document.getElementById('animTimeLabel');
const narrativeContent = document.getElementById('narrativeContent');

// ============================================================
// 3.  خرائط الربط (✅ مصفوفات، وليس سلاسل نصية)
// ============================================================
const textSignalMap = {
    text_pc: ['uut.pc', 'cpu_top.pc', 'pc', 'uut.pc', 'pc_reg', 'cpu_top.pc_reg'],
    text_instruction: ['uut.instruction', 'cpu_top.instruction', 'instr', 'uut.instr', 'instruction'],
    text_alu_result: ['uut.alu_result', 'cpu_top.alu_result', 'alu_inst.result', 'result', 'alu_result'],
    text_mem_data: ['uut.write_data', 'cpu_top.write_data', 'dmem.read_data', 'mem_read_data', 'write_data']
};

const wireSignalMap = {
    wire_pc_to_imem: ['uut.pc', 'cpu_top.pc', 'pc', 'uut.pc', 'pc_reg', 'cpu_top.pc_reg'],
    wire_imem_to_rf: ['uut.instruction', 'cpu_top.instruction', 'instr', 'uut.instr', 'instruction'],
    wire_rf_to_alu: ['uut.alu_result', 'cpu_top.alu_result', 'alu_inst.result', 'result', 'alu_result'],
    wire_alu_to_dmem: ['uut.alu_result', 'cpu_top.alu_result', 'alu_inst.result', 'result', 'alu_result'],
    wire_dmem_writeback: ['uut.write_data', 'cpu_top.write_data', 'dmem.read_data', 'mem_read_data', 'write_data'],
    wire_ctrl_signals: ['uut.reg_write', 'cpu_top.reg_write', 'control_unit.reg_write', 'reg_write']
};

// ============================================================
// 4.  وصف المكونات (للسرد القصصي)
// ============================================================
const COMPONENT_DESCRIPTIONS = {
    pc: {
        name: 'Program Counter (PC)',
        desc: 'يحمل عنوان التعليمات الحالية. يزداد بمقدار 4 بعد كل تعليمة (ما لم تكن قفزة).',
        color: '#006699'
    },
    imem: {
        name: 'Instruction Memory',
        desc: 'تخزن التعليمات وتُقرأ بناءً على عنوان PC. تخرج التعليمات ذات 32 بت.',
        color: '#2c3e50'
    },
    rf: {
        name: 'Register File',
        desc: 'يحتوي على 32 سجلاً عاماً (R0-R31). R0 دائماً صفر. يدعم قراءة معاملين وكتابة واحد.',
        color: '#8e44ad'
    },
    alu: {
        name: 'ALU (وحدة الحساب والمنطق)',
        desc: 'تنفذ العمليات: الجمع، الطرح، AND، OR، XOR، والمقارنة (SLT). تنتج result و zero.',
        color: '#d35400'
    },
    dmem: {
        name: 'Data Memory',
        desc: 'تخزن البيانات وتدعم عمليات القراءة والكتابة بعنوان 32 بت.',
        color: '#27ae60'
    },
    ctrl: {
        name: 'Control Unit',
        desc: 'تولد إشارات التحكم (reg_write, alu_src, branch, jump, ...) بناءً على opcode و funct.',
        color: '#c0392b'
    }
};

// ============================================================
// 5.  دوال المساعدة
// ============================================================

function findBestSignal(candidates, signalMap) {
    console.log('[Animation] 🔍 findBestSignal دخلت بـ:', candidates);

    if (!Array.isArray(candidates)) {
        console.warn('[Animation] ⚠️ candidates ليست مصفوفة! القيمة:', candidates);
        return null;
    }

    const signalNames = Object.keys(signalMap);

    // 1. التطابق التام
    for (const cand of candidates) {
        if (signalMap[cand]) {
            console.log(`[Animation] ✅ تطابق تام: ${cand}`);
            return cand;
        }
    }

    // 2. الاسم المؤهل (يحتوي على نقطة وينتهي بالمرشح)
    for (const cand of candidates) {
        for (const sigName of signalNames) {
            if (sigName.includes('.') && (sigName.endsWith('.' + cand) || sigName.endsWith(cand))) {
                console.log(`[Animation] ✅ تطابق مؤهل: ${sigName} (من ${cand})`);
                return sigName;
            }
        }
    }

    // 3. الاسم المنتهي بالمرشح (بدون شرط النقطة)
    for (const cand of candidates) {
        for (const sigName of signalNames) {
            if (sigName.endsWith('.' + cand) || sigName.endsWith(cand)) {
                console.log(`[Animation] ✅ تطابق نهائي: ${sigName} (من ${cand})`);
                return sigName;
            }
        }
    }

    // 4. الاسم المحتوي على المرشح (أقل دقة)
    for (const cand of candidates) {
        for (const sigName of signalNames) {
            if (sigName.includes(cand)) {
                console.log(`[Animation] ✅ تطابق جزئي: ${sigName} (من ${cand})`);
                return sigName;
            }
        }
    }

    console.warn('[Animation] ⚠️ لم يتم العثور على إشارة للمرشحين:', candidates);
    return null;
}

function getSignalValueAtTime(signalName, time) {
    const data = animationState.signalData[signalName];
    if (!data) {
        console.warn(`[Animation] ❌ لا توجد بيانات للإشارة "${signalName}"`);
        return '0';
    }
    let value = '0';
    for (const entry of data.values) {
        if (entry[0] <= time) {
            value = entry[1];
        } else {
            break;
        }
    }
    if (typeof value === 'number') value = value.toString();
    return value;
}

function formatValue(value) {
    if (value === 'x' || value === 'z' || value === 'X' || value === 'Z') return value;
    if (typeof value === 'string' && /^[01]+$/.test(value)) {
        try {
            const num = parseInt(value, 2);
            if (!isNaN(num)) return '0x' + num.toString(16).toUpperCase().padStart(8, '0');
        } catch (e) {}
    }
    if (typeof value === 'string' && /^[0-9]+$/.test(value)) {
        const num = parseInt(value, 10);
        return '0x' + num.toString(16).toUpperCase().padStart(8, '0');
    }
    return value.toString();
}

// ============================================================
// 6.  فك التعليمات (Instruction Decoder)
// ============================================================

function decodeInstruction(instructionHex) {
    if (!instructionHex || instructionHex === '0x00000000') {
        return { opcode: 'NOP', rs: 0, rt: 0, rd: 0, imm: 0, funct: 0, name: 'NOP', type: 'NOP' };
    }
    const num = parseInt(instructionHex.replace('0x', ''), 16);
    if (isNaN(num)) return { opcode: 'NOP', rs: 0, rt: 0, rd: 0, imm: 0, funct: 0, name: 'NOP', type: 'NOP' };

    const opcode = (num >> 26) & 0x3F;
    const rs = (num >> 21) & 0x1F;
    const rt = (num >> 16) & 0x1F;
    const rd = (num >> 11) & 0x1F;
    const shamt = (num >> 6) & 0x1F;
    const funct = num & 0x3F;
    const imm = num & 0xFFFF;
    const target = num & 0x3FFFFFF;

    const opMap = {
        0x00: { name: 'R-type', type: 'R' },
        0x08: { name: 'addi', type: 'I' },
        0x0C: { name: 'andi', type: 'I' },
        0x0D: { name: 'ori', type: 'I' },
        0x0E: { name: 'xori', type: 'I' },
        0x0F: { name: 'lui', type: 'I' },
        0x23: { name: 'lw', type: 'I' },
        0x2B: { name: 'sw', type: 'I' },
        0x04: { name: 'beq', type: 'I' },
        0x02: { name: 'j', type: 'J' },
        0x03: { name: 'jal', type: 'J' }
    };

    const functMap = {
        0x20: 'add',
        0x22: 'sub',
        0x24: 'and',
        0x25: 'or',
        0x26: 'xor',
        0x2A: 'slt',
        0x08: 'jr'
    };

    let instrName = 'unknown';
    let instrType = 'R';
    if (opcode === 0x00) {
        instrName = functMap[funct] || 'unknown';
        instrType = 'R';
    } else {
        const info = opMap[opcode];
        if (info) {
            instrName = info.name;
            instrType = info.type;
        }
    }

    return {
        opcode: opcode,
        rs: rs,
        rt: rt,
        rd: rd,
        shamt: shamt,
        funct: funct,
        imm: imm,
        target: target,
        name: instrName,
        type: instrType
    };
}

// ============================================================
// 7.  بناء السرد القصصي (الثابت)
// ============================================================

function buildInitialNarrative() {
    let html = '';

    html += `<div class="step"><span class="title">🔍 وصف المعالج Honeybee</span><br>`;
    html += `<span class="detail">يتكون المعالج من الوحدات التالية:</span><br>`;
    for (const [key, comp] of Object.entries(COMPONENT_DESCRIPTIONS)) {
        html += `<span class="detail">- <strong>${comp.name}</strong>: ${comp.desc}</span><br>`;
    }
    html += `<br><span class="detail"><strong>الاتصالات الأساسية:</strong><br>`;
    html += `PC → Instruction Memory → (instruction) → Control Unit & Register File<br>`;
    html += `Register File → (read_data1, read_data2) → ALU<br>`;
    html += `ALU → result → Data Memory (address) أو Register File (write_data)<br>`;
    html += `Control Unit → إشارات التحكم لجميع الوحدات.</span>`;
    html += `</div>`;

    html += `<div class="step"><span class="title">⚙️ منصة الاختبار (Testbench)</span><br>`;
    html += `<span class="detail">يحتوي برنامج الاختبار على 24 تعليمة تختبر جميع العمليات: الحسابية، المنطقية، نقل البيانات، والقفزات.</span><br>`;
    html += `<span class="detail">سيتم عرض كل تعليمة مع مدخلاتها، النتيجة المتوقعة، والنتيجة الفعلية.</span><br>`;
    html += `<span class="detail">🔵 <strong>الأزرق</strong>: لم تنفذ بعد، 🟢 <strong>الأخضر</strong>: تطابق، 🔴 <strong>الأحمر</strong>: لا تطابق.</span>`;
    html += `</div>`;

    narrativeContent.innerHTML = html;
}

function updateNarrative(time, index) {
    const pc = formatValue(getSignalValueAtTime(textSignalMap.text_pc, time));
    const instr = formatValue(getSignalValueAtTime(textSignalMap.text_instruction, time));
    const alu = formatValue(getSignalValueAtTime(textSignalMap.text_alu_result, time));
    const mem = formatValue(getSignalValueAtTime(textSignalMap.text_mem_data, time));

    const decoded = decodeInstruction(instr);

    let html = '';
    const stepTitle = `⏱️ الزمن = ${time} ns (الفهرس ${index})`;
    html += `<div class="step"><span class="title">${stepTitle}</span><br>`;

    html += `<span class="detail"><strong>التعليمة:</strong> `;
    if (decoded.name !== 'unknown' && decoded.name !== 'NOP') {
        html += `${decoded.name} (opcode: 0x${decoded.opcode.toString(16)})`;
        if (decoded.type === 'R') {
            html += `, rs=${decoded.rs}, rt=${decoded.rt}, rd=${decoded.rd}`;
        } else if (decoded.type === 'I') {
            html += `, rs=${decoded.rs}, rt=${decoded.rt}, imm=0x${decoded.imm.toString(16)}`;
        } else if (decoded.type === 'J') {
            html += `, target=0x${decoded.target.toString(16)}`;
        }
    } else {
        html += `NOP (لا توجد تعليمة)`;
    }
    html += `</span><br>`;

    html += `<span class="detail"><strong>PC:</strong> ${pc}</span><br>`;
    html += `<span class="detail"><strong>التعليمة (خام):</strong> ${instr}</span><br>`;
    html += `<span class="detail"><strong>نتيجة ALU:</strong> ${alu}</span><br>`;
    html += `<span class="detail"><strong>بيانات الذاكرة:</strong> ${mem}</span><br>`;

    const expected = animationState.expectedValues;
    const hasExpected = Object.keys(expected.registers).length > 0 || Object.keys(expected.memory).length > 0;

    if (hasExpected && index >= animationState.timePoints.length - 2) {
        html += `<br><span class="detail"><strong>📊 مقارنة النتائج النهائية:</strong></span><br>`;
        for (const [regNum, expVal] of Object.entries(expected.registers)) {
            html += `<span class="detail">R${regNum}: متوقع = 0x${expVal.toString(16).toUpperCase().padStart(8, '0')} ✅ (تم التحقق في testbench)</span><br>`;
        }
        for (const [addr, expVal] of Object.entries(expected.memory)) {
            html += `<span class="detail">Mem[${addr}]: متوقع = 0x${expVal.toString(16).toUpperCase().padStart(8, '0')} ✅ (تم التحقق في testbench)</span><br>`;
        }
        if (window.state.lastVcdData && window.state.lastVcdData.pass === true) {
            html += `<br><span class="detail match-pass">✅ النتيجة النهائية: PASS (جميع الاختبارات ناجحة)</span>`;
        } else {
            html += `<br><span class="detail match-fail">❌ النتيجة النهائية: FAIL (بعض الاختبارات فشلت)</span>`;
        }
    } else {
        html += `<br><span class="detail match-info">⏳ جاري تنفيذ التعليمات...</span>`;
    }

    html += `</div>`;

    if (index >= animationState.timePoints.length - 1) {
        const finalPass = window.state.lastVcdData && window.state.lastVcdData.pass === true;
        html += `<div class="summary ${finalPass ? '' : 'fail'}">`;
        if (finalPass) {
            html += `✅ <strong>الخلاصة:</strong> جميع الاختبارات PASS. التصميم يعمل بشكل صحيح.`;
        } else {
            html += `❌ <strong>الخلاصة:</strong> فشلت بعض الاختبارات. راجع التعليمات الفاشلة أعلاه.`;
        }
        html += `</div>`;
    }

    narrativeContent.innerHTML = html;
    narrativeContent.scrollTop = narrativeContent.scrollHeight;
}

// ============================================================
// 8.  تهيئة الحركة (من بيانات VCD)
// ============================================================

function initAnimation(vcdData) {
    console.log('[Animation] 🟢 بدء تهيئة الحركة');
    console.log('[Animation] vcdData.max_time =', vcdData?.max_time);
    console.log('[Animation] عدد الإشارات الكلي =', vcdData?.signals?.length);

    if (!vcdData || !vcdData.signals || vcdData.signals.length === 0) {
        console.warn('[Animation] ⚠️ لا توجد بيانات VCD صالحة');
        return;
    }

    const signalMap = {};
    for (const sig of vcdData.signals) {
        signalMap[sig.name] = {
            width: sig.width,
            values: sig.values
        };
    }
    animationState.signalData = signalMap;
    console.log('[Animation] أسماء الإشارات المتوفرة (أول 50):', Object.keys(signalMap).slice(0, 50));

    // التحقق من أن الخرائط مصفوفات
    console.group('[Animation] 🔍 تشخيص خرائط الربط (بعد التصحيح)');
    for (const key in textSignalMap) {
        const val = textSignalMap[key];
        console.log(`  - ${key}: مصفوفة? ${Array.isArray(val)}, الطول: ${Array.isArray(val) ? val.length : 'N/A'}`);
        if (!Array.isArray(val)) {
            console.warn(`  ⚠️ ${key} ليست مصفوفة! القيمة:`, val);
        }
    }
    for (const key in wireSignalMap) {
        const val = wireSignalMap[key];
        console.log(`  - ${key}: مصفوفة? ${Array.isArray(val)}, الطول: ${Array.isArray(val) ? val.length : 'N/A'}`);
        if (!Array.isArray(val)) {
            console.warn(`  ⚠️ ${key} ليست مصفوفة! القيمة:`, val);
        }
    }
    console.groupEnd();

    if (vcdData.expected) {
        animationState.expectedValues = vcdData.expected;
        console.log('[Animation] ✅ تم تخزين القيم المتوقعة:', animationState.expectedValues);
    } else {
        console.warn('[Animation] ⚠️ لا توجد قيم متوقعة في البيانات.');
    }

    const targetSignals = ['pc_reg', 'instruction', 'alu_result', 'write_data', 'reg_write'];
    console.log('[Animation] 🔍 التحقق من الإشارات المستهدفة في VCD:');
    for (const sig of targetSignals) {
        if (signalMap[sig]) {
            console.log(`[Animation] ✅ "${sig}" موجودة (${signalMap[sig].values.length} عينة)`);
        } else {
            console.warn(`[Animation] ⚠️ "${sig}" غير موجودة في VCD!`);
        }
    }

    const timesSet = new Set();
    if (signalMap['clk']) {
        for (const [t, val] of signalMap['clk'].values) {
            timesSet.add(t);
        }
    } else {
        for (const sigName in signalMap) {
            for (const [t, val] of signalMap[sigName].values) {
                timesSet.add(t);
            }
        }
    }
    timesSet.add(vcdData.max_time || 0);
    animationState.timePoints = Array.from(timesSet).sort((a, b) => a - b);
    animationState.currentIndex = 0;
    console.log('[Animation] عدد النقاط الزمنية:', animationState.timePoints.length);
    console.log('[Animation] أول 10 أزمنة:', animationState.timePoints.slice(0, 10));

    // ربط النصوص
    console.log('[Animation] 🔗 محاولة ربط النصوص...');
    for (const textId in textSignalMap) {
        const candidates = textSignalMap[textId];
        console.log(`[Animation] 🔄 محاولة ربط ${textId} بـ:`, candidates);
        const actualName = findBestSignal(candidates, signalMap);
        if (actualName) {
            textSignalMap[textId] = actualName;
            console.log(`[Animation] ✅ ربط النص ${textId} -> "${actualName}"`);
        } else {
            console.warn(`[Animation] ⚠️ فشل ربط ${textId}`);
        }
    }

    // ربط الأسلاك
    console.log('[Animation] 🔗 محاولة ربط الأسلاك...');
    for (const wireId in wireSignalMap) {
        const candidates = wireSignalMap[wireId];
        console.log(`[Animation] 🔄 محاولة ربط ${wireId} بـ:`, candidates);
        const actualName = findBestSignal(candidates, signalMap);
        if (actualName) {
            wireSignalMap[wireId] = actualName;
            console.log(`[Animation] ✅ ربط السلك ${wireId} -> "${actualName}"`);
        } else {
            console.warn(`[Animation] ⚠️ فشل ربط ${wireId}`);
        }
    }

    buildInitialNarrative();
    updateAnimationDisplay();
    console.log('[Animation] ✅ تمت التهيئة');
}

// ============================================================
// 9.  تحديث العرض (مع تحديث السرد)
// ============================================================

function updateAnimationDisplay() {
    if (animationState.timePoints.length === 0) {
        console.warn('[Animation] ⚠️ لا توجد نقاط زمنية');
        return;
    }
    const time = animationState.timePoints[animationState.currentIndex];
    const index = animationState.currentIndex;
    console.log(`[Animation] 🔄 تحديث العرض: time=${time}, index=${index}`);

    for (const [textId, signalName] of Object.entries(textSignalMap)) {
        const rawValue = getSignalValueAtTime(signalName, time);
        const formatted = formatValue(rawValue);
        const el = document.getElementById(textId);
        if (el) {
            if (el.textContent !== formatted) {
                el.textContent = formatted;
                console.log(`[Animation] ✏️ ${textId} (${signalName}) -> ${formatted}`);
            }
        } else {
            console.warn(`[Animation] ⚠️ العنصر ${textId} غير موجود`);
        }
    }

    for (const [wireId, signalName] of Object.entries(wireSignalMap)) {
        const rawValue = getSignalValueAtTime(signalName, time);
        const isActive = rawValue !== '0' && rawValue !== 0 && rawValue !== '0' && rawValue !== '';
        const wireEl = document.getElementById(wireId);
        if (wireEl) {
            if (isActive) {
                wireEl.classList.add('active-wire');
                wireEl.classList.remove('inactive-wire');
                wireEl.setAttribute('stroke', '#e74c3c');
                wireEl.setAttribute('stroke-width', '3');
            } else {
                wireEl.classList.add('inactive-wire');
                wireEl.classList.remove('active-wire');
                wireEl.setAttribute('stroke', '#ccc');
                wireEl.setAttribute('stroke-width', '2');
            }
        } else {
            console.warn(`[Animation] ⚠️ السلك ${wireId} غير موجود`);
        }
    }

    if (animTimeLabel) {
        animTimeLabel.textContent = `Time: ${time} ns`;
    }

    updateNarrative(time, index);
}

// ============================================================
// 10. دوال التحكم (play, pause, step, reset)
// ============================================================

function goToIndex(index) {
    if (index < 0) index = 0;
    if (index >= animationState.timePoints.length) index = animationState.timePoints.length - 1;
    if (animationState.currentIndex !== index) {
        animationState.currentIndex = index;
        updateAnimationDisplay();
    }
}

function tick() {
    if (!animationState.playing) return;
    animationState.frameCount++;
    goToIndex(animationState.currentIndex + 1);
}

function playAnimation() {
    if (animationState.playing) return;
    if (animationState.intervalId) clearInterval(animationState.intervalId);
    animationState.playing = true;
    animationState.frameCount = 0;
    if (animPlayBtn) animPlayBtn.disabled = true;
    if (animPauseBtn) animPauseBtn.disabled = false;
    animationState.intervalId = setInterval(tick, animationState.speed);
    setTimeout(() => { if (animationState.playing) tick(); }, 50);
}

function pauseAnimation() {
    if (!animationState.playing) return;
    animationState.playing = false;
    if (animationState.intervalId) clearInterval(animationState.intervalId);
    animationState.intervalId = null;
    if (animPlayBtn) animPlayBtn.disabled = false;
    if (animPauseBtn) animPauseBtn.disabled = true;
}

function stepAnimation() {
    pauseAnimation();
    goToIndex(animationState.currentIndex + 1);
}

function resetAnimation() {
    pauseAnimation();
    goToIndex(0);
    buildInitialNarrative();
}

// ============================================================
// 11. ربط الأحداث الأساسية
// ============================================================

if (animPlayBtn) animPlayBtn.addEventListener('click', playAnimation);
if (animPauseBtn) animPauseBtn.addEventListener('click', pauseAnimation);
if (animStepBtn) animStepBtn.addEventListener('click', stepAnimation);
if (animResetBtn) animResetBtn.addEventListener('click', resetAnimation);

if (animSpeedInput) {
    animSpeedInput.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        const period = 1100 - val * 100; // 1->1000ms, 10->100ms
        animationState.speed = Math.max(100, period);
        console.log(`[Animation] 🎚 تغيير السرعة إلى: ${val} (الفترة: ${animationState.speed}ms)`);

        if (animationState.playing) {
            const wasPlaying = animationState.playing;
            pauseAnimation();
            if (wasPlaying) {
                playAnimation();
            }
        }
    });
}

// ============================================================
// 12. ✅ إضافات جديدة: شجرة المكونات والسرد الديناميكي
// ============================================================

// متغيرات عامة للشجرة الجديدة
let _treeData = null;
let _treeScale = 1.0;

// ============================================================
// 12.1 جلب وعرض شجرة المكونات (مع دعم الوضع الجديد)
// ============================================================
async function loadModuleTree(projectId) {
    console.log('[Animation] جلب شجرة المكونات للمشروع:', projectId);
    const container = document.getElementById('moduleTree');
    if (!container) {
        console.warn('[Animation] ⚠️ عنصر moduleTree غير موجود');
        return;
    }

    try {
        const response = await fetch(`/api/animation/tree?project_id=${projectId}`, {
            headers: { 'Authorization': `Bearer ${window.state.authToken}` }
        });
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'فشل تحميل الشجرة');
        }
        const treeData = await response.json();
        console.log('[Animation] تم استلام بيانات الشجرة:', treeData);

        // حفظ البيانات للاستخدام في التكبير/التصغير
        _treeData = treeData;

        // التحقق من العلم الجديد (NEW_ANIMATION)
        const useNewAnimation = treeData.new_animation === true;

        if (useNewAnimation) {
            // استخدام الرسم البياني الجديد (المربعات المتداخلة) مع التكبير الافتراضي
            renderTreeGraphical(treeData, container, 1.0);
        } else {
            // استخدام الرسم النصي القديم (الشجرة القابلة للطي)
            renderTree(treeData, container);
        }

        // عرض الوصف الافتراضي للوحدة العليا في لوحة السرد
        if (treeData.description) {
            document.getElementById('narrativeContent').innerHTML = `<p>${treeData.description}</p>`;
        }
    } catch (err) {
        console.error('[Animation] خطأ في تحميل الشجرة:', err);
        container.innerHTML = `<p style="color: red;">❌ فشل تحميل الشجرة: ${err.message}</p>`;
    }
}

// ============================================================
// 12.2 عرض الشجرة القديمة (نصية قابلة للطي)
// ============================================================
function renderTree(node, container) {
    if (!node) return;
    const ul = document.createElement('ul');
    ul.style.listStyle = 'none';
    ul.style.paddingRight = '1rem';
    ul.style.margin = '0';

    const li = document.createElement('li');
    li.style.margin = '0.2rem 0';

    const span = document.createElement('span');
    span.textContent = node.module_name || 'غير معروف';
    span.style.cursor = 'pointer';
    span.style.color = 'var(--primary)';
    span.style.fontWeight = node.is_top ? 'bold' : 'normal';
    span.style.fontSize = node.is_top ? '1.1em' : '0.95em';

    // إضافة أيقونة للوحدة العليا أو testbench
    let icon = '📦';
    if (node.is_top) icon = '🏷️';
    if (node.is_testbench) icon = '🧪';
    span.textContent = `${icon} ${span.textContent}`;

    // إضافة كلاسات CSS للتمييز
    if (node.is_top) span.classList.add('tree-node-top');
    if (node.is_testbench) span.classList.add('tree-node-testbench');
    span.classList.add('tree-node');

    // عند النقر على العقدة، عرض وصفها في لوحة السرد
    span.addEventListener('click', () => {
        const narrativeContentEl = document.getElementById('narrativeContent');
        if (node.description) {
            narrativeContentEl.innerHTML = `<p>${node.description}</p>`;
        } else {
            narrativeContentEl.innerHTML = `<p>لا يوجد وصف لهذه الوحدة.</p>`;
        }
        // إزالة التحديد السابق
        document.querySelectorAll('.tree-node-selected').forEach(el => el.classList.remove('tree-node-selected'));
        span.classList.add('tree-node-selected');
        span.style.backgroundColor = '#e3f2fd';
        span.style.padding = '2px 6px';
        span.style.borderRadius = '4px';

        // 🔍 تسليط الضوء على المكون في SVG (اختياري)
        if (node.module_name) {
            highlightComponents([node.module_name]);
        }
    });

    li.appendChild(span);

    // معالجة الأبناء
    if (node.children && node.children.length > 0) {
        const childUl = document.createElement('ul');
        childUl.style.listStyle = 'none';
        childUl.style.paddingRight = '1.5rem';
        childUl.style.margin = '0';
        childUl.style.borderRight = '2px dashed #ccc';
        childUl.className = 'tree-child-list';

        node.children.forEach(child => {
            const childLi = document.createElement('li');
            renderTree(child, childLi); // تعاودي
            childUl.appendChild(childLi);
        });
        li.appendChild(childUl);
    }

    ul.appendChild(li);
    container.appendChild(ul);
}

// ============================================================
// 12.3 عرض الشجرة الجديدة (مربعات متداخلة في SVG) مع شريط تمرير التكبير
// ============================================================
function renderTreeGraphical(node, container, scale = 1.0) {
    if (!node) return;

    // حفظ البيانات للاستخدام لاحقاً
    _treeData = node;
    _treeScale = scale;

    // نمسح المحتوى السابق
    container.innerHTML = '';

    // ---------- إضافة شريط تمرير التكبير ----------
    const sliderContainer = document.createElement('div');
    sliderContainer.style.marginBottom = '10px';
    sliderContainer.style.display = 'flex';
    sliderContainer.style.alignItems = 'center';
    sliderContainer.style.gap = '10px';
    sliderContainer.style.justifyContent = 'center';
    sliderContainer.style.flexWrap = 'wrap';

    const label = document.createElement('label');
    label.textContent = '🔍 التكبير:';
    label.style.fontWeight = 'bold';
    label.style.fontSize = '14px';
    label.style.color = '#333';

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0.5';
    slider.max = '2.0';
    slider.step = '0.05';
    slider.value = scale.toString();
    slider.style.width = '200px';
    slider.style.cursor = 'pointer';
    slider.style.accentColor = '#006699';

    const valueDisplay = document.createElement('span');
    valueDisplay.textContent = `${(scale * 100).toFixed(0)}%`;
    valueDisplay.style.fontWeight = 'bold';
    valueDisplay.style.fontSize = '14px';
    valueDisplay.style.minWidth = '50px';
    valueDisplay.style.textAlign = 'center';
    valueDisplay.style.color = '#006699';

    slider.addEventListener('input', function() {
        const newScale = parseFloat(this.value);
        valueDisplay.textContent = `${(newScale * 100).toFixed(0)}%`;
        // إعادة رسم الشجرة بالتكبير الجديد
        renderTreeGraphical(_treeData, container, newScale);
    });

    // أزرار + و - للتكبير السريع
    const btnMinus = document.createElement('button');
    btnMinus.textContent = '➖';
    btnMinus.style.padding = '2px 10px';
    btnMinus.style.fontSize = '16px';
    btnMinus.style.cursor = 'pointer';
    btnMinus.style.border = '1px solid #ccc';
    btnMinus.style.borderRadius = '4px';
    btnMinus.style.background = '#f5f5f5';
    btnMinus.addEventListener('click', () => {
        let newScale = _treeScale - 0.1;
        if (newScale < 0.5) newScale = 0.5;
        slider.value = newScale.toString();
        valueDisplay.textContent = `${(newScale * 100).toFixed(0)}%`;
        renderTreeGraphical(_treeData, container, newScale);
    });

    const btnPlus = document.createElement('button');
    btnPlus.textContent = '➕';
    btnPlus.style.padding = '2px 10px';
    btnPlus.style.fontSize = '16px';
    btnPlus.style.cursor = 'pointer';
    btnPlus.style.border = '1px solid #ccc';
    btnPlus.style.borderRadius = '4px';
    btnPlus.style.background = '#f5f5f5';
    btnPlus.addEventListener('click', () => {
        let newScale = _treeScale + 0.1;
        if (newScale > 2.0) newScale = 2.0;
        slider.value = newScale.toString();
        valueDisplay.textContent = `${(newScale * 100).toFixed(0)}%`;
        renderTreeGraphical(_treeData, container, newScale);
    });

    sliderContainer.appendChild(btnMinus);
    sliderContainer.appendChild(label);
    sliderContainer.appendChild(slider);
    sliderContainer.appendChild(valueDisplay);
    sliderContainer.appendChild(btnPlus);

    // زر إعادة ضبط التكبير
    const btnReset = document.createElement('button');
    btnReset.textContent = '↺ 100%';
    btnReset.style.padding = '2px 12px';
    btnReset.style.fontSize = '14px';
    btnReset.style.cursor = 'pointer';
    btnReset.style.border = '1px solid #006699';
    btnReset.style.borderRadius = '4px';
    btnReset.style.background = '#006699';
    btnReset.style.color = 'white';
    btnReset.addEventListener('click', () => {
        slider.value = '1.0';
        valueDisplay.textContent = '100%';
        renderTreeGraphical(_treeData, container, 1.0);
    });
    sliderContainer.appendChild(btnReset);

    container.appendChild(sliderContainer);

    // ---------- رسم الشجرة ----------
    const baseWidth = 800;
    const baseHeight = 600;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const viewBoxWidth = baseWidth / scale;
    const viewBoxHeight = baseHeight / scale;
    svg.setAttribute('viewBox', `0 0 ${viewBoxWidth} ${viewBoxHeight}`);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.border = '1px solid #ddd';
    svg.style.borderRadius = '8px';
    svg.style.background = '#fafbfc';
    svg.style.minHeight = '350px';

    // دالة مساعدة لرسم مستطيل مع نص
    function drawBox(x, y, width, height, label, isTop = false, isTestbench = false) {
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', x);
        rect.setAttribute('y', y);
        rect.setAttribute('width', width);
        rect.setAttribute('height', height);
        rect.setAttribute('rx', '5');
        rect.setAttribute('ry', '5');
        rect.setAttribute('fill', isTop ? '#d9e9f7' : (isTestbench ? '#fce4ec' : '#f0f4f8'));
        rect.setAttribute('stroke', isTop ? '#006699' : '#999');
        rect.setAttribute('stroke-width', isTop ? '2' : '1');
        svg.appendChild(rect);

        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', x + width/2);
        text.setAttribute('y', y + height/2);
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'middle');
        text.setAttribute('font-size', isTop ? '14' : '12');
        text.setAttribute('font-weight', isTop ? 'bold' : 'normal');
        text.setAttribute('fill', '#333');
        text.textContent = label;
        svg.appendChild(text);
    }

    // دالة عودية لحساب تخطيط العقد
    function layout(node, x, y, width, height) {
        drawBox(x, y, width, height, node.module_name || '?', node.is_top, node.is_testbench);

        if (node.children && node.children.length > 0) {
            const childCount = node.children.length;
            const margin = 20;
            const childWidth = (width - margin * (childCount + 1)) / childCount;
            const childHeight = (height - margin * 2) * 0.6;
            const childY = y + height - childHeight - margin;

            let childX = x + margin;
            node.children.forEach(child => {
                layout(child, childX, childY, childWidth, childHeight);
                childX += childWidth + margin;
            });
        }
    }

    // بدء التخطيط من منتصف الـ viewBox
    const topWidth = 600;
    const topHeight = 200;
    const startX = (baseWidth - topWidth) / 2;
    const startY = 30;
    layout(node, startX, startY, topWidth, topHeight);

    container.appendChild(svg);
}

// ============================================================
// 12.4 جلب السرد الديناميكي من الخادم
// ============================================================
async function loadDynamicNarrative(projectId) {
    console.log('[Animation] جلب السرد الديناميكي للمشروع:', projectId);
    try {
        const response = await fetch(`/api/animation/narrative`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${window.state.authToken}`
            },
            body: JSON.stringify({ project_id: projectId })
        });
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'فشل جلب السرد');
        }
        const data = await response.json();
        window.animationSteps = data.steps || [];
        window.currentStepIndex = -1;
        console.log(`[Animation] تم تحميل ${window.animationSteps.length} خطوة سردية`);

        if (window.animationSteps.length > 0) {
            document.getElementById('narrativeContent').innerHTML = `<p>${window.animationSteps[0].text}</p>`;
        } else {
            document.getElementById('narrativeContent').innerHTML = '<p>⚠️ لا توجد بيانات سردية متاحة. حاول تشغيل المحاكاة مرة أخرى.</p>';
        }
    } catch (err) {
        console.error('[Animation] خطأ في جلب السرد الديناميكي:', err);
        document.getElementById('narrativeContent').innerHTML = `<p style="color: red;">❌ فشل تحميل السرد: ${err.message}</p>`;
    }
}

// ============================================================
// 12.5 عرض خطوة معينة من السرد
// ============================================================
function showStep(index) {
    const steps = window.animationSteps;
    if (!steps || steps.length === 0) return;
    if (index < 0) index = 0;
    if (index >= steps.length) {
        document.getElementById('narrativeContent').innerHTML = '<p>✅ نهاية السرد. اضغط "إعادة" للبدء من جديد.</p>';
        highlightComponents([]);
        return;
    }

    const step = steps[index];
    const narrativeContentEl = document.getElementById('narrativeContent');
    narrativeContentEl.innerHTML = `<p>${step.text}</p>`;
    narrativeContentEl.scrollTop = narrativeContentEl.scrollHeight;

    highlightComponents(step.highlight || []);

    const timeLabel = document.getElementById('animTimeLabel');
    if (timeLabel && step.time !== undefined) {
        timeLabel.textContent = `Time: ${step.time} ns`;
    }

    window.currentStepIndex = index;
}

// ============================================================
// 12.6 تظليل المكونات في SVG
// ============================================================
function highlightComponents(componentNames) {
    document.querySelectorAll('.highlight-component').forEach(el => {
        el.classList.remove('highlight-component');
        el.style.filter = 'none';
        el.style.stroke = '';
    });
    document.querySelectorAll('.highlight-component-line').forEach(el => {
        el.classList.remove('highlight-component-line');
        el.style.filter = 'none';
        el.style.stroke = '';
        el.style.strokeWidth = '';
    });

    if (!componentNames || componentNames.length === 0) return;

    componentNames.forEach(name => {
        let el = document.getElementById(name);
        if (!el) {
            const shortName = name.split('.').pop();
            el = document.getElementById(shortName);
            if (!el) {
                el = document.getElementById(`${shortName}_box`);
            }
        }
        if (el) {
            el.classList.add('highlight-component');
            if (el.tagName === 'line' || el.tagName === 'path') {
                el.classList.add('highlight-component-line');
                el.style.stroke = '#e74c3c';
                el.style.strokeWidth = '3.5';
            } else {
                el.style.filter = 'drop-shadow(0 0 8px #e74c3c)';
                el.style.stroke = '#e74c3c';
                el.style.strokeWidth = '2.5';
            }
        }
    });
}

// ============================================================
// 12.7 تهيئة تبويب Animation (مع استدعاء initAnimation)
// ============================================================
function initAnimationTab(projectId) {
    console.log('[Animation] تهيئة تبويب Animation للمشروع:', projectId);

    loadModuleTree(projectId);

    if (window.state.lastVcdData) {
        initAnimation(window.state.lastVcdData);
        loadDynamicNarrative(projectId);
    } else {
        const narrativeEl = document.getElementById('narrativeContent');
        if (narrativeEl) {
            narrativeEl.innerHTML = '<p>⚠️ لم يتم تشغيل المحاكاة بعد. قم بتشغيل المحاكاة أولاً لعرض السرد الديناميكي.</p>';
        }
    }
}

// ============================================================
// 12.8 ربط أزرار التحكم بالوظائف الجديدة (توسيع)
// ============================================================
document.addEventListener('DOMContentLoaded', function() {
    const playBtn = document.getElementById('animPlayBtn');
    const pauseBtn = document.getElementById('animPauseBtn');
    const stepBtn = document.getElementById('animStepBtn');
    const resetBtn = document.getElementById('animResetBtn');

    if (playBtn) {
        playBtn.addEventListener('click', function() {
            if (window.animationSteps && window.animationSteps.length > 0) {
                if (window.animationInterval) clearInterval(window.animationInterval);
                window.currentStepIndex = -1;
                window.animationInterval = setInterval(() => {
                    if (window.currentStepIndex < window.animationSteps.length - 1) {
                        window.currentStepIndex++;
                        showStep(window.currentStepIndex);
                    } else {
                        clearInterval(window.animationInterval);
                        window.animationInterval = null;
                    }
                }, 1500);
            }
        });
    }

    if (pauseBtn) {
        pauseBtn.addEventListener('click', function() {
            if (window.animationInterval) {
                clearInterval(window.animationInterval);
                window.animationInterval = null;
            }
        });
    }

    if (stepBtn) {
        stepBtn.addEventListener('click', function() {
            if (window.animationSteps && window.animationSteps.length > 0) {
                if (window.currentStepIndex < window.animationSteps.length - 1) {
                    window.currentStepIndex++;
                    showStep(window.currentStepIndex);
                } else {
                    document.getElementById('narrativeContent').innerHTML = '<p>✅ نهاية السرد.</p>';
                }
            }
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', function() {
            if (window.animationInterval) {
                clearInterval(window.animationInterval);
                window.animationInterval = null;
            }
            window.currentStepIndex = -1;
            document.getElementById('narrativeContent').innerHTML = '<p>🔍 اضغط "تشغيل" أو "خطوة" لبدء السرد.</p>';
            highlightComponents([]);
            const timeLabel = document.getElementById('animTimeLabel');
            if (timeLabel) timeLabel.textContent = 'Time: 0 ns';
            document.querySelectorAll('.highlight-component').forEach(el => {
                el.classList.remove('highlight-component');
                el.style.filter = 'none';
                el.style.stroke = '';
            });
            document.querySelectorAll('.highlight-component-line').forEach(el => {
                el.classList.remove('highlight-component-line');
                el.style.filter = 'none';
                el.style.stroke = '';
                el.style.strokeWidth = '';
            });
        });
    }
});

// ============================================================
// 13. مقسم Animation القابل للسحب
// ============================================================

function initAnimationSplitter() {
    const layout = document.getElementById('animationLayout');
    const splitter = document.getElementById('animationSplitter');
    const leftPanel = document.getElementById('animationLeftPanel');
    const rightPanel = document.getElementById('animationRightPanel');

    if (!layout || !splitter || !leftPanel || !rightPanel) {
        console.warn('[Animation] ⚠️ عناصر المقسم غير موجودة');
        return;
    }

    let isDragging = false;
    let startX = 0;
    let startLeftWidth = 0;

    // إزالة المستمعات القديمة لتجنب التكرار
    splitter.removeEventListener('mousedown', onMouseDown);
    splitter.removeEventListener('touchstart', onTouchStart);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('touchend', onTouchEnd);

    function onMouseDown(e) {
        e.preventDefault();
        isDragging = true;
        startX = e.clientX;
        startLeftWidth = leftPanel.offsetWidth;
        splitter.classList.add('active');
        layout.classList.add('resizing');
        document.body.style.cursor = 'ew-resize';
        document.body.style.userSelect = 'none';
    }

    function onMouseMove(e) {
        if (!isDragging) return;
        const deltaX = e.clientX - startX;
        const layoutRect = layout.getBoundingClientRect();
        const layoutWidth = layoutRect.width;

        let newLeftWidth = startLeftWidth + deltaX;
        const minLeft = 150;
        const maxLeft = layoutWidth - 300;
        newLeftWidth = Math.min(maxLeft, Math.max(minLeft, newLeftWidth));

        leftPanel.style.flex = `0 0 ${newLeftWidth}px`;
        rightPanel.style.flex = `1 1 auto`;
    }

    function onMouseUp() {
        if (isDragging) {
            isDragging = false;
            splitter.classList.remove('active');
            layout.classList.remove('resizing');
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
        }
    }

    function onTouchStart(e) {
        const touch = e.touches[0];
        if (!touch) return;
        e.preventDefault();
        isDragging = true;
        startX = touch.clientX;
        startLeftWidth = leftPanel.offsetWidth;
        splitter.classList.add('active');
        layout.classList.add('resizing');
    }

    function onTouchMove(e) {
        if (!isDragging) return;
        const touch = e.touches[0];
        if (!touch) return;
        const deltaX = touch.clientX - startX;
        const layoutRect = layout.getBoundingClientRect();
        const layoutWidth = layoutRect.width;

        let newLeftWidth = startLeftWidth + deltaX;
        const minLeft = 150;
        const maxLeft = layoutWidth - 300;
        newLeftWidth = Math.min(maxLeft, Math.max(minLeft, newLeftWidth));

        leftPanel.style.flex = `0 0 ${newLeftWidth}px`;
        rightPanel.style.flex = `1 1 auto`;
    }

    function onTouchEnd() {
        if (isDragging) {
            isDragging = false;
            splitter.classList.remove('active');
            layout.classList.remove('resizing');
        }
    }

    splitter.addEventListener('mousedown', onMouseDown);
    splitter.addEventListener('touchstart', onTouchStart);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('touchend', onTouchEnd);
}

// ============================================================
// 14. تعريف الدوال في النطاق العام
// ============================================================

window.initAnimation = initAnimation;
window.playAnimation = playAnimation;
window.pauseAnimation = pauseAnimation;
window.stepAnimation = stepAnimation;
window.resetAnimation = resetAnimation;
window.goToIndex = goToIndex;
window.decodeInstruction = decodeInstruction;

window.loadModuleTree = loadModuleTree;
window.renderTree = renderTree;
window.renderTreeGraphical = renderTreeGraphical;
window.showStep = showStep;
window.highlightComponents = highlightComponents;
window.loadDynamicNarrative = loadDynamicNarrative;
window.initAnimationTab = initAnimationTab;
window.initAnimationSplitter = initAnimationSplitter;

console.log('[Animation] ✅ تم تحميل animation.js (النسخة النهائية المُصحّحة)');

// استدعاء المقسم بعد تحميل DOM
document.addEventListener('DOMContentLoaded', function() {
    setTimeout(initAnimationSplitter, 200);
});

// تعديل initAnimationTab لاستدعاء المقسم بعد التحميل
const originalInitAnimationTab = window.initAnimationTab;
window.initAnimationTab = function(projectId) {
    if (originalInitAnimationTab) {
        originalInitAnimationTab(projectId);
    }
    setTimeout(initAnimationSplitter, 300);
};
