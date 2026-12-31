// =========================================================================
// QUẢN LÝ LỊCH SỬ CLOUD (LIVE SYNC & ĐỒNG BỘ XÓA VỚI GOOGLE DRIVE)
// =========================================================================
let editingFileId = null;

window.appCloudHistory = { editor: [], meta: [] };
let historySyncTimer = null;

function escapeHTML(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

// HÀM TỰ ĐỘNG ĐẨY LỊCH SỬ LÊN GOOGLE DRIVE (CHẠY NGẦM SAU 10S)
function pushToCloudHistory(type, currentData) {
    type = type || 'editor';
    const histArray = window.appCloudHistory[type] || [];
    const currentDataCopy = JSON.parse(JSON.stringify(currentData));

    if (histArray.length > 0 && JSON.stringify(histArray[histArray.length - 1].data) === JSON.stringify(currentDataCopy)) {
        return;
    }

    let rowCount = 0;
    if (type === 'editor') rowCount = currentData.length || 0;
    else rowCount = (currentData.characters?.length || 0) + (currentData.pronouns?.length || 0) + (currentData.terms?.length || 0);

    histArray.push({ timestamp: Date.now(), rowCount: rowCount, data: currentDataCopy });
    window.appCloudHistory[type] = histArray;

    clearTimeout(historySyncTimer);
    historySyncTimer = setTimeout(async () => {
        if (typeof isGDriveConnected === 'function' && isGDriveConnected()) {
            const key = type === 'editor' ? 'translationHistory' : 'metadataHistory';
            if (await gdriveSaveHistoryCloud(type, window.appCloudHistory[type])) localStorage.removeItem(key);
            else try { localStorage.setItem(key, JSON.stringify(window.appCloudHistory[type].slice(-30))); } catch(e) {}
        } else {
            try { localStorage.setItem(type === 'editor' ? 'translationHistory' : 'metadataHistory', JSON.stringify(histArray.slice(-30))); } catch(e) {}
        }
    }, 10000);
}

// HÀM ÉP ĐẨY LỊCH SỬ LÊN DRIVE NGAY LẬP TỨC (DÙNG KHI BẤM LƯU DỰ ÁN)
async function forceSyncHistoryToCloud() {
    clearTimeout(historySyncTimer);
    if (typeof isGDriveConnected === 'function' && isGDriveConnected()) {
        if (window.appCloudHistory.editor.length > 0) {
            if (await gdriveSaveHistoryCloud('editor', window.appCloudHistory.editor)) localStorage.removeItem('translationHistory');
            else try { localStorage.setItem('translationHistory', JSON.stringify(window.appCloudHistory.editor.slice(-30))); } catch(e) {}
        }
        if (window.appCloudHistory.meta.length > 0) {
            if (await gdriveSaveHistoryCloud('meta', window.appCloudHistory.meta)) localStorage.removeItem('metadataHistory');
            else try { localStorage.setItem('metadataHistory', JSON.stringify(window.appCloudHistory.meta.slice(-30))); } catch(e) {}
        }
    } else {
        try {
            if (window.appCloudHistory.editor.length > 0) localStorage.setItem('translationHistory', JSON.stringify(window.appCloudHistory.editor.slice(-30)));
            if (window.appCloudHistory.meta.length > 0) localStorage.setItem('metadataHistory', JSON.stringify(window.appCloudHistory.meta.slice(-30)));
        } catch(e) {}
    }
}

// HÀM KÉO LỊCH SỬ TỪ GOOGLE DRIVE XUỐNG MÁY
async function syncHistoryFromDrive(keepLocal) {
    if (typeof isGDriveConnected !== 'function' || !isGDriveConnected()) {
        try { window.appCloudHistory.editor = JSON.parse(localStorage.getItem('translationHistory')) || []; } catch(e) { window.appCloudHistory.editor = []; }
        try { window.appCloudHistory.meta = JSON.parse(localStorage.getItem('metadataHistory')) || []; } catch(e) { window.appCloudHistory.meta = []; }
        return;
    }
    
    if (typeof showToast === 'function') showToast("Đang đồng bộ Lịch sử từ Google Drive...", "var(--btn-info)");
    
    try {
        const ed = await gdriveLoadHistoryCloud('editor');
        const mt = await gdriveLoadHistoryCloud('meta');
        
        // Sau khi đăng nhập lại: giữ cả các mốc lịch sử tạo trong lúc mất kết nối
        const merge = (remote, local) => {
            if (keepLocal !== true) return remote;
            const seen = new Set(remote.map(h => h.timestamp));
            return remote.concat(local.filter(h => !seen.has(h.timestamp))).sort((a, b) => a.timestamp - b.timestamp);
        };
        if (ed && Array.isArray(ed)) window.appCloudHistory.editor = merge(ed, window.appCloudHistory.editor);
        if (mt && Array.isArray(mt)) window.appCloudHistory.meta = merge(mt, window.appCloudHistory.meta);
        
        if (typeof showToast === 'function') showToast("Đã nạp xong Lịch sử từ Google Drive!", "var(--btn-success)");
        
        const modal = document.getElementById('modal-history');
        if (modal && modal.classList.contains('show')) {
            renderHistoryList(modal.getAttribute('data-type') || 'editor');
        }
    } catch (err) {
        console.warn("Lỗi đồng bộ lịch sử từ Drive:", err);
    }
}

window.addEventListener('load', () => { setTimeout(() => { syncHistoryFromDrive(); }, 3000); });

// HÀM MỞ HỘP THOẠI LỊCH SỬ (ĐÃ FIX: MẶC ĐỊNH 'editor' NẾU THIẾU THAM SỐ)
function openHistoryModal(type) {
    type = type || 'editor';
    const modal = document.getElementById('modal-history');
    if (!modal) return;
    modal.setAttribute('data-type', type);
    renderHistoryList(type);
    modal.classList.add('show');
}

function closeHistoryModal() {
    const modal = document.getElementById('modal-history');
    if (modal) modal.classList.remove('show');
}

// CÁC HÀM XÓA LỊCH SỬ
async function deleteHistoryEntry(type, timestamp) {
    type = type || 'editor';
    if (confirm("Bạn có chắc chắn muốn xóa bản sao lưu này không?")) {
        window.appCloudHistory[type] = (window.appCloudHistory[type] || []).filter(item => item.timestamp !== timestamp);
        renderHistoryList(type); 
        
        if (typeof isGDriveConnected === 'function' && isGDriveConnected()) {
            if (typeof showToast === 'function') showToast("Đang đồng bộ xóa lên Google Drive...", "var(--btn-info)");
            await gdriveSaveHistoryCloud(type, window.appCloudHistory[type]);
            if (typeof showToast === 'function') showToast("Đã xóa và đồng bộ với Google Drive!", "var(--btn-success)");
        } else {
            localStorage.setItem(type === 'editor' ? 'translationHistory' : 'metadataHistory', JSON.stringify(window.appCloudHistory[type].slice(-30)));
            if (typeof showToast === 'function') showToast("Đã xóa bản sao lưu ở máy!", "var(--btn-danger)");
        }
    }
}

async function deleteHistoryByDate(type, dateStr, entriesToDelete) {
    type = type || 'editor';
    if (confirm(`Bạn có muốn XÓA SẠCH toàn bộ lịch sử của ngày "${dateStr}" không?`)) {
        const timestampsToDelete = new Set(entriesToDelete.map(e => e.timestamp));
        window.appCloudHistory[type] = (window.appCloudHistory[type] || []).filter(entry => !timestampsToDelete.has(entry.timestamp));
        renderHistoryList(type); 
        
        if (typeof isGDriveConnected === 'function' && isGDriveConnected()) {
            if (typeof showToast === 'function') showToast("Đang đồng bộ xóa lên Google Drive...", "var(--btn-info)");
            await gdriveSaveHistoryCloud(type, window.appCloudHistory[type]);
            if (typeof showToast === 'function') showToast(`Đã xóa sạch lịch sử ngày ${dateStr} trên Drive!`, "var(--btn-success)");
        } else {
            localStorage.setItem(type === 'editor' ? 'translationHistory' : 'metadataHistory', JSON.stringify(window.appCloudHistory[type].slice(-30)));
            if (typeof showToast === 'function') showToast(`Đã xóa sạch lịch sử ngày ${dateStr}!`, "var(--btn-danger)");
        }
    }
}

async function deleteAllHistory(type) {
    type = type || 'editor';
    if (confirm("NGUY HIỂM: Xóa SẠCH TOÀN BỘ lịch sử hiện có? Hành động này không thể hoàn tác!")) {
        window.appCloudHistory[type] = [];
        renderHistoryList(type); 
        
        if (typeof isGDriveConnected === 'function' && isGDriveConnected()) {
            if (typeof showToast === 'function') showToast("Đang dọn sạch lịch sử trên Google Drive...", "var(--btn-info)");
            await gdriveSaveHistoryCloud(type, []);
            if (typeof showToast === 'function') showToast("Đã dọn sạch toàn bộ lịch sử trên Drive!", "var(--btn-success)");
        } else {
            localStorage.setItem(type === 'editor' ? 'translationHistory' : 'metadataHistory', "[]");
            if (typeof showToast === 'function') showToast("Đã dọn sạch toàn bộ lịch sử ở máy!", "var(--btn-danger)");
        }
    }
}

function renderHistoryList(type) {
    const modal = document.getElementById('modal-history');
    type = type || (modal ? modal.getAttribute('data-type') : 'editor') || 'editor';

    const historyListDiv = document.getElementById('history-list');
    const modalTitle = document.querySelector('#modal-history h3');
    const modalDesc = document.querySelector('#modal-history .modal-desc');
    const modalActions = document.querySelector('#modal-history .modal-actions');
    if (!historyListDiv) return;
    
    let history = window.appCloudHistory[type] || [];
    const isDrive = (typeof isGDriveConnected === 'function' && isGDriveConnected());
    
    if (type === 'editor') {
        if (modalTitle) modalTitle.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-history></use></svg> Lịch sử sửa đổi (Dịch thuật)';
        if (modalDesc) modalDesc.innerHTML = isDrive 
            ? '<svg class=ic aria-hidden=true><use href=#i-cloud></use></svg> <strong>Lịch sử đang được lưu trữ an toàn trên Google Drive. Mọi thao tác xóa đều đồng bộ ngay lập tức!</strong>' 
            : '<strong>Đang lưu tạm ở máy.</strong> Hãy kết nối Google Drive để giải phóng bộ nhớ.';
    } else {
        if (modalTitle) modalTitle.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-history></use></svg> Lịch sử sửa đổi (Thông tin truyện)';
        if (modalDesc) modalDesc.innerHTML = isDrive 
            ? '<svg class=ic aria-hidden=true><use href=#i-cloud></use></svg> <strong>Lịch sử đang được lưu trữ an toàn trên Google Drive. Mọi thao tác xóa đều đồng bộ ngay lập tức!</strong>' 
            : '<strong>Đang lưu tạm ở máy.</strong> Hãy kết nối Google Drive để giải phóng bộ nhớ.';
    }

    if (modalActions) {
        document.getElementById('btn-delete-all-history')?.remove();
        document.getElementById('btn-sync-history-gdrive')?.remove();

        if (isDrive) {
            const btnSync = document.createElement('button');
            btnSync.id = 'btn-sync-history-gdrive';
            btnSync.className = 'btn-tool';
            btnSync.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-refresh-cw></use></svg> Đồng bộ ngay từ Drive';
            btnSync.style.marginRight = 'auto';
            btnSync.style.background = '#10b981';
            btnSync.onclick = () => syncHistoryFromDrive();
            modalActions.insertBefore(btnSync, modalActions.firstChild);
        }

        if (history.length > 0) {
            const btnDelAll = document.createElement('button');
            btnDelAll.id = 'btn-delete-all-history';
            btnDelAll.className = 'btn-danger';
            btnDelAll.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-trash-2></use></svg> Xóa tất cả lịch sử';
            if (!isDrive) btnDelAll.style.marginRight = 'auto';
            btnDelAll.onclick = () => deleteAllHistory(type);
            modalActions.insertBefore(btnDelAll, modalActions.firstChild);
        }
    }

    if (history.length === 0) {
        historyListDiv.innerHTML = '<p style="text-align:center; color:gray; padding: 25px 0; font-style:italic;">Chưa có lịch sử sửa đổi nào được lưu.</p>';
        return;
    }

    let processedHistory = [...history].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    const groups = {};
    const todayLocaleStr = new Date().toLocaleDateString('vi-VN');

    processedHistory.forEach(entry => {
        const ts = Number(entry.timestamp) || Date.now();
        const dateObj = new Date(ts);
        let dateStr = dateObj.toLocaleDateString('vi-VN');
        if (dateStr === todayLocaleStr) dateStr = "Hôm nay (" + dateStr + ")";
        if (!groups[dateStr]) groups[dateStr] = [];
        groups[dateStr].push(entry);
    });

    historyListDiv.innerHTML = '';
    let isFirstGroup = true; 
    
    for (const [dateStr, entries] of Object.entries(groups)) {
        const detailsEl = document.createElement('details');
        detailsEl.className = 'history-date-group';
        if (isFirstGroup) { detailsEl.open = true; isFirstGroup = false; } 

        const summaryEl = document.createElement('summary');
        summaryEl.className = 'history-date-header';
        summaryEl.innerHTML = `<svg class=ic aria-hidden=true><use href=#i-calendar></use></svg> ${dateStr} <span style="font-size:0.8rem; font-weight:normal; color:gray; flex-grow:1;">(${entries.length} bản lưu)</span>`;
        
        const delDateBtn = document.createElement('button');
        delDateBtn.className = 'btn-danger';
        delDateBtn.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-trash-2></use></svg> Xóa ngày này';
        delDateBtn.style.padding = '3px 8px';
        delDateBtn.style.fontSize = '0.75rem';
        delDateBtn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); deleteHistoryByDate(type, dateStr, entries); };
        summaryEl.appendChild(delDateBtn);
        detailsEl.appendChild(summaryEl);

        const itemsWrapper = document.createElement('div');
        itemsWrapper.className = 'history-items-wrapper';

        entries.forEach(entry => {
            const ts = Number(entry.timestamp) || Date.now();
            const date = new Date(ts);
            const timeStr = date.toLocaleTimeString('vi-VN');
            
            const item = document.createElement('div');
            item.className = 'history-item';
            
            const info = document.createElement('div');
            info.innerHTML = `<strong>Lúc ${timeStr}</strong> <span style="font-size:0.8rem; color:gray;">(${entry.rowCount || 0} dòng)</span>`;
            
            const actionDiv = document.createElement('div');
            actionDiv.className = 'history-actions';

            const restoreBtn = document.createElement('button');
            restoreBtn.className = 'btn-add';
            restoreBtn.innerText = 'Khôi phục';
            restoreBtn.style.padding = '4px 8px';
            restoreBtn.onclick = () => {
                if (confirm(`Khôi phục lại phiên bản lúc ${timeStr}?`)) {
                    if (type === 'editor') {
                        if (typeof data !== 'undefined') {
                            data = JSON.parse(JSON.stringify(entry.data));
                        }
                        if (typeof renderTable === 'function') renderTable();
                        pushToCloudHistory('editor', entry.data);
                        if (typeof showToast === 'function') showToast('Khôi phục bản dịch thành công!', 'var(--btn-success)');
                    } else {
                        if (typeof metadata !== 'undefined') {
                            metadata = JSON.parse(JSON.stringify(entry.data));
                        }
                        if (typeof renderMetadata === 'function') renderMetadata();
                        pushToCloudHistory('meta', entry.data);
                        if (typeof showToast === 'function') showToast('Khôi phục thông tin truyện thành công!', 'var(--btn-success)');
                    }
                    document.getElementById('modal-history')?.classList.remove('show');
                }
            };

            const delBtn = document.createElement('button');
            delBtn.className = 'btn-delete';
            delBtn.innerText = 'Xóa';
            delBtn.style.padding = '4px 8px';
            delBtn.onclick = () => deleteHistoryEntry(type, entry.timestamp);

            actionDiv.appendChild(restoreBtn);
            actionDiv.appendChild(delBtn);
            item.appendChild(info);
            item.appendChild(actionDiv); 
            itemsWrapper.appendChild(item);
        });
        detailsEl.appendChild(itemsWrapper);
        historyListDiv.appendChild(detailsEl);
    }
}

// =========================================================================
// RENDER DANH SÁCH FILE NAME QT (TÍCH HỢP ĐỒNG BỘ GOOGLE DRIVE)
// =========================================================================
function renderNameQTFileList() {
    const listContainer = document.getElementById('nameqt-file-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    const files = (typeof nameQTEngine !== 'undefined' && nameQTEngine.files) ? nameQTEngine.files : [];

    const pullDriveDiv = document.createElement('div');
    pullDriveDiv.style.marginBottom = '12px';
    pullDriveDiv.style.textAlign = 'right';
    pullDriveDiv.innerHTML = `<button id="btn-pull-gdrive-nameqt" class="btn-tool" style="background:#059669; color:white; border-radius:8px; padding:6px 14px; font-weight:600; cursor:pointer; box-shadow:0 2px 6px rgba(5,150,105,0.3);"><svg class=ic aria-hidden=true><use href=#i-download></use></svg> Tải Name QT từ Google Drive về máy</button>`;
    listContainer.appendChild(pullDriveDiv);

    if (files.length === 0) {
        const emptyMsg = document.createElement('p');
        emptyMsg.style = 'color:gray; font-size:0.85rem; font-style:italic; text-align:center; padding:10px;';
        emptyMsg.innerHTML = 'Chưa có file Name QT nào trong bộ nhớ máy tính này.';
        listContainer.appendChild(emptyMsg);
    } else {
        files.forEach(file => {
            const item = document.createElement('div');
            item.className = `nameqt-file-item ${file.id === editingFileId ? 'editing' : ''}`;
            
            let ts = file.updatedAt || Date.now();
            if (typeof ts === 'string' && /^\d+$/.test(ts)) ts = Number(ts);
            const dateStr = new Date(ts).toLocaleDateString('vi-VN');

            item.innerHTML = `
                <div class="nameqt-file-info">
                    <span class="nameqt-file-name"><svg class=ic aria-hidden=true><use href=#i-file-text></use></svg> ${escapeHTML(file.fileName || 'Name_QT.txt')}</span>
                    <span class="nameqt-file-meta">${(file.count || 0).toLocaleString('vi-VN')} từ • Sửa lần cuối: ${dateStr}</span>
                </div>
                <div class="nameqt-file-actions">
                    <button class="btn-tool btn-xs btn-push-gdrive-file" data-id="${file.id}" title="Lưu file này lên Google Drive" style="background:#059669; color:white;"><svg class=ic aria-hidden=true><use href=#i-cloud></use></svg> Lên Drive</button>
                    <button class="btn-tool btn-xs btn-edit-file" data-id="${file.id}" title="Chỉnh sửa file này"><svg class=ic aria-hidden=true><use href=#i-pencil></use></svg> Sửa</button>
                    <button class="btn-danger btn-xs btn-del-file" data-id="${file.id}" title="Xóa file này"><svg class=ic aria-hidden=true><use href=#i-trash-2></use></svg> Xóa</button>
                </div>
            `;
            listContainer.appendChild(item);
        });
    }

    document.getElementById('btn-pull-gdrive-nameqt')?.addEventListener('click', async (e) => {
        e.preventDefault();
        if (typeof nameQTEngine !== 'undefined' && nameQTEngine.pullAllFromGDrive) {
            await nameQTEngine.pullAllFromGDrive();
        }
    });

    listContainer.querySelectorAll('.btn-push-gdrive-file').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            const id = e.currentTarget.getAttribute('data-id');
            if (typeof nameQTEngine !== 'undefined' && nameQTEngine.pushFileToGDrive) {
                await nameQTEngine.pushFileToGDrive(id);
            }
        });
    });

    listContainer.querySelectorAll('.btn-edit-file').forEach(btn => {
        btn.addEventListener('click', (e) => startEditingFile(e.currentTarget.getAttribute('data-id')));
    });

    listContainer.querySelectorAll('.btn-del-file').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            const file = nameQTEngine?.files?.find(f => f.id === id);
            if (file && confirm(`Bạn có chắc chắn muốn XÓA file Name "${file.fileName}"?`)) {
                await nameQTEngine.removeFile(id);
                if (editingFileId === id) cancelEditingFile();
                if (typeof showToast === 'function') showToast(`Đã xóa file "${file.fileName}"!`, 'var(--btn-danger)');
                updateNameQTModalUI();
                if (typeof refreshAllQT === 'function') refreshAllQT(false);
            }
        });
    });
}

function startEditingFile(fileId) {
    const file = nameQTEngine?.files?.find(f => f.id === fileId);
    if (!file) return;

    editingFileId = fileId;
    const textInput = document.getElementById('nameqt-text-input');
    const fileNameInput = document.getElementById('nameqt-filename-input');
    const cancelBtn = document.getElementById('btn-cancel-edit-file');
    const updateBtn = document.getElementById('btn-update-nameqt');

    if (textInput) textInput.value = file.content || '';
    if (fileNameInput) { fileNameInput.value = file.fileName || ''; fileNameInput.style.display = 'block'; }
    if (cancelBtn) cancelBtn.style.display = 'inline-flex';
    if (updateBtn) updateBtn.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-save></use></svg> Lưu sửa đổi File';

    renderNameQTFileList();
}

function cancelEditingFile() {
    editingFileId = null;
    const textInput = document.getElementById('nameqt-text-input');
    const fileNameInput = document.getElementById('nameqt-filename-input');
    const cancelBtn = document.getElementById('btn-cancel-edit-file');
    const updateBtn = document.getElementById('btn-update-nameqt');

    if (textInput) textInput.value = '';
    if (fileNameInput) { fileNameInput.value = ''; fileNameInput.style.display = 'none'; }
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (updateBtn) updateBtn.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-check></use></svg> Cập nhật Name QT';

    renderNameQTFileList();
}

function updateNameQTModalUI() {
    const statusText = document.getElementById('nameqt-status');
    const dictSize = typeof nameQTEngine !== 'undefined' && nameQTEngine.dict ? nameQTEngine.dict.size : 0;
    const fileCount = typeof nameQTEngine !== 'undefined' && nameQTEngine.files ? nameQTEngine.files.length : 0;

    if (statusText) {
        statusText.innerHTML = `Hiện có: <strong style="color:var(--btn-primary); font-size:1.1rem;">${dictSize.toLocaleString('vi-VN')}</strong> từ (từ ${fileCount} file) trong từ điển.`;
    }
    renderNameQTFileList();
}

function openNameQTModal() {
    cancelEditingFile();
    updateNameQTModalUI();
    const modal = document.getElementById('modal-nameqt');
    if (modal) modal.classList.add('show');
}

// =========================================================================
// KHỞI TẠO CÁC SỰ KIỆN CHO TẤT CẢ CÁC MODAL (NAME QT & LỊCH SỬ)
// =========================================================================
function initNameQTModalEvents() {
    document.getElementById('btn-open-nameqt-modal')?.addEventListener('click', (e) => { e.preventDefault(); openNameQTModal(); });
    document.getElementById('btn-close-nameqt-modal')?.addEventListener('click', () => document.getElementById('modal-nameqt')?.classList.remove('show'));
    document.getElementById('btn-cancel-edit-file')?.addEventListener('click', cancelEditingFile);

    document.getElementById('btn-update-nameqt')?.addEventListener('click', async () => {
        const fileInput = document.getElementById('nameqt-file-input');
        const file = fileInput?.files[0];
        const rawText = document.getElementById('nameqt-text-input')?.value.trim() || '';
        let customFileName = document.getElementById('nameqt-filename-input')?.value.trim();

        if (!file && !rawText) { 
            if (typeof showToast === 'function') showToast('Vui lòng chọn file .txt hoặc dán nội dung Name!', 'var(--btn-warning)'); 
            return; 
        }

        let nameToUse = customFileName || (file ? file.name : (editingFileId ? 'File_chinh_sua.txt' : 'Name_tu_bo_sung.txt'));
        
        if (typeof nameQTEngine !== 'undefined' && nameQTEngine.files) {
            const existingFiles = nameQTEngine.files.filter(f => f.id !== editingFileId);
            const existingFileNames = existingFiles.map(f => f.fileName);

            const isDuplicate = existingFileNames.some(n => n.toLowerCase().trim() === nameToUse.toLowerCase().trim());
            if (isDuplicate) {
                let base = nameToUse;
                let ext = '';
                const lastDot = nameToUse.lastIndexOf('.');
                if (lastDot > 0 && lastDot < nameToUse.length - 1) {
                    base = nameToUse.substring(0, lastDot);
                    ext = nameToUse.substring(lastDot);
                }
                const cleanedBase = base.replace(/\s*\(\d+\)$/, '').trim();
                let stt = 1;
                let candidateTitle = `${cleanedBase} (${stt})`;
                let candidateFileName = `${candidateTitle}${ext}`;

                while (existingFileNames.some(n => n.toLowerCase().trim() === candidateFileName.toLowerCase().trim())) {
                    stt++;
                    candidateTitle = `${cleanedBase} (${stt})`;
                    candidateFileName = `${candidateTitle}${ext}`;
                }

                const confirmMsg = `Báo lặp rồi! Tên "${base}" đã tồn tại. Bạn có muốn thay Name bằng "${candidateTitle}" không?`;
                const userAgreed = confirm(confirmMsg);

                if (userAgreed) {
                    nameToUse = candidateFileName;
                } else {
                    if (typeof showToast === 'function') showToast(`Đã hủy thao tác để giữ nguyên dữ liệu gốc!`, 'var(--btn-warning)');
                    return; 
                }
            }
        }

        let updatedCount = 0;

        if (file) {
            const reader = new FileReader();
            reader.onload = async function(e) {
                if (typeof nameQTEngine !== 'undefined') {
                    updatedCount = await nameQTEngine.addOrUpdateFile(nameToUse, e.target.result, editingFileId);
                }
                finishUpdate();
            };
            reader.readAsText(file, 'UTF-8');
        } else {
            const fileIdToUse = editingFileId;
            if (typeof nameQTEngine !== 'undefined') {
                updatedCount = await nameQTEngine.addOrUpdateFile(nameToUse, rawText, fileIdToUse);
            }
            finishUpdate();
        }

        function finishUpdate() {
            if (typeof showToast === 'function') showToast(`Đã lưu thành công ${updatedCount.toLocaleString('vi-VN')} từ vào file "${nameToUse}"!`, 'var(--btn-success)');
            cancelEditingFile(); 
            updateNameQTModalUI();
            if (typeof refreshAllQT === 'function') refreshAllQT(false);
            document.getElementById('modal-nameqt')?.classList.remove('show');
        }
    });

    document.getElementById('btn-reset-nameqt')?.addEventListener('click', async () => {
        if (confirm("Bạn có chắc chắn muốn XÓA TOÀN BỘ tất cả các file Name QT khỏi bộ nhớ không?")) {
            if (typeof nameQTEngine !== 'undefined') await nameQTEngine.clearStorage();
            if (typeof showToast === 'function') showToast('Đã xóa sạch toàn bộ từ điển Name QT!', 'var(--btn-danger)');
            cancelEditingFile(); updateNameQTModalUI();
            if (typeof refreshAllQT === 'function') refreshAllQT(true);
            document.getElementById('modal-nameqt')?.classList.remove('show');
        }
    });
}

// BỔ SUNG: KHỞI TẠO RIÊNG SỰ KIỆN CHO CẢ 2 NÚT LỊCH SỬ
function initHistoryModalEvents() {
    // 1. Nút Lịch sử ở Tab 1 (Dịch thuật)
    document.getElementById('btn-history-show')?.addEventListener('click', (e) => {
        e.preventDefault();
        openHistoryModal('editor');
    });

    // 2. Nút Lịch sử ở Tab 2 (Thông tin truyện)
    document.getElementById('btn-history-meta-show')?.addEventListener('click', (e) => {
        e.preventDefault();
        openHistoryModal('meta');
    });

    // Nút đóng modal lịch sử
    document.getElementById('btn-close-history')?.addEventListener('click', (e) => {
        e.preventDefault();
        closeHistoryModal();
    });
}

// CƠ CHẾ BẢO VỆ DỰ PHÒNG: BẮT SỰ KIỆN CLICK TOÀN CỤC CHO CẢ 3 MODAL
document.addEventListener('click', (e) => {
    // Nút mở Name QT
    if (e.target && (e.target.id === 'btn-open-nameqt-modal' || e.target.closest('#btn-open-nameqt-modal'))) {
        e.preventDefault();
        openNameQTModal();
        return;
    }

    // Nút mở Lịch sử dịch (Tab 1)
    if (e.target && (e.target.id === 'btn-history-show' || e.target.closest('#btn-history-show'))) {
        e.preventDefault();
        openHistoryModal('editor');
        return;
    }

    // Nút mở Lịch sử thông tin (Tab 2)
    if (e.target && (e.target.id === 'btn-history-meta-show' || e.target.closest('#btn-history-meta-show'))) {
        e.preventDefault();
        openHistoryModal('meta');
        return;
    }
});

// ĐÓNG MODAL KHI CLICK RA NGOÀI VÙNG ĐỆM HOẶC BẤM NÚT HỦY/ĐÓNG
window.addEventListener('click', (e) => {
    const modalReplace = document.getElementById('modal-replace');
    const modalHistory = document.getElementById('modal-history');
    const modalNameQT = document.getElementById('modal-nameqt');

    if (e.target === modalReplace) modalReplace?.classList.remove('show');
    if (e.target === modalHistory) modalHistory?.classList.remove('show');
    if (e.target === modalNameQT) modalNameQT?.classList.remove('show');
    
    if (e.target.id === 'btn-close-history' || e.target.closest('#btn-close-history')) {
        modalHistory?.classList.remove('show');
    }
    if (e.target.id === 'btn-close-modal' || e.target.closest('#btn-close-modal')) {
        modalReplace?.classList.remove('show');
    }
    if (e.target.id === 'btn-close-nameqt-modal' || e.target.closest('#btn-close-nameqt-modal')) {
        modalNameQT?.classList.remove('show');
    }
});

// XUẤT CÁC HÀM RA WINDOW ĐỂ GỌI TOÀN CỤC
window.openHistoryModal = openHistoryModal;
window.closeHistoryModal = closeHistoryModal;
window.renderHistoryList = renderHistoryList;
window.syncHistoryFromDrive = syncHistoryFromDrive;
window.pushToCloudHistory = pushToCloudHistory;
window.forceSyncHistoryToCloud = forceSyncHistoryToCloud;
window.initHistoryModalEvents = initHistoryModalEvents;
window.initNameQTModalEvents = initNameQTModalEvents;
window.openNameQTModal = openNameQTModal;

// TỰ ĐỘNG CHẠY KHI TẢI FILE
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        initHistoryModalEvents();
        initNameQTModalEvents();
    });
} else {
    initHistoryModalEvents();
    initNameQTModalEvents();
}