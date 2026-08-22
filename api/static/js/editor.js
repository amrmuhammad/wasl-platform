// editor.js - محرر Monaco وتبويبات الملفات

const editorTabsEl = document.getElementById('editorTabs');
const backToCodeBtn = document.getElementById('backToCodeBtn');

/**
 * عرض تبويبات الملفات المفتوحة
 */
function renderTabs() {
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) {
        editorTabsEl.innerHTML = '';
        return;
    }
    const project = window.state.openProjects[window.state.currentProjectId];
    editorTabsEl.innerHTML = '';
    project.openTabIds.forEach(fileId => {
        const file = project.files.find(f => f.id === fileId);
        if (!file) return;
        const tab = document.createElement('div');
        tab.className = 'tab' + (fileId === project.activeFileId ? ' active' : '');
        tab.innerHTML = `<span>${file.name}</span><span class="tab-close" data-id="${file.id}">×</span>`;
        tab.addEventListener('click', (e) => {
            if (e.target.classList.contains('tab-close')) return;
            setActiveFile(fileId);
        });
        tab.querySelector('.tab-close').addEventListener('click', (e) => {
            e.stopPropagation();
            closeTab(fileId);
        });
        editorTabsEl.appendChild(tab);
    });
}

/**
 * تحديد لغة المحرر بناءً على امتداد الملف
 */
function setEditorLanguage(filename) {
    if (window.state.editor && window.state.monacoLoaded) {
        const lang = getLanguageFromFilename(filename);
        const model = window.state.editor.getModel();
        if (model) monaco.editor.setModelLanguage(model, lang);
    }
}

function getLanguageFromFilename(filename) {
    const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase();
    if (ext === '.v' || ext === '.vh') return 'verilog';
    if (ext === '.sv') return 'systemverilog';
    if (ext === '.vhd' || ext === '.vhdl') return 'vhdl';
    return 'plaintext';
}

/**
 * تحميل محرر Monaco وتهيئته
 */
async function loadMonacoEditor() {
    console.log('[Editor] بدء تحميل Monaco Editor');
    return new Promise((resolve, reject) => {
        require.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs' } });
        require(['vs/editor/editor.main'], function () {
            window.state.monacoLoaded = true;
            window.state.editor = monaco.editor.create(document.getElementById('monacoEditor'), {
                value: '',
                language: 'plaintext',
                theme: 'vs-light',
                automaticLayout: true,
                fontSize: 14,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                lineNumbers: 'on',
                renderLineHighlight: 'line',
                scrollbar: {
                    verticalScrollbarSize: 10,
                    horizontalScrollbarSize: 10
                }
            });
            console.log('[Editor] تم إنشاء Monaco Editor');
            // عند أي تعديل في المحرر، نحفظ المحتوى في الذاكرة ونجدول الحفظ التلقائي
            window.state.editor.onDidChangeModelContent(() => {
                console.log('[Editor] تغيير في المحتوى، قيمة المحرر الحالية:', window.state.editor.getValue().substring(0, 100));
                saveCurrentFile();
                scheduleAutoSave();
            });
            resolve();
        });
    });
}

/**
 * تحديث شريط المسار (breadcrumb) في المحرر
 */
function updateBreadcrumb() {
    const breadcrumbUser = document.getElementById('breadcrumbUser');
    const breadcrumbProject = document.getElementById('breadcrumbProject');
    const breadcrumbPath = document.getElementById('breadcrumbPath');
    const breadcrumbFile = document.getElementById('breadcrumbFile');
    const breadcrumbPathSep = document.getElementById('breadcrumbPathSep');
    const breadcrumbFileSep = document.getElementById('breadcrumbFileSep');

    if (window.state.currentUser) breadcrumbUser.textContent = window.state.currentUser.name || window.state.currentUser.email || 'مستخدم';
    else breadcrumbUser.textContent = 'مستخدم';

    const project = window.state.openProjects[window.state.currentProjectId];
    breadcrumbProject.textContent = project ? project.name : 'مشروع';

    const activeFile = project?.files.find(f => f.id === project.activeFileId);
    if (activeFile) {
        breadcrumbPath.textContent = activeFile.path || '';
        breadcrumbFile.textContent = activeFile.name;
        breadcrumbPathSep.style.display = activeFile.path ? 'inline' : 'none';
        breadcrumbFileSep.style.display = 'inline';
        breadcrumbPath.style.display = activeFile.path ? 'inline' : 'none';
        breadcrumbFile.style.display = 'inline';
    } else {
        breadcrumbPathSep.style.display = 'none';
        breadcrumbFileSep.style.display = 'none';
        breadcrumbPath.style.display = 'none';
        breadcrumbFile.style.display = 'none';
    }
}

// تعريض الدوال
window.renderTabs = renderTabs;
window.setEditorLanguage = setEditorLanguage;
window.getLanguageFromFilename = getLanguageFromFilename;
window.loadMonacoEditor = loadMonacoEditor;
window.updateBreadcrumb = updateBreadcrumb;
