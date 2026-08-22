// ===== متغيرات عامة =====
let authToken = localStorage.getItem('wasl_token') || null;
let currentUser = null;
let projects = [];
let openProjects = {};
let currentProjectId = null;
let authMode = 'login';
let editor = null;
let monacoLoaded = false;
let currentCodePath = '';

const API_BASE = '/api';

// عناصر DOM
const authButtons = document.getElementById('authButtons');
const authModal = document.getElementById('authModal');
const authModalTitle = document.getElementById('authModalTitle');
const signupFields = document.getElementById('signupFields');
const signupName = document.getElementById('signupName');
const authEmail = document.getElementById('authEmail');
const authPassword = document.getElementById('authPassword');
const toggleAuthLink = document.getElementById('toggleAuthLink');
const projectSection = document.getElementById('projectSection');
const fileSection = document.getElementById('fileSection');
const projectListEl = document.getElementById('projectList');
const fileTreeEl = document.getElementById('fileTree');
const resultsEl = document.getElementById('results');
const statusMessageEl = document.getElementById('statusMessage');
const addFileBtn = document.getElementById('addFileBtn');
const addFolderBtn = document.getElementById('addFolderBtn');
const runBtn = document.getElementById('runBtn');
const saveProjectBtn = document.getElementById('saveProjectBtn');
const newProjectBtn = document.getElementById('newProjectBtn');
const currentProjectNameEl = document.getElementById('currentProjectName');
const waveformContainer = document.getElementById('waveformContainer');
const waveformDiv = document.getElementById('waveform');
const projectsTabBtn = document.getElementById('projectsTabBtn');
const filesTabBtn = document.getElementById('filesTabBtn');
const breadcrumbUser = document.getElementById('breadcrumbUser');
const breadcrumbProject = document.getElementById('breadcrumbProject');
const breadcrumbPath = document.getElementById('breadcrumbPath');
const breadcrumbFile = document.getElementById('breadcrumbFile');
const breadcrumbPathSep = document.getElementById('breadcrumbPathSep');
const breadcrumbFileSep = document.getElementById('breadcrumbFileSep');
const repoUserEl = document.getElementById('repoUser');
const repoProjectEl = document.getElementById('repoProject');
const codeTabBtn = document.getElementById('codeTabBtn');
const codePanel = document.getElementById('codePanel');
const schematicPanel = document.getElementById('schematicPanel');
const issuesPanel = document.getElementById('issuesPanel');
const pullsPanel = document.getElementById('pullsPanel');
const codeBreadcrumb = document.getElementById('codeBreadcrumb');
const codeFileList = document.getElementById('codeFileList');
const editorContainer = document.getElementById('editorContainer');
const backToCodeBtn = document.getElementById('backToCodeBtn');
const addFileBtnRepo = document.getElementById('addFileBtnRepo');
const addFolderBtnRepo = document.getElementById('addFolderBtnRepo');
const contentTabs = document.querySelectorAll('.content-tab');
const contentArea = document.querySelector('.content-area');
const projectModal = document.getElementById('projectModal');
const projectNameInput = document.getElementById('projectName');
const templateSelect = document.getElementById('templateSelect');

// ===== دوال المصادقة =====
function isLoggedIn() { return authToken !== null; }

function showAuthModal(mode) {
    authMode = mode;
    if (mode === 'login') {
        authModalTitle.textContent = 'تسجيل الدخول';
        signupFields.style.display = 'none';
        toggleAuthLink.textContent = 'إنشاء حساب';
    } else {
        authModalTitle.textContent = 'إنشاء حساب';
        signupFields.style.display = 'block';
        toggleAuthLink.textContent = 'تسجيل الدخول';
    }
    authModal.style.display = 'flex';
}

function hideAuthModal() { authModal.style.display = 'none'; }

function toggleAuthMode() {
    if (authMode === 'login') showAuthModal('signup');
    else showAuthModal('login');
}

async function submitAuth() {
    const email = authEmail.value.trim();
    const password = authPassword.value;
    const name = signupName.value.trim();

    if (!email || !password) { alert('الرجاء إدخال البريد وكلمة المرور'); return; }

    const url = authMode === 'login' ? `${API_BASE}/auth/login` : `${API_BASE}/auth/signup`;
    const body = authMode === 'login' ? { email, password } : { email, password, name };

    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'فشل');
        if (authMode === 'login') {
            authToken = data.access_token;
            localStorage.setItem('wasl_token', authToken);
            currentUser = data.user;
        }
        hideAuthModal();
        updateUI();
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

function logout() {
    authToken = null;
    currentUser = null;
    localStorage.removeItem('wasl_token');
    projects = [];
    openProjects = {};
    currentProjectId = null;
    updateUI();
}

// ===== دوال المشاريع والقوالب =====
async function openProjectModal() {
    try {
        const res = await fetch(`${API_BASE}/templates`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        if (res.ok) {
            const templates = await res.json();
            templateSelect.innerHTML = '<option value="">بدون قالب</option>';
            templates.forEach(t => {
                const opt = document.createElement('option');
                opt.value = t.id;
                opt.textContent = t.name;
                templateSelect.appendChild(opt);
            });
        }
    } catch (err) {
        console.error('فشل تحميل القوالب:', err);
    }
    projectNameInput.value = '';
    projectModal.style.display = 'flex';
}

function closeProjectModal() { projectModal.style.display = 'none'; }

async function submitProject() {
    const name = projectNameInput.value.trim();
    const templateId = templateSelect.value;
    if (!name) { alert('الرجاء إدخال اسم المشروع'); return; }

    try {
        const res = await fetch(`${API_BASE}/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authToken}` },
            body: JSON.stringify({ name, template_id: templateId || null })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'فشل الإنشاء');
        closeProjectModal();
        await fetchProjects();
        openProject(data.id);
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

async function fetchProjects() {
    if (!isLoggedIn()) return;
    try {
        const res = await fetch(`${API_BASE}/projects`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        if (res.ok) {
            projects = await res.json();
            renderProjectList();
        } else {
            throw new Error('فشل تحميل المشاريع');
        }
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

// ===== إدارة المشاريع المفتوحة =====
async function openProject(projectId) {
    if (openProjects[projectId]) {
        switchProject(projectId);
        return;
    }

    try {
        const res = await fetch(`${API_BASE}/projects/${projectId}`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        if (res.ok) {
            const project = await res.json();
            const files = project.files.map(f => ({ id: generateId(), name: f.name, path: f.path || '', content: f.content }));
            const openTabIds = files.length > 0 ? [files[0].id] : [];
            const activeFileId = openTabIds[0] || null;

            openProjects[projectId] = {
                id: project.id,
                name: project.name,
                files,
                openTabIds,
                activeFileId
            };

            switchProject(projectId);
            renderProjectList();
        } else {
            throw new Error('فشل تحميل المشروع');
        }
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

function switchProject(projectId) {
    if (currentProjectId && openProjects[currentProjectId]) {
        saveCurrentFile();
    }

    currentProjectId = projectId;
    const project = openProjects[projectId];
    currentProjectNameEl.textContent = project.name;
    repoUserEl.textContent = currentUser?.name || currentUser?.email || 'مستخدم';
    repoProjectEl.textContent = project.name;

    showSidebarTab('files');
    renderFileTree();
    renderTabs();

    // إظهار لوحة Code وإخفاء المحرر
    codePanel.style.display = 'flex';
    editorContainer.style.display = 'none';
    currentCodePath = '';
    switchContentTab('code');
    updateBreadcrumb();
}

function closeProjectTab(projectId) {
    if (!openProjects[projectId]) return;
    if (currentProjectId === projectId) {
        saveCurrentFile();
    }

    delete openProjects[projectId];

    if (currentProjectId === projectId) {
        const remainingIds = Object.keys(openProjects);
        if (remainingIds.length > 0) {
            switchProject(parseInt(remainingIds[0]));
        } else {
            currentProjectId = null;
            showSidebarTab('projects');
            fileSection.style.display = 'none';
            projectSection.style.display = 'flex';
            codePanel.style.display = 'none';
            editorContainer.style.display = 'none';
            repoUserEl.textContent = 'مستخدم';
            repoProjectEl.textContent = 'مشروع';
            if (editor) editor.setValue('');
            renderFileTree();
            renderTabs();
            updateBreadcrumb();
        }
    } else {
        renderFileTree();
    }
    renderProjectList();
}

// ===== عرض المشاريع في القائمة الجانبية =====
function renderProjectList() {
    projectListEl.innerHTML = '';
    projects.forEach(p => {
        const li = document.createElement('li');
        li.className = 'project-item' + (openProjects[p.id] ? ' open' : '');
        li.innerHTML = `
            <span class="project-name">${p.name}</span>
            <button class="project-delete-btn" data-id="${p.id}" title="حذف المشروع">×</button>
        `;
        li.querySelector('.project-name').addEventListener('click', () => openProject(p.id));
        li.querySelector('.project-delete-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            deleteProject(p.id);
        });
        projectListEl.appendChild(li);
    });
}

// ===== حذف مشروع =====
async function deleteProject(projectId) {
    if (!confirm('هل أنت متأكد من حذف هذا المشروع؟ لا يمكن التراجع.')) return;
    try {
        const res = await fetch(`${API_BASE}/projects/${projectId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        if (res.ok) {
            if (openProjects[projectId]) {
                closeProjectTab(projectId);
            }
            await fetchProjects();
        } else {
            const data = await res.json();
            throw new Error(data.detail || 'فشل الحذف');
        }
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

// ===== حفظ المشروع الحالي =====
async function saveCurrentProject() {
    if (!currentProjectId || !openProjects[currentProjectId]) { alert('لا يوجد مشروع مفتوح'); return; }
    saveCurrentFile();
    const project = openProjects[currentProjectId];
    try {
        const res = await fetch(`${API_BASE}/projects/${project.id}/files`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authToken}` },
            body: JSON.stringify({
                files: project.files.map(f => ({ name: f.name, path: f.path, content: f.content }))
            })
        });
        if (res.ok) {
            alert('تم الحفظ بنجاح');
        } else {
            const data = await res.json();
            throw new Error(data.detail || 'فشل الحفظ');
        }
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

// ===== دوال تبويبات الشريط الجانبي =====
function showSidebarTab(tab) {
    if (tab === 'projects') {
        projectsTabBtn.classList.add('active');
        filesTabBtn.classList.remove('active');
        projectSection.style.display = 'flex';
        fileSection.style.display = 'none';
    } else if (tab === 'files') {
        filesTabBtn.classList.add('active');
        projectsTabBtn.classList.remove('active');
        fileSection.style.display = 'flex';
        projectSection.style.display = 'none';
    }
}

// ===== لوحة Code (مستعرض الملفات المركزي) =====
function renderCodePanel() {
    const project = openProjects[currentProjectId];
    if (!project) return;
    codeBreadcrumb.innerHTML = '';
    codeFileList.innerHTML = '';

    const bc = document.createElement('div');
    bc.className = 'breadcrumb';
    bc.innerHTML = `<span class="breadcrumb-item" onclick="codeNavigate('')">الجذر</span>`;
    if (currentCodePath) {
        const parts = currentCodePath.split('/');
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

        if (fullPath === currentCodePath) {
            files.push(file);
        } else if (fullPath.startsWith(currentCodePath ? currentCodePath + '/' : '')) {
            const remainder = currentCodePath ? fullPath.substring(currentCodePath.length + 1) : fullPath;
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
        item.addEventListener('click', () => codeNavigate(currentCodePath ? `${currentCodePath}/${folder}` : folder));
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
    currentCodePath = path;
    renderCodePanel();
}

function openFileFromCode(fileId) {
    openFileInTab(fileId);
    // إخفاء شريط اللوحات ومنطقة المحتوى وإظهار المحرر
    document.querySelector('.content-tabs').style.display = 'none';
    document.querySelector('.content-area').style.display = 'none';
    editorContainer.style.display = 'flex';
}

function backToCode() {
    saveCurrentFile();
    // إظهار شريط اللوحات ومنطقة المحتوى مرة أخرى
    document.querySelector('.content-tabs').style.display = 'flex';
    document.querySelector('.content-area').style.display = 'flex';
    editorContainer.style.display = 'none';
    switchContentTab('code');
}

// ===== شجرة الملفات (الشريط الجانبي) =====
function renderFileTree() {
    if (!currentProjectId || !openProjects[currentProjectId]) { fileTreeEl.innerHTML = ''; return; }
    const project = openProjects[currentProjectId];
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
    item.className = 'file-item' + (file.id === openProjects[currentProjectId].activeFileId ? ' active' : '');
    item.innerHTML = `<span>${file.name}</span><button class="delete-btn" data-id="${file.id}">×</button>`;
    item.addEventListener('click', () => openFileInTab(file.id));
    item.querySelector('.delete-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        deleteFile(file.id);
    });
    (container || fileTreeEl).appendChild(item);
}

// ===== تبويبات الملفات =====
function renderTabs() {
    const tabsEl = document.getElementById('editorTabs');
    if (!currentProjectId || !openProjects[currentProjectId]) { tabsEl.innerHTML = ''; return; }
    const project = openProjects[currentProjectId];
    tabsEl.innerHTML = '';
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
        tabsEl.appendChild(tab);
    });
}

function openFileInTab(fileId) {
    if (!currentProjectId || !openProjects[currentProjectId]) return;
    const project = openProjects[currentProjectId];
    if (!project.openTabIds.includes(fileId)) {
        project.openTabIds.push(fileId);
    }
    setActiveFile(fileId);
}

function setActiveFile(fileId) {
    if (!currentProjectId || !openProjects[currentProjectId]) return;
    saveCurrentFile();
    const project = openProjects[currentProjectId];
    project.activeFileId = fileId;
    const file = project.files.find(f => f.id === fileId);
    if (file) {
        if (editor) {
            editor.setValue(file.content);
            setEditorLanguage(file.name);
        }
        renderFileTree();
        renderTabs();
        updateBreadcrumb();
    }
}

function closeTab(fileId) {
    if (!currentProjectId || !openProjects[currentProjectId]) return;
    const project = openProjects[currentProjectId];
    const index = project.openTabIds.indexOf(fileId);
    if (index > -1) project.openTabIds.splice(index, 1);

    if (project.activeFileId === fileId) {
        if (project.openTabIds.length > 0) {
            setActiveFile(project.openTabIds[0]);
        } else {
            project.activeFileId = null;
            if (editor) editor.setValue('');
            renderFileTree();
            renderTabs();
            updateBreadcrumb();
        }
    } else {
        renderTabs();
        renderFileTree();
    }
}

function saveCurrentFile() {
    if (!currentProjectId || !openProjects[currentProjectId] || !editor) return;
    const project = openProjects[currentProjectId];
    if (project.activeFileId === null) return;
    const file = project.files.find(f => f.id === project.activeFileId);
    if (file) {
        file.content = editor.getValue();
    }
}

function deleteFile(id) {
    if (!currentProjectId || !openProjects[currentProjectId]) return;
    const project = openProjects[currentProjectId];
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
            if (editor) editor.setValue('');
        }
    }
    renderFileTree();
    renderTabs();
    updateBreadcrumb();
    renderCodePanel();
}

function addFile() {
    if (!currentProjectId || !openProjects[currentProjectId]) { alert('افتح مشروعًا أولاً'); return; }
    const name = prompt('اسم الملف (مثال: module.v, module.vhd):');
    if (!name) return;
    const allowedExtensions = ['.v', '.sv', '.vh', '.vhd', '.vhdl'];
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
        alert('يجب أن يكون الامتداد .v أو .sv أو .vh أو .vhd أو .vhdl');
        return;
    }
    const path = prompt('المجلد (اختياري، مثل src/core):') || '';
    const project = openProjects[currentProjectId];
    const newFile = { id: generateId(), name, path, content: '' };
    project.files.push(newFile);
    openFileInTab(newFile.id);
    renderFileTree();
    renderTabs();
    renderCodePanel();
}

function addFolder() {
    if (!currentProjectId || !openProjects[currentProjectId]) { alert('افتح مشروعًا أولاً'); return; }
    const path = prompt('اسم المجلد (مثل src/core):');
    if (!path) return;
    const project = openProjects[currentProjectId];
    const folderFile = { id: generateId(), name: '.folder', path, content: '' };
    project.files.push(folderFile);
    renderFileTree();
    renderCodePanel();
}

function generateId() {
    return 'file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// ===== Breadcrumb =====
function updateBreadcrumb() {
    if (currentUser) breadcrumbUser.textContent = currentUser.name || currentUser.email || 'مستخدم';
    else breadcrumbUser.textContent = 'مستخدم';

    const project = openProjects[currentProjectId];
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

// ===== دوال المحاكاة والموجات =====
async function runSimulation() {
    if (!currentProjectId || !openProjects[currentProjectId]) { alert('افتح مشروعًا أولاً'); return; }
    saveCurrentFile();
    const project = openProjects[currentProjectId];
    resultsEl.textContent = 'جارٍ التشغيل...';
    resultsEl.classList.remove('error');
    statusMessageEl.textContent = '';
    waveformContainer.style.display = 'none';
    waveformDiv.innerHTML = '';

    const requestData = {
        files: project.files.map(f => ({ name: f.name, content: f.content }))
    };

    try {
        const response = await fetch('/api/simulate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestData)
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || 'خطأ في الطلب');

        let output = '';
        if (data.stdout) output += '=== STDOUT ===\n' + data.stdout + '\n';
        if (data.stderr) output += '=== STDERR ===\n' + data.stderr + '\n';
        if (data.vcd_size) output += `\nتم إنشاء ملف موجات VCD بحجم ${data.vcd_size} بايت.`;

        resultsEl.textContent = output || 'لا توجد نتائج.';
        if (!data.success) resultsEl.classList.add('error');

        if (data.vcd_data) {
            drawWaveforms(data.vcd_data);
        }
    } catch (err) {
        resultsEl.textContent = 'فشلت المحاكاة: ' + err.message;
        resultsEl.classList.add('error');
    }
}

function drawWaveforms(vcdData) {
    if (!vcdData || !vcdData.signals || vcdData.signals.length === 0) {
        waveformContainer.style.display = 'none';
        waveformDiv.innerHTML = '';
        return;
    }
    waveformContainer.style.display = 'block';
    waveformDiv.innerHTML = '';

    const maxTime = vcdData.max_time || 1;
    const signals = vcdData.signals;
    const binarySignals = signals.filter(s => s.width === 1);
    const multiSignals = signals.filter(s => s.width > 1);
    const orderedSignals = [...binarySignals, ...multiSignals];

    orderedSignals.forEach(sig => {
        const row = document.createElement('div');
        row.className = 'waveform-row';
        const nameDiv = document.createElement('div');
        nameDiv.className = 'waveform-name';
        nameDiv.textContent = sig.name;
        row.appendChild(nameDiv);

        const trackDiv = document.createElement('div');
        trackDiv.className = 'waveform-track';
        row.appendChild(trackDiv);

        const values = sig.values;
        if (values.length === 0) { waveformDiv.appendChild(row); return; }

        const isBinary = (sig.width === 1);
        const mergedValues = [];
        for (const [t, v] of values) {
            if (mergedValues.length > 0 && mergedValues[mergedValues.length - 1][0] === t) {
                mergedValues[mergedValues.length - 1] = [t, v];
            } else {
                mergedValues.push([t, v]);
            }
        }

        for (let i = 0; i < mergedValues.length; i++) {
            const [startTime, startValue] = mergedValues[i];
            const endTime = (i + 1 < mergedValues.length) ? mergedValues[i + 1][0] : maxTime;
            if (endTime <= startTime) continue;
            const leftPercent = (startTime / maxTime) * 100;
            const widthPercent = ((endTime - startTime) / maxTime) * 100;

            const segment = document.createElement('div');
            segment.className = 'waveform-segment';
            if (isBinary) {
                if (startValue === '1') segment.classList.add('high');
                else if (startValue === '0') segment.classList.add('low');
                else segment.classList.add('xz');
                segment.textContent = startValue;
            } else {
                segment.classList.add('multibit');
                segment.textContent = startValue;
            }
            segment.style.left = leftPercent + '%';
            segment.style.width = widthPercent + '%';
            segment.title = `${sig.name} = ${startValue} (${startTime} - ${endTime})`;
            trackDiv.appendChild(segment);
        }
        waveformDiv.appendChild(row);
    });

    const axisDiv = document.createElement('div');
    axisDiv.className = 'waveform-time-axis';
    const ticks = 10;
    for (let i = 0; i <= ticks; i++) {
        const tick = document.createElement('span');
        const timeVal = (i / ticks) * maxTime;
        tick.textContent = timeVal.toFixed(0);
        axisDiv.appendChild(tick);
    }
    waveformDiv.appendChild(axisDiv);
}

// ===== دوال Monaco =====
function getLanguageFromFilename(filename) {
    const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase();
    if (ext === '.v' || ext === '.vh') return 'verilog';
    if (ext === '.sv') return 'systemverilog';
    if (ext === '.vhd' || ext === '.vhdl') return 'vhdl';
    return 'plaintext';
}

function setEditorLanguage(filename) {
    if (editor && monacoLoaded) {
        const lang = getLanguageFromFilename(filename);
        const model = editor.getModel();
        if (model) monaco.editor.setModelLanguage(model, lang);
    }
}

async function loadMonacoEditor() {
    return new Promise((resolve, reject) => {
        require.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs' } });
        require(['vs/editor/editor.main'], function () {
            monacoLoaded = true;
            editor = monaco.editor.create(document.getElementById('monacoEditor'), {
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
            editor.onDidChangeModelContent(() => {
                saveCurrentFile();
            });
            resolve();
        });
    });
}

// ===== مقابض السحب =====
function initVerticalSplitter() {
    const splitter = document.getElementById('sidebarSplitter');
    let isDragging = false;
    splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isDragging = true;
        splitter.classList.add('active');
        document.body.style.userSelect = 'none';
    });
    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const containerRect = document.querySelector('.container').getBoundingClientRect();
        let newWidth = e.clientX - containerRect.left;
        newWidth = Math.min(500, Math.max(150, newWidth));
        document.getElementById('sidebar').style.width = newWidth + 'px';
    });
    window.addEventListener('mouseup', () => {
        isDragging = false;
        splitter.classList.remove('active');
        document.body.style.userSelect = '';
    });
}

function initBottomSplitter() {
    const splitter = document.getElementById('bottomSplitter');
    let isDragging = false;
    splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isDragging = true;
        splitter.classList.add('active');
        document.body.style.userSelect = 'none';
    });
    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const editorRect = document.querySelector('.editor-pane').getBoundingClientRect();
        let newHeight = editorRect.bottom - e.clientY - splitter.offsetHeight;
        newHeight = Math.max(100, newHeight);
        document.getElementById('bottomPanel').style.height = newHeight + 'px';
    });
    window.addEventListener('mouseup', () => {
        isDragging = false;
        splitter.classList.remove('active');
        document.body.style.userSelect = '';
    });
}

function initResultsWaveSplitter() {
    const splitter = document.getElementById('resultsWaveSplitter');
    const resultsDiv = document.getElementById('results');
    let isDragging = false;
    let startY, startHeight;
    splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isDragging = true;
        splitter.classList.add('active');
        startY = e.clientY;
        startHeight = resultsDiv.offsetHeight;
        document.body.style.userSelect = 'none';
    });
    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const deltaY = e.clientY - startY;
        let newHeight = startHeight + deltaY;
        const panelRect = document.getElementById('bottomPanel').getBoundingClientRect();
        const runBarHeight = document.querySelector('.run-bar').offsetHeight;
        const minWaveformHeight = 100;
        const maxResultsHeight = panelRect.height - runBarHeight - minWaveformHeight - splitter.offsetHeight;
        newHeight = Math.min(maxResultsHeight, Math.max(50, newHeight));
        resultsDiv.style.height = newHeight + 'px';
    });
    window.addEventListener('mouseup', () => {
        isDragging = false;
        splitter.classList.remove('active');
        document.body.style.userSelect = '';
    });
}

// ===== تبديل اللوحات =====
function switchContentTab(panelId) {
    // إخفاء كل اللوحات
    const panels = document.querySelectorAll('.panel-content');
    panels.forEach(p => p.style.display = 'none');
    // إظهار اللوحة المطلوبة
    const panelMap = {
        code: codePanel,
        schematic: schematicPanel,
        issues: issuesPanel,
        pulls: pullsPanel
    };
    if (panelMap[panelId]) {
        panelMap[panelId].style.display = 'flex';
    }
    // تحديث التبويبات
    contentTabs.forEach(tab => {
        tab.classList.remove('active');
        if (tab.dataset.panel === panelId) tab.classList.add('active');
    });
    // إخفاء المحرر عند التبديل
    editorContainer.style.display = 'none';
    // إذا كود، تحديث لوحة Code
    if (panelId === 'code') {
        renderCodePanel();
    }
}

// ===== تحديث الواجهة العامة =====
function updateUI() {
    if (isLoggedIn()) {
        authButtons.innerHTML = `
            <span style="color:white;">مرحباً، ${currentUser?.name || currentUser?.email || ''}</span>
            <button onclick="logout()">تسجيل خروج</button>
        `;
        projectSection.style.display = 'flex';
        fileSection.style.display = 'none';
        if (currentUser) fetchProjects();
    } else {
        authButtons.innerHTML = `
            <button onclick="showAuthModal('login')">تسجيل دخول</button>
            <button onclick="showAuthModal('signup')">إنشاء حساب</button>
        `;
        projectSection.style.display = 'none';
        fileSection.style.display = 'none';
    }
}

// ===== التهيئة =====
async function init() {
    await loadMonacoEditor();
    updateUI();
    if (isLoggedIn()) {
        try {
            const res = await fetch(`${API_BASE}/auth/me`, {
                headers: { 'Authorization': `Bearer ${authToken}` }
            });
            if (res.ok) {
                currentUser = await res.json();
                updateUI();
            } else {
                logout();
            }
        } catch (e) {
            logout();
        }
    }

    newProjectBtn.addEventListener('click', openProjectModal);
    saveProjectBtn.addEventListener('click', saveCurrentProject);
    addFileBtn.addEventListener('click', addFile);
    addFolderBtn.addEventListener('click', addFolder);
    addFileBtnRepo.addEventListener('click', addFile);
    addFolderBtnRepo.addEventListener('click', addFolder);
    runBtn.addEventListener('click', runSimulation);
    projectsTabBtn.addEventListener('click', () => showSidebarTab('projects'));
    filesTabBtn.addEventListener('click', () => showSidebarTab('files'));
    backToCodeBtn.addEventListener('click', backToCode);
    repoUserEl.addEventListener('click', () => showSidebarTab('projects'));

    // ربط أزرار التبويبات
    contentTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            switchContentTab(tab.dataset.panel);
        });
    });

    initVerticalSplitter();
    initBottomSplitter();
    initResultsWaveSplitter();

    showSidebarTab('projects');
}

function showRepoCode() {
    if (currentProjectId && openProjects[currentProjectId]) {
        switchProject(currentProjectId);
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

window.showAuthModal = showAuthModal;
window.hideAuthModal = hideAuthModal;
window.submitAuth = submitAuth;
window.toggleAuthMode = toggleAuthMode;
window.logout = logout;
window.openProjectModal = openProjectModal;
window.closeProjectModal = closeProjectModal;
window.submitProject = submitProject;
window.backToCode = backToCode;
window.codeNavigate = codeNavigate;
window.openFileFromCode = openFileFromCode;
window.showRepoCode = showRepoCode;
window.showUnitDescription = showUnitDescription;

init();
