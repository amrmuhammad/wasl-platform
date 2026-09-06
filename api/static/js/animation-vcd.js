/**
 * animation-vcd.js - تهيئة ومعالجة بيانات VCD لوحدة Animation
 */

// ============================================================
// 1. تهيئة الحركة من بيانات VCD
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
    window.animationState.signalData = signalMap;
    console.log('[Animation] أسماء الإشارات المتوفرة (أول 50):', Object.keys(signalMap).slice(0, 50));

    // التحقق من أن الخرائط مصفوفات
    console.group('[Animation] 🔍 تشخيص خرائط الربط (بعد التصحيح)');
    for (const key in window.textSignalMap) {
        const val = window.textSignalMap[key];
        console.log(`  - ${key}: مصفوفة? ${Array.isArray(val)}, الطول: ${Array.isArray(val) ? val.length : 'N/A'}`);
        if (!Array.isArray(val)) {
            console.warn(`  ⚠️ ${key} ليست مصفوفة! القيمة:`, val);
        }
    }
    for (const key in window.wireSignalMap) {
        const val = window.wireSignalMap[key];
        console.log(`  - ${key}: مصفوفة? ${Array.isArray(val)}, الطول: ${Array.isArray(val) ? val.length : 'N/A'}`);
        if (!Array.isArray(val)) {
            console.warn(`  ⚠️ ${key} ليست مصفوفة! القيمة:`, val);
        }
    }
    console.groupEnd();

    if (vcdData.expected) {
        window.animationState.expectedValues = vcdData.expected;
        console.log('[Animation] ✅ تم تخزين القيم المتوقعة:', window.animationState.expectedValues);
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
    window.animationState.timePoints = Array.from(timesSet).sort((a, b) => a - b);
    window.animationState.currentIndex = 0;
    console.log('[Animation] عدد النقاط الزمنية:', window.animationState.timePoints.length);
    console.log('[Animation] أول 10 أزمنة:', window.animationState.timePoints.slice(0, 10));

    // ربط النصوص
    console.log('[Animation] 🔗 محاولة ربط النصوص...');
    for (const textId in window.textSignalMap) {
        const candidates = window.textSignalMap[textId];
        console.log(`[Animation] 🔄 محاولة ربط ${textId} بـ:`, candidates);
        const actualName = findBestSignal(candidates, signalMap);
        if (actualName) {
            window.textSignalMap[textId] = actualName;
            console.log(`[Animation] ✅ ربط النص ${textId} -> "${actualName}"`);
        } else {
            console.warn(`[Animation] ⚠️ فشل ربط ${textId}`);
        }
    }

    // ربط الأسلاك
    console.log('[Animation] 🔗 محاولة ربط الأسلاك...');
    for (const wireId in window.wireSignalMap) {
        const candidates = window.wireSignalMap[wireId];
        console.log(`[Animation] 🔄 محاولة ربط ${wireId} بـ:`, candidates);
        const actualName = findBestSignal(candidates, signalMap);
        if (actualName) {
            window.wireSignalMap[wireId] = actualName;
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
// 2. تحديث العرض (مع تحديث السرد)
// ============================================================
function updateAnimationDisplay() {
    const animationState = window.animationState;
    if (animationState.timePoints.length === 0) {
        console.warn('[Animation] ⚠️ لا توجد نقاط زمنية');
        return;
    }
    const time = animationState.timePoints[animationState.currentIndex];
    const index = animationState.currentIndex;
    console.log(`[Animation] 🔄 تحديث العرض: time=${time}, index=${index}`);

    for (const [textId, signalName] of Object.entries(window.textSignalMap)) {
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

    for (const [wireId, signalName] of Object.entries(window.wireSignalMap)) {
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

    const animTimeLabel = document.getElementById('animTimeLabel');
    if (animTimeLabel) {
        animTimeLabel.textContent = `Time: ${time} ns`;
    }

    updateNarrative(time, index);
}

// ============================================================
// 3. تعريف الدوال في النطاق العام
// ============================================================
window.initAnimation = initAnimation;
window.updateAnimationDisplay = updateAnimationDisplay;

console.log('[Animation VCD] ✅ تم تحميل animation-vcd.js');
