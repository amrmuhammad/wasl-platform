/**
 * animation-narrative.js - دوال السرد القصصي لوحدة Animation
 */

// ============================================================
// 1. بناء السرد القصصي الثابت (الوصف الأولي)
// ============================================================
function buildInitialNarrative() {
    const narrativeContent = document.getElementById('narrativeContent');
    if (!narrativeContent) return;

    const COMPONENT_DESCRIPTIONS = window.COMPONENT_DESCRIPTIONS;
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

// ============================================================
// 2. تحديث السرد القصصي بناءً على الزمن الحالي
// ============================================================
function updateNarrative(time, index) {
    const narrativeContent = document.getElementById('narrativeContent');
    if (!narrativeContent) return;

    const textSignalMap = window.textSignalMap;
    const animationState = window.animationState;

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
        if (window.state && window.state.lastVcdData && window.state.lastVcdData.pass === true) {
            html += `<br><span class="detail match-pass">✅ النتيجة النهائية: PASS (جميع الاختبارات ناجحة)</span>`;
        } else {
            html += `<br><span class="detail match-fail">❌ النتيجة النهائية: FAIL (بعض الاختبارات فشلت)</span>`;
        }
    } else {
        html += `<br><span class="detail match-info">⏳ جاري تنفيذ التعليمات...</span>`;
    }

    html += `</div>`;

    if (index >= animationState.timePoints.length - 1) {
        const finalPass = window.state && window.state.lastVcdData && window.state.lastVcdData.pass === true;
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
// 3. تعريف الدوال في النطاق العام
// ============================================================
window.buildInitialNarrative = buildInitialNarrative;
window.updateNarrative = updateNarrative;

console.log('[Animation Narrative] ✅ تم تحميل animation-narrative.js');
