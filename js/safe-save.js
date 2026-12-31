// Khi localStorage đầy, giữ bản đang làm trong IndexedDB để tải lại trang không bị mất
(() => {
    const db = new Promise((ok, fail) => {
        const r = indexedDB.open('editDraft', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('draft');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
    });
    const run = async (mode, fn) => {
        const d = await db;
        return new Promise((ok, fail) => {
            const tx = d.transaction('draft', mode);
            const req = fn(tx.objectStore('draft'));
            tx.oncomplete = () => ok(req.result);
            tx.onerror = tx.onabort = () => fail(tx.error);
        });
    };

    // Chỉ báo đầy bộ nhớ đúng 1 lần (ghi nhớ trong IndexedDB, tải lại trang không báo nữa)
    // Kho dự phòng cho nội dung chương khi localStorage đầy
    const overflow = new Map(); // id -> { json, pending }
    const ready = run('readonly', s => s.getAllKeys()).then(keys => Promise.all(
        keys.filter(k => String(k).startsWith('proj_')).map(async k => {
            const json = await run('readonly', s => s.get(k));
            const id = k.slice(5);
            if (!overflow.has(id)) overflow.set(id, { json, pending: false });
        })
    )).catch(e => console.error('Lỗi đọc kho chương:', e));

    window.chapterStore = {
        ready,
        save(id, json) {
            const key = 'proj_content_' + id;
            try {
                localStorage.setItem(key, json);
                overflow.delete(String(id));
                run('readwrite', s => s.delete('proj_' + id)).catch(console.error);
            } catch (e) {
                const entry = { json, pending: true };
                overflow.set(String(id), entry);
                run('readwrite', s => s.put(json, 'proj_' + id)).then(() => {
                    // Chỉ xóa bản cũ khi bản mới đã ghi xong và chưa bị thay thế
                    if (overflow.get(String(id)) !== entry) return;
                    entry.pending = false;
                    localStorage.removeItem(key);
                    warnOnce().catch(console.error);
                }).catch(() => showToast('Không lưu được chương! Hãy bấm Lưu file ngay.', 'var(--btn-danger)'));
            }
        },
        get(id) {
            const entry = overflow.get(String(id));
            if (entry && entry.pending) return entry.json;
            return localStorage.getItem('proj_content_' + id) || (entry ? entry.json : null);
        },
        remove(id) {
            overflow.delete(String(id));
            localStorage.removeItem('proj_content_' + id);
            run('readwrite', s => s.delete('proj_' + id)).catch(console.error);
        }
    };

    let warned = false;
    async function warnOnce() {
        if (warned) return;
        warned = true;
        if (await run('readonly', s => s.get('warned'))) return;
        showToast('Bộ nhớ trình duyệt đã đầy. Hãy bấm Lưu file để có bản dự phòng.', 'var(--btn-warning)');
        await run('readwrite', s => s.put(true, 'warned'));
    }
    function backup() {
        try {
            localStorage.setItem('translationData', JSON.stringify(data));
            run('readwrite', s => s.delete('current')).catch(console.error);
        } catch (e) {
            const draft = { data, chapterTitle, currentProjectId };
            run('readwrite', s => s.put(draft, 'current'))
                .then(() => warnOnce().catch(console.error))
                .catch(() => showToast('Không tự lưu được! Hãy bấm Lưu file ngay.', 'var(--btn-danger)'));
        }
    }

    for (const name of ['flushSave', 'saveActiveStateToStorage']) {
        const original = window[name];
        if (original) window[name] = (...args) => { original(...args); backup(); };
    }

    window.restoreDraft = async () => {
        try {
            const draft = await run('readonly', s => s.get('current'));
            if (!draft) return;
            data = draft.data.map(r => normalizeRowObject(r));
            chapterTitle = draft.chapterTitle;
            currentProjectId = draft.currentProjectId;
            const input = document.getElementById('chapter-title-input');
            if (input) input.value = chapterTitle;
            renderTable();
        } catch (e) { console.error('Lỗi đọc bản nháp:', e); }
    };
})();
