// =========================================================================
// GOOGLE DRIVE API V3 - QUẢN LÝ DỰ ÁN, TỪ ĐIỂN NAME QT, LỊCH SỬ & VIẾT TẮT
// BẢO MẬT TOKEN - TÁI SỬ DỤNG FILE ID - CHỐNG TRÙNG LẶP & ĐÈ NHẦM DỮ LIỆU
// =========================================================================

const CLIENT_ID = '214662773459-nepa84k1u7uhp1j08p250f9v42q0mbk6.apps.googleusercontent.com';
const SCOPES = 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/drive.file';

const FOLDER_PROJECTS = 'CongCuEdit_ChuongTruyen';  
const FOLDER_NAMEQT   = 'CongCuEdit_TuDienNameQT';  
const NAMEQT_PREFIX   = '[TỪ ĐIỂN NAME QT] - ';

const FILE_VIETTAT      = 'VietTat.json';
const CACHE_VIETTAT_ID  = 'viettat_gdrive_file_id';

let accessToken = localStorage.getItem('gdrive_access_token') || null;
let tokenExpiresAt = Number(localStorage.getItem('gdrive_token_expires')) || 0;

// =========================================================================
// 1. CƠ CHẾ ĐĂNG NHẬP VÀ QUẢN LÝ TOKEN
// =========================================================================
function isGDriveConnected() {
    return localStorage.getItem('gdrive_auto_login') === 'true';
}

// Đăng nhập một lần qua máy chủ (api/gdrive-auth.js)
const SERVER_AUTH_KEY = 'gdrive_server_auth';
let refreshingToken = null;

function callGDriveAuth(action) {
    return fetch(`/api/gdrive-auth?action=${action}`, { method: 'POST', headers: { 'X-Requested-With': 'edit-truyen' } });
}

function storeToken(token, expiresIn) {
    accessToken = token;
    tokenExpiresAt = Date.now() + Number(expiresIn) * 1000;
    localStorage.setItem('gdrive_access_token', accessToken);
    localStorage.setItem('gdrive_token_expires', String(tokenExpiresAt));
}

function invalidateToken() {
    accessToken = null;
    tokenExpiresAt = 0;
    localStorage.removeItem('gdrive_access_token');
    localStorage.removeItem('gdrive_token_expires');
}

function hasFreshToken() {
    return !!accessToken && Date.now() < (tokenExpiresAt - 60000);
}

function refreshTokenFromServer() {
    if (!refreshingToken) {
        refreshingToken = (async () => {
            try {
                const res = await callGDriveAuth('token');
                if (res.status === 401) { // quyền đã bị thu hồi hoặc hết hạn
                    promptGDriveRelogin();
                    return null;
                }
                if (!res.ok) return null; // lỗi tạm thời: giữ trạng thái đã kết nối
                const body = await res.json();
                storeToken(body.access_token, body.expires_in);
                hideGDriveRelogin();
                return accessToken;
            } catch (e) {
                return null;
            } finally {
                refreshingToken = null;
            }
        })();
    }
    return refreshingToken;
}

// Thư viện Google tải bất đồng bộ: chờ tối đa 4 giây khi vừa mở trang
async function waitForGoogleLib() {
    for (let i = 0; i < 40; i++) {
        if (typeof google !== 'undefined' && google.accounts) return true;
        await new Promise(r => setTimeout(r, 100));
    }
    return false;
}

// Xin token mới bằng cửa sổ Google. Chỉ chạy MỘT yêu cầu tại một thời điểm.
function refreshTokenSilently() {
    if (!refreshingToken) {
        refreshingToken = (async () => {
            if (!(await waitForGoogleLib())) return null;
            return new Promise((resolve) => {
                const fail = () => { clearTimeout(timeoutId); promptGDriveRelogin(); resolve(null); };
                const timeoutId = setTimeout(fail, 6000);
                try {
                    google.accounts.oauth2.initTokenClient({
                        client_id: CLIENT_ID,
                        scope: SCOPES,
                        callback: (resp) => {
                            if (resp.error) return fail();
                            clearTimeout(timeoutId);
                            storeToken(resp.access_token, resp.expires_in);
                            hideGDriveRelogin();
                            resolve(accessToken);
                        },
                        error_callback: fail // cửa sổ bị trình duyệt chặn hoặc bị đóng
                    }).requestAccessToken({ prompt: '' });
                } catch (e) { fail(); }
            });
        })().finally(() => { refreshingToken = null; });
    }
    return refreshingToken;
}

async function getValidToken() {
    if (!isGDriveConnected()) return null;
    if (hasFreshToken()) return accessToken;

    // Tab khác có thể vừa đăng nhập lại
    accessToken = localStorage.getItem('gdrive_access_token') || null;
    tokenExpiresAt = Number(localStorage.getItem('gdrive_token_expires')) || 0;
    if (hasFreshToken()) { hideGDriveRelogin(); return accessToken; }

    // Đang chờ người dùng đăng nhập lại: trả về ngay, không bắt mỗi thao tác chờ thêm
    if (needsRelogin || !navigator.onLine) return null;

    if (localStorage.getItem(SERVER_AUTH_KEY) === 'true') return refreshTokenFromServer();
    return refreshTokenSilently();
}

// fetch tới Drive: nếu token bị từ chối (401) thì lấy token mới và thử lại 1 lần
async function driveFetch(url, options) {
    options = options || {};
    const res = await fetch(url, options);
    if (res.status !== 401) return res;
    invalidateToken();
    const token = await getValidToken();
    if (!token) return res;
    return fetch(url, { ...options, headers: { ...options.headers, 'Authorization': `Bearer ${token}` } });
}

// =========================================================================
// HỘP ĐĂNG NHẬP LẠI (tự hiện khi phiên Google Drive hết hạn)
// =========================================================================
let needsRelogin = false;
let serverLoginAvailable = false;

function hideGDriveRelogin() {
    needsRelogin = false;
    document.getElementById('modal-gdrive-relogin')?.classList.remove('show');
}

function promptGDriveRelogin() {
    if (!isGDriveConnected()) return;
    needsRelogin = true;

    let box = document.getElementById('modal-gdrive-relogin');
    if (!box) {
        box = document.createElement('div');
        box.id = 'modal-gdrive-relogin';
        box.className = 'modal-overlay';
        box.style.zIndex = '100000';
        box.innerHTML = `
            <div class="modal-content" role="dialog" aria-modal="true" style="width:min(420px, 92vw);">
                <h3>Phiên Google Drive đã hết hạn</h3>
                <p style="margin-bottom:16px;">Đăng nhập lại để tiếp tục lưu lên Drive. Bài đang làm vẫn được giữ trên máy.</p>
                <div class="modal-actions" style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
                    <button type="button" class="btn-file" data-relogin="later">Để sau</button>
                    <button type="button" class="btn-file" data-relogin="redirect" style="display:none;">Đăng nhập bằng cách chuyển trang</button>
                    <button type="button" class="btn-sage-gdrive-login" data-relogin="login">Đăng nhập lại</button>
                </div>
            </div>`;
        document.body.appendChild(box);
        box.querySelector('[data-relogin="later"]').addEventListener('click', () => box.classList.remove('show'));
        box.querySelector('[data-relogin="redirect"]').addEventListener('click', reloginByRedirect);
        box.querySelector('[data-relogin="login"]').addEventListener('click', reloginNow);
    }
    box.classList.add('show');

    // Hỏi trước để lúc bấm nút mở được cửa sổ ngay (không bị trình duyệt chặn)
    fetch('/api/gdrive-auth?action=status')
        .then(r => r.ok ? r.json() : null)
        .then(b => { serverLoginAvailable = !!(b && b.configured); })
        .catch(() => {});
}

function reloginByRedirect() {
    if (typeof flushSave === 'function') flushSave();
    triggerGoogleRedirectLogin();
}

function reloginNow() {
    // Máy chủ đã cấu hình: chuyển trang để từ nay không phải đăng nhập lại mỗi giờ
    if (serverLoginAvailable || typeof google === 'undefined' || !google.accounts) return reloginByRedirect();

    const showFallback = () => {
        const btn = document.querySelector('#modal-gdrive-relogin [data-relogin="redirect"]');
        if (btn) btn.style.display = '';
    };
    google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: (resp) => {
            if (resp.error) return showFallback();
            storeToken(resp.access_token, resp.expires_in);
            onGDriveReconnected();
        },
        error_callback: showFallback
    }).requestAccessToken({ prompt: '' });
}

async function onGDriveReconnected() {
    hideGDriveRelogin();
    driveFolderCache.clear();
    driveContentCache.clear();
    if (typeof showToast === 'function') showToast("Đã đăng nhập lại Google Drive!", "var(--btn-success)");
    updateGDriveModalUI();
    if (typeof syncHistoryFromDrive === 'function') await syncHistoryFromDrive(true);
    if (typeof loadSavedProjects === 'function') loadSavedProjects(); // đẩy luôn các chương còn chờ
}

// Kiểm tra định kỳ và khi quay lại tab, để hộp đăng nhập hiện ngay khi hết hạn
function checkGDriveSession() {
    if (document.visibilityState === 'hidden') return;
    if (isGDriveConnected() && !hasFreshToken() && !needsRelogin) getValidToken();
}
setInterval(checkGDriveSession, 30000);
document.addEventListener('visibilitychange', checkGDriveSession);

function checkUrlForOAuthToken() {
    const result = new URLSearchParams(window.location.search).get('gdrive');
    if (result) {
        history.replaceState(null, '', window.location.pathname);
        if (result === 'ok') {
            invalidateToken();
            localStorage.setItem(SERVER_AUTH_KEY, 'true');
            localStorage.setItem('gdrive_auto_login', 'true');
            refreshTokenFromServer().then(token => {
                if (!token) return;
                if (typeof showToast === 'function') showToast("Đã kết nối Google Drive!", "var(--btn-success)");
                updateGDriveModalUI();
                if (typeof loadSavedProjects === 'function') loadSavedProjects();
                if (typeof syncHistoryFromDrive === 'function') syncHistoryFromDrive();
            });
        } else if (typeof showToast === 'function') {
            showToast("Đăng nhập Google Drive không thành công, hãy thử lại.", "var(--btn-danger)");
        }
        return;
    }
    if (window.location.hash && window.location.hash.includes('access_token')) {
        const hash = window.location.hash.substring(1);
        const params = new URLSearchParams(hash);
        const token = params.get('access_token');
        const expiresIn = params.get('expires_in') || 3599;

        if (token) {
            accessToken = token;
            tokenExpiresAt = Date.now() + (Number(expiresIn) * 1000);
            localStorage.setItem('gdrive_access_token', accessToken);
            localStorage.setItem('gdrive_token_expires', String(tokenExpiresAt));
            localStorage.setItem('gdrive_auto_login', 'true'); 

            history.replaceState(null, null, window.location.pathname + window.location.search);
            if (typeof showToast === 'function') showToast("Đã kết nối Google Drive thành công!", "var(--btn-success)");
            
            if (typeof loadSavedProjects === 'function') loadSavedProjects();
            if (typeof syncHistoryFromDrive === 'function') syncHistoryFromDrive();
        }
    }
}

async function triggerGoogleRedirectLogin() {
    try {
        const res = await fetch('/api/gdrive-auth?action=status');
        if (res.ok && (await res.json()).configured) {
            window.location.href = '/api/gdrive-auth?action=start';
            return;
        }
    } catch (e) { /* không có máy chủ: dùng cách đăng nhập cũ */ }
    localStorage.removeItem(SERVER_AUTH_KEY);
    const redirectUri = window.location.origin;
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
        `client_id=${CLIENT_ID}&` +
        `redirect_uri=${encodeURIComponent(redirectUri)}&` +
        `response_type=token&` +
        `scope=${encodeURIComponent(SCOPES)}&` +
        `include_granted_scopes=true`;

    window.location.href = authUrl;
}

function disconnectGDrive() {
    if (confirm("Bạn có chắc muốn ngắt kết nối tài khoản Google Drive?")) {
        accessToken = null;
        tokenExpiresAt = 0;
        localStorage.removeItem('gdrive_access_token');
        localStorage.removeItem('gdrive_token_expires');
        localStorage.removeItem('gdrive_auto_login'); 
        if (localStorage.getItem(SERVER_AUTH_KEY) === 'true') callGDriveAuth('logout').catch(() => {});
        localStorage.removeItem(SERVER_AUTH_KEY);
        hideGDriveRelogin();
        driveFolderCache.clear();
        driveContentCache.clear();
        if (typeof showToast === 'function') showToast("Đã ngắt kết nối Google Drive!", "var(--btn-info)");
        updateGDriveModalUI();
        if (typeof calculateStorageMetrics === 'function') calculateStorageMetrics();
    }
}

function openGDriveModal() {
    const modal = document.getElementById('modal-gdrive-auth');
    if (!modal) return;
    updateGDriveModalUI();
    modal.classList.add('show');
}

function closeGDriveModal() {
    document.getElementById('modal-gdrive-auth')?.classList.remove('show');
}

// Thông tin tài khoản và dung lượng Drive đang đăng nhập (nhớ tạm 60 giây)
let driveAccountCache = null;

async function fetchDriveAccount() {
    const token = await getValidToken();
    if (!token) return null;
    if (driveAccountCache && driveAccountCache.token === token && Date.now() - driveAccountCache.at < 60000) {
        return driveAccountCache.info;
    }
    try {
        const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress),storageQuota(limit,usage)', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return null;
        const body = await res.json();
        const info = {
            email: body.user?.emailAddress || '',
            usage: Number(body.storageQuota?.usage) || 0,
            limit: Number(body.storageQuota?.limit) || 0
        };
        driveAccountCache = { token, at: Date.now(), info };
        return info;
    } catch (e) {
        return null;
    }
}

// Điền "email • đã dùng X MB" vào mọi chỗ có thuộc tính data-gdrive-account
async function showDriveAccount() {
    if (!isGDriveConnected()) return;
    const info = await fetchDriveAccount();
    let text = 'Chưa lấy được thông tin tài khoản';
    if (info) {
        const mb = (info.usage / 1048576).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
        const total = info.limit ? ` / ${(info.limit / 1073741824).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} GB` : '';
        text = `${info.email} • Đã dùng ${mb} MB${total}`;
    }
    document.querySelectorAll('[data-gdrive-account]').forEach(el => { el.textContent = text; });

    const fmt = (bytes, unit) => (bytes / unit).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
    const set = (selector, apply) => document.querySelectorAll(selector).forEach(apply);
    set('[data-gd-email]', el => { el.textContent = info ? info.email : 'Chưa lấy được thông tin tài khoản'; });
    if (!info) return;
    set('[data-gd-usage]', el => {
        el.textContent = 'Google Drive • đã dùng ' + fmt(info.usage, 1073741824) + ' GB'
            + (info.limit ? ' / ' + fmt(info.limit, 1073741824) + ' GB' : '');
        el.title = fmt(info.usage, 1048576) + ' MB';
    });
    set('[data-gd-bar]', el => {
        el.style.width = info.limit ? Math.min(100, Math.max(1, info.usage / info.limit * 100)) + '%' : '0';
    });
}
window.showDriveAccount = showDriveAccount;

function updateGDriveModalUI() {
    const statusBox = document.getElementById('gdrive-status-box');
    const loginBtn = document.getElementById('btn-login-gdrive');
    const logoutBtn = document.getElementById('btn-disconnect-gdrive');
    const connected = isGDriveConnected();

    if (connected) {
        if (statusBox) statusBox.innerHTML = `Trạng thái: <strong><span style="color:#059669;">Đã kết nối Google Drive</span></strong><div data-gdrive-account>Đang lấy thông tin tài khoản...</div>`;
        showDriveAccount();
        if (loginBtn) loginBtn.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-leaf></use></svg> Đổi tài khoản khác';
        if (logoutBtn) logoutBtn.style.display = 'inline-block';
    } else {
        if (statusBox) statusBox.innerHTML = `Trạng thái: <strong><span style="color:#d97706;">Chưa kết nối Google Drive</span></strong>`;
        if (loginBtn) loginBtn.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-leaf></use></svg> Đăng nhập Google Drive';
        if (logoutBtn) logoutBtn.style.display = 'none';
    }
}

// =========================================================================
// HÀM TIỆN ÍCH FILE NAME VÀ THƯ MỤC
// =========================================================================
function splitFileNameAndExt(fullName) {
    if (!fullName) return { baseName: 'Chua_dat_ten', ext: '' };
    const lastDot = fullName.lastIndexOf('.');
    if (lastDot > 0 && lastDot < fullName.length - 1) {
        return { baseName: fullName.substring(0, lastDot), ext: fullName.substring(lastDot) };
    }
    return { baseName: fullName, ext: '' };
}

function resolveDriveFileNameConflict(desiredFullName, existingNamesList) {
    const existingSet = new Set(existingNamesList.map(n => n.toLowerCase().trim()));
    if (!existingSet.has(desiredFullName.toLowerCase().trim())) return desiredFullName;

    const { baseName, ext } = splitFileNameAndExt(desiredFullName);
    const cleanedBase = baseName.replace(/\s*\(\d+\)$/, '');

    let stt = 1;
    let candidate = `${cleanedBase} (${stt})${ext}`;
    while (existingSet.has(candidate.toLowerCase().trim())) {
        stt++;
        candidate = `${cleanedBase} (${stt})${ext}`;
    }
    return candidate;
}

// ID thư mục không đổi trong phiên: chỉ tra một lần
const driveFolderCache = new Map();
function getOrCreateFolder(folderName) {
    if (!driveFolderCache.has(folderName)) {
        const p = findOrCreateFolder(folderName).then(id => {
            if (!id) driveFolderCache.delete(folderName);
            return id;
        });
        driveFolderCache.set(folderName, p);
    }
    return driveFolderCache.get(folderName);
}

// Nội dung file JSON đã tải: chỉ tải lại khi file trên Drive thật sự thay đổi (so md5)
const driveContentCache = new Map();
async function driveReadJson(fileId, token) {
    const headers = { 'Authorization': `Bearer ${token}` };
    const info = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=md5Checksum`, { headers });
    if (!info.ok) return { ok: false, status: info.status };
    const md5 = (await info.json()).md5Checksum;
    const hit = driveContentCache.get(fileId);
    if (md5 && hit && hit.md5 === md5) return { ok: true, json: JSON.parse(hit.text) };

    const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, { headers });
    if (!res.ok) return { ok: false, status: res.status };
    const text = await res.text();
    const json = JSON.parse(text);
    if (md5) driveContentCache.set(fileId, { md5, text });
    return { ok: true, json };
}

async function findOrCreateFolder(folderName) {
    const token = await getValidToken();
    if (!token) return null;

    try {
        const query = encodeURIComponent(`mimeType='application/vnd.google-apps.folder' and name='${folderName}' and trashed=false`);
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (!res.ok) return null; // không tra được thì KHÔNG tạo mới, tránh trùng thư mục
        const data = await res.json();
        if (data.files && data.files.length > 0) return data.files[0].id;

        const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: folderName, mimeType: 'application/vnd.google-apps.folder' })
        });

        if (createRes.ok) {
            const folderData = await createRes.json();
            return folderData.id;
        }
    } catch (e) {
        console.error("Lỗi lấy/tạo thư mục Drive:", e);
    }
    return null;
}

async function gdriveFetchAllFileNames(folderId) {
    const token = await getValidToken();
    if (!token) return [];
    try {
        let q = `trashed=false`;
        if (folderId) q += ` and '${folderId}' in parents`;
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1000`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            const data = await res.json();
            return (data.files || []).map(f => f.name);
        }
    } catch (e) {}
    return [];
}

// =========================================================================
// Ổ CHƯƠNG TRUYỆN (ĐÃ LOẠI TRỪ TỆP VIẾT TẮT VÀ LỊCH SỬ)
// =========================================================================
async function gdriveListProjects() {
    const token = await getValidToken();
    if (!token) return null;
    const folderId = await getOrCreateFolder(FOLDER_PROJECTS);

    try {
        let q = `trashed=false and mimeType='application/json'`;
        if (folderId) q += ` and '${folderId}' in parents`;
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,appProperties,modifiedTime)&orderBy=modifiedTime desc&pageSize=1000`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (res.ok) {
            const data = await res.json();
            const files = data.files || [];

            // BỘ LỌC CHUẨN XÁC: Loại trừ tệp Lịch sử VÀ tệp Viết tắt khỏi danh sách chương truyện
            const validProjects = files.filter(f => {
                const fn = (f.name || '').toLowerCase();
                if (f.name.startsWith('[LỊCH SỬ]')) return false;
                if (f.appProperties && f.appProperties.kind === 'story') return false; // file truyện (chứa nhiều chương) không phải 1 chương
                if (fn === 'viettat.json' || fn === 'viettat' || fn === 'edit-truyen-shortcuts.json') return false;
                return true;
            });

            return validProjects.map(f => {
                const props = f.appProperties || {};
                return {
                    id: f.id,
                    name: (props.name || f.name.replace('.json', '')),
                    chapterTitle: props.chapterTitle || '',
                    storyTitle: props.storyTitle || '',
                    rowCount: Number(props.rowCount) || 0,
                    size: Number(props.size) || 0,
                    updatedAt: Number(props.updatedAt) || new Date(f.modifiedTime).getTime()
                };
            });
        }
    } catch (e) {}
    return null;
}

async function gdriveSaveProject(projObj) {
    const token = await getValidToken();
    if (!token) return { success: false };
    const folderId = await getOrCreateFolder(FOLDER_PROJECTS);
    let existingFileNames = await gdriveFetchAllFileNames(folderId);

    const finalFileName = resolveDriveFileNameConflict(`${projObj.name}.json`, existingFileNames);
    const finalProjectName = finalFileName.replace(/\.json$/i, '');
    projObj.name = finalProjectName;

    const metadata = {
        name: finalFileName,
        mimeType: 'application/json',
        appProperties: {
            name: finalProjectName,
            chapterTitle: projObj.chapterTitle || '',
            storyTitle: projObj.storyTitle || '',
            rowCount: String(projObj.rowCount || 0),
            size: String(projObj.size || 0),
            updatedAt: String(projObj.updatedAt || Date.now())
        }
    };
    if (folderId) metadata.parents = [folderId];

    const boundary = '-------GDriveBoundary' + Date.now();
    const multipartRequestBody =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify(metadata) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
        JSON.stringify(projObj) +
        `\r\n--${boundary}--`;

    const res = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: multipartRequestBody
    });

    if (res.ok) {
        const savedData = await res.json();
        return { success: true, savedName: finalProjectName, fileId: savedData.id };
    }
    return { success: false };
}

async function gdriveUpdateProject(fileId, projObj) {
    const token = await getValidToken();
    if (!token) return { success: false };

    const originalFileName = `${projObj.name}.json`;
    const metadata = {
        name: originalFileName,
        mimeType: 'application/json',
        appProperties: {
            name: projObj.name,
            chapterTitle: projObj.chapterTitle || '',
            storyTitle: projObj.storyTitle || '',
            rowCount: String(projObj.rowCount || 0),
            size: String(projObj.size || 0),
            updatedAt: String(projObj.updatedAt || Date.now())
        }
    };

    const boundary = '-------GDriveBoundary' + Date.now();
    const multipartRequestBody =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify(metadata) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
        JSON.stringify(projObj) +
        `\r\n--${boundary}--`;

    const res = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`, {
        method: 'PATCH',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: multipartRequestBody
    });

    return { success: res.ok };
}

async function gdriveRenameProject(fileId, newName) {
    const token = await getValidToken();
    if (!token) return { success: false };

    const newFileName = `${newName}.json`;
    const metadata = {
        name: newFileName,
        appProperties: { name: newName }
    };

    try {
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json; charset=UTF-8'
            },
            body: JSON.stringify(metadata)
        });
        return { success: res.ok };
    } catch (e) {
        return { success: false };
    }
}

async function gdriveGetProjectContent(fileId) {
    const token = await getValidToken();
    if (!token) return null;
    try {
        const r = await driveReadJson(fileId, token);
        if (r.ok) return r.json;
    } catch (e) {}
    return null;
}

// Xóa file trên Drive. Trả về true nếu file đã biến mất (kể cả khi file vốn không còn: 404).
// Tự thử lại khi token hết hạn / lỗi mạng / quá tải, và dự phòng bằng cách chuyển vào thùng rác.
async function gdriveDeleteProject(fileId) {
    if (!fileId) return true;
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    let refreshed = false;

    for (let attempt = 0; attempt < 3; attempt++) {
        const token = await getValidToken();
        if (!token) { await wait(800); continue; }
        try {
            const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok || res.status === 404) return true;
            console.warn('[Drive] Xóa file thất bại, mã lỗi:', res.status, fileId);
            if (res.status === 401 && !refreshed) {
                refreshed = true;
                accessToken = null;
                tokenExpiresAt = 0;
                continue;
            }
            if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) {
                await wait(700 * (attempt + 1));
                continue;
            }
            break;
        } catch (e) {
            await wait(700 * (attempt + 1));
        }
    }

    // Dự phòng: chuyển file vào thùng rác (cũng khiến file biến mất khỏi danh sách của app)
    try {
        const token = await getValidToken();
        if (token) {
            const r = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
                method: 'PATCH',
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ trashed: true })
            });
            if (r.ok || r.status === 404) return true;
        }
    } catch (e) {}
    return false;
}

// Xóa TẤT CẢ file Drive của một truyện: file theo driveFileId đã lưu + mọi file cùng storyId
// (phòng trường hợp driveFileId cũ/sai hoặc có file trùng làm truyện "sống lại" sau khi xóa).
async function gdriveDeleteStoryFiles(st) {
    const ids = new Set();
    if (st.driveFileId) ids.add(st.driveFileId);

    const token = await getValidToken();
    if (token && st.id) {
        try {
            const q = `trashed=false and appProperties has { key='kind' and value='story' } and appProperties has { key='storyId' and value='${String(st.id).replace(/'/g, "\\'")}' }`;
            const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=100`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                (data.files || []).forEach(f => ids.add(f.id));
            }
        } catch (e) {}
    }

    let allOk = true;
    for (const id of ids) {
        const ok = await gdriveDeleteProject(id);
        if (!ok) allOk = false;
    }
    return allOk;
}

// =========================================================================
// TRUYỆN = 1 FILE DRIVE "<tên truyện>.json" CHỨA CÁC CHƯƠNG (appProperties.kind = 'story')
// File chương cũ (kiểu 1 chương = 1 file) được giữ nguyên, không bị xóa/ghi đè.
// =========================================================================
let _storyDriveQueue = Promise.resolve();
function gdriveStoryQueued(fn) {
    const run = _storyDriveQueue.then(fn, fn);
    _storyDriveQueue = run.catch(() => {});
    return run;
}

function _storyFileQuery(folderId) {
    let q = `trashed=false and mimeType='application/json' and appProperties has { key='kind' and value='story' }`;
    if (folderId) q += ` and '${folderId}' in parents`;
    return q;
}

async function gdriveListStories() {
    const token = await getValidToken();
    if (!token) return null;
    const folderId = await getOrCreateFolder(FOLDER_PROJECTS);
    try {
        const legacyPromise = gdriveListProjects();
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(_storyFileQuery(folderId))}&fields=files(id,name,appProperties,modifiedTime)&orderBy=modifiedTime desc&pageSize=1000`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return null;
        const data = await res.json();
        const stories = (data.files || []).map(f => {
            const props = f.appProperties || {};
            return {
                id: props.storyId || '',
                driveFileId: f.id,
                name: (f.name || '').replace(/\.json$/i, ''),
                chapterCount: Number(props.chapterCount) || 0,
                updatedAt: Number(props.updatedAt) || new Date(f.modifiedTime).getTime()
            };
        });
        const legacy = (await legacyPromise) || [];
        return { stories, legacy };
    } catch (e) {}
    return null;
}

async function gdriveFindStoryFile(token, folderId, story) {
    try {
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(_storyFileQuery(folderId))}&fields=files(id,name,appProperties)&pageSize=1000`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return null;
        const files = (await res.json()).files || [];
        return files.find(f => (f.appProperties || {}).storyId === story.id)
            || files.find(f => f.name === `${story.name}.json`)
            || null;
    } catch (e) {}
    return null;
}

// Đọc file truyện (hợp nhất theo id chương), ghi lại. upserts = chương thêm/sửa, removeIds = chương xóa.
async function _gdriveUpsertStoryChapters(story, upserts, removeIds, opts) {
    opts = opts || {};
    const token = await getValidToken();
    if (!token) return { success: false };
    const folderId = await getOrCreateFolder(FOLDER_PROJECTS);
    if (!folderId) return { success: false };

    let fileId = story.driveFileId || null;
    if (!fileId) {
        const found = await gdriveFindStoryFile(token, folderId, story);
        if (found) fileId = found.id;
    }

    let remote = null;
    if (fileId) {
        try {
            const r = await driveReadJson(fileId, token);
            if (r.ok) remote = r.json;
            else if (r.status === 404) fileId = null;   // file đã bị xóa trên Drive -> tạo lại
            else return { success: false };              // lỗi tạm thời: KHÔNG ghi để tránh mất dữ liệu
        } catch (e) { return { success: false }; }
    }

    const map = new Map();
    ((remote && Array.isArray(remote.chapters)) ? remote.chapters : []).forEach(c => { if (c && c.id) map.set(c.id, c); });
    (removeIds || []).forEach(id => map.delete(id));
    (upserts || []).forEach(c => {
        if (!c || !c.id) return;
        const prev = map.get(c.id);
        if (opts.keepNewerRemote && prev && (prev.updatedAt || 0) > (c.updatedAt || 0)) return;
        map.set(c.id, c);
    });
    // Lịch sử đã có file riêng trên Drive, không kèm vào từng chương (làm file phình to)
    const chapters = Array.from(map.values(), ({ history, ...c }) => c);

    let finalName = story.name;
    if (!fileId) {
        const existing = await gdriveFetchAllFileNames(folderId);
        finalName = resolveDriveFileNameConflict(`${story.name}.json`, existing).replace(/\.json$/i, '');
    }

    const now = Date.now();
    const body = { app: 'cong-cu-edit', kind: 'story', version: 2, id: story.id, name: finalName, updatedAt: now, chapters };
    const metadata = {
        name: `${finalName}.json`,
        mimeType: 'application/json',
        appProperties: { kind: 'story', storyId: String(story.id), chapterCount: String(chapters.length), updatedAt: String(now) }
    };
    if (!fileId && folderId) metadata.parents = [folderId];

    const boundary = '-------GDriveStoryBoundary' + now;
    const multipart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` + JSON.stringify(metadata) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` + JSON.stringify(body) +
        `\r\n--${boundary}--`;

    try {
        const url = fileId
            ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart&fields=id,md5Checksum`
            : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,md5Checksum`;
        const res = await driveFetch(url, {
            method: fileId ? 'PATCH' : 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
            body: multipart
        });
        if (!res.ok) return { success: false };
        const saved = await res.json();
        if (saved.md5Checksum) driveContentCache.set(saved.id || fileId, { md5: saved.md5Checksum, text: JSON.stringify(body) });
        return { success: true, fileId: saved.id || fileId, savedName: finalName, chapterCount: chapters.length };
    } catch (e) {}
    return { success: false };
}

function gdriveUpsertStoryChapters(story, upserts, removeIds, opts) {
    return gdriveStoryQueued(() => _gdriveUpsertStoryChapters(story, upserts, removeIds, opts));
}

window.gdriveListStories = gdriveListStories;
window.gdriveUpsertStoryChapters = gdriveUpsertStoryChapters;


// =========================================================================
// Ổ TỪ ĐIỂN NAME QT (QUẢN LÝ THƯ MỤC CongCuEdit_TuDienNameQT)
// =========================================================================
async function gdriveSaveNameQTFile(fileObj) {
    const token = await getValidToken();
    if (!token) return { success: false };
    
    const folderId = await getOrCreateFolder(FOLDER_NAMEQT);
    const cleanFileName = fileObj.fileName || 'Name.txt';

    let existingFileId = null;
    try {
        const checkQ = `'${folderId}' in parents and (name='${cleanFileName}' or name='${NAMEQT_PREFIX}${cleanFileName}') and trashed=false`;
        const checkRes = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(checkQ)}&fields=files(id,name)`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (checkRes.ok) {
            const checkData = await checkRes.json();
            if (checkData.files && checkData.files.length > 0) {
                existingFileId = checkData.files[0].id;
            }
        }
    } catch(e) {}

    const content = fileObj.content || '';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });

    const metadata = {
        name: cleanFileName,
        mimeType: 'text/plain',
        appProperties: {
            type: 'nameqt',
            originalName: cleanFileName,
            count: String(fileObj.count || 0),
            updatedAt: String(fileObj.updatedAt || Date.now())
        }
    };

    if (existingFileId) {
        const uploadRes = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=media`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'text/plain;charset=utf-8'
            },
            body: blob
        });
        if (uploadRes.ok) {
            await driveFetch(`https://www.googleapis.com/drive/v3/files/${existingFileId}`, {
                method: 'PATCH',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json; charset=UTF-8'
                },
                body: JSON.stringify(metadata)
            });
            return { success: true, savedName: cleanFileName };
        }
        return { success: false };
    }

    if (folderId) metadata.parents = [folderId];

    const initRes = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Type': 'text/plain',
            'X-Upload-Content-Length': String(blob.size)
        },
        body: JSON.stringify(metadata)
    });

    if (!initRes.ok) return { success: false };
    const uploadUri = initRes.headers.get('Location');
    if (!uploadUri) return { success: false };

    const uploadRes = await driveFetch(uploadUri, {
        method: 'PUT',
        headers: { 'Content-Type': 'text/plain' },
        body: blob
    });

    if (uploadRes.ok) return { success: true, savedName: cleanFileName };
    return { success: false };
}

async function gdriveListNameQTFiles() {
    const token = await getValidToken();
    if (!token) return [];
    const folderId = await getOrCreateFolder(FOLDER_NAMEQT);
    if (!folderId) return [];

    try {
        let q = `'${folderId}' in parents and trashed=false and mimeType != 'application/vnd.google-apps.folder'`;
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,appProperties,size,modifiedTime)&orderBy=name asc&pageSize=1000`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            const data = await res.json();
            return data.files || [];
        }
    } catch (e) {
        console.error("Lỗi liệt kê file Name QT từ Drive:", e);
    }
    return [];
}

async function gdriveDownloadNameQTContent(fileId) {
    const token = await getValidToken();
    if (!token) return null;
    try {
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) return await res.text();
    } catch (e) {
        console.error(`Lỗi tải nội dung file ID [${fileId}]:`, e);
    }
    return null;
}

async function gdriveDeleteNameQTFile(fileName) {
    const token = await getValidToken();
    if (!token) return;
    const folderId = await getOrCreateFolder(FOLDER_NAMEQT);

    try {
        let q = `(name='${NAMEQT_PREFIX}${fileName}' or name='${fileName}') and trashed=false`;
        if (folderId) q += ` and '${folderId}' in parents`;
        const checkRes = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (checkRes.ok) {
            const checkData = await checkRes.json();
            if (checkData.files && checkData.files.length > 0) {
                for (const f of checkData.files) {
                    await driveFetch(`https://www.googleapis.com/drive/v3/files/${f.id}`, {
                        method: 'DELETE',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                }
            }
        }
    } catch(e) {}
}

// =========================================================================
// CLOUD HISTORY - ĐỒNG BỘ LỊCH SỬ DỊCH
// =========================================================================
async function gdriveSaveHistoryCloud(type, historyArray) {
    const token = await getValidToken();
    if (!token) return false;
    const folderId = await getOrCreateFolder(FOLDER_PROJECTS);
    if (!folderId) return false;

    const fileName = type === 'editor' ? '[LỊCH SỬ] - BanDich.json' : '[LỊCH SỬ] - ThongTin.json';
    const content = JSON.stringify(historyArray);

    let existingId = null;
    try {
        const q = encodeURIComponent(`name='${fileName}' and '${folderId}' in parents and trashed=false`);
        const checkRes = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const checkData = await checkRes.json();
        if (checkData.files && checkData.files.length > 0) existingId = checkData.files[0].id;
    } catch(e) {}

    const metadata = {
        name: fileName,
        mimeType: 'application/json',
        appProperties: { type: 'cloud_history', historyType: type }
    };
    
    if (!existingId && folderId) {
        metadata.parents = [folderId];
    }

    const boundary = '-------GDriveHistoryBoundary' + Date.now();
    const multipartRequestBody =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify(metadata) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
        content +
        `\r\n--${boundary}--`;

    const url = existingId
        ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

    const res = await driveFetch(url, {
        method: existingId ? 'PATCH' : 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: multipartRequestBody
    });

    return res.ok;
}

async function gdriveLoadHistoryCloud(type) {
    const token = await getValidToken();
    if (!token) return null;
    const folderId = await getOrCreateFolder(FOLDER_PROJECTS);
    if (!folderId) return null;

    try {
        const fileName = type === 'editor' ? '[LỊCH SỬ] - BanDich.json' : '[LỊCH SỬ] - ThongTin.json';
        const q = encodeURIComponent(`name='${fileName}' and '${folderId}' in parents and trashed=false`);
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        
        if (data.files && data.files.length > 0) {
            const fileId = data.files[0].id;
            const dlRes = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (dlRes.ok) return await dlRes.json();
        }
    } catch (e) {}
    return null;
}

// =========================================================================
// QUẢN LÝ VIẾT TẮT (VietTat.json - TÁI SỬ DỤNG fileId, CHỐNG TẠO FILE TRÙNG)
// =========================================================================

// 1. TÌM FILE VIẾT TẮT DUY NHẤT (QUÉT CẢ VietTat.json VÀ viettat)
async function gdriveFindVietTatFileId() {
    const token = await getValidToken();
    if (!token) return null;

    // A. Kiểm tra cache
    const cachedId = localStorage.getItem(CACHE_VIETTAT_ID);
    if (cachedId) {
        try {
            const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${cachedId}?fields=id,name,trashed`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                if (!data.trashed) return cachedId;
            }
        } catch (e) {}
        localStorage.removeItem(CACHE_VIETTAT_ID);
    }

    // B. Quét tìm trên Drive theo tên file VietTat.json hoặc viettat
    try {
        const q = `(name='${FILE_VIETTAT}' or name='viettat.json' or name='viettat') and trashed=false`;
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=10`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            const data = await res.json();
            if (data.files && data.files.length > 0) {
                const foundId = data.files[0].id;
                localStorage.setItem(CACHE_VIETTAT_ID, foundId);
                return foundId;
            }
        }
    } catch (e) {
        console.error("Lỗi tìm file VietTat.json:", e);
    }

    return null;
}

// 2. LƯU / CẬP NHẬT DANH SÁCH VIẾT TẮT VÀO ĐÚNG 1 FILE DUY NHẤT
async function gdriveSaveShortcuts(shortcutsArray) {
    const token = await getValidToken();
    if (!token) return { success: false, reason: 'not_connected' };

    const folderId = await getOrCreateFolder(FOLDER_PROJECTS);
    const existingFileId = await gdriveFindVietTatFileId();

    const payload = {
        schemaVersion: 1,
        fileName: FILE_VIETTAT,
        updatedAt: new Date().toISOString(),
        shortcuts: shortcutsArray
    };

    const metadata = {
        name: FILE_VIETTAT,
        mimeType: 'application/json',
        appProperties: {
            type: 'shortcuts',
            count: String(shortcutsArray.length || 0),
            updatedAt: String(Date.now())
        }
    };

    const boundary = '-------GDriveVietTatBoundary' + Date.now();
    const multipartRequestBody =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify(metadata) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
        JSON.stringify(payload, null, 2) +
        `\r\n--${boundary}--`;

    // GHI ĐÈ (PATCH) VÀO FILE ĐÃ CÓ (KHÔNG TẠO FILE THỨ 2)
    if (existingFileId) {
        const res = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': `multipart/related; boundary=${boundary}`
            },
            body: multipartRequestBody
        });

        if (res.ok) {
            return { success: true, fileId: existingFileId, isNew: false };
        }
        return { success: false, reason: 'patch_failed' };
    }

    // NẾU CHƯA CÓ FILE THÌ TẠO MỚI (POST)
    if (folderId) metadata.parents = [folderId];

    const res = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: multipartRequestBody
    });

    if (res.ok) {
        const created = await res.json();
        localStorage.setItem(CACHE_VIETTAT_ID, created.id);
        return { success: true, fileId: created.id, isNew: true };
    }

    return { success: false, reason: 'create_failed' };
}

// 3. TẢI NỘI DUNG TỪ VietTat.json VỀ MÁY
async function gdriveLoadShortcuts() {
    const token = await getValidToken();
    if (!token) return { success: false, reason: 'not_connected' };

    const fileId = await gdriveFindVietTatFileId();
    if (!fileId) {
        return { success: true, notFound: true, data: [] };
    }

    try {
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            const json = await res.json();
            const items = Array.isArray(json) ? json : (json.shortcuts || []);
            return { success: true, notFound: false, data: items, fileId };
        }
    } catch (e) {
        console.error("Lỗi đọc file VietTat.json từ Drive:", e);
    }

    return { success: false, reason: 'fetch_failed' };
}

// =========================================================================
// XUẤT HÀM RA WINDOW VÀ LẮNG NGHE SỰ KIỆN GIAO DIỆN
// =========================================================================
window.isGDriveConnected = isGDriveConnected;
window.getValidToken = getValidToken;
window.promptGDriveRelogin = promptGDriveRelogin;
window.triggerGoogleRedirectLogin = triggerGoogleRedirectLogin;
window.disconnectGDrive = disconnectGDrive;
window.openGDriveModal = openGDriveModal;
window.closeGDriveModal = closeGDriveModal;
window.updateGDriveModalUI = updateGDriveModalUI;

window.gdriveListProjects = gdriveListProjects;
window.gdriveSaveProject = gdriveSaveProject;
window.gdriveUpdateProject = gdriveUpdateProject;
window.gdriveRenameProject = gdriveRenameProject;
window.gdriveGetProjectContent = gdriveGetProjectContent;
window.gdriveDeleteProject = gdriveDeleteProject;

window.gdriveSaveNameQTFile = gdriveSaveNameQTFile;
window.gdriveListNameQTFiles = gdriveListNameQTFiles;
window.gdriveDownloadNameQTContent = gdriveDownloadNameQTContent;
window.gdriveDeleteNameQTFile = gdriveDeleteNameQTFile;

window.gdriveSaveHistoryCloud = gdriveSaveHistoryCloud;
window.gdriveLoadHistoryCloud = gdriveLoadHistoryCloud;

window.gdriveFindVietTatFileId = gdriveFindVietTatFileId;
window.gdriveSaveShortcuts = gdriveSaveShortcuts;
window.gdriveLoadShortcuts = gdriveLoadShortcuts;

window.addEventListener('load', () => {
    checkUrlForOAuthToken();
    document.getElementById('btn-login-gdrive')?.addEventListener('click', triggerGoogleRedirectLogin);
    document.getElementById('btn-close-gdrive-modal')?.addEventListener('click', closeGDriveModal);
    document.getElementById('btn-disconnect-gdrive')?.addEventListener('click', disconnectGDrive);
});