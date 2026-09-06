/**
 * animation-tree.js - دوال الشجرة (تحميل، عرض، سرد ديناميكي، تظليل)
 * مع إضافة ميزة التكبير/التصغير عبر رسم مستطيل (Zoom by Rectangle)
 */

// ============================================================
// 1. جلب وعرض شجرة المكونات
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

        window._treeData = treeData;

        const useNewAnimation = treeData.new_animation === true;

        if (useNewAnimation) {
            renderTreeGraphical(treeData, container, 1.0);
        } else {
            renderTree(treeData, container);
        }

        if (treeData.description) {
            document.getElementById('narrativeContent').innerHTML = `<p>${treeData.description}</p>`;
        }
    } catch (err) {
        console.error('[Animation] خطأ في تحميل الشجرة:', err);
        container.innerHTML = `<p style="color: red;">❌ فشل تحميل الشجرة: ${err.message}</p>`;
    }
}

// ============================================================
// 2. عرض الشجرة القديمة (نصية قابلة للطي)
// ============================================================
function renderTree(node, container) {
    // ... (نفس الكود السابق، لم يتغير)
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

    let icon = '📦';
    if (node.is_top) icon = '🏷️';
    if (node.is_testbench) icon = '🧪';
    span.textContent = `${icon} ${span.textContent}`;

    if (node.is_top) span.classList.add('tree-node-top');
    if (node.is_testbench) span.classList.add('tree-node-testbench');
    span.classList.add('tree-node');

    span.addEventListener('click', () => {
        const narrativeContentEl = document.getElementById('narrativeContent');
        if (node.description) {
            narrativeContentEl.innerHTML = `<p>${node.description}</p>`;
        } else {
            narrativeContentEl.innerHTML = `<p>لا يوجد وصف لهذه الوحدة.</p>`;
        }
        document.querySelectorAll('.tree-node-selected').forEach(el => el.classList.remove('tree-node-selected'));
        span.classList.add('tree-node-selected');
        span.style.backgroundColor = '#e3f2fd';
        span.style.padding = '2px 6px';
        span.style.borderRadius = '4px';

        if (node.module_name) {
            highlightComponents([node.module_name]);
        }
    });

    li.appendChild(span);

    if (node.children && node.children.length > 0) {
        const childUl = document.createElement('ul');
        childUl.style.listStyle = 'none';
        childUl.style.paddingRight = '1.5rem';
        childUl.style.margin = '0';
        childUl.style.borderRight = '2px dashed #ccc';
        childUl.className = 'tree-child-list';

        node.children.forEach(child => {
            const childLi = document.createElement('li');
            renderTree(child, childLi);
            childUl.appendChild(childLi);
        });
        li.appendChild(childUl);
    }

    ul.appendChild(li);
    container.appendChild(ul);
}

// ============================================================
// 3. عرض الشجرة الجديدة (مربعات متداخلة في SVG) + Zoom by Rectangle
// ============================================================
function renderTreeGraphical(node, container, scale = 1.0) {
    if (!node) return;

    window._treeData = node;
    window._treeScale = scale;

    container.innerHTML = '';

    // ---------- شريط تمرير التكبير ----------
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
    slider.id = 'zoomSlider';

    const valueDisplay = document.createElement('span');
    valueDisplay.textContent = `${(scale * 100).toFixed(0)}%`;
    valueDisplay.style.fontWeight = 'bold';
    valueDisplay.style.fontSize = '14px';
    valueDisplay.style.minWidth = '50px';
    valueDisplay.style.textAlign = 'center';
    valueDisplay.style.color = '#006699';
    valueDisplay.id = 'zoomValue';

    slider.addEventListener('input', function() {
        const newScale = parseFloat(this.value);
        valueDisplay.textContent = `${(newScale * 100).toFixed(0)}%`;
        renderTreeGraphical(window._treeData, container, newScale);
    });

    const btnMinus = document.createElement('button');
    btnMinus.textContent = '➖';
    btnMinus.style.padding = '2px 10px';
    btnMinus.style.fontSize = '16px';
    btnMinus.style.cursor = 'pointer';
    btnMinus.style.border = '1px solid #ccc';
    btnMinus.style.borderRadius = '4px';
    btnMinus.style.background = '#f5f5f5';
    btnMinus.addEventListener('click', () => {
        let newScale = window._treeScale - 0.1;
        if (newScale < 0.5) newScale = 0.5;
        slider.value = newScale.toString();
        valueDisplay.textContent = `${(newScale * 100).toFixed(0)}%`;
        renderTreeGraphical(window._treeData, container, newScale);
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
        let newScale = window._treeScale + 0.1;
        if (newScale > 2.0) newScale = 2.0;
        slider.value = newScale.toString();
        valueDisplay.textContent = `${(newScale * 100).toFixed(0)}%`;
        renderTreeGraphical(window._treeData, container, newScale);
    });

    sliderContainer.appendChild(btnMinus);
    sliderContainer.appendChild(label);
    sliderContainer.appendChild(slider);
    sliderContainer.appendChild(valueDisplay);
    sliderContainer.appendChild(btnPlus);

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
        renderTreeGraphical(window._treeData, container, 1.0);
    });
    sliderContainer.appendChild(btnReset);

    container.appendChild(sliderContainer);

    // ---------- رسم الشجرة ----------
    const baseWidth = 800;
    const baseHeight = 600;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${baseWidth} ${baseHeight}`);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.border = '1px solid #ddd';
    svg.style.borderRadius = '8px';
    svg.style.background = '#fafbfc';
    svg.style.minHeight = '350px';
    svg.style.cursor = 'crosshair';
    svg.id = 'treeSvg';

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

    const topWidth = 600;
    const topHeight = 200;
    const startX = (baseWidth - topWidth) / 2;
    const startY = 30;
    layout(node, startX, startY, topWidth, topHeight);

    // ============================================================
    // ✅ إضافة ميزة Zoom by Rectangle
    // ============================================================
    let isDragging = false;
    let startX_rect = 0;
    let startY_rect = 0;
    let rectElement = null;

    // دالة للحصول على إحداثيات الماوس بالنسبة لـ viewBox
    function getSVGCoordinates(e) {
        const rect = svg.getBoundingClientRect();
        const clientX = e.clientX || e.touches?.[0]?.clientX || 0;
        const clientY = e.clientY || e.touches?.[0]?.clientY || 0;
        const x = (clientX - rect.left) * (baseWidth / rect.width);
        const y = (clientY - rect.top) * (baseHeight / rect.height);
        return { x, y };
    }

    // إنشاء مستطيل مؤقت
    function createRectElement(x, y, w, h) {
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', x);
        rect.setAttribute('y', y);
        rect.setAttribute('width', w);
        rect.setAttribute('height', h);
        rect.setAttribute('fill', 'rgba(0, 102, 153, 0.2)');
        rect.setAttribute('stroke', '#006699');
        rect.setAttribute('stroke-width', '1.5');
        rect.setAttribute('stroke-dasharray', '5,5');
        return rect;
    }

    svg.addEventListener('mousedown', function(e) {
        // نمنع السحب إذا كان المستخدم ينقر على زر غير الأيسر
        if (e.button !== 0) return;
        const coords = getSVGCoordinates(e);
        isDragging = true;
        startX_rect = coords.x;
        startY_rect = coords.y;

        // إزالة أي مستطيل سابق
        if (rectElement) rectElement.remove();
        rectElement = createRectElement(startX_rect, startY_rect, 0, 0);
        svg.appendChild(rectElement);
        e.preventDefault();
    });

    svg.addEventListener('mousemove', function(e) {
        if (!isDragging || !rectElement) return;
        const coords = getSVGCoordinates(e);
        const currentX = coords.x;
        const currentY = coords.y;

        const x = Math.min(startX_rect, currentX);
        const y = Math.min(startY_rect, currentY);
        const w = Math.abs(currentX - startX_rect);
        const h = Math.abs(currentY - startY_rect);

        rectElement.setAttribute('x', x);
        rectElement.setAttribute('y', y);
        rectElement.setAttribute('width', w);
        rectElement.setAttribute('height', h);
        e.preventDefault();
    });

    svg.addEventListener('mouseup', function(e) {
        if (!isDragging || !rectElement) {
            isDragging = false;
            return;
        }

        // الحصول على إحداثيات المستطيل النهائي
        const x = parseFloat(rectElement.getAttribute('x'));
        const y = parseFloat(rectElement.getAttribute('y'));
        const w = parseFloat(rectElement.getAttribute('width'));
        const h = parseFloat(rectElement.getAttribute('height'));

        // إزالة المستطيل المؤقت
        rectElement.remove();
        rectElement = null;
        isDragging = false;

        // إذا كان المستطيل صغيراً جداً (أقل من 10 بكسل) نعتبره نقرة عادية ولا نغير شيئاً
        if (w < 10 || h < 10) return;

        // تحديد اتجاه السحب
        const fromTopLeft = (startX_rect < e.clientX && startY_rect < e.clientY);
        const fromBottomRight = (startX_rect > e.clientX && startY_rect > e.clientY);

        let newViewBox;
        if (fromTopLeft) {
            // Zoom In: نضبط viewBox على المستطيل المحدد
            newViewBox = `${x} ${y} ${w} ${h}`;
        } else if (fromBottomRight) {
            // Zoom Out: نوسع viewBox بمقدار ضعف (أو نعيد ضبطها للعرض الكامل)
            // نستخدم baseWidth و baseHeight كمرجع
            const currentViewBox = svg.getAttribute('viewBox').split(' ').map(Number);
            const [vx, vy, vw, vh] = currentViewBox;
            // نوسع viewBox بمقدار 1.5 مرة بالنسبة للمركز الحالي
            const newW = vw * 1.5;
            const newH = vh * 1.5;
            const newX = vx - (newW - vw) / 2;
            const newY = vy - (newH - vh) / 2;
            // نضمن عدم تجاوز حدود base
            const finalX = Math.max(0, Math.min(baseWidth - newW, newX));
            const finalY = Math.max(0, Math.min(baseHeight - newH, newY));
            newViewBox = `${finalX} ${finalY} ${newW} ${newH}`;
        } else {
            // اتجاه غير واضح (مثل سحب قطري غير منتظم) نستخدم zoom in
            newViewBox = `${x} ${y} ${w} ${h}`;
        }

        // تطبيق viewBox الجديد
        svg.setAttribute('viewBox', newViewBox);

        // تحديث شريط التمرير ليعكس مستوى التكبير الجديد
        const parts = newViewBox.split(' ').map(Number);
        const newScale = baseWidth / parts[2]; // نسبة العرض
        const clampedScale = Math.min(2.0, Math.max(0.5, newScale));
        const sliderEl = document.getElementById('zoomSlider');
        const valueEl = document.getElementById('zoomValue');
        if (sliderEl) {
            sliderEl.value = clampedScale.toFixed(2);
        }
        if (valueEl) {
            valueEl.textContent = `${(clampedScale * 100).toFixed(0)}%`;
        }
        window._treeScale = clampedScale;

        // إعادة رسم الشجرة مع التكبير الجديد (لتحديث العناصر الداخلية)
        // لكننا نريد الحفاظ على viewBox الحالية، لذا نمرر scale لكننا سنستخدم viewBox مباشرة
        // بدلاً من إعادة الرسم الكامل، يمكننا فقط تحديث viewBox.
        // لكننا سنعيد الرسم للحفاظ على التناسق مع بقية الوظائف.
        // لكن يجب الحفاظ على viewBox الحالية بعد إعادة الرسم.
        // لذا سنخزن viewBox الحالية ونعيد تطبيقها بعد إعادة الرسم.
        const currentViewBox = svg.getAttribute('viewBox');
        renderTreeGraphical(window._treeData, container, clampedScale);
        // بعد إعادة الرسم، نضبط viewBox على ما كانت عليه
        const newSvg = document.getElementById('treeSvg');
        if (newSvg) {
            newSvg.setAttribute('viewBox', currentViewBox);
        }
        // تحديث شريط التمرير مرة أخرى للتأكد
        // (تم تحديثه داخل الدالة أعلاه لكن بعد إعادة الرسم قد يُعاد ضبطه)
        setTimeout(() => {
            const sliderEl2 = document.getElementById('zoomSlider');
            const valueEl2 = document.getElementById('zoomValue');
            if (sliderEl2) {
                const scaleFromViewBox = baseWidth / parseFloat(currentViewBox.split(' ')[2]);
                const clamped = Math.min(2.0, Math.max(0.5, scaleFromViewBox));
                sliderEl2.value = clamped.toFixed(2);
                if (valueEl2) valueEl2.textContent = `${(clamped * 100).toFixed(0)}%`;
                window._treeScale = clamped;
            }
        }, 50);
    });

    // التعامل مع اللمس (للأجهزة اللوحية)
    let touchStartX = 0, touchStartY = 0;
    svg.addEventListener('touchstart', function(e) {
        const touch = e.touches[0];
        if (!touch) return;
        const coords = getSVGCoordinates({ clientX: touch.clientX, clientY: touch.clientY });
        isDragging = true;
        startX_rect = coords.x;
        startY_rect = coords.y;
        if (rectElement) rectElement.remove();
        rectElement = createRectElement(startX_rect, startY_rect, 0, 0);
        svg.appendChild(rectElement);
        e.preventDefault();
    }, { passive: false });

    svg.addEventListener('touchmove', function(e) {
        if (!isDragging || !rectElement) return;
        const touch = e.touches[0];
        if (!touch) return;
        const coords = getSVGCoordinates({ clientX: touch.clientX, clientY: touch.clientY });
        const currentX = coords.x;
        const currentY = coords.y;
        const x = Math.min(startX_rect, currentX);
        const y = Math.min(startY_rect, currentY);
        const w = Math.abs(currentX - startX_rect);
        const h = Math.abs(currentY - startY_rect);
        rectElement.setAttribute('x', x);
        rectElement.setAttribute('y', y);
        rectElement.setAttribute('width', w);
        rectElement.setAttribute('height', h);
        e.preventDefault();
    }, { passive: false });

    svg.addEventListener('touchend', function(e) {
        if (!isDragging || !rectElement) {
            isDragging = false;
            return;
        }
        const x = parseFloat(rectElement.getAttribute('x'));
        const y = parseFloat(rectElement.getAttribute('y'));
        const w = parseFloat(rectElement.getAttribute('width'));
        const h = parseFloat(rectElement.getAttribute('height'));
        rectElement.remove();
        rectElement = null;
        isDragging = false;

        if (w < 10 || h < 10) return;

        // نحدد الاتجاه بناءً على الفرق بين بداية اللمس ونهايته
        // نستخدم startX_rect, startY_rect و الإحداثيات الحالية (التي في x,y,w,h)
        // لكننا لا نملك إحداثيات النهاية بوضوح، لذا نستخدم الاتجاه بناءً على الإزاحة
        // نأخذ الإحداثيات النهائية من المستطيل:
        const endX = (startX_rect < x) ? x + w : x; // غير دقيق
        // ببساطة نعتبر أن الاتجاه من أعلى يسار إلى أسفل يمين إذا كان startX_rect < x+w و startY_rect < y+h
        // لكننا سنستخدم نفس منطق الفأرة: إذا كان المستطيل مرسوماً من أعلى يسار إلى أسفل يمين فإن startX_rect == x و startY_rect == y
        // وإذا كان من أسفل يمين إلى أعلى يسار فإن startX_rect == x+w و startY_rect == y+h
        const fromTopLeft = (startX_rect === x && startY_rect === y);
        const fromBottomRight = (startX_rect === x + w && startY_rect === y + h);

        let newViewBox;
        if (fromTopLeft) {
            newViewBox = `${x} ${y} ${w} ${h}`;
        } else if (fromBottomRight) {
            const currentViewBox = svg.getAttribute('viewBox').split(' ').map(Number);
            const [vx, vy, vw, vh] = currentViewBox;
            const newW = vw * 1.5;
            const newH = vh * 1.5;
            const newX = vx - (newW - vw) / 2;
            const newY = vy - (newH - vh) / 2;
            const finalX = Math.max(0, Math.min(baseWidth - newW, newX));
            const finalY = Math.max(0, Math.min(baseHeight - newH, newY));
            newViewBox = `${finalX} ${finalY} ${newW} ${newH}`;
        } else {
            newViewBox = `${x} ${y} ${w} ${h}`;
        }

        svg.setAttribute('viewBox', newViewBox);

        const parts = newViewBox.split(' ').map(Number);
        const newScale = baseWidth / parts[2];
        const clampedScale = Math.min(2.0, Math.max(0.5, newScale));
        const sliderEl = document.getElementById('zoomSlider');
        const valueEl = document.getElementById('zoomValue');
        if (sliderEl) {
            sliderEl.value = clampedScale.toFixed(2);
        }
        if (valueEl) {
            valueEl.textContent = `${(clampedScale * 100).toFixed(0)}%`;
        }
        window._treeScale = clampedScale;

        // إعادة رسم مع الاحتفاظ بـ viewBox
        const currentViewBox = svg.getAttribute('viewBox');
        renderTreeGraphical(window._treeData, container, clampedScale);
        const newSvg = document.getElementById('treeSvg');
        if (newSvg) {
            newSvg.setAttribute('viewBox', currentViewBox);
        }
        setTimeout(() => {
            const sliderEl2 = document.getElementById('zoomSlider');
            const valueEl2 = document.getElementById('zoomValue');
            if (sliderEl2) {
                const scaleFromViewBox = baseWidth / parseFloat(currentViewBox.split(' ')[2]);
                const clamped = Math.min(2.0, Math.max(0.5, scaleFromViewBox));
                sliderEl2.value = clamped.toFixed(2);
                if (valueEl2) valueEl2.textContent = `${(clamped * 100).toFixed(0)}%`;
                window._treeScale = clamped;
            }
        }, 50);
    });

    container.appendChild(svg);
}

// ============================================================
// 4. جلب السرد الديناميكي
// ============================================================
async function loadDynamicNarrative(projectId) {
    // ... (نفس الكود السابق، لم يتغير)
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
// 5. عرض خطوة معينة من السرد
// ============================================================
function showStep(index) {
    // ... (نفس الكود السابق، لم يتغير)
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
// 6. تظليل المكونات في SVG
// ============================================================
function highlightComponents(componentNames) {
    // ... (نفس الكود السابق، لم يتغير)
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
// 7. تعريف الدوال في النطاق العام
// ============================================================
window.loadModuleTree = loadModuleTree;
window.renderTree = renderTree;
window.renderTreeGraphical = renderTreeGraphical;
window.loadDynamicNarrative = loadDynamicNarrative;
window.showStep = showStep;
window.highlightComponents = highlightComponents;

console.log('[Animation Tree] ✅ تم تحميل animation-tree.js (مع ميزة Zoom by Rectangle)');
