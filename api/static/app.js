// ===== متغيرات عامة =====
let authToken = localStorage.getItem('wasl_token') || null;
let currentUser = null;
let currentProjectId = null;
let projects = [];
let files = [];
let activeFileId = null;
let currentFileId = null;
let authMode = 'login';
let editor = null;
let monacoLoaded = false;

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
const fileListEl = document.getElementById('fileList');
const codeEditorEl = document.getElementById('monacoEditor');
const resultsEl = document.getElementById('results');
const statusMessageEl = document.getElementById('statusMessage');
const addFileBtn = document.getElementById('addFileBtn');
const runBtn = document.getElementById('runBtn');
const saveProjectBtn = document.getElementById('saveProjectBtn');
const newProjectBtn = document.getElementById('newProjectBtn');
const currentProjectNameEl = document.getElementById('currentProjectName');
const waveformContainer = document.getElementById('waveformContainer');
const waveformDiv = document.getElementById('waveform');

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
    files = [];
    currentProjectId = null;
    updateUI();
}

// ===== دوال المشاريع =====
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

function renderProjectList() {
    projectListEl.innerHTML = '';
    projects.forEach(p => {
        const li = document.createElement('li');
        li.textContent = p.name;
        li.addEventListener('click', () => openProject(p.id));
        projectListEl.appendChild(li);
    });
}

async function openProject(projectId) {
    try {
        const res = await fetch(`${API_BASE}/projects/${projectId}`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        if (res.ok) {
            const project = await res.json();
            currentProjectId = project.id;
            currentProjectNameEl.textContent = project.name;
            files = project.files.map(f => ({ id: generateId(), name: f.name, content: f.content }));
            if (files.length > 0) {
                currentFileId = files[0].id;
                activeFileId = currentFileId;
                if (editor) {
                    editor.setValue(files[0].content);
                    setEditorLanguage(files[0].name);
                }
            } else {
                currentFileId = null;
                activeFileId = null;
                if (editor) editor.setValue('');
            }
            fileSection.style.display = 'flex';
            renderFileList();
            renderTabs();
        } else {
            throw new Error('فشل تحميل المشروع');
        }
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

async function createNewProject(name) {
    try {
        const res = await fetch(`${API_BASE}/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authToken}` },
            body: JSON.stringify({ name })
        });
        if (res.ok) {
            const project = await res.json();
            projects.push(project);
            renderProjectList();
            openProject(project.id);
        } else {
            const data = await res.json();
            throw new Error(data.detail || 'فشل الإنشاء');
        }
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

async function saveCurrentProject() {
    if (!currentProjectId) { alert('لا يوجد مشروع مفتوح'); return; }
    saveCurrentFile();
    try {
        const res = await fetch(`${API_BASE}/projects/${currentProjectId}/files`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authToken}` },
            body: JSON.stringify({ files: files.map(f => ({ name: f.name, content: f.content })) })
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

// ===== دوال الملفات =====
function renderFileList() {
    fileListEl.innerHTML = '';
    files.forEach(file => {
        const li = document.createElement('li');
        li.className = 'file-item' + (file.id === currentFileId ? ' active' : '');
        li.innerHTML = `<span>${file.name}</span><button class="delete-btn" data-id="${file.id}" title="حذف">×</button>`;
        li.addEventListener('click', (e) => {
            if (e.target.classList.contains('delete-btn')) return;
            setCurrentFile(file.id);
        });
        li.querySelector('.delete-btn').addEventListener('click', () => deleteFile(file.id));
        fileListEl.appendChild(li);
    });
}

function renderTabs() {
    const tabsEl = document.getElementById('editorTabs');
    tabsEl.innerHTML = '';
    files.forEach(file => {
        const tab = document.createElement('div');
        tab.className = 'tab' + (file.id === currentFileId ? ' active' : '');
        tab.textContent = file.name;
        tab.addEventListener('click', () => setCurrentFile(file.id));
        tabsEl.appendChild(tab);
    });
}

function setCurrentFile(id) {
    saveCurrentFile();
    currentFileId = id;
    activeFileId = id;
    const file = files.find(f => f.id === id);
    if (file) {
        if (editor) {
            editor.setValue(file.content);
            setEditorLanguage(file.name);
        }
        renderFileList();
        renderTabs();
    }
}

function saveCurrentFile() {
    if (currentFileId === null || !editor) return;
    const file = files.find(f => f.id === currentFileId);
    if (file) {
        file.content = editor.getValue();
    }
}

function deleteFile(id) {
    if (files.length <= 1) { alert('لا يمكن حذف جميع الملفات'); return; }
    if (id === currentFileId) {
        files = files.filter(f => f.id !== id);
        currentFileId = files[0].id;
        activeFileId = currentFileId;
        if (editor) {
            editor.setValue(files[0].content);
            setEditorLanguage(files[0].name);
        }
    } else {
        files = files.filter(f => f.id !== id);
    }
    renderFileList();
    renderTabs();
}

function addFile() {
    const name = prompt('اسم الملف (مثال: module.v, module.vhd):');
    if (!name) return;
    const allowedExtensions = ['.v', '.sv', '.vh', '.vhd', '.vhdl'];
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
        alert('يجب أن يكون الامتداد .v أو .sv أو .vh أو .vhd أو .vhdl');
        return;
    }
    const newFile = { id: generateId(), name, content: '' };
    files.push(newFile);
    renderFileList();
    renderTabs();
    setCurrentFile(newFile.id);
}

function generateId() {
    return 'file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// ===== دوال المحاكاة والموجات =====
async function runSimulation() {
    saveCurrentFile();
    resultsEl.textContent = 'جارٍ التشغيل...';
    resultsEl.classList.remove('error');
    statusMessageEl.textContent = '';
    waveformContainer.style.display = 'none';
    waveformDiv.innerHTML = '';

    const requestData = {
        files: files.map(f => ({ name: f.name, content: f.content }))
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

// ===== تحديث الواجهة العامة =====
function updateUI() {
    if (isLoggedIn()) {
        authButtons.innerHTML = `<span style="color:white;">مرحباً، ${currentUser?.name || currentUser?.email || ''}</span>
            <button onclick="logout()">تسجيل خروج</button>`;
        projectSection.style.display = 'flex';
        fileSection.style.display = 'none';
        if (currentUser) fetchProjects();
    } else {
        authButtons.innerHTML = `<button onclick="showAuthModal('login')">تسجيل دخول</button>
            <button onclick="showAuthModal('signup')">إنشاء حساب</button>`;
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
    newProjectBtn.addEventListener('click', async () => {
        const name = prompt('اسم المشروع:');
        if (name) await createNewProject(name);
    });
    saveProjectBtn.addEventListener('click', saveCurrentProject);
    addFileBtn.addEventListener('click', addFile);
    runBtn.addEventListener('click', runSimulation);

    initVerticalSplitter();
    initBottomSplitter();
    initResultsWaveSplitter();
}

window.showAuthModal = showAuthModal;
window.hideAuthModal = hideAuthModal;
window.submitAuth = submitAuth;
window.toggleAuthMode = toggleAuthMode;
window.logout = logout;

init();
