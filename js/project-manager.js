// =========================================================================
// QUẢN LÝ DỰ ÁN DỮ LIỆU - BẢO VỆ NỘI DUNG TUYỆT ĐỐI (LOCAL + CLOUD)
// ĐÃ SỬA TRIỆT ĐỂ: CHỐNG GHI ĐÈ BẢNG TRẮNG & TỰ ĐỘNG CỨU HỘ TỪ GOOGLE DRIVE
// =========================================================================

let localSavedProjectsCache = []; 
let isProjectBatchMode = false;
let selectedProjectIds = new Set();
let currentActiveMenuProjId = null;

// --- Cấu trúc Truyện (file cha) -> Chương / Thông tin truyện (dự án con) ---
const PROJECT_TYPE_INFO = 'info';
const PROJECT_TYPE_CHAPTER = 'chapter';
const MAX_INFO_PER_STORY = 3;
const UNNAMED_STORY_NAME = 'Truyện chưa đặt tên';
const DEFAULT_INFO_NAME = 'Thông tin truyện';
let localStoriesCache = [];
let currentViewStoryId = null;
let isSyncingStories = false;

function escapeHTML(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function formatDate(val) {
    if (!val) return 'Mới tạo';
    let parsed = (typeof val === 'string' && /^\d+$/.test(val)) ? Number(val) : val;
    let d = new Date(parsed);
    return isNaN(d.getTime()) ? 'Mới tạo' : d.toLocaleString('vi-VN');
}

function toProjectSummary(proj) {
    return {
        id: proj.id,
        name: proj.name || proj.title || 'Dự án không tên',
        chapterTitle: proj.chapterTitle || '',
        storyTitle: proj.storyTitle || '',
        storyId: proj.storyId || '',
        type: proj.type === 'info' ? 'info' : 'chapter',
        createdAt: proj.createdAt || 0,
        rowCount: proj.rowCount || (Array.isArray(proj.data) ? proj.data.length : 0),
        size: proj.size || (JSON.stringify(proj.data || '').length * 2),
        updatedAt: proj.updatedAt || Date.now()
    };
}

// 1. LƯU VÀ ĐỌC NỘI DUNG DỰ ÁN CỤC BỘ (CHỐNG TRÀN BỘ NHỚ LOCALSTORAGE)
function saveLocalProjectContent(id, fullProjObj) {
    if (!id || !fullProjObj) return;
    const { history, ...slim } = fullProjObj; // lịch sử được lưu riêng, không kèm vào chương
    fullProjObj = slim;
    try {
        window.chapterStore.save(id, JSON.stringify(fullProjObj));
    } catch (e) {
        console.error("[ProjectManager] LocalStorage đầy, không thể lưu nội dung dự án:", e);
    }
}

function getLocalProjectContent(id) {
    if (!id) return null;
    try {
        const raw = window.chapterStore.get(id);
        if (raw) return JSON.parse(raw);
    } catch (e) {
        console.error("[ProjectManager] Lỗi đọc content dự án:", e);
    }
    return null;
}

function removeLocalProjectContent(id) {
    if (!id) return;
    try {
        window.chapterStore.remove(id);
    } catch (e) {}
}

// 2. HÀM ĐỒNG BỘ NGẦM (ĐÃ KHÓA CHẶN NGUY CƠ GHI ĐÈ BẢNG TRẮNG)
function updateProjectContentSilently(id, title, currentData, currentMeta) {
    if (!id || !Array.isArray(currentData)) return;

    // PHÒNG THỦ 1: Tuyệt đối không ghi đè nếu bảng đang là bảng rỗng (0 từ)
    const hasRealContent = currentData.some(r => (r.raw || r.translation || r.qt || '').trim() !== '');
    if (!hasRealContent) return;

    const summary = localSavedProjectsCache.find(p => p.id === id);
    if (!summary) return;

    // PHÒNG THỦ 2: Nếu người dùng đã gõ tiêu đề chương mới khác tên dự án cũ -> ngắt kết nối ID ngay
    if (title && summary.name && title.trim().toLowerCase() !== summary.name.trim().toLowerCase()) {
        if (typeof currentProjectId !== 'undefined' && currentProjectId === id) {
            currentProjectId = null;
            localStorage.removeItem('currentProjectId');
        }
        return; 
    }

    let full = getLocalProjectContent(id);
    if (!full) {
        full = {
            id: id,
            name: summary.name,
            chapterTitle: title || summary.name,
            storyTitle: (currentMeta && currentMeta.title) ? currentMeta.title : '',
            createdAt: Date.now()
        };
    }

    full.chapterTitle = title || full.chapterTitle;
    full.data = currentData;
    full.metadata = currentMeta || full.metadata;
    full.rowCount = currentData.length;
    full.updatedAt = Date.now();
    full.size = JSON.stringify(currentData).length * 2;

    saveLocalProjectContent(id, full);

    const idx = localSavedProjectsCache.findIndex(p => p.id === id);
    if (idx !== -1) {
        localSavedProjectsCache[idx].chapterTitle = full.chapterTitle;
        localSavedProjectsCache[idx].rowCount = full.rowCount;
        localSavedProjectsCache[idx].size = full.size;
        localSavedProjectsCache[idx].updatedAt = full.updatedAt;
        try {
            localStorage.setItem('mySavedProjects', JSON.stringify(localSavedProjectsCache));
        } catch (e) {}
    }
}
window.updateProjectContentSilently = updateProjectContentSilently;

function getNextInputProjectName(desiredName, existingList) {
    const existingSet = new Set(existingList.map(n => n.toLowerCase().trim()));
    const cleanedBase = desiredName.replace(/\s*\(\d+\)$/, '').trim();
    let stt = 1;
    let candidate = `${cleanedBase} (${stt})`;
    while (existingSet.has(candidate.toLowerCase().trim())) {
        stt++;
        candidate = `${cleanedBase} (${stt})`;
    }
    return { candidate, stt, cleanedBase };
}

// =========================================================================
// TIỆN ÍCH TRUYỆN / CHƯƠNG
// =========================================================================
function isDriveOn() {
    return typeof isGDriveConnected === 'function' && isGDriveConnected();
}

function normKey(s) {
    return String(s || '').trim().toLowerCase();
}

function newLocalId(prefix) {
    return prefix + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
}

function persistStories() {
    try { localStorage.setItem('myStories', JSON.stringify(localStoriesCache)); } catch (e) {}
}

function persistProjectSummaries() {
    try { localStorage.setItem('mySavedProjects', JSON.stringify(localSavedProjectsCache)); } catch (e) {}
}

function findStoryById(id) {
    return id ? (localStoriesCache.find(s => s.id === id) || null) : null;
}

function findStoryByName(name) {
    const k = normKey(name);
    return k ? (localStoriesCache.find(s => normKey(s.name) === k) || null) : null;
}

function getOrCreateStoryByName(name, ts) {
    let st = findStoryByName(name);
    if (!st) {
        st = { id: newLocalId('story'), name: name, driveFileId: '', updatedAt: ts || Date.now() };
        localStoriesCache.push(st);
    }
    return st;
}

function getStoryItems(storyId) {
    return localSavedProjectsCache.filter(p => p.storyId === storyId);
}

function countInfoProjects(storyId) {
    return getStoryItems(storyId).filter(p => p.type === PROJECT_TYPE_INFO).length;
}

function getProjectSortFn() {
    const sortVal = document.getElementById('project-sort-select')?.value || 'updated-desc';
    return (a, b) => {
        if (sortVal === 'updated-asc') return (a.updatedAt || 0) - (b.updatedAt || 0);
        if (sortVal === 'name-asc') return (a.name || '').localeCompare(b.name || '');
        if (sortVal === 'size-desc') return (b.size || 0) - (a.size || 0);
        return (b.updatedAt || 0) - (a.updatedAt || 0);
    };
}

// Thông tin truyện LUÔN đứng đầu (theo thứ tự tạo), chương thông thường nằm phía dưới
function orderStoryItems(items, sortFn) {
    const infos = items.filter(p => p.type === PROJECT_TYPE_INFO).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const chapters = items.filter(p => p.type !== PROJECT_TYPE_INFO).sort(sortFn);
    return infos.concat(chapters);
}

function resolveNameInStory(storyId, desired, excludeId) {
    const names = getStoryItems(storyId).filter(p => p.id !== excludeId).map(p => p.name);
    if (!names.some(n => normKey(n) === normKey(desired))) return { name: desired, changed: false };
    return { name: getNextInputProjectName(desired, names).candidate, changed: true };
}

function getStoryMetadataSource(st) {
    const items = getStoryItems(st.id).filter(p => p.type !== PROJECT_TYPE_INFO).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    for (const p of items) {
        const full = getLocalProjectContent(p.id);
        if (full && full.metadata) {
            let m = full.metadata;
            if (typeof m === 'string') { try { m = JSON.parse(m); } catch (e) { m = null; } }
            if (m && typeof m === 'object') return m;
        }
    }
    if (typeof metadata !== 'undefined' && metadata && normKey(metadata.title) === normKey(st.name)) return metadata;
    return { title: st.name === UNNAMED_STORY_NAME ? '' : st.name };
}

function getFirstInfoMetadata(st) {
    const infos = getStoryItems(st.id).filter(p => p.type === PROJECT_TYPE_INFO).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    for (const p of infos) {
        const full = getLocalProjectContent(p.id);
        if (full && full.metadata) return full.metadata;
    }
    return getStoryMetadataSource(st);
}

function buildInfoProject(st, name, metaObj) {
    let meta = JSON.parse(JSON.stringify(metaObj || {}));
    if (typeof normalizeMetadata === 'function') {
        try { meta = normalizeMetadata(meta); } catch (e) {}
    }
    const now = Date.now();
    return {
        id: newLocalId('info'),
        name: name,
        type: PROJECT_TYPE_INFO,
        storyId: st.id,
        chapterTitle: '',
        storyTitle: st.name,
        rowCount: 0,
        size: JSON.stringify(meta).length * 2,
        data: [],
        metadata: meta,
        history: { translation: [], metadata: [] },
        createdAt: now,
        updatedAt: now
    };
}

function registerProjectLocally(projObj) {
    saveLocalProjectContent(projObj.id, projObj);
    const summary = toProjectSummary(projObj);
    const idx = localSavedProjectsCache.findIndex(p => p.id === projObj.id);
    if (idx !== -1) localSavedProjectsCache[idx] = summary;
    else localSavedProjectsCache.unshift(summary);
    persistProjectSummaries();
    return summary;
}

function storyNeedsRemoteMerge(st) {
    return !!(st.driveFileId && !st.syncedOnce && !st.remoteMerged);
}

// Mỗi truyện luôn có ít nhất 1 mục Thông tin truyện
function ensureStoryInfoProject(st) {
    if (!st || countInfoProjects(st.id) > 0) return null;
    if (storyNeedsRemoteMerge(st)) return null;
    const proj = buildInfoProject(st, DEFAULT_INFO_NAME, getStoryMetadataSource(st));
    registerProjectLocally(proj);
    return proj;
}

function createStoryLocal(name) {
    const st = getOrCreateStoryByName(name, Date.now());
    ensureStoryInfoProject(st);
    persistStories();
    return st;
}

// Gán dự án cũ (phẳng) vào truyện theo tên truyện; KHÔNG sửa nội dung, KHÔNG xóa dữ liệu cũ
function migrateProjectsToStories() {
    try {
        const rawList = localStorage.getItem('mySavedProjects');
        if (rawList && !localStorage.getItem('mySavedProjects_backup_v1')) {
            localStorage.setItem('mySavedProjects_backup_v1', rawList);
        }
    } catch (e) {}
    try {
        const s = JSON.parse(localStorage.getItem('myStories'));
        localStoriesCache = Array.isArray(s) ? s.filter(x => x && x.id && x.name) : [];
    } catch (e) { localStoriesCache = []; }

    let changed = false;
    localSavedProjectsCache.forEach(p => {
        if (p.storyId && findStoryById(p.storyId)) return;
        const st = getOrCreateStoryByName((p.storyTitle || '').trim() || UNNAMED_STORY_NAME, p.updatedAt);
        p.storyId = st.id;
        p.type = p.type === PROJECT_TYPE_INFO ? PROJECT_TYPE_INFO : PROJECT_TYPE_CHAPTER;
        changed = true;
    });
    localStoriesCache.forEach(st => { if (ensureStoryInfoProject(st)) changed = true; });
    if (changed) { persistStories(); persistProjectSummaries(); }
}

// =========================================================================
// ĐỒNG BỘ GOOGLE DRIVE (TRUYỆN = 1 FILE)
// =========================================================================
async function fetchRemoteProjectContent(id) {
    if (!isDriveOn() || typeof gdriveGetProjectContent !== 'function') return null;
    const sum = localSavedProjectsCache.find(p => p.id === id);
    const st = sum ? findStoryById(sum.storyId) : null;
    try {
        if (st && st.driveFileId) {
            const f = await gdriveGetProjectContent(st.driveFileId);
            const c = (f && Array.isArray(f.chapters)) ? f.chapters.find(x => x && x.id === id) : null;
            if (c) return c;
        }
        return await gdriveGetProjectContent(id); // file chương kiểu cũ
    } catch (e) {}
    return null;
}

// Chương đã lưu vào máy nhưng chưa lên được Drive: đẩy lại sau khi kết nối lại
const PENDING_KEY = 'gdrivePendingChapters';
function getPendingChapters() {
    try { return JSON.parse(localStorage.getItem(PENDING_KEY)) || []; } catch (e) { return []; }
}
function setPendingChapter(id, pending) {
    const list = getPendingChapters().filter(x => x !== id);
    if (pending) list.push(id);
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(list)); } catch (e) {}
}
async function flushPendingChapters() {
    for (const id of getPendingChapters()) {
        const sum = localSavedProjectsCache.find(p => p.id === id);
        const st = sum ? findStoryById(sum.storyId) : null;
        const full = sum ? getLocalProjectContent(id) : null;
        if (!st || !full) { setPendingChapter(id, false); continue; }
        // keepNewerRemote: không đè bản mới hơn được sửa từ thiết bị khác
        const r = await gdriveUpsertStoryChapters(st, [full], [], { keepNewerRemote: true });
        if (!r || !r.success) return;
        st.driveFileId = r.fileId;
        persistStories();
        setPendingChapter(id, false);
    }
}

async function pushChapterToDrive(projObj) {
    if (!isDriveOn() || typeof gdriveUpsertStoryChapters !== 'function') return { success: false };
    const st = findStoryById(projObj.storyId);
    if (!st) return { success: false };
    const r = await gdriveUpsertStoryChapters(st, [projObj], []);
    if (r && r.success) {
        st.driveFileId = r.fileId;
        if (r.savedName) st.name = r.savedName;
        st.updatedAt = Date.now();
        persistStories();
        setPendingChapter(projObj.id, false);
    }
    return r || { success: false };
}

async function pushStoryToDrive(st) {
    if (!isDriveOn() || typeof gdriveUpsertStoryChapters !== 'function') return false;
    const objs = [];
    for (const p of getStoryItems(st.id)) {
        let full = getLocalProjectContent(p.id);
        if (!full) {
            full = await fetchRemoteProjectContent(p.id);
            if (full) saveLocalProjectContent(p.id, full);
        }
        if (!full) continue;
        objs.push({ ...full, id: p.id, name: full.name || p.name, storyId: st.id, type: p.type, createdAt: full.createdAt || p.createdAt || 0 });
    }
    const r = await gdriveUpsertStoryChapters(st, objs, [], { keepNewerRemote: true });
    if (r && r.success) {
        st.driveFileId = r.fileId;
        if (r.savedName) st.name = r.savedName;
        st.syncedOnce = true;
        persistStories();
        return true;
    }
    return false;
}

// Kéo chương từ file truyện trên Drive về máy (hợp nhất theo id, bản mới hơn thắng)
async function mergeRemoteStoryChapters(st) {
    if (!isDriveOn() || !st.driveFileId || typeof gdriveGetProjectContent !== 'function') return false;
    const f = await gdriveGetProjectContent(st.driveFileId);
    if (!f || !Array.isArray(f.chapters)) return false;

    f.chapters.forEach(c => {
        if (!c || !c.id) return;
        const type = c.type === PROJECT_TYPE_INFO ? PROJECT_TYPE_INFO : PROJECT_TYPE_CHAPTER;
        const full = { ...c, storyId: st.id, type };
        const idx = localSavedProjectsCache.findIndex(p => p.id === c.id);
        if (idx === -1) {
            localSavedProjectsCache.push(toProjectSummary(full));
            saveLocalProjectContent(c.id, full);
        } else {
            const loc = localSavedProjectsCache[idx];
            if ((c.updatedAt || 0) > (loc.updatedAt || 0)) {
                localSavedProjectsCache[idx] = toProjectSummary(full);
                saveLocalProjectContent(c.id, full);
            } else {
                loc.storyId = st.id;
                loc.type = type;
            }
        }
    });
    st.remoteMerged = true;
    const created = ensureStoryInfoProject(st);
    persistStories();
    persistProjectSummaries();
    if (created) pushChapterToDrive(created);
    return true;
}

async function syncStoriesFromDrive() {
    if (isSyncingStories || !isDriveOn() || typeof gdriveListStories !== 'function') return;
    isSyncingStories = true;
    try {
        const res = await gdriveListStories();
        if (!res) return;

        // Các truyện đã xóa ở máy nhưng còn sót trên Drive: không nhập lại, thử xóa lại
        const tombs = getStoryTombstones();
        if (tombs.length) {
            const stillPending = [];
            for (const t of tombs) {
                const matches = res.stories.filter(rs => (t.driveFileId && rs.driveFileId === t.driveFileId) || (t.id && rs.id === t.id));
                if (!matches.length) continue; // đã biến mất trên Drive -> bỏ khỏi danh sách chờ
                let allOk = true;
                for (const m of matches) {
                    let ok = false;
                    try { ok = await gdriveDeleteProject(m.driveFileId); } catch (e) {}
                    if (!ok) allOk = false;
                }
                if (!allOk) stillPending.push(t);
            }
            setStoryTombstones(stillPending);
            res.stories = res.stories.filter(rs => !tombs.some(t => (t.driveFileId && rs.driveFileId === t.driveFileId) || (t.id && rs.id === t.id)));
        }

        res.stories.forEach(rs => {
            let st = localStoriesCache.find(s => s.driveFileId === rs.driveFileId)
                || (rs.id && findStoryById(rs.id))
                || findStoryByName(rs.name);
            if (!st) {
                localStoriesCache.push({ id: rs.id || newLocalId('story'), name: rs.name, driveFileId: rs.driveFileId, updatedAt: rs.updatedAt, remoteChapterCount: rs.chapterCount });
            } else {
                if (!st.driveFileId) st.driveFileId = rs.driveFileId;
                st.remoteChapterCount = rs.chapterCount;
            }
        });

        res.legacy.forEach(dp => {
            const idx = localSavedProjectsCache.findIndex(p => p.id === dp.id);
            if (idx === -1) {
                const st = getOrCreateStoryByName((dp.storyTitle || '').trim() || UNNAMED_STORY_NAME, dp.updatedAt);
                const s = toProjectSummary(dp);
                s.storyId = st.id;
                s.type = PROJECT_TYPE_CHAPTER;
                localSavedProjectsCache.push(s);
            } else if ((dp.updatedAt || 0) > (localSavedProjectsCache[idx].updatedAt || 0)) {
                const old = localSavedProjectsCache[idx];
                const s = toProjectSummary(dp);
                s.storyId = old.storyId;
                s.type = old.type;
                s.createdAt = old.createdAt;
                localSavedProjectsCache[idx] = s;
            }
        });

        localStoriesCache.forEach(st => ensureStoryInfoProject(st));
        persistStories();
        persistProjectSummaries();
        renderMyProjectsListUI();
        calculateStorageMetrics();

        // Đẩy lần đầu các truyện chưa có file truyện trên Drive (file chương cũ vẫn được giữ nguyên)
        for (const st of localStoriesCache) {
            if (st.syncedOnce || !getStoryItems(st.id).length) continue;
            if (st.driveFileId && !st.remoteMerged) await mergeRemoteStoryChapters(st);
            await pushStoryToDrive(st);
        }
        await flushPendingChapters();
        renderMyProjectsListUI();
    } catch (e) {
        console.warn("[ProjectManager] Đồng bộ truyện từ Drive:", e);
    } finally {
        isSyncingStories = false;
    }
}

// XÓA CẢ TRUYỆN (file cha + toàn bộ chương)
// Danh sách truyện đã xóa ở máy nhưng chưa xóa được trên Drive -> không cho "sống lại" khi đồng bộ, và thử xóa lại
const DELETED_STORY_TOMBSTONES_KEY = 'deletedStoryTombstones';
function getStoryTombstones() {
    try { return JSON.parse(localStorage.getItem(DELETED_STORY_TOMBSTONES_KEY)) || []; } catch (e) { return []; }
}
function setStoryTombstones(list) {
    try { localStorage.setItem(DELETED_STORY_TOMBSTONES_KEY, JSON.stringify(list)); } catch (e) {}
}
function addStoryTombstone(st) {
    const list = getStoryTombstones();
    if (!list.some(t => t.id === st.id || (st.driveFileId && t.driveFileId === st.driveFileId))) {
        list.push({ id: st.id, driveFileId: st.driveFileId || '', name: st.name });
        setStoryTombstones(list);
    }
}

async function deleteStoryEverywhere(st) {
    const items = getStoryItems(st.id);
    if (isDriveOn() && typeof gdriveDeleteProject === 'function') {
        let ok = false;
        try {
            ok = (typeof gdriveDeleteStoryFiles === 'function')
                ? await gdriveDeleteStoryFiles(st)
                : (st.driveFileId ? await gdriveDeleteProject(st.driveFileId) : true);
        } catch (e) {}
        if (!ok) {
            if (!confirm(`Không xóa được file "${st.name}" trên Google Drive. Vẫn xóa truyện này khỏi máy?`)) return false;
            addStoryTombstone(st);
        }
        for (const p of items) {
            try { await gdriveDeleteProject(p.id); } catch (e) {}
        }
    }
    items.forEach(p => removeLocalProjectContent(p.id));
    localSavedProjectsCache = localSavedProjectsCache.filter(p => p.storyId !== st.id);
    localStoriesCache = localStoriesCache.filter(s => s.id !== st.id);
    persistProjectSummaries();
    persistStories();
    if (typeof currentProjectId !== 'undefined' && currentProjectId && items.some(p => p.id === currentProjectId)) {
        currentProjectId = null;
        localStorage.removeItem('currentProjectId');
    }
    return true;
}

// =========================================================================
// 7. GIAO DIỆN: DANH SÁCH TRUYỆN  <->  DANH SÁCH CHƯƠNG CỦA MỘT TRUYỆN
// =========================================================================
function renderStoryViewBar() {
    const box = document.querySelector('.projects-scroll-box');
    if (!box || !box.parentNode) return;
    let bar = document.getElementById('story-view-bar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'story-view-bar';
        bar.style.cssText = 'display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:6px 0;';
        box.parentNode.insertBefore(bar, box);
    }

    const st = currentViewStoryId ? findStoryById(currentViewStoryId) : null;
    if (st) {
        const infoCount = countInfoProjects(st.id);
        bar.innerHTML = `
            <button type="button" class="btn-tool btn-sm" id="btn-story-back">← Danh sách truyện</button>
            <strong style="flex:1; min-width:120px;"><svg class=ic aria-hidden=true><use href=#i-library></use></svg> ${escapeHTML(st.name)}</strong>
            <button type="button" class="btn-tool btn-sm" id="btn-story-add-info" ${infoCount >= MAX_INFO_PER_STORY ? 'disabled' : ''} title="Tối đa ${MAX_INFO_PER_STORY} mục Thông tin truyện mỗi truyện"><svg class=ic aria-hidden=true><use href=#i-plus></use></svg> Thông tin truyện (${infoCount}/${MAX_INFO_PER_STORY})</button>
            <button type="button" class="btn-add btn-sm" id="btn-story-add-chapter"><svg class=ic aria-hidden=true><use href=#i-plus></use></svg> Chương mới</button>`;
        document.getElementById('btn-story-back').onclick = backToStoryList;
        document.getElementById('btn-story-add-info').onclick = handleAddInfoProject;
        document.getElementById('btn-story-add-chapter').onclick = handleCreateEmptyChapter;
    } else {
        bar.innerHTML = `
            <strong style="flex:1;"><svg class=ic aria-hidden=true><use href=#i-library></use></svg> Danh sách truyện</strong>
            <button type="button" class="btn-add btn-sm" id="btn-story-new"><svg class=ic aria-hidden=true><use href=#i-plus></use></svg> Tạo truyện mới</button>`;
        document.getElementById('btn-story-new').onclick = handleCreateStory;
    }
}

function projectActionsCellHTML(id, openTitle) {
    return `
        <td style="text-align:right;">
            <div class="proj-actions-cell">
                <button type="button" class="btn-proj-main-open btn-open-proj" data-id="${id}" title="${openTitle}">
                    <span><svg class=ic aria-hidden=true><use href=#i-folder-open></use></svg></span> Mở
                </button>
                <button type="button" class="btn-proj-more-menu" data-id="${id}" title="Thao tác khác" aria-label="Thao tác khác">
                    ⋮
                </button>
            </div>
        </td>`;
}

function batchCellHTML(id) {
    if (!isProjectBatchMode) return '';
    return `
        <td class="proj-batch-td" style="text-align:center; width:38px;">
            <input type="checkbox" class="check-project-item" data-id="${id}" ${selectedProjectIds.has(id) ? 'checked' : ''}>
        </td>`;
}

function renderStoryRows(listBody) {
    const searchVal = normKey(document.getElementById('project-search-input')?.value);
    const sortFn = getProjectSortFn();
    const colSpanTotal = isProjectBatchMode ? 6 : 5;

    let stories = localStoriesCache.map(st => {
        const items = getStoryItems(st.id);
        return {
            id: st.id,
            name: st.name,
            chapterCount: items.length ? items.filter(p => p.type !== PROJECT_TYPE_INFO).length : (st.remoteChapterCount || 0),
            size: items.reduce((a, p) => a + (p.size || 0), 0),
            updatedAt: items.reduce((a, p) => Math.max(a, p.updatedAt || 0), st.updatedAt || 0)
        };
    });
    if (searchVal) stories = stories.filter(s => normKey(s.name).includes(searchVal));
    stories.sort(sortFn);

    listBody.innerHTML = '';
    if (stories.length === 0) {
        listBody.innerHTML = `<tr><td colspan="${colSpanTotal}" style="text-align:center; color:gray; padding:24px; font-style:italic;">Chưa có truyện nào phù hợp.</td></tr>`;
        return;
    }

    stories.forEach(s => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            ${batchCellHTML(s.id)}
            <td><strong><svg class=ic aria-hidden=true><use href=#i-library></use></svg> ${escapeHTML(s.name)}</strong></td>
            <td style="text-align:center;">${s.chapterCount.toLocaleString('vi-VN')} chương</td>
            <td style="text-align:center; font-size:0.85rem;">${formatDate(s.updatedAt)}</td>
            <td style="text-align:center;">${(s.size / 1024).toFixed(1)} KB</td>
            ${projectActionsCellHTML(s.id, 'Mở truyện này để xem danh sách chương')}`;
        listBody.appendChild(tr);
    });
}

function renderChapterRows(listBody) {
    const st = findStoryById(currentViewStoryId);
    const searchVal = normKey(document.getElementById('project-search-input')?.value);
    const colSpanTotal = isProjectBatchMode ? 6 : 5;

    let items = getStoryItems(st.id);
    if (searchVal) items = items.filter(p => normKey(p.name).includes(searchVal));
    items = orderStoryItems(items, getProjectSortFn());

    listBody.innerHTML = '';
    if (items.length === 0) {
        listBody.innerHTML = `<tr><td colspan="${colSpanTotal}" style="text-align:center; color:gray; padding:24px; font-style:italic;">Không tìm thấy dự án nào phù hợp.</td></tr>`;
        return;
    }

    items.forEach(proj => {
        const tr = document.createElement('tr');
        const isInfo = proj.type === PROJECT_TYPE_INFO;
        const isCurrentOpen = !isInfo && (typeof currentProjectId !== 'undefined' && currentProjectId === proj.id);
        if (isCurrentOpen) tr.classList.add('active-row');
        if (isInfo) tr.style.background = 'rgba(59, 130, 246, 0.08)';

        const nameCell = isInfo
            ? `<strong>ℹ️ ${escapeHTML(proj.name)}</strong><span style="font-size:0.75rem; background:var(--btn-info); color:white; padding:2px 6px; border-radius:4px; margin-left:6px;">Thông tin truyện</span>`
            : `<strong><svg class=ic aria-hidden=true><use href=#i-file-text></use></svg> ${escapeHTML(proj.name)}</strong>${isCurrentOpen ? '<span style="font-size:0.75rem; background:var(--btn-success); color:white; padding:2px 6px; border-radius:4px; margin-left:6px;">Đang mở</span>' : ''}`;

        tr.innerHTML = `
            ${batchCellHTML(proj.id)}
            <td>${nameCell}</td>
            <td style="text-align:center;">${isInfo ? '—' : (proj.rowCount || 0).toLocaleString('vi-VN') + ' hàng'}</td>
            <td style="text-align:center; font-size:0.85rem;">${formatDate(proj.updatedAt)}</td>
            <td style="text-align:center;">${((proj.size || 0) / 1024).toFixed(1)} KB</td>
            ${projectActionsCellHTML(proj.id, isInfo ? 'Áp dụng Thông tin truyện này lên màn hình' : 'Mở chương này ra màn hình')}`;
        listBody.appendChild(tr);
    });
}

// =========================================================================
// TRUYỆN: TẠO / MỞ / ĐỔI TÊN / XÓA / PHỤC HỒI
// =========================================================================
async function openStoryById(id) {
    const st = findStoryById(id);
    if (!st) return;
    currentViewStoryId = id;
    selectedProjectIds.clear();

    const created = ensureStoryInfoProject(st);
    if (created) persistStories();
    renderMyProjectsListUI();

    if (isDriveOn()) {
        if (st.driveFileId) {
            const merged = await mergeRemoteStoryChapters(st);
            if (merged && currentViewStoryId === id) renderMyProjectsListUI();
        } else if (!st.syncedOnce) {
            await pushStoryToDrive(st);
            if (currentViewStoryId === id) renderMyProjectsListUI();
        }
    }
}

function backToStoryList() {
    currentViewStoryId = null;
    selectedProjectIds.clear();
    renderMyProjectsListUI();
}

async function handleCreateStory() {
    let name = prompt("Nhập tên truyện mới (cũng là tên file trên Google Drive):", '');
    if (name === null) return;
    name = name.trim();
    if (!name) {
        showToast("Tên truyện không được để trống!", "var(--btn-warning)");
        return;
    }
    if (findStoryByName(name)) {
        showToast(`Truyện "${name}" đã tồn tại!`, "var(--btn-warning)");
        return;
    }
    const st = createStoryLocal(name);
    renderMyProjectsListUI();
    calculateStorageMetrics();
    if (isDriveOn()) {
        await pushStoryToDrive(st);
        renderMyProjectsListUI();
    }
    showToast(`Đã tạo truyện "${st.name}"!`, "var(--btn-success)");
}

async function handleRenameStory(storyId) {
    const st = findStoryById(storyId);
    if (!st) return;
    let newName = prompt("Nhập tên mới cho truyện:", st.name);
    if (newName === null) return;
    newName = newName.trim();
    if (!newName) {
        showToast("Tên truyện không được để trống!", "var(--btn-warning)");
        return;
    }
    if (normKey(newName) === normKey(st.name) && newName === st.name) return;
    const dup = localStoriesCache.find(s => s.id !== st.id && normKey(s.name) === normKey(newName));
    if (dup) {
        showToast(`Đã có truyện tên "${newName}"!`, "var(--btn-warning)");
        return;
    }

    if (isDriveOn() && st.driveFileId && typeof gdriveUpsertStoryChapters === 'function') {
        showToast(`Đang đổi tên truyện thành "${newName}"...`, "var(--btn-info)");
        const r = await gdriveUpsertStoryChapters({ ...st, name: newName }, [], []);
        if (!r || !r.success) {
            showToast("Không thể đồng bộ lên Google Drive. Tên truyện vẫn được giữ nguyên.", "var(--btn-danger)");
            return;
        }
    }
    st.name = newName;
    st.updatedAt = Date.now();
    persistStories();
    renderMyProjectsListUI();
    showToast(`Đã đổi tên truyện thành "${newName}"`, "var(--btn-success)");
}

async function handleDeleteStory(storyId) {
    const st = findStoryById(storyId);
    if (!st) return;
    const n = getStoryItems(st.id).filter(p => p.type !== PROJECT_TYPE_INFO).length;
    if (!confirm(`Bạn có chắc chắn muốn XÓA TRUYỆN "${st.name}" cùng ${n} chương của truyện?\n\n(Thao tác này xóa vĩnh viễn và không thể khôi phục).`)) return;
    showToast(`Đang xóa truyện "${st.name}"...`, "var(--btn-info)");
    const ok = await deleteStoryEverywhere(st);
    renderMyProjectsListUI();
    calculateStorageMetrics();
    if (ok) showToast(`Đã xóa truyện "${st.name}"!`, "var(--btn-danger)");
}

async function handleRecoverStory(storyId) {
    const st = findStoryById(storyId);
    if (!st) return;
    if (!isDriveOn()) {
        showToast("Chưa kết nối Google Drive!", "var(--btn-warning)");
        return;
    }
    if (!confirm(`Tải các chương của truyện "${st.name}" từ Google Drive về máy (chương nào trên Drive mới hơn sẽ được cập nhật)?`)) return;
    showToast("Đang kéo dữ liệu từ Google Drive...", "var(--btn-info)");
    const ok = st.driveFileId ? await mergeRemoteStoryChapters(st) : false;
    renderMyProjectsListUI();
    calculateStorageMetrics();
    if (ok) showToast(`Đã đồng bộ truyện "${st.name}" từ Drive!`, "var(--btn-success)");
    else showToast("Không tìm thấy file truyện trên Drive!", "var(--btn-danger)");
}

// =========================================================================
// CHƯƠNG: TẠO MỚI / THÊM THÔNG TIN TRUYỆN
// =========================================================================
async function handleCreateEmptyChapter() {
    const st = findStoryById(currentViewStoryId);
    if (!st) return;
    const nextNo = getStoryItems(st.id).filter(p => p.type !== PROJECT_TYPE_INFO).length + 1;
    let name = prompt("Nhập tên chương mới:", `Chương ${nextNo}`);
    if (name === null) return;
    name = name.trim();
    if (!name) {
        showToast("Tên chương không được để trống!", "var(--btn-warning)");
        return;
    }
    const r = resolveNameInStory(st.id, name);
    if (r.changed && !confirm(`Tên "${name}" đã tồn tại trong truyện. Bạn có muốn lưu với tên "${r.name}" không?`)) return;

    const row = (typeof createEmptyRow === 'function') ? createEmptyRow() : { raw: '', pinyin: '', qt: '', translation: '', edit: '', meaning: '' };
    const now = Date.now();
    await saveProjectToCloudAndLocal({
        id: newLocalId('proj'),
        name: r.name,
        type: PROJECT_TYPE_CHAPTER,
        storyId: st.id,
        chapterTitle: r.name,
        storyTitle: st.name,
        rowCount: 1,
        size: JSON.stringify([row]).length * 2,
        data: [row],
        metadata: JSON.parse(JSON.stringify(getFirstInfoMetadata(st) || {})),
        history: { translation: [], metadata: [] },
        createdAt: now,
        updatedAt: now
    });
}

async function handleAddInfoProject() {
    const st = findStoryById(currentViewStoryId);
    if (!st) return;
    if (countInfoProjects(st.id) >= MAX_INFO_PER_STORY) {
        showToast(`Mỗi truyện chỉ có tối đa ${MAX_INFO_PER_STORY} mục Thông tin truyện!`, "var(--btn-warning)");
        return;
    }
    let name = prompt("Nhập tên cho mục Thông tin truyện:", resolveNameInStory(st.id, DEFAULT_INFO_NAME).name);
    if (name === null) return;
    name = name.trim();
    if (!name) {
        showToast("Tên không được để trống!", "var(--btn-warning)");
        return;
    }
    const r = resolveNameInStory(st.id, name);
    if (r.changed && !confirm(`Tên "${name}" đã tồn tại trong truyện. Bạn có muốn lưu với tên "${r.name}" không?`)) return;

    if (typeof saveMetadata === 'function') { try { saveMetadata(); } catch (e) {} }
    const src = (typeof metadata !== 'undefined' && metadata) ? metadata : {};
    await saveProjectToCloudAndLocal(buildInfoProject(st, r.name, src));
}

// 3. HÀM TẢI TRỰC TIẾP TỪ GOOGLE DRIVE (API CHÍNH THỨC, KHÔNG PHỤ THUỘC TẬP TIN NGOÀI)
async function fetchProjectFromDriveDirectly(fileId) {
    if (typeof gapi === 'undefined' || !gapi.client || !gapi.client.drive) return null;
    try {
        const res = await gapi.client.drive.files.get({
            fileId: fileId,
            alt: 'media'
        });
        if (res && res.body) {
            return typeof res.body === 'string' ? JSON.parse(res.body) : res.body;
        }
        if (res && res.result) {
            return typeof res.result === 'string' ? JSON.parse(res.result) : res.result;
        }
    } catch (err) {
        console.warn("[ProjectManager] Lỗi fetch trực tiếp từ Drive:", err);
    }
    return null;
}

// 4. TẢI DANH SÁCH DỰ ÁN
function loadSavedProjects() {
    try {
        let localData = JSON.parse(localStorage.getItem('mySavedProjects'));
        if (!Array.isArray(localData)) localData = [];
        localSavedProjectsCache = localData.map(toProjectSummary);
    } catch (e) {
        localSavedProjectsCache = [];
    }

    migrateProjectsToStories();
    renderMyProjectsListUI();
    calculateStorageMetrics();

    if (isDriveOn()) syncStoriesFromDrive();
}

// 5. LƯU DỰ ÁN
async function saveProjectToCloudAndLocal(projObj) {
    if (!projObj || !projObj.id) return { success: false };
    if (!projObj.storyId || !findStoryById(projObj.storyId)) return { success: false };
    projObj.type = projObj.type === PROJECT_TYPE_INFO ? PROJECT_TYPE_INFO : PROJECT_TYPE_CHAPTER;
    if (!projObj.createdAt) projObj.createdAt = Date.now();

    const summaryObj = registerProjectLocally(projObj);

    if (projObj.type === PROJECT_TYPE_CHAPTER && typeof currentProjectId !== 'undefined') {
        currentProjectId = projObj.id;
        localStorage.setItem('currentProjectId', currentProjectId);
    }

    if (isDriveOn() && typeof gdriveUpsertStoryChapters === 'function') {
        showToast(`Đang lưu "${projObj.name}" vào Google Drive...`, 'var(--btn-info)');
        try {
            const result = await pushChapterToDrive(projObj);
            if (result && result.success) {
                renderMyProjectsListUI();
                calculateStorageMetrics();
                showToast(`Đã lưu "${projObj.name}" lên Google Drive!`, 'var(--btn-success)');
                return { success: true, project: summaryObj };
            }
        } catch (err) {
            console.error("[ProjectManager] Lỗi upload Drive:", err);
        }
        setPendingChapter(projObj.id, true);
        showToast("Đã lưu an toàn vào máy (Chưa đồng bộ được Drive)!", "var(--btn-warning)");
        if (typeof getValidToken === 'function' && !(await getValidToken())) window.promptGDriveRelogin?.();
    } else {
        showToast(`Đã lưu "${projObj.name}" vào máy!`, 'var(--btn-success)');
    }

    renderMyProjectsListUI();
    calculateStorageMetrics();
    return { success: true, project: summaryObj };
}

// 6. XÓA DỰ ÁN
async function deleteProjectFromCloudAndLocal(projId) {
    const sum = localSavedProjectsCache.find(p => p.id === projId);
    const st = sum ? findStoryById(sum.storyId) : null;

    removeLocalProjectContent(projId);
    localSavedProjectsCache = localSavedProjectsCache.filter(p => p.id !== projId);
    persistProjectSummaries();

    if (typeof currentProjectId !== 'undefined' && currentProjectId === projId) {
        currentProjectId = null;
        localStorage.removeItem('currentProjectId');
    }

    renderMyProjectsListUI();
    calculateStorageMetrics();

    let ok = true;
    if (isDriveOn()) {
        if (st && st.driveFileId && typeof gdriveUpsertStoryChapters === 'function') {
            try {
                const r = await gdriveUpsertStoryChapters(st, [], [projId]);
                ok = !!(r && r.success);
            } catch (e) { ok = false; }
        }
        // file chương kiểu cũ (nếu có) cũng bị xóa theo để không hiện lại
        if (typeof gdriveDeleteProject === 'function') {
            try { await gdriveDeleteProject(projId); } catch (e) {}
        }
    }
    return ok;
}

function calculateStorageMetrics() {
    const summaryEl = document.getElementById('storage-summary-info');
    if (summaryEl) {
        const isDrive = isDriveOn();
        const chapterCount = localSavedProjectsCache.filter(p => p.type !== PROJECT_TYPE_INFO).length;
        const totalBytes = localSavedProjectsCache.reduce((sum, p) => sum + (p.size || 0), 0);
        const totalSize = totalBytes >= 1048576
            ? (totalBytes / 1048576).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' MB'
            : (totalBytes / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' KB';
        const stats = `<div class="pm-stat"><strong>${localStoriesCache.length}</strong><span>truyện</span></div>`
            + `<div class="pm-stat"><strong>${chapterCount}</strong><span>chương</span></div>`
            + `<div class="pm-stat" title="Tổng dung lượng tất cả truyện"><strong>${totalSize}</strong><span>tổng dung lượng</span></div>`;

        if (isDrive) {
            summaryEl.innerHTML = `<div class="pm-account">
                    <div class="pm-account-line"><span class="pm-dot pm-on" title="Đã kết nối Google Drive"></span><strong data-gd-email>Đang lấy tài khoản...</strong></div>
                    <div class="pm-meter"><i data-gd-bar></i></div>
                    <div class="pm-sub" data-gd-usage>Google Drive</div>
                </div>${stats}
                <button id="btn-open-gdrive-auth" type="button" class="pm-drive-btn"><svg class=ic aria-hidden=true><use href=#i-leaf></use></svg> Quản lý Drive</button>`;
        } else {
            summaryEl.innerHTML = `<div class="pm-account">
                    <div class="pm-account-line"><span class="pm-dot"></span><strong>Đang lưu trên máy này</strong></div>
                    <div class="pm-sub">Kết nối Google Drive để đồng bộ và sao lưu</div>
                </div>${stats}
                <button id="btn-open-gdrive-auth" type="button" class="pm-drive-btn pm-primary"><svg class=ic aria-hidden=true><use href=#i-leaf></use></svg> Kết nối Google Drive</button>`;
        }
        if (isDrive && typeof showDriveAccount === 'function') showDriveAccount();
    }
}

// 7. HIỂN THỊ DANH SÁCH DỰ ÁN RA BẢNG GIAO DIỆN
function renderMyProjectsListUI() {
    closeProjectDropdownMenu();
    const listBody = document.getElementById('my-projects-list-body');
    if (!listBody) return;

    if (currentViewStoryId && !findStoryById(currentViewStoryId)) currentViewStoryId = null;
    renderStoryViewBar();
    const heads = listBody.closest('table')?.querySelectorAll('thead th:not(.proj-batch-th)');
    if (heads && heads.length > 1) {
        heads[0].textContent = currentViewStoryId ? 'Tên chương' : 'Tên truyện';
        heads[1].textContent = currentViewStoryId ? 'Số hàng' : 'Số chương';
    }
    if (currentViewStoryId) renderChapterRows(listBody);
    else renderStoryRows(listBody);

    listBody.querySelectorAll('.btn-open-proj').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const id = e.currentTarget.getAttribute('data-id');
            if (currentViewStoryId) await openProjectById(id);
            else await openStoryById(id);
        });
    });

    listBody.querySelectorAll('.btn-proj-more-menu').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = e.currentTarget.getAttribute('data-id');
            toggleProjectDropdownMenu(e.currentTarget, id);
        });
    });

    if (isProjectBatchMode) {
        listBody.querySelectorAll('.check-project-item').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const id = e.target.getAttribute('data-id');
                if (e.target.checked) selectedProjectIds.add(id);
                else selectedProjectIds.delete(id);
                updateProjectBatchUI();
            });
        });

        // Bấm vào bất kỳ chỗ nào trên hàng = chọn / bỏ chọn (trừ nút Mở, nút ⋮ và ô checkbox)
        listBody.querySelectorAll('tr').forEach(tr => {
            const cb = tr.querySelector('.check-project-item');
            if (!cb) return;
            tr.classList.add('proj-row-selectable');
            tr.addEventListener('click', (e) => {
                if (e.target.closest('button, a, input, select, textarea, label')) return;
                cb.checked = !cb.checked;
                const id = cb.getAttribute('data-id');
                if (cb.checked) selectedProjectIds.add(id);
                else selectedProjectIds.delete(id);
                updateProjectBatchUI();
            });
        });
    }

    updateProjectBatchUI();
}

// 8. CƠ CHẾ MENU BA CHẤM ĐỊNH VỊ NỔI
function toggleProjectDropdownMenu(buttonEl, projId) {
    if (currentActiveMenuProjId === projId) {
        closeProjectDropdownMenu();
        return;
    }

    currentActiveMenuProjId = projId;
    const menu = document.getElementById('project-dropdown-menu');
    if (!menu) return;

    document.querySelectorAll('.btn-proj-more-menu.active').forEach(b => b.classList.remove('active'));
    buttonEl.classList.add('active');

    // Bổ sung nút Phục hồi từ Drive nếu chưa có
    if (!menu.querySelector('[data-action="recover-drive"]')) {
        const recoverBtn = document.createElement('button');
        recoverBtn.type = 'button';
        recoverBtn.className = 'proj-menu-item';
        recoverBtn.dataset.action = 'recover-drive';
        recoverBtn.innerHTML = `<span class="proj-menu-icon"><svg class=ic aria-hidden=true><use href=#i-cloud></use></svg></span> Phục hồi từ Drive`;
        menu.insertBefore(recoverBtn, menu.querySelector('.proj-menu-divider'));
    }

    menu.style.display = 'flex';
    menu.dataset.projId = projId;

    const rect = buttonEl.getBoundingClientRect();
    const menuWidth = 190;
    const menuHeight = 260;

    let top = rect.bottom + 4;
    let left = rect.right - menuWidth;

    if (top + menuHeight > window.innerHeight - 12) {
        top = rect.top - menuHeight - 4;
    }
    if (left < 10) left = 10;

    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
}

function closeProjectDropdownMenu() {
    const menu = document.getElementById('project-dropdown-menu');
    if (menu) menu.style.display = 'none';
    document.querySelectorAll('.btn-proj-more-menu.active').forEach(b => b.classList.remove('active'));
    currentActiveMenuProjId = null;
}

// =========================================================================
// 9. CÁC NGHIỆP VỤ TRONG MENU BA CHẤM & MỞ DỰ ÁN
// =========================================================================

// A. MỞ DỰ ÁN (ĐÃ TÍCH HỢP TỰ ĐỘNG CỨU HỘ DỮ LIỆU TỪ CLOUD & BẢO TOÀN TÊN)
async function openProjectById(id) {
    const summary = localSavedProjectsCache.find(p => p.id === id);
    if (!summary) return;
    const isInfo = summary.type === PROJECT_TYPE_INFO;

    const confirmMsg = isInfo
        ? `Áp dụng "${summary.name}" lên mục Thông tin truyện? Thông tin truyện hiện tại trên màn hình sẽ được thay bằng mục này.`
        : `Mở dự án "${summary.name}"? Dữ liệu hiện tại trên màn hình sẽ được chuyển sang dự án này.`;

    if (confirm(confirmMsg)) {
        // 1. Chỉ lưu màn hình cũ nếu màn hình cũ thực sự có chữ (Chống lưu bảng trắng)
        if (!isInfo && typeof data !== 'undefined' && Array.isArray(data) && data.some(r => (r.raw || r.translation || r.qt || '').trim() !== '')) {
            if (typeof flushSave === 'function') flushSave();
        }

        showToast("Đang tải dữ liệu dự án...", "var(--btn-info)");

        // 2. Nạp nội dung từ máy
        let proj = getLocalProjectContent(id);

        // 3. Nạp và đối chiếu với Google Drive (file truyện cha)
        let remoteProj = null;
        if (isDriveOn()) {
            try { remoteProj = await fetchRemoteProjectContent(id); } catch (e) {
                console.warn("[ProjectManager] Lỗi tải từ Drive:", e);
            }
        }

        if (isInfo) {
            if (remoteProj && (!proj || (remoteProj.updatedAt || 0) > (proj.updatedAt || 0))) {
                proj = { ...remoteProj, storyId: summary.storyId, type: PROJECT_TYPE_INFO };
                saveLocalProjectContent(id, proj);
            }
            let meta = proj && proj.metadata;
            if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch (e) {} }
            if (!meta) {
                showToast("Không đọc được dữ liệu Thông tin truyện!", "var(--btn-danger)");
                return;
            }
            metadata = (typeof normalizeMetadata === 'function') ? normalizeMetadata(meta) : meta;
            localStorage.setItem('storyMetadata', JSON.stringify(metadata));
            if (typeof renderMetadata === 'function') renderMetadata();
            showToast(`ℹ️ Đã áp dụng "${summary.name}" vào mục Thông tin truyện!`, 'var(--btn-success)');
            document.getElementById('modal-my-data')?.classList.remove('show');
            return;
        }

        // TỰ ĐỘNG CỨU HỘ: Nếu bản máy bị rỗng mà bản Drive có dữ liệu -> Ép lấy bản Drive ngay
        const localRowsCount = (proj && Array.isArray(proj.data)) ? proj.data.length : 0;
        const remoteRowsCount = (remoteProj && Array.isArray(remoteProj.data)) ? remoteProj.data.length : 0;

        if (remoteRowsCount > 0 && (localRowsCount === 0 || remoteRowsCount > localRowsCount)) {
            proj = { ...remoteProj, storyId: summary.storyId, type: PROJECT_TYPE_CHAPTER };
            saveLocalProjectContent(id, proj);
            console.log(`[ProjectManager] Đã tự động cứu hộ ${remoteRowsCount} hàng từ Google Drive!`);
        }

        if (!proj || !proj.data) {
            proj = proj || summary;
        }

        let rawData = proj.data;
        if (typeof rawData === 'string') {
            try { rawData = JSON.parse(rawData); } catch (e) {}
        }

        // 4. Chuẩn hóa dữ liệu qua normalizeRowObject
        let normalizedList = [];
        if (Array.isArray(rawData) && rawData.length > 0) {
            normalizedList = rawData.map(r => typeof normalizeRowObject === 'function' ? normalizeRowObject(r) : r);
        } else {
            normalizedList = [typeof createEmptyRow === 'function' ? createEmptyRow() : { raw: '', pinyin: '', qt: '', translation: '', edit: '', meaning: '' }];
        }

        // 5. Cập nhật biến bộ nhớ
        data = normalizedList;
        window.data = normalizedList;

        // BẮT BUỘC LẤY ĐÚNG TÊN DỰ ÁN ĐƯỢC CHỌN (XÓA BỎ CHỮ KẸT "AB chương 43")
        const correctTitle = summary.name || proj.name || proj.chapterTitle || 'Chương 1';
        chapterTitle = correctTitle;
        window.chapterTitle = correctTitle;
        if (typeof currentChapterTitle !== 'undefined') window.currentChapterTitle = correctTitle;

        // Cập nhật DOM ô input tên chương ngay lập tức
        const chapterInput = document.getElementById('chapter-title-input');
        if (chapterInput) chapterInput.value = correctTitle;

        currentProjectId = id;
        window.currentProjectId = id;
        localStorage.setItem('currentProjectId', id);

        // Cập nhật Metadata
        if (proj.metadata) {
            let parsedMeta = proj.metadata;
            if (typeof parsedMeta === 'string') {
                try { parsedMeta = JSON.parse(parsedMeta); } catch (e) {}
            }
            metadata = (typeof normalizeMetadata === 'function') ? normalizeMetadata(parsedMeta) : parsedMeta;
            localStorage.setItem('storyMetadata', JSON.stringify(metadata));
            if (typeof renderMetadata === 'function') renderMetadata();
        }

        // Cập nhật cờ sửa tay QT
        manualQTState = new Array(data.length).fill(false);
        window.manualQTState = manualQTState;

        renderTable();
        if (typeof flushSave === 'function') flushSave();

        showToast(`Đã mở "${correctTitle}" (${data.length} hàng) thành công!`, 'var(--btn-success)');
        document.getElementById('modal-my-data')?.classList.remove('show');
    }
}

// B. NÚT CỨU HỘ: PHỤC HỒI NGUYÊN BẢN TỪ GOOGLE DRIVE
async function handleRecoverFromDrive(projId) {
    const summary = localSavedProjectsCache.find(p => p.id === projId);
    if (!summary) return;

    if (!confirm(`Bạn có muốn tải lại NGUYÊN BẢN dự án "${summary.name}" từ Google Drive về máy không?`)) return;

    showToast(`Đang kéo dữ liệu từ Google Drive...`, "var(--btn-info)");
    let remoteProj = null;
    try {
        remoteProj = await fetchRemoteProjectContent(projId);
    } catch (e) {
        console.error(e);
    }

    const isInfo = summary.type === PROJECT_TYPE_INFO;
    if (remoteProj && (isInfo ? !!remoteProj.metadata : (Array.isArray(remoteProj.data) && remoteProj.data.length > 0))) {
        saveLocalProjectContent(projId, { ...remoteProj, storyId: summary.storyId, type: summary.type });
        const idx = localSavedProjectsCache.findIndex(p => p.id === projId);
        if (idx !== -1) {
            if (!isInfo) localSavedProjectsCache[idx].rowCount = remoteProj.data.length;
            localSavedProjectsCache[idx].updatedAt = remoteProj.updatedAt || Date.now();
            persistProjectSummaries();
        }
        renderMyProjectsListUI();
        showToast(`Đã phục hồi thành công từ Drive! Hãy bấm "Mở".`, "var(--btn-success)");
    } else {
        showToast(`Không tìm thấy bản lưu có dữ liệu trên Drive!`, "var(--btn-danger)");
    }
}

// C. ĐỔI TÊN DỰ ÁN
async function handleRenameProject(projId) {
    const proj = localSavedProjectsCache.find(p => p.id === projId);
    if (!proj) return;

    let newName = prompt("Nhập tên mới cho dự án:", proj.name);
    if (newName === null) return;
    newName = newName.trim();

    if (!newName) {
        showToast("Tên dự án không được để trống!", "var(--btn-warning)");
        return;
    }
    if (newName === proj.name) return;

    const r = resolveNameInStory(proj.storyId, newName, projId);
    if (r.changed) {
        if (confirm(`Tên "${newName}" đã tồn tại trong truyện. Bạn có muốn đổi thành "${r.name}" không?`)) {
            newName = r.name;
        } else {
            return;
        }
    }

    const isInfo = proj.type === PROJECT_TYPE_INFO;
    showToast(`Đang đổi tên dự án thành "${newName}"...`, "var(--btn-info)");

    let full = getLocalProjectContent(projId);
    if (!full && isDriveOn()) full = await fetchRemoteProjectContent(projId);
    const now = Date.now();
    if (full) {
        full = { ...full, id: projId, storyId: proj.storyId, type: proj.type, name: newName, updatedAt: now };
        if (!isInfo) full.chapterTitle = newName;
    }

    if (isDriveOn() && full) {
        const res = await pushChapterToDrive(full);
        if (!res || !res.success) {
            showToast("Không thể đồng bộ lên Google Drive. Tên dự án vẫn được giữ nguyên ở máy.", "var(--btn-danger)");
            return;
        }
    }

    proj.name = newName;
    if (!isInfo) proj.chapterTitle = newName;
    proj.updatedAt = now;
    persistProjectSummaries();
    if (full) saveLocalProjectContent(projId, full);

    renderMyProjectsListUI();
    showToast(`Đã đổi tên dự án thành công: "${newName}"`, "var(--btn-success)");
}

// D. SAO CHÉP DỰ ÁN
async function handleDuplicateProject(projId) {
    const summary = localSavedProjectsCache.find(p => p.id === projId);
    if (!summary) return;

    if (summary.type === PROJECT_TYPE_INFO && countInfoProjects(summary.storyId) >= MAX_INFO_PER_STORY) {
        showToast(`Mỗi truyện chỉ có tối đa ${MAX_INFO_PER_STORY} mục Thông tin truyện!`, "var(--btn-warning)");
        return;
    }

    showToast(`Đang tạo bản sao cho "${summary.name}"...`, "var(--btn-info)");

    let fullData = getLocalProjectContent(projId);
    if (!fullData && isDriveOn()) fullData = await fetchRemoteProjectContent(projId);
    fullData = fullData || summary;

    const existingNames = getStoryItems(summary.storyId).map(p => p.name);
    let candidateName = `${summary.name} (Bản sao)`;
    let stt = 2;
    while (existingNames.some(n => normKey(n) === normKey(candidateName))) {
        candidateName = `${summary.name} (Bản sao ${stt})`;
        stt++;
    }

    const now = Date.now();
    const newProjObj = {
        ...JSON.parse(JSON.stringify(fullData)),
        id: newLocalId('proj'),
        name: candidateName,
        storyId: summary.storyId,
        type: summary.type,
        createdAt: now,
        updatedAt: now
    };
    if (summary.type !== PROJECT_TYPE_INFO) newProjObj.chapterTitle = candidateName;

    const res = await saveProjectToCloudAndLocal(newProjObj);
    if (res && res.success) {
        showToast(`Đã tạo bản sao dự án: "${candidateName}"!`, "var(--btn-success)");
    }
}

// E. THAY THẾ DỮ LIỆU
async function handleReplaceProjectData(projId) {
    const proj = localSavedProjectsCache.find(p => p.id === projId);
    if (!proj) return;
    const isInfo = proj.type === PROJECT_TYPE_INFO;

    const confirmMsg = isInfo
        ? `Bạn sắp THAY THẾ mục Thông tin truyện "${proj.name}" bằng Thông tin truyện hiện tại trên màn hình.\n\nBạn có chắc chắn muốn thực hiện không?`
        : `Bạn sắp THAY THẾ DỮ LIỆU của dự án "${proj.name}".\n\n- Dữ liệu nguồn: Toàn bộ bảng dịch hiện tại trên màn hình.\n- Dữ liệu đích: Sẽ ghi đè thay thế toàn bộ nội dung của dự án "${proj.name}".\n\nBạn có chắc chắn muốn thực hiện không?`;
    if (!confirm(confirmMsg)) return;

    showToast(`Đang thay thế dữ liệu dự án "${proj.name}"...`, "var(--btn-info)");

    if (typeof syncActiveCellToData === 'function') syncActiveCellToData();
    if (typeof forceSyncHistoryToCloud === 'function') forceSyncHistoryToCloud().catch(e => console.warn('Lỗi đồng bộ lịch sử:', e));

    const titleVal = (typeof chapterTitle !== 'undefined' && chapterTitle) ? chapterTitle.trim() : proj.name;
    const storyTitleVal = (typeof metadata !== 'undefined' && metadata.title) ? metadata.title.trim() : '';
    const dataStr = isInfo ? '[]' : JSON.stringify(data);

    let transHist = []; let metaHist = [];
    if (typeof window.appCloudHistory !== 'undefined') {
        transHist = window.appCloudHistory.editor || [];
        metaHist = window.appCloudHistory.meta || [];
    } else {
        transHist = JSON.parse(localStorage.getItem('translationHistory') || "[]");
        metaHist = JSON.parse(localStorage.getItem('metadataHistory') || "[]");
    }

    const prevFull = getLocalProjectContent(projId) || {};
    const updatedProjObj = {
        id: projId,
        name: proj.name,
        type: proj.type,
        storyId: proj.storyId,
        chapterTitle: isInfo ? '' : titleVal,
        storyTitle: storyTitleVal,
        rowCount: isInfo ? 0 : data.length,
        size: dataStr.length * 2,
        data: JSON.parse(dataStr),
        metadata: (typeof metadata !== 'undefined') ? JSON.parse(JSON.stringify(metadata)) : {},
        history: { translation: transHist, metadata: metaHist },
        createdAt: prevFull.createdAt || proj.createdAt || Date.now(),
        updatedAt: Date.now()
    };

    saveLocalProjectContent(projId, updatedProjObj);

    let driveFailed = false;
    if (isDriveOn()) {
        const r = await pushChapterToDrive(updatedProjObj);
        driveFailed = !r || !r.success;
        if (driveFailed) setPendingChapter(projId, true);
    }

    const idx = localSavedProjectsCache.findIndex(p => p.id === projId);
    if (idx !== -1) {
        localSavedProjectsCache[idx] = toProjectSummary(updatedProjObj);
        persistProjectSummaries();
    }

    renderMyProjectsListUI();
    calculateStorageMetrics();
    if (driveFailed) {
        showToast(`Đã thay thế "${proj.name}" trên máy (chưa đồng bộ được Drive)!`, "var(--btn-warning)");
        window.promptGDriveRelogin?.();
    } else {
        showToast(`Đã thay thế dữ liệu dự án "${proj.name}" thành công!`, "var(--btn-success)");
    }
}

// F. XÓA DỰ ÁN
async function handleDeleteSingleProject(projId) {
    const proj = localSavedProjectsCache.find(p => p.id === projId);
    if (!proj) return;

    if (proj.type === PROJECT_TYPE_INFO && countInfoProjects(proj.storyId) <= 1) {
        showToast("Mỗi truyện phải giữ ít nhất 1 mục Thông tin truyện!", "var(--btn-warning)");
        return;
    }

    if (confirm(`Bạn có chắc chắn muốn XÓA DỰ ÁN "${proj.name}"?\n\n(Thao tác này sẽ xóa vĩnh viễn và không thể khôi phục).`)) {
        showToast(`Đang xóa dự án "${proj.name}"...`, "var(--btn-info)");
        const ok = await deleteProjectFromCloudAndLocal(projId);
        if (ok) {
            showToast(`Đã xóa dự án "${proj.name}" thành công!`, "var(--btn-danger)");
        } else {
            showToast("Không thể xóa dự án trên Google Drive.", "var(--btn-danger)");
        }
    }
}

// =========================================================================
// 10. QUẢN LÝ NHIỀU DỰ ÁN (CHỌN VÀ XÓA HÀNG LOẠT)
// =========================================================================
function toggleProjectBatchMode(forceState = null) {
    isProjectBatchMode = (forceState !== null) ? forceState : !isProjectBatchMode;
    selectedProjectIds.clear();

    const batchBtn = document.getElementById('btn-toggle-project-batch');
    const batchBar = document.getElementById('project-batch-bar');
    const batchTh = document.querySelector('.proj-batch-th');

    if (batchBtn) {
        if (isProjectBatchMode) {
            batchBtn.classList.add('active');
            batchBtn.innerHTML = '✕ Đang chọn';
        } else {
            batchBtn.classList.remove('active');
            batchBtn.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-list-checks></use></svg> Chọn nhiều';
        }
    }

    if (batchBar) batchBar.style.display = isProjectBatchMode ? 'flex' : 'none';
    if (batchTh) batchTh.style.display = isProjectBatchMode ? 'table-cell' : 'none';

    renderMyProjectsListUI();
}

function deselectAllProjectBatch() {
    selectedProjectIds.clear();
    document.querySelectorAll('.check-project-item').forEach(cb => cb.checked = false);
    updateProjectBatchUI();
}

function updateProjectBatchUI() {
    const count = selectedProjectIds.size;
    const summaryEl = document.getElementById('project-batch-summary');
    const deleteBtn = document.getElementById('btn-project-batch-delete');
    const moveBtn = document.getElementById('btn-project-batch-move');
    const checkAll = document.getElementById('check-all-projects');

    if (summaryEl) summaryEl.innerText = `Đã chọn: ${count} dự án`;
    if (deleteBtn) deleteBtn.disabled = (count === 0);
    if (moveBtn) {
        // Chỉ hiện khi đang xem danh sách chương của 1 truyện; chỉ tính chương (không tính Thông tin truyện)
        moveBtn.style.display = currentViewStoryId ? '' : 'none';
        moveBtn.disabled = getMovableChapters(selectedProjectIds).length === 0;
    }

    // Tô sáng các hàng đang được chọn
    document.querySelectorAll('.check-project-item').forEach(cb => {
        const tr = cb.closest('tr');
        if (tr) tr.classList.toggle('proj-row-selected', cb.checked);
    });

    const totalRendered = document.querySelectorAll('.check-project-item').length;
    if (checkAll) {
        checkAll.checked = (count === totalRendered && totalRendered > 0);
        checkAll.indeterminate = (count > 0 && count < totalRendered);
    }
}

async function executeProjectBatchDelete() {
    const count = selectedProjectIds.size;
    if (count === 0) return;

    const inStoryList = !currentViewStoryId;
    const selected = inStoryList
        ? localStoriesCache.filter(s => selectedProjectIds.has(s.id))
        : localSavedProjectsCache.filter(p => selectedProjectIds.has(p.id));

    if (!inStoryList) {
        const selInfo = selected.filter(p => p.type === PROJECT_TYPE_INFO).length;
        if (countInfoProjects(currentViewStoryId) - selInfo < 1) {
            showToast("Mỗi truyện phải giữ ít nhất 1 mục Thông tin truyện!", "var(--btn-warning)");
            return;
        }
    }

    const names = selected.map(p => p.name);
    let listPreview = names.slice(0, 5).map(n => `- ${n}`).join('\n');
    if (names.length > 5) {
        listPreview += `\n... và ${names.length - 5} mục khác.`;
    }

    const label = inStoryList ? 'TRUYỆN (kèm toàn bộ chương)' : 'DỰ ÁN';
    const confirmMsg = `Bạn sắp XÓA ${count} ${label} sau:\n${listPreview}\n\nThao tác này không thể khôi phục! Bạn có chắc chắn muốn xóa?`;
    if (!confirm(confirmMsg)) return;

    showToast(`Đang xóa ${count} mục...`, "var(--btn-info)");

    let successCount = 0;
    let failCount = 0;

    for (const id of Array.from(selectedProjectIds)) {
        let ok;
        if (inStoryList) {
            const st = findStoryById(id);
            ok = st ? await deleteStoryEverywhere(st) : false;
        } else {
            ok = await deleteProjectFromCloudAndLocal(id);
        }
        if (ok) successCount++;
        else failCount++;
    }

    selectedProjectIds.clear();
    toggleProjectBatchMode(false);

    if (failCount === 0) {
        showToast(`Đã xóa ${successCount} mục thành công!`, "var(--btn-danger)");
    } else {
        showToast(`Đã xóa ${successCount}/${count} mục. ${failCount} mục chưa xóa được.`, "var(--btn-warning)");
    }
}

window.toggleProjectBatchMode = toggleProjectBatchMode;
window.deselectAllProjectBatch = deselectAllProjectBatch;
window.executeProjectBatchDelete = executeProjectBatchDelete;

// =========================================================================
// 11. LƯU CHƯƠNG HIỆN TẠI THÀNH DỰ ÁN MỚI
// =========================================================================
async function saveCurrentAsProject() {
    if (typeof syncActiveCellToData === 'function') syncActiveCellToData();
    if (typeof flushSave === 'function') flushSave();

    const titleVal = (typeof chapterTitle !== 'undefined' && chapterTitle) ? chapterTitle.trim() : 'Chương_Mới';
    const storyTitleVal = (typeof metadata !== 'undefined' && metadata.title) ? metadata.title.trim() : '';

    // Xác định truyện cha: truyện đang xem > truyện trùng "Tên truyện" > hỏi tên truyện
    let story = currentViewStoryId ? findStoryById(currentViewStoryId) : null;
    if (!story && storyTitleVal) story = findStoryByName(storyTitleVal);
    let isNewStory = false;
    if (!story) {
        let sn = prompt("Nhập tên truyện để lưu chương này vào:", storyTitleVal);
        if (!sn || !sn.trim()) return;
        sn = sn.trim();
        story = findStoryByName(sn);
        if (!story) { story = createStoryLocal(sn); isNewStory = true; }
    }

    let namePrompt = prompt("Nhập tên lưu cho Dự án / Chương này:", titleVal);
    if (!namePrompt || !namePrompt.trim()) return;
    namePrompt = namePrompt.trim();

    const r = resolveNameInStory(story.id, namePrompt);
    if (r.changed) {
        const userAgreed = confirm(`Tên "${namePrompt}" đã tồn tại trong truyện. Bạn có muốn lưu với tên "${r.name}" không?`);
        if (userAgreed) namePrompt = r.name;
        else return;
    }

    if (typeof forceSyncHistoryToCloud === 'function') forceSyncHistoryToCloud().catch(e => console.warn('Lỗi đồng bộ lịch sử:', e));

    if (isNewStory && isDriveOn()) await pushStoryToDrive(story);

    const dataStr = JSON.stringify(data);

    let transHist = []; let metaHist = [];
    if (typeof window.appCloudHistory !== 'undefined') {
        transHist = window.appCloudHistory.editor || [];
        metaHist = window.appCloudHistory.meta || [];
    } else {
        transHist = JSON.parse(localStorage.getItem('translationHistory') || "[]");
        metaHist = JSON.parse(localStorage.getItem('metadataHistory') || "[]");
    }

    const now = Date.now();
    const projObj = {
        id: newLocalId('proj'),
        name: namePrompt,
        type: PROJECT_TYPE_CHAPTER,
        storyId: story.id,
        chapterTitle: titleVal,
        storyTitle: storyTitleVal || story.name,
        rowCount: data.length,
        size: dataStr.length * 2,
        data: JSON.parse(dataStr),
        metadata: (typeof metadata !== 'undefined') ? JSON.parse(JSON.stringify(metadata)) : {},
        history: { translation: transHist, metadata: metaHist },
        createdAt: now,
        updatedAt: now
    };

    await saveProjectToCloudAndLocal(projObj);
}

// =========================================================================
// 11B. CHUYỂN CHƯƠNG SANG TRUYỆN KHÁC (1 HOẶC NHIỀU CHƯƠNG)
// Giữ nguyên id + nội dung chương; chỉ đổi truyện cha. Trùng tên ở truyện đích -> tự thêm (1), (2)...
// =========================================================================
function getMovableChapters(ids) {
    return Array.from(ids || [])
        .map(id => localSavedProjectsCache.find(p => p.id === id))
        .filter(p => p && p.type !== PROJECT_TYPE_INFO);
}

function closeMoveChaptersDialog() {
    const el = document.getElementById('modal-move-chapters');
    if (el) el.remove();
}

function openMoveChaptersDialog(ids) {
    const source = currentViewStoryId ? findStoryById(currentViewStoryId) : null;
    if (!source) {
        showToast('ℹ️ Hãy mở một truyện để chọn chương cần chuyển.', 'var(--btn-info)');
        return;
    }
    const all = Array.from(ids || []);
    const chapters = getMovableChapters(all)
        .filter(p => p.storyId === source.id)
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    if (chapters.length === 0) {
        showToast('Chỉ chuyển được chương (không chuyển được mục Thông tin truyện).', 'var(--btn-warning)');
        return;
    }
    const infoSkipped = all.length - chapters.length;
    const targets = localStoriesCache
        .filter(s => s.id !== source.id)
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    closeMoveChaptersDialog();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay show';
    overlay.id = 'modal-move-chapters';
    overlay.style.zIndex = '2000';

    const targetOptions = targets.map(s => {
        const n = getStoryItems(s.id).filter(p => p.type !== PROJECT_TYPE_INFO).length;
        return `<option value="${escapeHTML(s.id)}">${escapeHTML(s.name)} (${n} chương)</option>`;
    }).join('');
    const fieldStyle = 'width:100%; padding:8px 10px; border:1px solid var(--border-color); border-radius:6px; background:var(--bg-color); color:var(--text-color); font-size:0.9rem; box-sizing:border-box;';

    overlay.innerHTML = `
        <div class="modal-content" style="max-width:480px; width:92%;">
            <h3><svg class=ic aria-hidden=true><use href=#i-package></use></svg> Chuyển ${chapters.length} chương sang truyện khác</h3>
            <p class="modal-desc">Từ truyện: <strong>${escapeHTML(source.name)}</strong></p>
            <div style="max-height:150px; overflow:auto; border:1px solid var(--border-color); border-radius:6px; padding:6px 10px; margin-bottom:10px; font-size:0.85rem;">
                ${chapters.map(c => `<div><svg class=ic aria-hidden=true><use href=#i-file-text></use></svg> ${escapeHTML(c.name)}</div>`).join('')}
            </div>
            ${infoSkipped > 0 ? `<p style="font-size:0.8rem; color:var(--btn-warning); margin:0 0 8px;"><svg class=ic aria-hidden=true><use href=#i-triangle-alert></use></svg> ${infoSkipped} mục Thông tin truyện đã chọn sẽ được bỏ qua (chỉ chuyển chương).</p>` : ''}
            <label style="display:block; font-weight:600; margin-bottom:4px;">Chuyển đến truyện:</label>
            <select id="move-target-select" style="${fieldStyle}">
                ${targetOptions}
                <option value="__new__">Tạo truyện mới...</option>
            </select>
            <input type="text" id="move-target-new-name" placeholder="Nhập tên truyện mới..." style="${fieldStyle} margin-top:8px; display:none;">
            <p style="font-size:0.78rem; opacity:0.75; margin:10px 0 0;">Chương trùng tên ở truyện đích sẽ tự đổi thành “Tên (1)”, “Tên (2)”...</p>
            <div class="modal-actions">
                <button type="button" class="btn-file btn-sm" id="move-btn-cancel">Hủy</button>
                <button type="button" class="btn-add btn-sm" id="move-btn-confirm"><svg class=ic aria-hidden=true><use href=#i-package></use></svg> Chuyển</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);

    const sel = overlay.querySelector('#move-target-select');
    const newInput = overlay.querySelector('#move-target-new-name');
    const syncNewInput = () => {
        const isNew = sel.value === '__new__';
        newInput.style.display = isNew ? '' : 'none';
        if (isNew) newInput.focus();
    };
    sel.addEventListener('change', syncNewInput);
    if (targets.length === 0) sel.value = '__new__';
    syncNewInput();

    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeMoveChaptersDialog(); });
    overlay.querySelector('#move-btn-cancel').onclick = closeMoveChaptersDialog;
    overlay.querySelector('#move-btn-confirm').onclick = async () => {
        let target = null;
        let isNewStory = false;
        if (sel.value === '__new__') {
            const name = newInput.value.trim();
            if (!name) {
                showToast('Tên truyện mới không được để trống!', 'var(--btn-warning)');
                newInput.focus();
                return;
            }
            target = findStoryByName(name);
            if (!target) { target = createStoryLocal(name); isNewStory = true; }
        } else {
            target = findStoryById(sel.value);
        }
        if (!target || target.id === source.id) {
            showToast('Vui lòng chọn một truyện đích khác truyện hiện tại!', 'var(--btn-warning)');
            return;
        }
        closeMoveChaptersDialog();
        await executeMoveChapters(chapters.map(c => c.id), source, target, isNewStory);
    };
}

// Bỏ truyện mới tạo (còn trống) nếu việc chuyển bị hủy giữa chừng
function discardNewEmptyStory(st) {
    getStoryItems(st.id).forEach(p => removeLocalProjectContent(p.id));
    localSavedProjectsCache = localSavedProjectsCache.filter(p => p.storyId !== st.id);
    localStoriesCache = localStoriesCache.filter(s => s.id !== st.id);
    persistProjectSummaries();
    persistStories();
}

async function executeMoveChapters(chapterIds, source, target, isNewStory) {
    const chapters = chapterIds
        .map(id => localSavedProjectsCache.find(p => p.id === id))
        .filter(p => p && p.type !== PROJECT_TYPE_INFO);
    if (!chapters.length || !source || !target || source.id === target.id) return;

    showToast(`Đang chuyển ${chapters.length} chương sang \"${target.name}\"...`, 'var(--btn-info)');

    // Đảm bảo chương đang mở trên màn hình được lưu trước khi chuyển
    if (typeof syncActiveCellToData === 'function') { try { syncActiveCellToData(); } catch (e) {} }
    if (typeof flushSave === 'function') { try { flushSave(); } catch (e) {} }

    // 1. Chuẩn bị bản ghi mới (chưa đổi gì ở máy)
    const taken = getStoryItems(target.id).map(p => p.name);
    const now = Date.now();
    const moved = [];
    const missing = [];
    let renamedCount = 0;

    for (const ch of chapters) {
        let full = getLocalProjectContent(ch.id);
        if (!full && isDriveOn()) {
            try { full = await fetchRemoteProjectContent(ch.id); } catch (e) {}
        }
        if (!full) { missing.push(ch.name); continue; }

        let newName = ch.name;
        if (taken.some(n => normKey(n) === normKey(newName))) {
            newName = getNextInputProjectName(ch.name, taken).candidate;
            renamedCount++;
        }
        taken.push(newName);

        const obj = {
            ...full,
            id: ch.id,
            name: newName,
            type: PROJECT_TYPE_CHAPTER,
            storyId: target.id,
            storyTitle: target.name,
            createdAt: full.createdAt || ch.createdAt || now,
            updatedAt: now
        };
        obj.chapterTitle = (newName !== ch.name) ? newName : (full.chapterTitle || newName);
        moved.push({ obj, oldName: ch.name });
    }

    if (moved.length === 0) {
        if (isNewStory) discardNewEmptyStory(target);
        showToast('Không đọc được nội dung chương nào để chuyển!', 'var(--btn-danger)');
        renderMyProjectsListUI();
        return;
    }

    const movedIds = moved.map(m => m.obj.id);

    // 2. Google Drive: ghi vào truyện đích TRƯỚC, rồi mới xóa khỏi truyện nguồn (không bao giờ để mất chương)
    if (isDriveOn() && typeof gdriveUpsertStoryChapters === 'function') {
        const up = await gdriveUpsertStoryChapters(target, moved.map(m => m.obj), []);
        if (!up || !up.success) {
            if (isNewStory) discardNewEmptyStory(target);
            showToast('Không ghi được vào Google Drive. Chưa có chương nào bị chuyển.', 'var(--btn-danger)');
            renderMyProjectsListUI();
            return;
        }
        target.driveFileId = up.fileId;
        if (up.savedName) target.name = up.savedName;

        if (source.driveFileId) {
            const rm = await gdriveUpsertStoryChapters(source, [], movedIds);
            if (!rm || !rm.success) {
                try { await gdriveUpsertStoryChapters(target, [], movedIds); } catch (e) {}
                if (isNewStory) discardNewEmptyStory(target);
                showToast('Không cập nhật được truyện nguồn trên Drive. Đã hoàn tác, chưa có chương nào bị chuyển.', 'var(--btn-danger)');
                renderMyProjectsListUI();
                return;
            }
        }
    }

    // 3. Ghi nhận ở máy
    moved.forEach(({ obj }) => {
        saveLocalProjectContent(obj.id, obj);
        const idx = localSavedProjectsCache.findIndex(p => p.id === obj.id);
        const summary = toProjectSummary(obj);
        if (idx !== -1) localSavedProjectsCache[idx] = summary;
        else localSavedProjectsCache.unshift(summary);
    });
    source.updatedAt = now;
    target.updatedAt = now;
    persistProjectSummaries();
    persistStories();

    // Nếu chương đang mở bị đổi tên do trùng -> cập nhật tiêu đề trên màn hình để không bị ngắt kết nối dự án
    if (typeof currentProjectId !== 'undefined' && currentProjectId) {
        const openMoved = moved.find(m => m.obj.id === currentProjectId);
        if (openMoved && openMoved.obj.name !== openMoved.oldName) {
            chapterTitle = openMoved.obj.name;
            window.chapterTitle = openMoved.obj.name;
            if (typeof currentChapterTitle !== 'undefined') window.currentChapterTitle = openMoved.obj.name;
            try { localStorage.setItem('chapterTitle', openMoved.obj.name); } catch (e) {}
            const chapterInput = document.getElementById('chapter-title-input');
            if (chapterInput) chapterInput.value = openMoved.obj.name;
        }
    }

    // Truyện mới: đẩy cả mục Thông tin truyện mặc định lên Drive
    if (isNewStory && isDriveOn()) { try { await pushStoryToDrive(target); } catch (e) {} }

    toggleProjectBatchMode(false);
    calculateStorageMetrics();

    let msg = `Đã chuyển ${moved.length} chương sang \"${target.name}\"`;
    if (renamedCount) msg += ` (${renamedCount} chương được đổi tên do trùng)`;
    if (missing.length) msg += ` • ${missing.length} chương không đọc được nên chưa chuyển`;
    showToast(msg + '!', missing.length ? 'var(--btn-warning)' : 'var(--btn-success)');
}

function executeProjectBatchMove() {
    openMoveChaptersDialog(selectedProjectIds);
}

window.openMoveChaptersDialog = openMoveChaptersDialog;
window.executeProjectBatchMove = executeProjectBatchMove;


// =========================================================================
// 12. KHỞI TẠO LẮNG NGHE SỰ KIỆN GIAO DIỆN
// =========================================================================
function initProjectManagerEvents() {
    document.getElementById('nav-my-projects')?.addEventListener('click', () => {
        loadSavedProjects();
        document.getElementById('modal-my-data')?.classList.add('show');
    });

    document.getElementById('btn-close-my-data')?.addEventListener('click', () => {
        document.getElementById('modal-my-data')?.classList.remove('show');
        closeProjectDropdownMenu();
        toggleProjectBatchMode(false);
    });

    document.getElementById('btn-save-current-as-project')?.addEventListener('click', saveCurrentAsProject);
    document.getElementById('project-search-input')?.addEventListener('input', renderMyProjectsListUI);
    document.getElementById('project-sort-select')?.addEventListener('change', renderMyProjectsListUI);

    document.addEventListener('click', (e) => {
        if (e.target && (e.target.id === 'btn-open-gdrive-auth' || e.target.closest('#btn-open-gdrive-auth'))) {
            e.preventDefault();
            if (typeof triggerGoogleRedirectLogin === 'function') triggerGoogleRedirectLogin();
        }
    });

    document.getElementById('check-all-projects')?.addEventListener('change', (e) => {
        const isChecked = e.target.checked;
        selectedProjectIds.clear();
        document.querySelectorAll('.check-project-item').forEach(cb => {
            cb.checked = isChecked;
            const id = cb.getAttribute('data-id');
            if (isChecked && id) selectedProjectIds.add(id);
        });
        updateProjectBatchUI();
    });

    const menuEl = document.getElementById('project-dropdown-menu');
    menuEl?.querySelectorAll('.proj-menu-item').forEach(item => {
        item.addEventListener('click', async (e) => {
            e.stopPropagation();
            const action = e.currentTarget.dataset.action;
            const projId = menuEl.dataset.projId;
            closeProjectDropdownMenu();

            if (!projId) return;

            setTimeout(async () => {
                switch (action) {
                    case 'recover-drive':
                        if (currentViewStoryId) await handleRecoverFromDrive(projId); else await handleRecoverStory(projId);
                        break;
                    case 'rename':
                        if (currentViewStoryId) await handleRenameProject(projId); else await handleRenameStory(projId);
                        break;
                    case 'duplicate':
                        if (currentViewStoryId) await handleDuplicateProject(projId); else showToast('ℹ️ Chức năng này chỉ áp dụng cho chương.', 'var(--btn-info)');
                        break;
                    case 'move':
                        if (currentViewStoryId) openMoveChaptersDialog([projId]); else showToast('ℹ️ Hãy mở một truyện để chuyển chương.', 'var(--btn-info)');
                        break;
                    case 'replace':
                        if (currentViewStoryId) await handleReplaceProjectData(projId); else showToast('ℹ️ Chức năng này chỉ áp dụng cho chương.', 'var(--btn-info)');
                        break;
                    case 'delete':
                        if (currentViewStoryId) await handleDeleteSingleProject(projId); else await handleDeleteStory(projId);
                        break;
                }
            }, 60);
        });
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#project-dropdown-menu') && !e.target.closest('.btn-proj-more-menu')) {
            closeProjectDropdownMenu();
        }
    });

    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeProjectDropdownMenu();
    });

    document.querySelector('.projects-scroll-box')?.addEventListener('scroll', () => {
        closeProjectDropdownMenu();
    }, { passive: true });
}

document.addEventListener('DOMContentLoaded', async () => {
    await window.chapterStore.ready; // đọc xong kho chương rồi mới khởi động
    try { initProjectManagerEvents(); } catch (e) { console.error("Lỗi Project Manager:", e); }
    await window.restoreDraft();
});

// XUẤT CÁC HÀM TOÀN CỤC
window.loadSavedProjects = loadSavedProjects;
window.openProjectById = openProjectById;
window.saveCurrentAsProject = saveCurrentAsProject;
window.saveProjectToCloudAndLocal = saveProjectToCloudAndLocal;
window.handleRecoverFromDrive = handleRecoverFromDrive;