// projects.js - إدارة المشاريع: إنشاء، فتح، حذف، حفظ تلقائي

// عناصر DOM الخاصة بالمشاريع
const projectSection = document.getElementById('projectSection');
const fileSection = document.getElementById('fileSection');
const projectListEl = document.getElementById('projectList');
const newProjectBtn = document.getElementById('newProjectBtn');
const currentProjectNameEl = document.getElementById('currentProjectName');
const projectModal = document.getElementById('projectModal');
const projectNameInput = document.getElementById('projectName');
const templateSelect = document.getElementById('templateSelect');
const repoUserEl = document.getElementById('repoUser');
const repoProjectEl = document.getElementById('repoProject');

/**
 * فتح نافذة إنشاء مشروع جديدة مع تحميل القوالب من الخادم
 */
async function openProjectModal() {
    console.log('[Projects] فتح نافذة إنشاء مشروع');
    try {
        const res = await fetch(`${API_BASE}/templates`, {
            headers: { 'Authorization': `Bearer ${window.state.authToken}` }
        });
        if (res.ok) {
            const templates = await res.json();
            console.log('[Projects] تم تحميل القوالب:', templates);
            templateSelect.innerHTML = '<option value="">بدون قالب</option>';
            templates.forEach(t => {
                const opt = document.createElement('option');
                opt.value = t.id;
                opt.textContent = t.name;
                templateSelect.appendChild(opt);
            });
        } else {
            console.warn('[Projects] فشل تحميل القوالب، حالة الاستجابة:', res.status);
        }
    } catch (err) {
        console.error('[Projects] خطأ أثناء تحميل القوالب:', err);
    }
    projectNameInput.value = '';
    projectModal.style.display = 'flex';
}

function closeProjectModal() {
    console.log('[Projects] إغلاق نافذة إنشاء مشروع');
    projectModal.style.display = 'none';
}

/**
 * إرسال طلب إنشاء مشروع جديد، مع قالب اختياري
 */
async function submitProject() {
    const name = projectNameInput.value.trim();
    const templateId = templateSelect.value;
    if (!name) { alert('الرجاء إدخال اسم المشروع'); return; }
    console.log(`[Projects] إنشاء مشروع: ${name} (قالب: ${templateId || 'بدون'})`);

    try {
        const res = await fetch(`${API_BASE}/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${window.state.authToken}` },
            body: JSON.stringify({ name, template_id: templateId || null })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'فشل الإنشاء');
        console.log('[Projects] تم إنشاء المشروع بنجاح:', data);
        closeProjectModal();
        await fetchProjects();
        openProject(data.id);
    } catch (err) {
        console.error('[Projects] خطأ أثناء إنشاء المشروع:', err);
        alert('خطأ: ' + err.message);
    }
}

/**
 * جلب قائمة مشاريع المستخدم من الخادم
 */
async function fetchProjects() {
    if (!isLoggedIn()) {
        console.log('[Projects] غير مسجل الدخول، تجاهل جلب المشاريع');
        return;
    }
    console.log('[Projects] جلب قائمة المشاريع...');
    try {
        const res = await fetch(`${API_BASE}/projects`, {
            headers: { 'Authorization': `Bearer ${window.state.authToken}` }
        });
        if (res.ok) {
            window.state.projects = await res.json();
            console.log('[Projects] تم جلب المشاريع:', window.state.projects);
            renderProjectList();
        } else {
            throw new Error('فشل تحميل المشاريع');
        }
    } catch (err) {
        console.error('[Projects] خطأ أثناء جلب المشاريع:', err);
        alert('خطأ: ' + err.message);
    }
}

function renderProjectList() {
    console.log('[Projects] عرض قائمة المشاريع في الشريط الجانبي');
    projectListEl.innerHTML = '';
    window.state.projects.forEach(p => {
        const li = document.createElement('li');
        li.className = 'project-item' + (window.state.openProjects[p.id] ? ' open' : '');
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

/**
 * فتح مشروع (إذا لم يكن مفتوحًا يتم تحميله من الخادم)
 */
async function openProject(projectId) {
    console.log(`[Projects] محاولة فتح مشروع ${projectId}`);
    if (window.state.openProjects[projectId]) {
        console.log('[Projects] المشروع مفتوح بالفعل، التبديل إليه');
        switchProject(projectId);
        return;
    }

    try {
        const res = await fetch(`${API_BASE}/projects/${projectId}`, {
            headers: { 'Authorization': `Bearer ${window.state.authToken}` }
        });
        if (res.ok) {
            const project = await res.json();
            console.log('[Projects] بيانات المشروع من الخادم:', project);
            project.files.forEach(f => console.log(`[Projects] ملف ${f.name} محتواه:`, f.content));

            // إنشاء الملفات مع معرفات فريدة
            const files = project.files.map(f => ({ id: generateId(), name: f.name, path: f.path || '', content: f.content }));

            // لا نعين أي ملف كنشط تلقائيًا، بل نترك التبويبات فارغة
            window.state.openProjects[projectId] = {
                id: project.id,
                name: project.name,
                files,
                openTabIds: [],        // لا توجد ملفات مفتوحة بعد
                activeFileId: null     // لا يوجد ملف نشط
            };

            switchProject(projectId);
            renderProjectList();
        } else {
            throw new Error('فشل تحميل المشروع');
        }
    } catch (err) {
        console.error('[Projects] خطأ أثناء فتح المشروع:', err);
        alert('خطأ: ' + err.message);
    }
}

/**
 * التبديل إلى مشروع آخر (حفظ المشروع الحالي أولاً)
 */
function switchProject(projectId) {
    console.log(`[Projects] التبديل إلى مشروع ${projectId}`);
    if (window.state.currentProjectId && window.state.openProjects[window.state.currentProjectId]) {
        saveCurrentFile();
    }

    window.state.currentProjectId = projectId;
    const project = window.state.openProjects[projectId];
    currentProjectNameEl.textContent = project.name;
    repoUserEl.textContent = window.state.currentUser?.name || window.state.currentUser?.email || 'مستخدم';
    repoProjectEl.textContent = project.name;

    console.log(`[Projects] تفعيل المشروع ${project.name} (${project.files.length} ملفات)`);
    showSidebarTab('files');
    renderFileTree();
    renderTabs();  // ستعرض تبويبات فارغة لأن openTabIds فارغ

    // إظهار لوحة Code (مستعرض الملفات)
    codePanel.style.display = 'flex';
    document.getElementById('codeFileExplorer').style.display = 'flex';
    document.getElementById('editorView').style.display = 'none';
    window.state.currentCodePath = '';
    switchContentTab('code');
    updateBreadcrumb();
}

/**
 * إغلاق تبويب مشروع (وليس حذفه)
 */
function closeProjectTab(projectId) {
    console.log(`[Projects] إغلاق تبويب المشروع ${projectId}`);
    if (!window.state.openProjects[projectId]) return;
    if (window.state.currentProjectId === projectId) {
        saveCurrentFile();
        scheduleAutoSave(); // حفظ قبل الإغلاق
    }

    delete window.state.openProjects[projectId];

    if (window.state.currentProjectId === projectId) {
        const remainingIds = Object.keys(window.state.openProjects);
        if (remainingIds.length > 0) {
            switchProject(parseInt(remainingIds[0]));
        } else {
            window.state.currentProjectId = null;
            showSidebarTab('projects');
            fileSection.style.display = 'none';
            projectSection.style.display = 'flex';
            codePanel.style.display = 'none';
            document.getElementById('codeFileExplorer').style.display = 'none';
            document.getElementById('editorView').style.display = 'none';
            repoUserEl.textContent = 'مستخدم';
            repoProjectEl.textContent = 'مشروع';
            if (window.state.editor) window.state.editor.setValue('');
            renderFileTree();
            renderTabs();
            updateBreadcrumb();
        }
    } else {
        renderFileTree();
    }
    renderProjectList();
}

/**
 * حذف مشروع نهائيًا من الخادم
 */
async function deleteProject(projectId) {
    if (!confirm('هل أنت متأكد من حذف هذا المشروع؟ لا يمكن التراجع.')) return;
    console.log(`[Projects] حذف المشروع ${projectId}`);
    try {
        const res = await fetch(`${API_BASE}/projects/${projectId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${window.state.authToken}` }
        });
        if (res.ok) {
            console.log('[Projects] تم حذف المشروع بنجاح');
            if (window.state.openProjects[projectId]) {
                closeProjectTab(projectId);
            }
            await fetchProjects();
        } else {
            const data = await res.json();
            throw new Error(data.detail || 'فشل الحذف');
        }
    } catch (err) {
        console.error('[Projects] خطأ أثناء حذف المشروع:', err);
        alert('خطأ: ' + err.message);
    }
}

/**
 * حفظ جميع ملفات المشروع الحالي تلقائيًا (بدون إشعارات)
 * @param {boolean} silent - إذا كان true لا يتم عرض رسائل نجاح
 * @param {boolean} keepalive - يُستخدم عند إغلاق الصفحة لضمان وصول الطلب
 */
async function saveCurrentProject(silent = true, keepalive = false) {
    console.log(`[Projects] محاولة حفظ المشروع ${window.state.currentProjectId} (keepalive=${keepalive})`);
    if (!window.state.currentProjectId || !window.state.openProjects[window.state.currentProjectId]) {
        console.warn('[Projects] لا يوجد مشروع مفتوح للحفظ');
        return;
    }
    saveCurrentFile();
    const project = window.state.openProjects[window.state.currentProjectId];
    const payload = {
        files: project.files.map(f => ({ name: f.name, path: f.path, content: f.content }))
    };
    console.log('[Projects] البيانات المرسلة للحفظ:');
    payload.files.forEach(f => console.log(`   ${f.path}/${f.name}: ${f.content.substring(0, 50)}...`));

    try {
        const res = await fetch(`${API_BASE}/projects/${project.id}/files`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${window.state.authToken}`
            },
            body: JSON.stringify(payload),
            keepalive: keepalive // يسمح بالحفظ حتى أثناء إغلاق الصفحة
        });
        const responseData = await res.json().catch(() => ({}));
        if (!res.ok) {
            console.error('[Projects] فشل الحفظ التلقائي:', responseData.detail || res.status);
        } else {
            console.log('[Projects] تم الحفظ التلقائي بنجاح، استجابة الخادم:', responseData);
        }
    } catch (err) {
        console.error('[Projects] خطأ أثناء الحفظ التلقائي:', err);
    }
}

/**
 * جدولة الحفظ التلقائي بعد فترة قصيرة من التوقف (debounce)
 */
function scheduleAutoSave() {
    console.log('[Projects] جدولة الحفظ التلقائي خلال 500ms');
    if (window.state.autoSaveTimer) clearTimeout(window.state.autoSaveTimer);
    window.state.autoSaveTimer = setTimeout(() => {
        saveCurrentProject(true, false);
    }, 500);
}

/**
 * تبديل تبويبات الشريط الجانبي (مشاريع / ملفات)
 */
function showSidebarTab(tab) {
    console.log(`[Projects] عرض تبويب: ${tab}`);
    const projectsTabBtn = document.getElementById('projectsTabBtn');
    const filesTabBtn = document.getElementById('filesTabBtn');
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

/**
 * توليد معرف فريد للملفات
 */
function generateId() {
    return 'file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// تعريض الدوال على window لتكون متاحة للوحدات الأخرى
window.openProjectModal = openProjectModal;
window.closeProjectModal = closeProjectModal;
window.submitProject = submitProject;
window.fetchProjects = fetchProjects;
window.renderProjectList = renderProjectList;
window.openProject = openProject;
window.switchProject = switchProject;
window.closeProjectTab = closeProjectTab;
window.deleteProject = deleteProject;
window.saveCurrentProject = saveCurrentProject;
window.scheduleAutoSave = scheduleAutoSave;
window.showSidebarTab = showSidebarTab;
window.generateId = generateId;
