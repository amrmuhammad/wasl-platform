// main.js - التهيئة وربط الأحداث الرئيسية

/**
 * تحديث واجهة المستخدم بناءً على حالة تسجيل الدخول
 */
function updateUI() {
    console.log('[Main] تحديث واجهة المستخدم');
    const authButtons = document.getElementById('authButtons');
    if (isLoggedIn()) {
        authButtons.innerHTML = `
            <span style="color:white;">مرحباً، ${window.state.currentUser?.name || window.state.currentUser?.email || ''}</span>
            <button onclick="logout()">تسجيل خروج</button>
        `;
        document.getElementById('projectSection').style.display = 'flex';
        document.getElementById('fileSection').style.display = 'none';
        if (window.state.currentUser) fetchProjects();
    } else {
        authButtons.innerHTML = `
            <button onclick="showAuthModal('login')">تسجيل دخول</button>
            <button onclick="showAuthModal('signup')">إنشاء حساب</button>
        `;
        document.getElementById('projectSection').style.display = 'none';
        document.getElementById('fileSection').style.display = 'none';
    }
}

/**
 * التهيئة العامة عند تحميل الصفحة
 */
async function init() {
    console.log('[Main] بدء التهيئة');
    await loadMonacoEditor();
    updateUI();
    if (isLoggedIn()) {
        try {
            const res = await fetch(`${API_BASE}/auth/me`, {
                headers: { 'Authorization': `Bearer ${window.state.authToken}` }
            });
            if (res.ok) {
                window.state.currentUser = await res.json();
                updateUI();
            } else {
                logout();
            }
        } catch (e) {
            logout();
        }
    }

    // ربط الأحداث
    document.getElementById('newProjectBtn').addEventListener('click', openProjectModal);
    document.getElementById('addFileBtn').addEventListener('click', addFile);
    document.getElementById('addFolderBtn').addEventListener('click', addFolder);
    document.getElementById('addFileBtnRepo').addEventListener('click', addFile);
    document.getElementById('addFolderBtnRepo').addEventListener('click', addFolder);
    document.getElementById('runBtn').addEventListener('click', runSimulation);
    document.getElementById('projectsTabBtn').addEventListener('click', () => showSidebarTab('projects'));
    document.getElementById('filesTabBtn').addEventListener('click', () => showSidebarTab('files'));
    document.getElementById('backToCodeBtn').addEventListener('click', backToCode);
    document.getElementById('repoUser').addEventListener('click', () => showSidebarTab('projects'));

    // أزرار التصدير والاستيراد
    document.getElementById('exportBtn').addEventListener('click', exportProject);
    document.getElementById('importBtn').addEventListener('click', triggerImport);
    document.getElementById('importFileInput').addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            importProject(e.target.files[0]);
        }
    });

    // ربط تبويبات اللوحات
    document.querySelectorAll('.content-tab').forEach(tab => {
        tab.addEventListener('click', () => switchContentTab(tab.dataset.panel));
    });

    // تهيئة مقابض السحب
    initVerticalSplitter();
    initBottomSplitter();
    initResultsWaveSplitter();

    // ✅ تهيئة مقسم Animation (سيتم تنشيطه عند فتح التبويب)
    setTimeout(() => {
        if (typeof initAnimationSplitter === 'function') {
            initAnimationSplitter();
        }
    }, 500);

    // حفظ فوري عند مغادرة الصفحة أو إخفائها
    window.addEventListener('beforeunload', () => {
        console.log('[Main] حدث beforeunload: حفظ قبل مغادرة الصفحة');
        saveCurrentFile();
        saveCurrentProject(true, true);
    });

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            console.log('[Main] الصفحة أصبحت مخفية: حفظ فوري');
            saveCurrentFile();
            saveCurrentProject(true, true);
        }
    });

    showSidebarTab('projects');
    console.log('[Main] اكتملت التهيئة');
}

/**
 * عرض لوحة Code عند النقر على اسم المشروع
 */
function showRepoCode() {
    console.log('[Main] عرض لوحة Code للمشروع الحالي');
    if (window.state.currentProjectId && window.state.openProjects[window.state.currentProjectId]) {
        switchProject(window.state.currentProjectId);
    }
}

// تعريض الدوال
window.updateUI = updateUI;
window.init = init;
window.showRepoCode = showRepoCode;

window.addEventListener('DOMContentLoaded', () => {
    init();
});
