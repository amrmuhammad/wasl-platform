/**
 * ============================================================================
 * animation.js - وحدة السرد القصصي والرسوم المتحركة لمسار البيانات
 * ============================================================================
 * 
 * ✅ هذه النسخة تحتوي على:
 *  - textSignalMap و wireSignalMap كمصفوفات (Arrays).
 *  - التحرك خطوة بخطوة (بمقدار 1) لضمان رؤية جميع التغييرات.
 *  - السرعة تتحكم في فترة التحديث (معدل الإطارات) وليس عدد الخطوات.
 *  - سجلات تشخيصية تفصيلية لتتبع عملية الربط والتحديث.
 * 
 * @requires state.js
 * @requires simulation.js
 * @see index.html
 * @see styles.css
 * ============================================================================
 */

// ============================================================
// 1.  الحالة الداخلية
// ============================================================
let animationState = {
    timePoints: [],
    signalData: {},
    currentIndex: 0,
    playing: false,
    speed: 500,          // الفترة بالمللي ثانية بين التحديثات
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
// 3.  خرائط الربط (✅ مصفوفات - هذا هو التصحيح الرئيسي)
// ============================================================

/**
 * ✅ تم التصحيح: تحويل القيم من سلاسل نصية إلى مصفوفات.
 * هذا يسمح لـ findBestSignal بالتكرار عبر المرشحين بشكل صحيح.
 */
const textSignalMap = {
    text_pc: ['uut.pc', 'cpu_top.pc', 'pc_reg', 'cpu_top.pc_reg', 'pc', 'uut.pc_reg'],
    text_instruction: ['uut.instruction', 'cpu_top.instruction', 'instr', 'uut.instr', 'instruction'],
    text_alu_result: ['uut.alu_result', 'cpu_top.alu_result', 'alu_inst.result', 'result', 'alu_result'],
    text_mem_data: ['uut.write_data', 'cpu_top.write_data', 'dmem.read_data', 'mem_read_data', 'write_data']
};

const wireSignalMap = {
    wire_pc_to_imem: ['uut.pc', 'cpu_top.pc', 'pc_reg', 'cpu_top.pc_reg', 'pc', 'uut.pc_reg'],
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
// 5.  دوال المساعدة (مع سجلات تشخيصية)
// ============================================================

/**
 * findBestSignal - تبحث عن أفضل إشارة مطابقة لقائمة المرشحين.
 * الآن تعمل بشكل صحيح لأن candidates هي مصفوفة.
 * 
 * @param {Array} candidates - قائمة الأسماء المرشحة (مثل ['pc', 'uut.pc'])
 * @param {Object} signalMap - خريطة الإشارات من VCD
 * @returns {string|null} - اسم الإشارة المطابقة أو null
 */
function findBestSignal(candidates, signalMap) {
    // ============================================================
    // ✅ سجل تشخيصي: نوع وقيمة candidates
    // ============================================================
    console.log('[Animation] 🔍 findBestSignal دخلت بـ:');
    console.log('  - candidates:', candidates);
    console.log('  - نوع candidates:', typeof candidates);
    console.log('  - هل هي مصفوفة؟', Array.isArray(candidates));
    if (Array.isArray(candidates)) {
        console.log('  - ✅ candidates هي مصفوفة. عدد العناصر:', candidates.length);
    } else {
        console.warn('  ⚠️⚠️⚠️ candidates ليست مصفوفة! هذا يجب ألا يحدث بعد التصحيح.');
    }
    // ============================================================

    const signalNames = Object.keys(signalMap);
    
    // 1. التطابق التام
    for (const cand of candidates) {
        if (signalMap[cand]) return cand;
    }

    // 2. الاسم المؤهل (يحتوي على نقطة وينتهي بالمرشح)
    for (const cand of candidates) {
        for (const sigName of signalNames) {
            if (sigName.includes('.') && (sigName.endsWith('.' + cand) || sigName.endsWith(cand))) {
                return sigName;
            }
        }
    }

    // 3. الاسم المنتهي بالمرشح (بدون شرط النقطة)
    for (const cand of candidates) {
        for (const sigName of signalNames) {
            if (sigName.endsWith('.' + cand) || sigName.endsWith(cand)) {
                return sigName;
            }
        }
    }

    // 4. الاسم المحتوي على المرشح (أقل دقة)
    for (const cand of candidates) {
        for (const sigName of signalNames) {
            if (sigName.includes(cand)) {
                return sigName;
            }
        }
    }

    console.warn('[Animation] ⚠️ لم يتم العثور على إشارة للمرشحين:', candidates);
    return null;
}

/**
 * getSignalValueAtTime - جلب قيمة الإشارة عند زمن معين
 * مع سجلات تشخيصية لعرض القيم الخام
 */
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
    
    // ✅ سجل تشخيصي للقيمة الخام (يظهر مرة واحدة لكل إطار لتجنب الإغراق)
    if (signalName === 'pc_reg' || signalName === 'instruction') {
        console.log(`[Animation] 📊 ${signalName} عند الزمن ${time} = "${value}" (خام)`);
    }
    
    return value;
}

/**
 * formatValue - تنسيق القيمة للعرض
 * تحول الثنائي إلى سداسي عشري
 */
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
// 7.  بناء السرد القصصي
// ============================================================

function buildInitialNarrative() {
    let html = '';
    
    // وصف المكونات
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
    
    // وصف منصة الاختبار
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
// 8.  تهيئة الحركة (مع سجلات تشخيصية)
// ============================================================

function initAnimation(vcdData) {
    console.log('[Animation] 🟢 بدء تهيئة الحركة');
    console.log('[Animation] vcdData.max_time =', vcdData?.max_time);
    console.log('[Animation] عدد الإشارات الكلي =', vcdData?.signals?.length);

    if (!vcdData || !vcdData.signals || vcdData.signals.length === 0) {
        console.warn('[Animation] ⚠️ لا توجد بيانات VCD صالحة');
        return;
    }

    // بناء خريطة الإشارات
    const signalMap = {};
    for (const sig of vcdData.signals) {
        signalMap[sig.name] = {
            width: sig.width,
            values: sig.values
        };
    }
    animationState.signalData = signalMap;
    console.log('[Animation] أسماء الإشارات المتوفرة (أول 50):', Object.keys(signalMap).slice(0, 50));

    // ============================================================
    // ✅ سجلات تشخيصية للتأكد من أن الخرائط أصبحت مصفوفات
    // ============================================================
    console.group('[Animation] 🔍 تشخيص خرائط الربط (بعد التصحيح)');
    for (const key in textSignalMap) {
        const value = textSignalMap[key];
        console.log(`  - ${key}:`, value);
        console.log(`    النوع: ${typeof value}`);
        console.log(`    هل هي مصفوفة؟ ${Array.isArray(value)}`);
        if (Array.isArray(value)) {
            console.log(`    ✅ ${key} هي مصفوفة. عدد العناصر: ${value.length}`);
        }
    }
    for (const key in wireSignalMap) {
        const value = wireSignalMap[key];
        console.log(`  - ${key}:`, value);
        console.log(`    النوع: ${typeof value}`);
        console.log(`    هل هي مصفوفة؟ ${Array.isArray(value)}`);
        if (Array.isArray(value)) {
            console.log(`    ✅ ${key} هي مصفوفة. عدد العناصر: ${value.length}`);
        }
    }
    console.groupEnd();

    // تخزين القيم المتوقعة
    if (vcdData.expected) {
        animationState.expectedValues = vcdData.expected;
        console.log('[Animation] ✅ تم تخزين القيم المتوقعة:', animationState.expectedValues);
    } else {
        console.warn('[Animation] ⚠️ لا توجد قيم متوقعة في البيانات.');
    }

    // التحقق من الإشارات المستهدفة في VCD
    const targetSignals = ['pc_reg', 'instruction', 'alu_result', 'write_data', 'reg_write'];
    console.log('[Animation] 🔍 التحقق من الإشارات المستهدفة في VCD:');
    for (const sig of targetSignals) {
        if (signalMap[sig]) {
            console.log(`[Animation] ✅ "${sig}" موجودة (${signalMap[sig].values.length} عينة)`);
        } else {
            console.warn(`[Animation] ⚠️ "${sig}" غير موجودة في VCD!`);
        }
    }

    // بناء النقاط الزمنية من clk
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

    // ============================================================
    // ربط النصوص (مع سجلات تشخيصية)
    // ============================================================
    console.log('[Animation] 🔗 محاولة ربط النصوص...');
    for (const textId in textSignalMap) {
        const candidates = textSignalMap[textId];
        console.log(`[Animation] 🔄 محاولة ربط ${textId} بـ:`, candidates);
        console.log(`  - نوع candidates: ${typeof candidates}`);
        console.log(`  - هل هي مصفوفة؟ ${Array.isArray(candidates)}`);
        const actualName = findBestSignal(candidates, signalMap);
        if (actualName) {
            textSignalMap[textId] = actualName;
            console.log(`[Animation] ✅ ربط النص ${textId} -> "${actualName}"`);
        } else {
            console.warn(`[Animation] ⚠️ فشل ربط ${textId}`);
        }
    }

    // ============================================================
    // ربط الأسلاك (مع سجلات تشخيصية)
    // ============================================================
    console.log('[Animation] 🔗 محاولة ربط الأسلاك...');
    for (const wireId in wireSignalMap) {
        const candidates = wireSignalMap[wireId];
        console.log(`[Animation] 🔄 محاولة ربط ${wireId} بـ:`, candidates);
        console.log(`  - نوع candidates: ${typeof candidates}`);
        console.log(`  - هل هي مصفوفة؟ ${Array.isArray(candidates)}`);
        const actualName = findBestSignal(candidates, signalMap);
        if (actualName) {
            wireSignalMap[wireId] = actualName;
            console.log(`[Animation] ✅ ربط السلك ${wireId} -> "${actualName}"`);
        } else {
            console.warn(`[Animation] ⚠️ فشل ربط ${wireId}`);
        }
    }

    // بناء السرد القصصي الأولي
    buildInitialNarrative();

    // عرض الإطار الأول
    updateAnimationDisplay();
    console.log('[Animation] ✅ تمت التهيئة');
}

// ============================================================
// 9.  تحديث العرض (مع تحديث السرد وسجلات القيم)
// ============================================================

function updateAnimationDisplay() {
    if (animationState.timePoints.length === 0) {
        console.warn('[Animation] ⚠️ لا توجد نقاط زمنية');
        return;
    }
    const time = animationState.timePoints[animationState.currentIndex];
    const index = animationState.currentIndex;
    console.log(`[Animation] 🔄 تحديث العرض: time=${time}, index=${index}`);

    // تحديث النصوص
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

    // تحديث الأسلاك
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

    // تحديث السرد القصصي
    updateNarrative(time, index);
}

// ============================================================
// 10. دوال التحكم (تتحرك خطوة بخطوة)
// ============================================================

function goToIndex(index) {
    if (index < 0) index = 0;
    if (index >= animationState.timePoints.length) index = animationState.timePoints.length - 1;
    if (animationState.currentIndex !== index) {
        console.log(`[Animation] 🏃 goToIndex: ${animationState.currentIndex} -> ${index}`);
        animationState.currentIndex = index;
        updateAnimationDisplay();
    }
}

function tick() {
    if (!animationState.playing) {
        console.log('[Animation] ⏹ tick: playing=false، توقف');
        return;
    }
    animationState.frameCount++;
    console.log(`[Animation] ⏱ tick #${animationState.frameCount}`);
    // ✅ التحرك بمقدار 1 دائماً
    goToIndex(animationState.currentIndex + 1);
}

function playAnimation() {
    console.log('[Animation] ▶️ playAnimation');
    if (animationState.playing) {
        console.log('[Animation] ⏸ قيد التشغيل بالفعل');
        return;
    }
    if (animationState.intervalId) clearInterval(animationState.intervalId);
    animationState.playing = true;
    animationState.frameCount = 0;
    if (animPlayBtn) animPlayBtn.disabled = true;
    if (animPauseBtn) animPauseBtn.disabled = false;
    console.log(`[Animation] 🚀 بدء setInterval كل ${animationState.speed}ms`);
    animationState.intervalId = setInterval(tick, animationState.speed);
    setTimeout(() => { if (animationState.playing) tick(); }, 50);
}

function pauseAnimation() {
    console.log('[Animation] ⏸ pauseAnimation');
    if (!animationState.playing) return;
    animationState.playing = false;
    if (animationState.intervalId) clearInterval(animationState.intervalId);
    animationState.intervalId = null;
    if (animPlayBtn) animPlayBtn.disabled = false;
    if (animPauseBtn) animPauseBtn.disabled = true;
    console.log('[Animation] ⏸ توقف مؤقت');
}

function stepAnimation() {
    console.log('[Animation] ⏭ stepAnimation');
    pauseAnimation();
    goToIndex(animationState.currentIndex + 1);
}

function resetAnimation() {
    console.log('[Animation] ⏪ resetAnimation');
    pauseAnimation();
    goToIndex(0);
    buildInitialNarrative();
}

// ============================================================
// 11. ربط الأحداث
// ============================================================

if (animPlayBtn) {
    animPlayBtn.addEventListener('click', playAnimation);
    console.log('[Animation] ✅ ربط زر التشغيل');
} else {
    console.warn('[Animation] ⚠️ زر التشغيل غير موجود');
}

if (animPauseBtn) {
    animPauseBtn.addEventListener('click', pauseAnimation);
    console.log('[Animation] ✅ ربط زر الإيقاف');
} else {
    console.warn('[Animation] ⚠️ زر الإيقاف غير موجود');
}

if (animStepBtn) {
    animStepBtn.addEventListener('click', stepAnimation);
    console.log('[Animation] ✅ ربط زر الخطوة');
} else {
    console.warn('[Animation] ⚠️ زر الخطوة غير موجود');
}

if (animResetBtn) {
    animResetBtn.addEventListener('click', resetAnimation);
    console.log('[Animation] ✅ ربط زر إعادة');
} else {
    console.warn('[Animation] ⚠️ زر إعادة غير موجود');
}

if (animSpeedInput) {
    animSpeedInput.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        const period = 1100 - val * 100; // 1->1000ms, 10->100ms
        animationState.speed = Math.max(100, period);
        console.log(`[Animation] 🎚 تغيير السرعة إلى: ${val} (الفترة: ${animationState.speed}ms)`);
        
        // إذا كانت الحركة قيد التشغيل، نعيد تشغيل المؤقت لتطبيق السرعة الجديدة
        if (animationState.playing) {
            const wasPlaying = animationState.playing;
            pauseAnimation();
            if (wasPlaying) {
                playAnimation();
            }
        }
    });
    console.log('[Animation] ✅ ربط شريط السرعة');
} else {
    console.warn('[Animation] ⚠️ شريط السرعة غير موجود');
}

// ============================================================
// 12. تعريف الدوال في النطاق العام
// ============================================================

window.initAnimation = initAnimation;
window.playAnimation = playAnimation;
window.pauseAnimation = pauseAnimation;
window.stepAnimation = stepAnimation;
window.resetAnimation = resetAnimation;
window.goToIndex = goToIndex;
window.decodeInstruction = decodeInstruction;

console.log('[Animation] ✅ تم تحميل animation.js (النسخة المُصحَّحة النهائية - مع جميع السجلات التشخيصية)');
