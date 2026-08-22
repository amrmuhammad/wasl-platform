// codePanel.js - لوحة Code وSchematic

const codePanel = document.getElementById('codePanel');
const schematicPanel = document.getElementById('schematicPanel');
const issuesPanel = document.getElementById('issuesPanel');
const pullsPanel = document.getElementById('pullsPanel');
const codeBreadcrumb = document.getElementById('codeBreadcrumb');
const codeFileList = document.getElementById('codeFileList');
const contentTabs = document.querySelectorAll('.content-tab');
const codeFileExplorer = document.getElementById('codeFileExplorer');
const editorView = document.getElementById('editorView');

/**
 * عرض ملفات ومجلدات لوحة Code بناءً على المسار الحالي
 */
function renderCodePanel() {
    const project = window.state.openProjects[window.state.currentProjectId];
    if (!project) return;

    codeBreadcrumb.innerHTML = '';
    codeFileList.innerHTML = '';

    // شريط المسار يبدأ باسم المشروع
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

/**
 * فتح ملف من لوحة Code (يظهر المحرر)
 */
function openFileFromCode(fileId) {
    console.log(`[CodePanel] فتح الملف ${fileId} في المحرر`);
    openFileInTab(fileId);
    codeFileExplorer.style.display = 'none';
    editorView.style.display = 'flex';
}

/**
 * الرجوع من المحرر إلى لوحة Code (حفظ تلقائي)
 */
function backToCode() {
    console.log('[CodePanel] الرجوع إلى لوحة Code');
    saveCurrentFile();
    scheduleAutoSave(); // حفظ تلقائي عند الرجوع
    editorView.style.display = 'none';
    codeFileExplorer.style.display = 'flex';
    renderCodePanel();
}

/**
 * تبديل اللوحات (Code, Schematic, Issues, Pull Requests)
 */
function switchContentTab(panelId) {
    console.log(`[CodePanel] التبديل إلى لوحة: ${panelId}`);
    const panels = document.querySelectorAll('.panel-content');
    panels.forEach(p => p.style.display = 'none');

    const panelMap = {
        code: codePanel,
        schematic: schematicPanel,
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
    }
}

function showUnitDescription(unitId) {
    const descriptions = {
        pc: 'PC (Program Counter) – يحمل عنوان التعليمات الحالية، يزداد بـ 4 بعد كل تعليمة.',
        imem: 'Instruction Memory – تخزن التعليمات، تُقرأ عند كل دورة ساعة.',
        rf: 'Register File – 16 سجلًا (R0-R15)، قراءة غير متزامنة وكتابة على الحافة الصاعدة.',
        alu: 'ALU – ينفذ العمليات الحسابية (add, sub) والمنطقية (and, or, xor, slt) ويمد إشارة zero.',
        dmem: 'Data Memory – تُستخدم لعمليات القراءة والكتابة للبيانات.',
        ctrl: 'Control Unit – تولد إشارات التحكم بناءً على opcode وfunct.'
    };
    alert(descriptions[unitId] || 'لا يوجد وصف');
}

// تعريض الدوال
window.renderCodePanel = renderCodePanel;
window.codeNavigate = codeNavigate;
window.openFileFromCode = openFileFromCode;
window.backToCode = backToCode;
window.switchContentTab = switchContentTab;
window.showUnitDescription = showUnitDescription;
