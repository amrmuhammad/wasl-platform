// auth.js - دوال المصادقة
const authButtons = document.getElementById('authButtons');
const authModal = document.getElementById('authModal');
const authModalTitle = document.getElementById('authModalTitle');
const signupFields = document.getElementById('signupFields');
const signupName = document.getElementById('signupName');
const authEmail = document.getElementById('authEmail');
const authPassword = document.getElementById('authPassword');
const toggleAuthLink = document.getElementById('toggleAuthLink');

function isLoggedIn() {
    return window.state.authToken !== null;
}

function showAuthModal(mode) {
    window.state.authMode = mode;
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

function hideAuthModal() {
    authModal.style.display = 'none';
}

function toggleAuthMode() {
    if (window.state.authMode === 'login') showAuthModal('signup');
    else showAuthModal('login');
}

async function submitAuth() {
    const email = authEmail.value.trim();
    const password = authPassword.value;
    const name = signupName.value.trim();

    if (!email || !password) { alert('الرجاء إدخال البريد وكلمة المرور'); return; }

    const url = window.state.authMode === 'login' ? `${API_BASE}/auth/login` : `${API_BASE}/auth/signup`;
    const body = window.state.authMode === 'login' ? { email, password } : { email, password, name };

    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'فشل');
        if (window.state.authMode === 'login') {
            window.state.authToken = data.access_token;
            localStorage.setItem('wasl_token', window.state.authToken);
            window.state.currentUser = data.user;
        }
        hideAuthModal();
        window.updateUI();
    } catch (err) {
        alert('خطأ: ' + err.message);
    }
}

function logout() {
    window.state.authToken = null;
    window.state.currentUser = null;
    localStorage.removeItem('wasl_token');
    window.state.projects = [];
    window.state.openProjects = {};
    window.state.currentProjectId = null;
    window.updateUI();
}

// تعريض الدوال
window.isLoggedIn = isLoggedIn;
window.showAuthModal = showAuthModal;
window.hideAuthModal = hideAuthModal;
window.submitAuth = submitAuth;
window.toggleAuthMode = toggleAuthMode;
window.logout = logout;
