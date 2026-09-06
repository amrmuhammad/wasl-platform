/**
 * animation-state.js - الحالة العامة والثوابت لوحدة Animation
 */

// ============================================================
// 1. الحالة الداخلية
// ============================================================
window.animationState = {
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
// 2. متغيرات عامة للشجرة الجديدة
// ============================================================
window._treeData = null;
window._treeScale = 1.0;

// ============================================================
// 3. خرائط الربط (مصفوفات)
// ============================================================
window.textSignalMap = {
    text_pc: ['uut.pc', 'cpu_top.pc', 'pc', 'uut.pc', 'pc_reg', 'cpu_top.pc_reg'],
    text_instruction: ['uut.instruction', 'cpu_top.instruction', 'instr', 'uut.instr', 'instruction'],
    text_alu_result: ['uut.alu_result', 'cpu_top.alu_result', 'alu_inst.result', 'result', 'alu_result'],
    text_mem_data: ['uut.write_data', 'cpu_top.write_data', 'dmem.read_data', 'mem_read_data', 'write_data']
};

window.wireSignalMap = {
    wire_pc_to_imem: ['uut.pc', 'cpu_top.pc', 'pc', 'uut.pc', 'pc_reg', 'cpu_top.pc_reg'],
    wire_imem_to_rf: ['uut.instruction', 'cpu_top.instruction', 'instr', 'uut.instr', 'instruction'],
    wire_rf_to_alu: ['uut.alu_result', 'cpu_top.alu_result', 'alu_inst.result', 'result', 'alu_result'],
    wire_alu_to_dmem: ['uut.alu_result', 'cpu_top.alu_result', 'alu_inst.result', 'result', 'alu_result'],
    wire_dmem_writeback: ['uut.write_data', 'cpu_top.write_data', 'dmem.read_data', 'mem_read_data', 'write_data'],
    wire_ctrl_signals: ['uut.reg_write', 'cpu_top.reg_write', 'control_unit.reg_write', 'reg_write']
};

// ============================================================
// 4. وصف المكونات (للسرد القصصي)
// ============================================================
window.COMPONENT_DESCRIPTIONS = {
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

console.log('[Animation State] ✅ تم تحميل animation-state.js');
