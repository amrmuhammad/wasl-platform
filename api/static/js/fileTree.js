// fileTree.js - شجرة الملفات وعمليات الإضافة والحذف

const fileTreeEl = document.getElementById('fileTree');
const saveProjectBtn = document.getElementById('saveProjectBtn');
const addFileBtn = document.getElementById('addFileBtn');
const addFolderBtn = document.getElementById('addFolderBtn');
const addFileBtnRepo = document.getElementById('addFileBtnRepo');
const addFolderBtnRepo = document.getElementById('addFolderBtnRepo');

/**
 * عرض شجرة المجلدات والملفات في الشريط الجانبي
 */
function renderFileTree() {
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) {
        fileTreeEl.innerHTML = '';
        return;
    }
    const project = window.state.openProjects[window.state.currentProjectId];
    fileTreeEl.innerHTML = '';

    const tree = {};
    project.files.forEach(file => {
        const path = file.path || '';
        if (!tree[path]) tree[path] = [];
        tree[path].push(file);
    });

    const rootFiles = tree[''] || [];
    rootFiles.forEach(file => renderFileItem(file));

    Object.keys(tree).filter(p => p !== '').sort().forEach(path => {
        renderFolder(path, tree[path]);
    });
}

function renderFolder(path, files) {
    const folderDiv = document.createElement('div');
    folderDiv.className = 'folder';

    const header = document.createElement('div');
    header.className = 'folder-header';
    header.innerHTML = `<span class="folder-toggle">📁</span><span>${path}</span>`;
    header.addEventListener('click', () => {
        const items = folderDiv.querySelector('.folder-items');
        if (items.style.display === 'none') {
            items.style.display = 'block';
            header.querySelector('.folder-toggle').textContent = '📂';
        } else {
            items.style.display = 'none';
            header.querySelector('.folder-toggle').textContent = '📁';
        }
    });
    folderDiv.appendChild(header);

    const itemsDiv = document.createElement('div');
    itemsDiv.className = 'folder-items';
    files.forEach(file => renderFileItem(file, itemsDiv));
    folderDiv.appendChild(itemsDiv);

    fileTreeEl.appendChild(folderDiv);
}

function renderFileItem(file, container) {
    const item = document.createElement('div');
    item.className = 'file-item' + (file.id === window.state.openProjects[window.state.currentProjectId].activeFileId ? ' active' : '');
    item.innerHTML = `<span>${file.name}</span><button class="delete-btn" data-id="${file.id}">×</button>`;
    item.addEventListener('click', () => openFileInTab(file.id));
    item.querySelector('.delete-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        deleteFile(file.id);
    });
    (container || fileTreeEl).appendChild(item);
}

/**
 * حذف ملف من المشروع (مع التحديث والحفظ التلقائي)
 */
function deleteFile(id) {
    console.log(`[FileTree] حذف ملف برقم ${id}`);
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) return;
    const project = window.state.openProjects[window.state.currentProjectId];
    if (project.files.length <= 1) { alert('لا يمكن حذف جميع الملفات'); return; }
    project.files = project.files.filter(f => f.id !== id);
    project.openTabIds = project.openTabIds.filter(tabId => tabId !== id);
    if (project.activeFileId === id) {
        if (project.openTabIds.length > 0) {
            setActiveFile(project.openTabIds[0]);
        } else if (project.files.length > 0) {
            const firstFile = project.files[0];
            project.openTabIds = [firstFile.id];
            setActiveFile(firstFile.id);
        } else {
            project.activeFileId = null;
            if (window.state.editor) window.state.editor.setValue('');
        }
    }
    renderFileTree();
    renderTabs();
    updateBreadcrumb();
    renderCodePanel();
    scheduleAutoSave(); // حفظ تلقائي بعد الحذف
}

/**
 * إضافة ملف جديد
 */
function addFile() {
    console.log('[FileTree] إضافة ملف جديد');
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) {
        alert('افتح مشروعًا أولاً');
        return;
    }
    const name = prompt('اسم الملف (مثال: module.v, module.vhd):');
    if (!name) return;
    const allowedExtensions = ['.v', '.sv', '.vh', '.vhd', '.vhdl'];
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
        alert('يجب أن يكون الامتداد .v أو .sv أو .vh أو .vhd أو .vhdl');
        return;
    }
    const path = prompt('المجلد (اختياري، مثل src/core):') || '';
    const project = window.state.openProjects[window.state.currentProjectId];
    const newFile = { id: generateId(), name, path, content: '' };
    project.files.push(newFile);
    console.log(`[FileTree] تمت إضافة الملف ${name} إلى المجلد ${path || 'الجذر'}`);
    openFileInTab(newFile.id);
    renderFileTree();
    renderTabs();
    renderCodePanel();
    scheduleAutoSave(); // حفظ تلقائي بعد الإضافة
}

/**
 * إضافة مجلد جديد
 */
function addFolder() {
    console.log('[FileTree] إضافة مجلد جديد');
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) {
        alert('افتح مشروعًا أولاً');
        return;
    }
    const path = prompt('اسم المجلد (مثل src/core):');
    if (!path) return;
    const project = window.state.openProjects[window.state.currentProjectId];
    const folderFile = { id: generateId(), name: '.folder', path, content: '' };
    project.files.push(folderFile);
    console.log(`[FileTree] تمت إضافة المجلد ${path}`);
    renderFileTree();
    renderCodePanel();
    scheduleAutoSave(); // حفظ تلقائي بعد الإضافة
}

/**
 * فتح ملف في تبويب المحرر
 */
function openFileInTab(fileId) {
    console.log(`[FileTree] فتح ملف في تبويب: ${fileId}`);
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) return;
    const project = window.state.openProjects[window.state.currentProjectId];

    if (!project.openTabIds.includes(fileId)) {
        project.openTabIds.push(fileId);
    }

    setActiveFile(fileId);
}

/**
 * تعيين الملف النشط في المحرر
 */
function setActiveFile(fileId) {
    console.log(`[FileTree] تعيين الملف النشط: ${fileId}`);
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) return;

    const project = window.state.openProjects[window.state.currentProjectId];

    // لا نحفظ إذا لم يكن هناك ملف نشط سابقًا (لتجنب الحفظ الفارغ)
    if (project.activeFileId !== null) {
        saveCurrentFile();
    }

    project.activeFileId = fileId;
    const file = project.files.find(f => f.id === fileId);
    if (file) {
        console.log(`[FileTree] تعيين الملف النشط: ${file.name}, المحتوى:`, file.content.substring(0, 100));
        if (window.state.editor) {
            window.state.editor.setValue(file.content);
            setEditorLanguage(file.name);
        }
        renderFileTree();
        renderTabs();
        updateBreadcrumb();
    }
}

/**
 * إغلاق تبويب ملف
 */
function closeTab(fileId) {
    console.log(`[FileTree] إغلاق تبويب الملف ${fileId}`);
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) return;
    const project = window.state.openProjects[window.state.currentProjectId];
    const index = project.openTabIds.indexOf(fileId);
    if (index > -1) project.openTabIds.splice(index, 1);

    if (project.activeFileId === fileId) {
        if (project.openTabIds.length > 0) {
            setActiveFile(project.openTabIds[0]);
        } else {
            project.activeFileId = null;
            if (window.state.editor) window.state.editor.setValue('');
            renderFileTree();
            renderTabs();
            updateBreadcrumb();
        }
    } else {
        renderTabs();
        renderFileTree();
    }
    scheduleAutoSave(); // حفظ تلقائي عند إغلاق تبويب
}

/**
 * حفظ محتوى الملف النشط في الذاكرة (قبل الإرسال للخادم)
 */
function saveCurrentFile() {
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId] || !window.state.editor) return;
    const project = window.state.openProjects[window.state.currentProjectId];
    if (project.activeFileId === null) return;
    const file = project.files.find(f => f.id === project.activeFileId);
    if (file) {
        file.content = window.state.editor.getValue();
        console.log(`[FileTree] حفظ محتوى ${file.name} في الذاكرة:`, file.content.substring(0, 100));
    }
}

// تعريض الدوال
window.renderFileTree = renderFileTree;
window.renderFileItem = renderFileItem;
window.deleteFile = deleteFile;
window.addFile = addFile;
window.addFolder = addFolder;
window.openFileInTab = openFileInTab;
window.setActiveFile = setActiveFile;
window.closeTab = closeTab;
window.saveCurrentFile = saveCurrentFile;
