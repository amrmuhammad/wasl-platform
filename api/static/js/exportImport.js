// exportImport.js - تصدير واستيراد المشاريع

/**
 * تصدير المشروع الحالي كملف ZIP
 */
async function exportProject() {
    console.log('[ExportImport] بدء تصدير المشروع');
    if (!window.state.currentProjectId) {
        alert('لا يوجد مشروع مفتوح للتصدير');
        return;
    }

    try {
        const res = await fetch(`${API_BASE}/projects/${window.state.currentProjectId}/export`, {
            headers: { 'Authorization': `Bearer ${window.state.authToken}` }
        });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.detail || 'فشل التصدير');
        }

        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${window.state.openProjects[window.state.currentProjectId].name}.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        console.log('[ExportImport] تم تصدير المشروع بنجاح');
    } catch (err) {
        console.error('[ExportImport] خطأ أثناء التصدير:', err);
        alert('خطأ: ' + err.message);
    }
}

/**
 * فتح نافذة اختيار ملف للاستيراد
 */
function triggerImport() {
    console.log('[ExportImport] فتح نافذة اختيار ملف ZIP');
    document.getElementById('importFileInput').click();
}

/**
 * استيراد مشروع من ملف ZIP
 */
async function importProject(file) {
    console.log('[ExportImport] بدء استيراد الملف:', file.name);
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
        const res = await fetch(`${API_BASE}/projects/import`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${window.state.authToken}` },
            body: formData
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || 'فشل الاستيراد');

        console.log('[ExportImport] تم استيراد المشروع:', data);
        alert('تم استيراد المشروع بنجاح');
        await fetchProjects();
        openProject(data.id);
    } catch (err) {
        console.error('[ExportImport] خطأ أثناء الاستيراد:', err);
        alert('خطأ: ' + err.message);
    }
}

// تعريض الدوال
window.exportProject = exportProject;
window.triggerImport = triggerImport;
window.importProject = importProject;
