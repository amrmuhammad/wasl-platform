/**
 * animation-main.js - التهيئة الرئيسية لوحدة Animation
 * يشمل: initAnimationTab، initAnimationSplitter، ربط الأحداث الإضافية
 */

// ============================================================
// 1. تهيئة تبويب Animation
// ============================================================
function initAnimationTab(projectId) {
    console.log('[Animation] تهيئة تبويب Animation للمشروع:', projectId);

    loadModuleTree(projectId);

    if (window.state && window.state.lastVcdData) {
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
// 2. مقسم Animation القابل للسحب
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
// 3. ربط الأحداث الإضافية لأزرار السرد الديناميكي
// ============================================================
(function bindDynamicNarrativeControls() {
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
})();

// ============================================================
// 4. تعريف الدوال في النطاق العام
// ============================================================
window.initAnimationTab = initAnimationTab;
window.initAnimationSplitter = initAnimationSplitter;

// ============================================================
// 5. استدعاء المقسم بعد تحميل DOM
// ============================================================
document.addEventListener('DOMContentLoaded', function() {
    setTimeout(initAnimationSplitter, 200);
});

// ============================================================
// 6. تعديل initAnimationTab لاستدعاء المقسم بعد التحميل
// ============================================================
const originalInitAnimationTab = window.initAnimationTab;
window.initAnimationTab = function(projectId) {
    if (originalInitAnimationTab) {
        originalInitAnimationTab(projectId);
    }
    setTimeout(initAnimationSplitter, 300);
};

console.log('[Animation Main] ✅ تم تحميل animation-main.js');
