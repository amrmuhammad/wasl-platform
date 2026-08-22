// state.js - الحالة العامة المشتركة بين جميع الوحدات

window.state = {
    authToken: localStorage.getItem('wasl_token') || null,
    currentUser: null,
    projects: [],
    openProjects: {},
    currentProjectId: null,
    currentCodePath: '',
    authMode: 'login',
    editor: null,
    monacoLoaded: false,
    autoSaveTimer: null,
    lastVcdData: null          // بيانات VCD لآخر محاكاة ناجحة
};

window.API_BASE = '/api';

console.log('[State] تم تهيئة الحالة العامة');
