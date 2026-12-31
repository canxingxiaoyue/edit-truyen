// =========================================================================
// KHUNG TRA TỪ ĐIỂN NHANH ĐA NGUỒN (NAME QT, VIETPHRASE, LẠC VIỆT...)
// TỰ ĐỘNG THU GỌN KHI TRA XONG - KHÔNG CƯỚP FOCUS - ĐỒNG BỘ THEME 100%
// =========================================================================

(function () {
    let dictPanelEl = null;
    let queryInputEl = null;
    let resultsContainerEl = null;
    let lookupDebounce = null;
    let currentQuery = '';
    let isPinned = localStorage.getItem('dict_lookup_pinned') !== 'false';
    let isCollapsed = localStorage.getItem('dict_lookup_collapsed') === 'true';
    let isPointerSelecting = false;
    let selectionSeq = 0;
    const HAN = /[\u3400-\u9fff]/;

    async function queryTV(word) {
        if (!window.TVDict || !HAN.test(word) || word.trim().length > 20) return [];
        try {
            return await window.TVDict.lookup(word.trim());
        } catch (err) {
            console.error(err);
            return [];
        }
    }

    // 1. TỰ ĐỘNG TIÊM CSS GIAO DIỆN KHUNG TRA TỪ ĐIỂN
    (function injectStyles() {
        const STYLE_ID = 'dict-lookup-custom-styles';
        if (document.getElementById(STYLE_ID)) return;

        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            .dict-lookup-panel {
                position: fixed;
                top: 75px;
                right: 20px;
                width: 360px;
                max-width: calc(100vw - 40px);
                max-height: 540px;
                background: var(--header-bg, #ffffff);
                color: var(--text-color, #1e293b);
                border: 1px solid var(--border-color, #cbd5e1);
                border-radius: 12px;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
                display: flex;
                flex-direction: column;
                z-index: 999;
                overflow: hidden;
                font-family: inherit;
                transition: height 0.2s ease, opacity 0.2s ease, transform 0.2s ease;
            }
            .dict-lookup-panel.collapsed {
                height: 44px !important;
                max-height: 44px !important;
            }
            .dict-lookup-panel.collapsed .dict-lookup-body {
                display: none !important;
            }

            .dict-lookup-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 10px 14px;
                background: var(--th-bg, rgba(241, 245, 249, 0.8));
                border-bottom: 1px solid var(--border-color, #cbd5e1);
                user-select: none;
                cursor: pointer; /* Cho phép click để mở */
            }
            .dict-lookup-title {
                display: flex;
                align-items: center;
                gap: 6px;
                font-size: 0.9rem;
                font-weight: 700;
                margin: 0;
                color: var(--text-color, #0f172a);
            }
            .dict-header-actions {
                display: flex;
                align-items: center;
                gap: 4px;
            }
            .btn-dict-ctrl {
                background: transparent;
                border: none;
                color: var(--text-color, #64748b);
                font-size: 13px;
                padding: 4px 6px;
                border-radius: 4px;
                cursor: pointer;
                transition: all 0.15s ease;
                display: inline-flex;
                align-items: center;
                justify-content: center;
            }
            .btn-dict-ctrl:hover {
                background: var(--row-hover, rgba(0, 0, 0, 0.08));
                color: var(--btn-primary, #2563eb);
            }
            .btn-dict-ctrl.active {
                color: #2563eb;
                background: rgba(37, 99, 235, 0.12);
            }

            .dict-lookup-body {
                display: flex;
                flex-direction: column;
                flex: 1;
                overflow: hidden;
                padding: 10px;
                gap: 10px;
                cursor: default;
            }

            .dict-input-wrap {
                display: flex;
                align-items: center;
                gap: 6px;
                background: var(--bg-color, #f8fafc);
                border: 1px solid var(--border-color, #cbd5e1);
                border-radius: 8px;
                padding: 4px 8px;
                transition: border-color 0.15s;
            }
            .dict-input-wrap:focus-within {
                border-color: var(--btn-primary, #3b82f6);
                box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
            }
            .dict-search-input {
                flex: 1;
                border: none;
                background: transparent;
                outline: none;
                font-size: 13.5px;
                color: inherit;
                font-family: inherit;
                padding: 3px 0;
            }
            .btn-dict-action {
                background: none;
                border: none;
                color: var(--text-muted, #94a3b8);
                font-size: 13px;
                cursor: pointer;
                padding: 2px 4px;
                border-radius: 4px;
                line-height: 1;
            }
            .btn-dict-action:hover {
                color: var(--text-color, #0f172a);
            }

            /* KHU VỰC THÔNG TIN TỪ KHÓA - CHO PHÉP BÔI ĐEN CHỮ */
            .dict-word-summary {
                display: flex;
                align-items: baseline;
                gap: 8px;
                padding: 4px 6px;
                border-bottom: 1px dashed var(--border-color, #e2e8f0);
                user-select: text !important;
                -webkit-user-select: text !important;
                cursor: text;
            }
            .dict-word-text {
                font-size: 1.25rem;
                font-weight: 800;
                color: var(--btn-primary, #2563eb);
                user-select: text !important;
                -webkit-user-select: text !important;
            }
            .dict-word-pinyin {
                font-size: 0.85rem;
                color: var(--text-muted, #64748b);
                font-style: italic;
                user-select: text !important;
                -webkit-user-select: text !important;
            }

            .dict-results-scroll {
                flex: 1;
                overflow-y: auto;
                display: flex;
                flex-direction: column;
                gap: 8px;
                padding-right: 4px;
                user-select: text !important;
                -webkit-user-select: text !important;
            }
            .dict-results-scroll::-webkit-scrollbar { width: 6px; }
            .dict-results-scroll::-webkit-scrollbar-thumb {
                background: var(--border-color, #cbd5e1);
                border-radius: 4px;
            }

            /* THẺ KẾT QUẢ TỪ ĐIỂN - CHO PHÉP CHỌN CHỮ VÀ COPY RIÊNG LẺ */
            .dict-entry-card {
                background: var(--bg-color, #f8fafc);
                border: 1px solid var(--border-color, #e2e8f0);
                border-radius: 8px;
                padding: 8px 10px;
                transition: border-color 0.15s;
                user-select: text !important;
                -webkit-user-select: text !important;
                cursor: text;
            }
            .dict-entry-card:hover { border-color: var(--btn-primary, #3b82f6); }
            .dict-entry-card.is-priority {
                border-color: #f59e0b;
                background: rgba(245, 158, 11, 0.05);
            }

            .dict-entry-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-bottom: 6px;
                user-select: none;
            }

            .dict-entry-badge {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                font-size: 11px;
                font-weight: 700;
                padding: 2px 6px;
                border-radius: 4px;
                background: rgba(59, 130, 246, 0.12);
                color: var(--btn-primary, #2563eb);
                user-select: text !important;
                -webkit-user-select: text !important;
            }
            .dict-entry-card.is-priority .dict-entry-badge {
                background: rgba(245, 158, 11, 0.15);
                color: #d97706;
            }

            .btn-copy-card-val {
                background: transparent;
                border: none;
                cursor: pointer;
                font-size: 12px;
                padding: 2px 5px;
                border-radius: 4px;
                color: var(--text-muted, #94a3b8);
                transition: all 0.15s ease;
            }
            .btn-copy-card-val:hover {
                color: var(--btn-primary, #2563eb);
                background: var(--row-hover, rgba(0,0,0,0.06));
            }

            /* VĂN BẢN NGHĨA - BÔI ĐEN VÀ NHẤN CTRL+C BÌNH THƯỜNG */
            .dict-entry-content {
                font-size: 13.5px;
                line-height: 1.6;
                color: var(--text-color, #1e293b);
                white-space: pre-wrap;
                word-break: break-word;
                user-select: text !important;
                -webkit-user-select: text !important;
                cursor: text !important;
            }

            .btn-dict-toggle-trigger {
                background: linear-gradient(135deg, #475569, #334155) !important;
                color: #ffffff !important;
                border: none !important;
            }
            .btn-dict-toggle-trigger:hover {
                background: linear-gradient(135deg, #334155, #1e293b) !important;
                transform: translateY(-1px);
            }
        `;
        document.head.appendChild(style);
    })();

    // Helper: Quản lý trạng thái Thu gọn / Mở rộng đồng bộ
    function setDictCollapseState(collapse) {
        if (!dictPanelEl) return;
        isCollapsed = collapse;
        dictPanelEl.classList.toggle('collapsed', isCollapsed);
        const cBtn = dictPanelEl.querySelector('#btn-dict-collapse');
        if (cBtn) cBtn.innerHTML = isCollapsed ? '<svg class=ic aria-hidden=true><use href=#i-plus></use></svg>' : '<svg class=ic aria-hidden=true><use href=#i-minus></use></svg>';
        localStorage.setItem('dict_lookup_collapsed', String(isCollapsed));
    }

    // 2. LẬP CHỈ MỤC O(1) CHO TỪNG TỆP TỪ ĐIỂN
    function getFileEntryMap(file) {
        if (!file || !file.content) return null;
        if (file._entryMap && file._entryMapVersion === file.updatedAt) {
            return file._entryMap;
        }

        const map = new Map();
        const lines = file.content.replace(/^\uFEFF/, '').split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line || line.charCodeAt(0) === 35) continue;
            const eqIdx = line.indexOf('=');
            if (eqIdx > 0) {
                const k = line.slice(0, eqIdx).trim();
                const v = line.slice(eqIdx + 1).trim();
                if (k && v && !map.has(k)) {
                    map.set(k, v);
                }
            }
        }

        file._entryMap = map;
        file._entryMapVersion = file.updatedAt || Date.now();
        return map;
    }

    // 3. THUẬT TOÁN TRA CỨU ĐA TỪ ĐIỂN
    function queryAllDictionaries(word) {
        if (!word || !word.trim()) return [];
        const cleanWord = word.trim();
        const results = [];

        if (typeof nameQTEngine === 'undefined' || !nameQTEngine.files || nameQTEngine.files.length === 0) {
            return [{
                type: 'empty',
                message: 'Chưa có từ điển nào được nạp. Hãy bấm "Tải Name QT" để nạp từ máy hoặc Google Drive.'
            }];
        }

        const sortedFiles = [...nameQTEngine.files].sort((a, b) => {
            const pA = typeof getDictionaryPriority === 'function' ? getDictionaryPriority(a.fileName) : 0;
            const pB = typeof getDictionaryPriority === 'function' ? getDictionaryPriority(b.fileName) : 0;
            return pB - pA;
        });

        const isChinese = /[\u4e00-\u9fa5]/.test(cleanWord);

        for (const file of sortedFiles) {
            const entryMap = getFileEntryMap(file);
            if (!entryMap) continue;

            if (entryMap.has(cleanWord)) {
                results.push({
                    fileName: file.fileName,
                    keyword: cleanWord,
                    value: entryMap.get(cleanWord),
                    isPriority: (file.fileName || '').toLowerCase().includes('tự sửa')
                });
                continue;
            }

            if (!isChinese && cleanWord.length <= 20) {
                const lowerWord = cleanWord.toLowerCase();
                let foundReverse = false;
                for (const [k, v] of entryMap.entries()) {
                    if (v.toLowerCase() === lowerWord || v.toLowerCase().split(/[,/]/).map(s=>s.trim()).includes(lowerWord)) {
                        results.push({
                            fileName: file.fileName,
                            keyword: k,
                            value: v,
                            isPriority: (file.fileName || '').toLowerCase().includes('tự sửa')
                        });
                        foundReverse = true;
                        break;
                    }
                }
                if (foundReverse) continue;
            }
        }

        return results;
    }

    // Xác minh nhanh mục từ có tồn tại trong từ điển hay không
    function checkHasValidDictionaryEntry(word) {
        if (!word || !word.trim()) return false;
        const clean = word.trim();
        if (clean.includes('\n') || clean.includes('\r')) return false;
        if (/[。！？!?；…\t]/.test(clean)) return false;
        if (clean.length > 25) return false;

        const res = queryAllDictionaries(clean);
        return res && res.length > 0 && res[0].type !== 'empty';
    }

    // 4. ĐỊNH DẠNG VĂN BẢN NGHĨA
    function formatDefinitionText(val, fileName) {
        if (!val) return '';
        let text = val.trim();

        text = text.replace(/\\r\\n/g, '\n')
                   .replace(/\\n/g, '\n')
                   .replace(/\\r/g, '\n')
                   .replace(/\\t/g, '\t');

        const fn = (fileName || '').toLowerCase();

        if (fn.includes('lacviet')) {
            const rawLines = text.split('\n');
            const formattedLines = [];

            for (let i = 0; i < rawLines.length; i++) {
                let line = rawLines[i].replace(/\t/g, '').trim();
                if (!line) continue;

                if (/^[0-9]+[\.\)]\s*/.test(line)) {
                    formattedLines.push('    ' + line);
                } else if (line.startsWith('◆') || line.startsWith('✚') || line.startsWith('+') || line.includes('Hán Việt:')) {
                    if (line.startsWith('+[')) {
                        line = '✚' + line.slice(1);
                    }
                    formattedLines.push(line);
                } else {
                    formattedLines.push('    ' + line);
                }
            }
            return formattedLines.join('\n');
        }

        if (fn.includes('vietphrase') && text.includes('/')) {
            const parts = text.split('/').map(s => s.trim()).filter(Boolean);
            if (parts.length > 1) {
                return parts.map((s, i) => `${i + 1}. ${s}`).join('\n');
            }
        }

        return text;
    }

    // 5. HIỂN THỊ KẾT QUẢ RA GIAO DIỆN KHUNG (TUYỆT ĐỐI KHÔNG CƯỚP FOCUS CỦA Ô)
    async function displayLookupResults(query) {
        currentQuery = query || '';
        
        // Cập nhật giá trị ô input nhưng KHÔNG gọi .focus() hoặc .select()
        if (queryInputEl && queryInputEl.value !== currentQuery) {
            queryInputEl.value = currentQuery;
        }

        if (!resultsContainerEl) return;

        if (!currentQuery) {
            resultsContainerEl.innerHTML = `
                <div style="text-align: center; color: var(--text-muted, #64748b); padding: 30px 10px; font-size: 13px;">
                    <span><svg class=ic aria-hidden=true><use href=#i-mouse-pointer-click></use></svg></span> Bôi đen từ ở cột Raw / Bản QT để tra cứu tức thì,<br>hoặc nhập từ khóa vào ô trên.
                </div>
            `;
            const summaryEl = dictPanelEl.querySelector('#dict-word-summary');
            if (summaryEl) summaryEl.style.display = 'none';
            return;
        }

        const summaryEl = dictPanelEl.querySelector('#dict-word-summary');
        const wordTextEl = dictPanelEl.querySelector('#dict-word-text');
        const pinyinTextEl = dictPanelEl.querySelector('#dict-word-pinyin');

        if (summaryEl && wordTextEl && pinyinTextEl) {
            summaryEl.style.display = 'flex';
            wordTextEl.textContent = currentQuery;
            if (typeof safePinyin === 'function' && /[\u4e00-\u9fa5]/.test(currentQuery)) {
                pinyinTextEl.textContent = `[ ${safePinyin(currentQuery)} ]`;
            } else {
                pinyinTextEl.textContent = '';
            }
        }

        const asked = currentQuery;
        const local = queryAllDictionaries(asked);
        const tv = await queryTV(asked);
        if (asked !== currentQuery) return; // người dùng đã tra từ khác
        const entries = tv.length ? [...local.filter(e => e.type !== 'empty'), ...tv] : local;

        if (entries.length === 0) {
            resultsContainerEl.innerHTML = `
                <div style="text-align: center; color: var(--text-muted, #64748b); padding: 25px 10px; font-size: 13px;">
                    <div><svg class=ic aria-hidden=true><use href=#i-x></use></svg> Không tìm thấy mục từ "<b>${escapeHtml(currentQuery)}</b>"</div>
                    <div style="margin-top: 8px; font-size: 11px;">Bạn có thể bôi đen và nhấn <b><svg class=ic aria-hidden=true><use href=#i-plus></use></svg> Thêm từ</b> để thêm vào từ điển.</div>
                </div>
            `;
            return;
        }

        if (entries[0].type === 'empty') {
            resultsContainerEl.innerHTML = `<div style="color: #b45309; padding: 15px; font-size: 12px;"><svg class=ic aria-hidden=true><use href=#i-triangle-alert></use></svg> ${entries[0].message}</div>`;
            return;
        }

        let html = '';
        entries.forEach((entry) => {
            const formattedVal = formatDefinitionText(entry.value, entry.fileName);
            html += `
                <div class="dict-entry-card ${entry.isPriority ? 'is-priority' : ''}">
                    <div class="dict-entry-header">
                        <span class="dict-entry-badge">
                            <span>${entry.isPriority ? '<svg class=ic aria-hidden=true><use href=#i-star></use></svg>' : '<svg class=ic aria-hidden=true><use href=#i-book-open></use></svg>'}</span>
                            <span>${escapeHtml(entry.fileName)}</span>
                            ${entry.keyword !== currentQuery ? `<span style="opacity:0.8;">(${escapeHtml(entry.keyword)})</span>` : ''}
                        </span>
                        <button type="button" class="btn-copy-card-val" title="Sao chép toàn bộ mục nghĩa này" data-val="${escapeHtml(formattedVal)}"><svg class=ic aria-hidden=true><use href=#i-copy></use></svg></button>
                    </div>
                    <div class="dict-entry-content">${escapeHtml(formattedVal)}</div>
                </div>
            `;
        });

        resultsContainerEl.innerHTML = html;

        // Gán sự kiện nút copy icon
        resultsContainerEl.querySelectorAll('.btn-copy-card-val').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const valToCopy = btn.dataset.val || '';
                if (valToCopy && navigator.clipboard) {
                    navigator.clipboard.writeText(valToCopy);
                    if (typeof showToast === 'function') {
                        showToast(`Đã copy toàn bộ nghĩa!`, 'var(--btn-success)');
                    }
                }
            });
        });
    }

    // 6. KHỞI TẠO KHUNG TRA TỪ ĐIỂN
    function createDictLookupPanel() {
        if (document.getElementById('dict-lookup-panel')) return;

        dictPanelEl = document.createElement('div');
        dictPanelEl.id = 'dict-lookup-panel';
        dictPanelEl.className = `dict-lookup-panel ${isCollapsed ? 'collapsed' : ''}`;

        dictPanelEl.innerHTML = `
            <div class="dict-lookup-header" title="Nhấn để mở rộng khung tra từ điển">
                <h4 class="dict-lookup-title">
                    <span><svg class=ic aria-hidden=true><use href=#i-book-open></use></svg></span> Tra từ điển
                </h4>
                <div class="dict-header-actions">
                    <button type="button" class="btn-dict-ctrl ${isPinned ? 'active' : ''}" id="btn-dict-pin" title="${isPinned ? 'Bỏ ghim' : 'Ghim vị trí (Khung sẽ luôn mở)'}"><svg class=ic aria-hidden=true><use href=#i-pin></use></svg></button>
                    <button type="button" class="btn-dict-ctrl" id="btn-dict-collapse" title="${isCollapsed ? 'Mở rộng' : 'Thu gọn'}">${isCollapsed ? '<svg class=ic aria-hidden=true><use href=#i-plus></use></svg>' : '<svg class=ic aria-hidden=true><use href=#i-minus></use></svg>'}</button>
                    <button type="button" class="btn-dict-ctrl" id="btn-dict-close" title="Ẩn khung">&times;</button>
                </div>
            </div>
            <div class="dict-lookup-body">
                <div class="dict-input-wrap">
                    <span style="font-size: 13px; color: gray;"><svg class=ic aria-hidden=true><use href=#i-search></use></svg></span>
                    <input type="text" id="dict-query-input" class="dict-search-input" placeholder="Nhập chữ Hán hoặc nghĩa Việt..." autocomplete="off">
                    <button type="button" class="btn-dict-action" id="btn-dict-copy-word" title="Sao chép từ khóa"><svg class=ic aria-hidden=true><use href=#i-copy></use></svg></button>
                    <button type="button" class="btn-dict-action" id="btn-dict-clear" title="Xóa từ khóa">&times;</button>
                </div>
                <div class="dict-word-summary" id="dict-word-summary" style="display: none;">
                    <span class="dict-word-text" id="dict-word-text"></span>
                    <span class="dict-word-pinyin" id="dict-word-pinyin"></span>
                </div>
                <div class="dict-results-scroll" id="dict-results-container"></div>
            </div>
        `;

        document.body.appendChild(dictPanelEl);

        queryInputEl = dictPanelEl.querySelector('#dict-query-input');
        resultsContainerEl = dictPanelEl.querySelector('#dict-results-container');

        // Bật tính năng click vào thanh tiêu đề để mở nhanh khung
        const headerEl = dictPanelEl.querySelector('.dict-lookup-header');
        headerEl.addEventListener('click', (e) => {
            if (e.target.closest('.btn-dict-ctrl')) return; // Bỏ qua nếu bấm trúng nút
            if (isCollapsed) setDictCollapseState(false);
        });

        queryInputEl.addEventListener('input', (e) => {
            clearTimeout(lookupDebounce);
            lookupDebounce = setTimeout(() => {
                displayLookupResults(e.target.value);
            }, 180);
        });

        dictPanelEl.querySelector('#btn-dict-clear').addEventListener('click', () => {
            if (queryInputEl) queryInputEl.value = '';
            displayLookupResults('');
            queryInputEl?.focus();
        });

        dictPanelEl.querySelector('#btn-dict-copy-word').addEventListener('click', () => {
            if (currentQuery && navigator.clipboard) {
                navigator.clipboard.writeText(currentQuery);
                if (typeof showToast === 'function') showToast(`Đã copy từ khóa: "${currentQuery}"`, 'var(--btn-info)');
            }
        });

        const pinBtn = dictPanelEl.querySelector('#btn-dict-pin');
        pinBtn.addEventListener('click', () => {
            isPinned = !isPinned;
            pinBtn.classList.toggle('active', isPinned);
            localStorage.setItem('dict_lookup_pinned', String(isPinned));
        });

        const collapseBtn = dictPanelEl.querySelector('#btn-dict-collapse');
        collapseBtn.addEventListener('click', () => {
            setDictCollapseState(!isCollapsed);
        });

        dictPanelEl.querySelector('#btn-dict-close').addEventListener('click', () => {
            dictPanelEl.style.display = 'none';
        });

        displayLookupResults('');
    }

    // 7. XỬ LÝ TRA CỨU & TỰ ĐỘNG THU GỌN KHI TRA XONG
    async function processSelectedTextLookup(clickedInsideDict = false) {
        if (isPointerSelecting) return;
        const seq = ++selectionSeq;

        // Hàm tiện ích: Tự động thu gọn khung từ điển
        const tryAutoCollapse = () => {
            if (isPinned || isCollapsed || clickedInsideDict) return;
            if (dictPanelEl && dictPanelEl.style.display !== 'none') {
                setDictCollapseState(true);
            }
        };

        const selection = window.getSelection();
        // Nếu click ra ngoài bảng, hoặc vùng chọn bị xóa (thao tác khác)
        if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
            tryAutoCollapse();
            return;
        }

        const rawText = selection.toString();
        let selectedText = rawText.trim().replace(/^[\s\p{P}+]+|[\s\p{P}+]+$/gu, '');
        if (!selectedText) {
            tryAutoCollapse();
            return;
        }

        const range = selection.getRangeAt(0);
        const container = range.commonAncestorContainer;
        const node = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
        if (!node) {
            tryAutoCollapse();
            return;
        }

        // Bỏ qua nếu đang bôi đen bên trong chính khung tra từ điển để copy nghĩa
        if (dictPanelEl && dictPanelEl.contains(node)) return;

        // QUY TẮC 1: Chỉ tự động tra khi bôi đen ở 2 cột Raw và Bản QT
        const targetCell = node.closest('td[data-col]');
        if (!targetCell) {
            tryAutoCollapse();
            return;
        }

        const colName = targetCell.dataset.col;
        if (colName !== 'raw' && colName !== 'qt') {
            tryAutoCollapse();
            return;
        }

        // Bôi đen ở cột Bản QT: tra bằng chữ Hán gốc tương ứng ở cột Raw, không dùng chữ Việt
        if (colName === 'qt') {
            const hanText = (typeof getRawTextForQTSelection === 'function') ? getRawTextForQTSelection() : '';
            selectedText = hanText.trim().replace(/^[\s\p{P}+]+|[\s\p{P}+]+$/gu, '');
            if (!selectedText) {
                tryAutoCollapse();
                return;
            }
        }

        // QUY TẮC 2: Bỏ qua khi người dùng chọn câu dài, đoạn văn hoặc nhấn Ctrl+C
        if (rawText.includes('\n') || rawText.includes('\r') || /[。！？!?；…\t]/.test(selectedText) || selectedText.length > 20) {
            tryAutoCollapse();
            return;
        }

        // QUY TẮC 3: Kiểm tra mục từ hợp lệ trước khi quyết định mở khung
        const found = checkHasValidDictionaryEntry(selectedText) || (await queryTV(selectedText)).length > 0;
        if (seq !== selectionSeq) return;
        if (!found) {
            // Không có trong từ điển -> Không mở, tự động thu gọn khung cũ
            tryAutoCollapse();
            return;
        }

        // ================= HỢP LỆ: MỞ KHUNG TỪ ĐIỂN =================
        if (!dictPanelEl) createDictLookupPanel();

        if (dictPanelEl.style.display === 'none') {
            dictPanelEl.style.display = 'flex';
        }
        if (isCollapsed) {
            setDictCollapseState(false);
        }

        displayLookupResults(selectedText);
    }

    // 8. NÚT BẬT/TẮT TRÊN THANH CÔNG CỤ
    function ensureToolbarButton() {
        if (document.getElementById('btn-toggle-dict-panel')) return;
        const targetAnchor = document.getElementById('btn-open-nameqt-modal');
        if (!targetAnchor || !targetAnchor.parentNode) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'btn-toggle-dict-panel';
        btn.className = 'tb btn-dict-toggle-trigger';
        btn.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-book-open"></use></svg><span class="tb-label">Từ điển</span>';
        btn.dataset.tip = 'Bật / tắt khung tra từ điển';
        btn.setAttribute('aria-label', 'Tra từ điển');

        btn.addEventListener('click', () => {
            if (!dictPanelEl) createDictLookupPanel();
            if (dictPanelEl.style.display === 'none') {
                dictPanelEl.style.display = 'flex';
                setDictCollapseState(false);
                if (currentQuery) displayLookupResults(currentQuery);
            } else {
                dictPanelEl.style.display = 'none';
            }
        });

        targetAnchor.parentNode.insertBefore(btn, targetAnchor.nextSibling);
    }

    function escapeHtml(str) {
        if (!str) return '';
        return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // 9. KHỞI CHẠY HỆ THỐNG
    function initDictionaryLookupModule() {
        createDictLookupPanel();
        ensureToolbarButton();

        // 1. Dành cho Desktop (Chuột)
        document.addEventListener('mousedown', () => { isPointerSelecting = true; });
        document.addEventListener('mouseup', (e) => {
            isPointerSelecting = false;
            clearTimeout(lookupDebounce);
            lookupDebounce = setTimeout(() => {
                const clickedInsideDict = dictPanelEl && dictPanelEl.contains(e.target);
                processSelectedTextLookup(clickedInsideDict);
            }, 150);
        });

        // 2. Dành cho Mobile (Chạm giữ để chọn chữ)
        document.addEventListener('touchstart', () => { isPointerSelecting = true; }, { passive: true });
        document.addEventListener('touchend', (e) => {
            isPointerSelecting = false;
            clearTimeout(lookupDebounce);
            lookupDebounce = setTimeout(() => {
                const touchedInsideDict = dictPanelEl && dictPanelEl.contains(e.target);
                processSelectedTextLookup(touchedInsideDict);
            }, 250);
        }, { passive: true });

        // 3. Dành cho Bàn phím (Shift + Mũi tên)
        document.addEventListener('keyup', (e) => {
            if (e.shiftKey || e.key.startsWith('Arrow')) {
                clearTimeout(lookupDebounce);
                lookupDebounce = setTimeout(() => {
                    processSelectedTextLookup(false);
                }, 200);
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initDictionaryLookupModule);
    } else {
        initDictionaryLookupModule();
    }

    window.lookupWordInDictionary = function (word) {
        if (!dictPanelEl) createDictLookupPanel();
        dictPanelEl.style.display = 'flex';
        displayLookupResults(word);
    };
})();