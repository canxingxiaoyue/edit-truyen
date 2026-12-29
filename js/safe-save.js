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

    let warned = false;
    function backup() {
        try {
            localStorage.setItem('translationData', JSON.stringify(data));
            run('readwrite', s => s.delete('current')).catch(console.error);
        } catch (e) {
            const draft = { data, chapterTitle, currentProjectId };
            run('readwrite', s => s.put(draft, 'current')).then(() => {
                if (!warned) showToast('Bộ nhớ trình duyệt đã đầy. Hãy bấm Lưu file để có bản dự phòng.', 'var(--btn-warning)');
                warned = true;
            }).catch(() => showToast('Không tự lưu được! Hãy bấm Lưu file ngay.', 'var(--btn-danger)'));
        }
    }

    for (const name of ['flushSave', 'saveActiveStateToStorage']) {
        const original = window[name];
        if (original) window[name] = (...args) => { original(...args); backup(); };
    }

    document.addEventListener('DOMContentLoaded', async () => {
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
    });
})();
