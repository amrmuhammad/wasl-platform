/**
 * animation-controls.js - دوال التحكم في تشغيل الحركة
 */

// ============================================================
// 1. الانتقال إلى مؤشر معين
// ============================================================
function goToIndex(index) {
    const animationState = window.animationState;
    if (index < 0) index = 0;
    if (index >= animationState.timePoints.length) index = animationState.timePoints.length - 1;
    if (animationState.currentIndex !== index) {
        animationState.currentIndex = index;
        updateAnimationDisplay();
    }
}

// ============================================================
// 2. دورة التحديث التلقائي
// ============================================================
function tick() {
    const animationState = window.animationState;
    if (!animationState.playing) return;
    animationState.frameCount++;
    goToIndex(animationState.currentIndex + 1);
}

// ============================================================
// 3. تشغيل الحركة
// ============================================================
function playAnimation() {
    const animationState = window.animationState;
    const animPlayBtn = document.getElementById('animPlayBtn');
    const animPauseBtn = document.getElementById('animPauseBtn');

    if (animationState.playing) return;
    if (animationState.intervalId) clearInterval(animationState.intervalId);
    animationState.playing = true;
    animationState.frameCount = 0;
    if (animPlayBtn) animPlayBtn.disabled = true;
    if (animPauseBtn) animPauseBtn.disabled = false;
    animationState.intervalId = setInterval(tick, animationState.speed);
    setTimeout(() => { if (animationState.playing) tick(); }, 50);
}

// ============================================================
// 4. إيقاف الحركة مؤقتاً
// ============================================================
function pauseAnimation() {
    const animationState = window.animationState;
    const animPlayBtn = document.getElementById('animPlayBtn');
    const animPauseBtn = document.getElementById('animPauseBtn');

    if (!animationState.playing) return;
    animationState.playing = false;
    if (animationState.intervalId) clearInterval(animationState.intervalId);
    animationState.intervalId = null;
    if (animPlayBtn) animPlayBtn.disabled = false;
    if (animPauseBtn) animPauseBtn.disabled = true;
}

// ============================================================
// 5. التقدم خطوة واحدة
// ============================================================
function stepAnimation() {
    pauseAnimation();
    goToIndex(window.animationState.currentIndex + 1);
}

// ============================================================
// 6. إعادة تعيين الحركة
// ============================================================
function resetAnimation() {
    pauseAnimation();
    goToIndex(0);
    buildInitialNarrative();
}

// ============================================================
// 7. ربط الأحداث الأساسية
// ============================================================
(function bindControls() {
    const animPlayBtn = document.getElementById('animPlayBtn');
    const animPauseBtn = document.getElementById('animPauseBtn');
    const animStepBtn = document.getElementById('animStepBtn');
    const animResetBtn = document.getElementById('animResetBtn');
    const animSpeedInput = document.getElementById('animSpeed');

    if (animPlayBtn) animPlayBtn.addEventListener('click', playAnimation);
    if (animPauseBtn) animPauseBtn.addEventListener('click', pauseAnimation);
    if (animStepBtn) animStepBtn.addEventListener('click', stepAnimation);
    if (animResetBtn) animResetBtn.addEventListener('click', resetAnimation);

    if (animSpeedInput) {
        animSpeedInput.addEventListener('input', function(e) {
            const val = parseInt(e.target.value, 10);
            const period = 1100 - val * 100;
            window.animationState.speed = Math.max(100, period);
            console.log(`[Animation] 🎚 تغيير السرعة إلى: ${val} (الفترة: ${window.animationState.speed}ms)`);

            if (window.animationState.playing) {
                const wasPlaying = window.animationState.playing;
                pauseAnimation();
                if (wasPlaying) {
                    playAnimation();
                }
            }
        });
    }
})();

// ============================================================
// 8. تعريف الدوال في النطاق العام
// ============================================================
window.goToIndex = goToIndex;
window.playAnimation = playAnimation;
window.pauseAnimation = pauseAnimation;
window.stepAnimation = stepAnimation;
window.resetAnimation = resetAnimation;

console.log('[Animation Controls] ✅ تم تحميل animation-controls.js');
