/**
 * animation-utils.js - دوال مساعدة لوحدة Animation
 */

// ============================================================
// 1. البحث عن أفضل إشارة مطابقة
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

// ============================================================
// 2. الحصول على قيمة إشارة عند زمن معين
// ============================================================
function getSignalValueAtTime(signalName, time) {
    const data = window.animationState.signalData[signalName];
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

// ============================================================
// 3. تنسيق القيمة للعرض
// ============================================================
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
// 4. فك التعليمات (Instruction Decoder)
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
// 5. تعريف الدوال في النطاق العام
// ============================================================
window.findBestSignal = findBestSignal;
window.getSignalValueAtTime = getSignalValueAtTime;
window.formatValue = formatValue;
window.decodeInstruction = decodeInstruction;

console.log('[Animation Utils] ✅ تم تحميل animation-utils.js');
