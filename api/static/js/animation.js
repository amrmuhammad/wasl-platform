// animation.js - النسخة النهائية مع أسماء إشارات ثابتة

let animationState = {
    timePoints: [],
    signalData: {},
    currentIndex: 0,
    playing: false,
    speed: 2,
    intervalId: null,
    frameCount: 0
};

const animPlayBtn = document.getElementById('animPlayBtn');
const animPauseBtn = document.getElementById('animPauseBtn');
const animStepBtn = document.getElementById('animStepBtn');
const animResetBtn = document.getElementById('animResetBtn');
const animSpeedInput = document.getElementById('animSpeed');
const animTimeLabel = document.getElementById('animTimeLabel');

// ============================================================
// ✅ خرائط الربط الثابتة (بأسماء الإشارات الصحيحة)
// ============================================================
const wireSignalMap = {
    wire_pc_to_imem: 'pc_reg',
    wire_imem_to_rf: 'instruction',
    wire_rf_to_alu: 'alu_result',
    wire_alu_to_dmem: 'alu_result',
    wire_dmem_writeback: 'write_data',
    wire_ctrl_signals: 'reg_write'
};

const textSignalMap = {
    text_pc: 'pc_reg',
    text_instruction: 'instruction',
    text_alu_result: 'alu_result',
    text_mem_data: 'write_data'
};

// ============================================================
// دوال التهيئة والتحديث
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
    // ✅ التحقق من وجود الإشارات المستهدفة
    // ============================================================
    const targetSignals = ['pc_reg', 'instruction', 'alu_result', 'write_data', 'reg_write'];
    console.log('[Animation] 🔍 التحقق من الإشارات المستهدفة:');
    for (const sig of targetSignals) {
        if (signalMap[sig]) {
            console.log(`[Animation] ✅ "${sig}" موجودة (${signalMap[sig].values.length} عينة)`);
        } else {
            console.warn(`[Animation] ⚠️ "${sig}" غير موجودة في VCD!`);
        }
    }

    // ============================================================
    // ✅ بناء النقاط الزمنية من الإشارة clk (الأكثر تفصيلاً)
    // ============================================================
    const timesSet = new Set();
    // نأخذ الأزمنة من الإشارة clk إن وجدت
    if (signalMap['clk']) {
        for (const [t, val] of signalMap['clk'].values) {
            timesSet.add(t);
        }
    } else {
        // وإلا نأخذها من جميع الإشارات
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

    updateAnimationDisplay();
    console.log('[Animation] ✅ تمت التهيئة');
}

// ============================================================
// دوال قراءة القيم والعرض
// ============================================================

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
    // إذا كانت القيمة رقمية، نحولها إلى نص
    if (typeof value === 'number') {
        value = value.toString();
    }
    return value;
}

function formatValue(value) {
    if (value === 'x' || value === 'z' || value === 'X' || value === 'Z') return value;
    if (typeof value === 'string' && /^[01]+$/.test(value)) {
        try {
            const num = parseInt(value, 2);
            if (!isNaN(num)) {
                return '0x' + num.toString(16).toUpperCase().padStart(8, '0');
            }
        } catch (e) {}
    }
    if (typeof value === 'string' && /^[0-9]+$/.test(value)) {
        const num = parseInt(value, 10);
        return '0x' + num.toString(16).toUpperCase().padStart(8, '0');
    }
    return value.toString();
}

function updateAnimationDisplay() {
    if (animationState.timePoints.length === 0) return;
    const time = animationState.timePoints[animationState.currentIndex];
    console.log(`[Animation] 🔄 تحديث العرض: time=${time}, index=${animationState.currentIndex}`);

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
}

// ============================================================
// دوال التحكم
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
    goToIndex(animationState.currentIndex + animationState.speed);
}

function playAnimation() {
    if (animationState.playing) return;
    if (animationState.intervalId) clearInterval(animationState.intervalId);
    animationState.playing = true;
    animationState.frameCount = 0;
    if (animPlayBtn) animPlayBtn.disabled = true;
    if (animPauseBtn) animPauseBtn.disabled = false;
    animationState.intervalId = setInterval(tick, 500);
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
}

// ============================================================
// ربط الأحداث
// ============================================================

if (animPlayBtn) animPlayBtn.addEventListener('click', playAnimation);
if (animPauseBtn) animPauseBtn.addEventListener('click', pauseAnimation);
if (animStepBtn) animStepBtn.addEventListener('click', stepAnimation);
if (animResetBtn) animResetBtn.addEventListener('click', resetAnimation);
if (animSpeedInput) {
    animSpeedInput.addEventListener('input', (e) => {
        animationState.speed = parseInt(e.target.value, 10);
    });
}

window.initAnimation = initAnimation;
window.playAnimation = playAnimation;
window.pauseAnimation = pauseAnimation;
window.stepAnimation = stepAnimation;
window.resetAnimation = resetAnimation;
window.goToIndex = goToIndex;

console.log('[Animation] ✅ تم تحميل animation.js (النسخة النهائية)');
