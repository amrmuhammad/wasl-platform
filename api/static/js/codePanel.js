// codePanel.js - لوحة Code وSchematic وAnimation

const codePanel = document.getElementById('codePanel');
const schematicPanel = document.getElementById('schematicPanel');
const animationPanel = document.getElementById('animationPanel');
const issuesPanel = document.getElementById('issuesPanel');
const pullsPanel = document.getElementById('pullsPanel');
const codeBreadcrumb = document.getElementById('codeBreadcrumb');
const codeFileList = document.getElementById('codeFileList');
const contentTabs = document.querySelectorAll('.content-tab');
const codeFileExplorer = document.getElementById('codeFileExplorer');
const editorView = document.getElementById('editorView');

/**
 * ============================================================================
 * دالة طباعة بيانات VCD بشكل منظم (للتشخيص)
 * ============================================================================
 */
function dumpVcdData(vcdData, context = '') {
    const prefix = context ? `[VCD Dump] ${context} - ` : '[VCD Dump] ';
    
    if (!vcdData) {
        console.warn(`${prefix} ❌ vcdData === null أو undefined`);
        return;
    }

    console.group(`${prefix} 📊 تفاصيل بيانات VCD`);
    console.log(`📌 max_time: ${vcdData.max_time || 'غير محدد'}`);
    console.log(`📌 عدد الإشارات: ${vcdData.signals?.length || 0}`);

    if (vcdData.signals && vcdData.signals.length > 0) {
        console.log(`📌 أول 20 إشارة:`);
        const first20 = vcdData.signals.slice(0, 20);
        first20.forEach((sig, idx) => {
            const valuesCount = sig.values?.length || 0;
            const sampleValues = sig.values?.slice(0, 3) || [];
            console.log(`  ${idx + 1}. ${sig.name} (width: ${sig.width}, عينات: ${valuesCount})`);
            if (sampleValues.length > 0) {
                console.log(`     أول 3 عينات:`, sampleValues);
            }
        });

        const targetSignals = ['pc_reg', 'instruction', 'alu_result', 'write_data', 'reg_write'];
        console.log(`📌 البحث عن الإشارات المستهدفة:`);
        targetSignals.forEach(target => {
            const found = vcdData.signals.find(sig => sig.name === target);
            if (found) {
                const valuesCount = found.values?.length || 0;
                const firstValues = found.values?.slice(0, 5) || [];
                console.log(`  ✅ "${target}" موجودة (${valuesCount} عينة)`);
                if (firstValues.length > 0) {
                    console.log(`     أول 5 عينات:`, firstValues);
                }
            } else {
                console.warn(`  ⚠️ "${target}" غير موجودة`);
            }
        });

        const alternativeSignals = ['uut.pc', 'cpu_top.pc', 'uut.pc_reg', 'cpu_top.pc_reg'];
        console.log(`📌 البحث عن إشارات بديلة (مؤهلة):`);
        alternativeSignals.forEach(target => {
            const found = vcdData.signals.find(sig => sig.name === target);
            if (found) {
                console.log(`  ✅ "${target}" موجودة (${found.values?.length || 0} عينة)`);
            } else {
                console.log(`  ❌ "${target}" غير موجودة`);
            }
        });

        const allNames = vcdData.signals.map(sig => sig.name);
        console.log(`📌 جميع أسماء الإشارات (${allNames.length}):`, allNames.slice(0, 30));
        if (allNames.length > 30) {
            console.log(`   ... و ${allNames.length - 30} إشارة أخرى`);
        }

        console.log(`📌 التحقق من وجود قيم غير صفرية في الإشارات المستهدفة:`);
        targetSignals.forEach(target => {
            const found = vcdData.signals.find(sig => sig.name === target);
            if (found && found.values) {
                const hasNonZero = found.values.some(([t, v]) => {
                    const val = typeof v === 'string' ? v.trim() : v;
                    return val !== '0' && val !== 0 && val !== '0' && val !== '';
                });
                console.log(`  "${target}": ${hasNonZero ? '✅ تحتوي على قيم غير صفرية' : '⚠️ جميع القيم صفرية'}`);
                if (hasNonZero) {
                    const nonZeroSamples = found.values.filter(([t, v]) => {
                        const val = typeof v === 'string' ? v.trim() : v;
                        return val !== '0' && val !== 0 && val !== '0' && val !== '';
                    }).slice(0, 5);
                    console.log(`     أول 5 عينات غير صفرية:`, nonZeroSamples);
                }
            } else {
                console.warn(`  "${target}": غير موجودة أو لا تحتوي على قيم`);
            }
        });
    } else {
        console.warn(`⚠️ لا توجد إشارات في البيانات`);
    }

    try {
        const jsonString = JSON.stringify(vcdData, (key, value) => {
            if (key === 'values' && Array.isArray(value) && value.length > 20) {
                return `[مصفوفة بطول ${value.length}]`;
            }
            return value;
        }, 2);
        console.log(`📌 الكائن كاملاً (JSON):`, jsonString);
    } catch (e) {
        console.log('⚠️ لا يمكن تحويل البيانات إلى JSON:', e.message);
        console.log(vcdData);
    }

    console.groupEnd();
}

/**
 * ============================================================================
 * دالة التبديل بين لوحات المحتوى (مُحدّثة مع سجلات VCD وتهيئة Animation)
 * ============================================================================
 */
function switchContentTab(panelId) {
    console.log(`[CodePanel] التبديل إلى لوحة: ${panelId}`);
    const panels = document.querySelectorAll('.panel-content');
    panels.forEach(p => p.style.display = 'none');

    const panelMap = {
        code: codePanel,
        schematic: schematicPanel,
        animation: animationPanel,
        issues: issuesPanel,
        pulls: pullsPanel
    };
    if (panelMap[panelId]) {
        panelMap[panelId].style.display = 'flex';
    }

    contentTabs.forEach(tab => {
        tab.classList.remove('active');
        if (tab.dataset.panel === panelId) tab.classList.add('active');
    });

    if (panelId === 'code') {
        codeFileExplorer.style.display = 'flex';
        editorView.style.display = 'none';
        renderCodePanel();
    } else if (panelId === 'animation') {
        console.log('[CodePanel] 🔍 تحضير لتهيئة Animation...');
        
        // ============================================================
        // ✅ تهيئة شجرة المكونات والسرد الديناميكي (الميزة الجديدة)
        // ============================================================
        if (window.state.currentProjectId) {
            console.log(`[CodePanel] تهيئة Animation للمشروع: ${window.state.currentProjectId}`);
            
            // التحقق من وجود دالة initAnimationTab في animation.js
            if (typeof window.initAnimationTab === 'function') {
                try {
                    window.initAnimationTab(window.state.currentProjectId);
                    console.log('[CodePanel] ✅ تم استدعاء initAnimationTab() بنجاح');
                } catch (error) {
                    console.error('[CodePanel] ❌ خطأ أثناء استدعاء initAnimationTab():', error);
                    console.error('[CodePanel] تفاصيل الخطأ:', error.stack);
                }
            } else {
                console.warn('[CodePanel] ⚠️ دالة initAnimationTab غير معرفة، تأكد من تحميل animation.js');
                console.warn('[CodePanel] سيتم استخدام التهيئة القديمة (VCD فقط)');
                
                // ============================================================
                // التهيئة القديمة (للتوافق مع الإصدارات السابقة)
                // ============================================================
                if (window.state.lastVcdData) {
                    console.log('[CodePanel] ✅ توجد بيانات VCD في الذاكرة.');
                    dumpVcdData(window.state.lastVcdData, 'قبل استدعاء initAnimation');
                    
                    console.log('[CodePanel] 📌 معلومات إضافية:');
                    console.log(`  - lastVcdData موجود: ${!!window.state.lastVcdData}`);
                    console.log(`  - عدد الإشارات: ${window.state.lastVcdData.signals?.length || 0}`);
                    console.log(`  - max_time: ${window.state.lastVcdData.max_time || 'غير محدد'}`);
                    
                    if (window.animationState && window.animationState.signalData) {
                        const signalDataKeys = Object.keys(window.animationState.signalData);
                        console.log(`  - signalData مهيأة: ✅ (${signalDataKeys.length} إشارة)`);
                        console.log(`  - الإشارات في signalData:`, signalDataKeys.slice(0, 20));
                    } else {
                        console.log(`  - signalData مهيأة: ❌ (لم تُهيأ بعد)`);
                    }

                    console.log('[CodePanel] 🚀 استدعاء initAnimation()...');
                    try {
                        initAnimation(window.state.lastVcdData);
                        console.log('[CodePanel] ✅ تم استدعاء initAnimation() بنجاح.');
                        
                        if (window.animationState) {
                            console.log('[CodePanel] 📌 حالة animationState بعد التهيئة:');
                            console.log(`  - timePoints: ${window.animationState.timePoints?.length || 0} نقطة`);
                            console.log(`  - currentIndex: ${window.animationState.currentIndex}`);
                            console.log(`  - playing: ${window.animationState.playing}`);
                            console.log(`  - signalData: ${Object.keys(window.animationState.signalData || {}).length} إشارة`);
                        }
                    } catch (error) {
                        console.error('[CodePanel] ❌ خطأ أثناء استدعاء initAnimation():', error);
                        console.error('[CodePanel] تفاصيل الخطأ:', error.stack);
                    }
                } else {
                    console.warn('[CodePanel] ⚠️ لا توجد بيانات VCD بعد.');
                    console.warn('[CodePanel] 📌 لتهيئة Animation، قم بما يلي:');
                    console.warn('  1. افتح مشروع Verilog في منصة وَصْل.');
                    console.warn('  2. اضغط على زر "تشغيل المحاكاة" (Run Simulation).');
                    console.warn('  3. انتظر حتى تظهر النتائج في لوحة Code.');
                    console.warn('  4. انتقل إلى لوحة Animation مرة أخرى.');
                    
                    if (window.state.projects && window.state.currentProjectId) {
                        console.log('[CodePanel] 📌 المشروع الحالي مفتوح، قد تحتاج إلى تشغيل المحاكاة.');
                    }
                }
            }
        } else {
            console.warn('[CodePanel] ⚠️ لا يوجد مشروع مفتوح، لا يمكن تهيئة Animation');
            const narrativeEl = document.getElementById('narrativeContent');
            if (narrativeEl) {
                narrativeEl.innerHTML = '<p>⚠️ الرجاء فتح مشروع أولاً لعرض الرسوم المتحركة.</p>';
            }
        }
    }
}

function renderCodePanel() {
    const project = window.state.openProjects[window.state.currentProjectId];
    if (!project) return;

    codeBreadcrumb.innerHTML = '';
    codeFileList.innerHTML = '';

    const bc = document.createElement('div');
    bc.className = 'breadcrumb';
    bc.innerHTML = `<span class="breadcrumb-item" onclick="codeNavigate('')">${project.name}</span>`;
    if (window.state.currentCodePath) {
        const parts = window.state.currentCodePath.split('/');
        let acc = '';
        parts.forEach(part => {
            acc += (acc ? '/' : '') + part;
            bc.innerHTML += `<span class="breadcrumb-sep">/</span><span class="breadcrumb-item" onclick="codeNavigate('${acc}')">${part}</span>`;
        });
    }
    codeBreadcrumb.appendChild(bc);

    const folders = new Set();
    const files = [];

    project.files.forEach(file => {
        if (file.name === '.folder') return;
        const fullPath = file.path ? `${file.path}/${file.name}` : file.name;

        if (fullPath === window.state.currentCodePath) {
            files.push(file);
        } else if (fullPath.startsWith(window.state.currentCodePath ? window.state.currentCodePath + '/' : '')) {
            const remainder = window.state.currentCodePath ? fullPath.substring(window.state.currentCodePath.length + 1) : fullPath;
            const slashIndex = remainder.indexOf('/');
            if (slashIndex !== -1) {
                const folder = remainder.substring(0, slashIndex);
                folders.add(folder);
            } else {
                files.push(file);
            }
        }
    });

    folders.forEach(folder => {
        const item = document.createElement('div');
        item.className = 'file-explorer-item folder';
        item.innerHTML = `<span class="file-explorer-icon">📁</span><span class="file-explorer-name">${folder}</span>`;
        item.addEventListener('click', () => codeNavigate(window.state.currentCodePath ? `${window.state.currentCodePath}/${folder}` : folder));
        codeFileList.appendChild(item);
    });

    files.forEach(file => {
        const item = document.createElement('div');
        item.className = 'file-explorer-item file';
        item.innerHTML = `<span class="file-explorer-icon">📄</span><span class="file-explorer-name">${file.name}</span>`;
        item.addEventListener('click', () => openFileFromCode(file.id));
        codeFileList.appendChild(item);
    });
}

function codeNavigate(path) {
    console.log(`[CodePanel] التنقل إلى المسار: ${path}`);
    window.state.currentCodePath = path;
    renderCodePanel();
}

function openFileFromCode(fileId) {
    console.log(`[CodePanel] فتح الملف ${fileId} في المحرر`);
    openFileInTab(fileId);
    codeFileExplorer.style.display = 'none';
    editorView.style.display = 'flex';
}

function backToCode() {
    console.log('[CodePanel] الرجوع إلى لوحة Code');
    saveCurrentFile();
    scheduleAutoSave();
    editorView.style.display = 'none';
    codeFileExplorer.style.display = 'flex';
    renderCodePanel();
}

function showUnitDescription(unitId) {
    const descriptions = {
        pc: 'PC (Program Counter) – يحمل عنوان التعليمات الحالية، يزداد بـ 4 بعد كل تعليمة.',
        imem: 'Instruction Memory – تخزن التعليمات، تُقرأ عند كل دورة ساعة.',
        rf: 'Register File – 32 سجلًا (R0-R31)، قراءة غير متزامنة وكتابة على الحافة الصاعدة.',
        alu: 'ALU – ينفذ العمليات الحسابية (add, sub) والمنطقية (and, or, xor, slt) ويمد إشارة zero.',
        dmem: 'Data Memory – تُستخدم لعمليات القراءة والكتابة للبيانات.',
        ctrl: 'Control Unit – تولد إشارات التحكم بناءً على opcode وfunct.'
    };
    alert(descriptions[unitId] || 'لا يوجد وصف');
}

// ============================================================
// تعريف الدوال في النطاق العام
// ============================================================
window.renderCodePanel = renderCodePanel;
window.codeNavigate = codeNavigate;
window.openFileFromCode = openFileFromCode;
window.backToCode = backToCode;
window.switchContentTab = switchContentTab;
window.showUnitDescription = showUnitDescription;
window.dumpVcdData = dumpVcdData;

console.log('[CodePanel] ✅ تم تحميل codePanel.js (مع سجلات VCD التفصيلية وتهيئة Animation)');
