// state.js - الحالة العامة المشتركة بين جميع الوحدات

// نُخزّن الحالة في window.state لتكون متاحة لجميع الملفات
window.state = {
    // رمز المصادقة (JWT) محفوظ في التخزين المحلي
    authToken: localStorage.getItem('wasl_token') || null,
    // بيانات المستخدم الحالي
    currentUser: null,
    // قائمة المشاريع الخاصة بالمستخدم (من الخادم)
    projects: [],
    // المشاريع المفتوحة حاليًا: projectId -> { id, name, files, openTabIds, activeFileId }
    openProjects: {},
    // معرّف المشروع النشط حاليًا
    currentProjectId: null,
    // المسار الحالي داخل لوحة Code (مثل "src/core")
    currentCodePath: '',
    // وضع نافذة المصادقة: login أو signup
    authMode: 'login',
    // نسخة محرر Monaco
    editor: null,
    // هل تم تحميل Monaco؟
    monacoLoaded: false,
    // مؤقت الحفظ التلقائي (يُستخدم لمنع تكرار الطلبات)
    autoSaveTimer: null
};

// عنوان API الأساسي
window.API_BASE = '/api';

console.log('[State] تم تهيئة الحالة العامة');
