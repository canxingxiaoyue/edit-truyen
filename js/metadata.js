// =========================================================================
// QUẢN LÝ THÔNG TIN TRUYỆN (MỤC 2) - TÌM KIẾM ĐỘC LẬP & TEXT TẠO BẢNG CHUYÊN SÂU
// =========================================================================

// 1. SỬ DỤNG TRỰC TIẾP BIẾN ĐÃ KHAI BÁO TỪ js/state.js (CHỐNG LỖI SyntaxError DUPLICATE)
try {
    if (typeof metadata === 'undefined' || !metadata || typeof metadata !== 'object') {
        const rawData = localStorage.getItem('storyMetadata');
        metadata = rawData ? JSON.parse(rawData) : null;
    }
} catch (e) {
    metadata = null;
}

if (!metadata || typeof metadata !== 'object') {
    metadata = {
        title: '',
        characters: [{ c1: '', c2: '', c3: '', c4: '', c5: '' }],
        pronouns: [{ c1: '', c2: '', c3: '', c4: '', c5: '' }],
        terms: [{ c1: '', c2: '', c3: '' }]
    };
}

if (typeof activeInfoRows === 'undefined' || !activeInfoRows) {
    activeInfoRows = { characters: -1, pronouns: -1, terms: -1 };
}
if (typeof metaUndoStack === 'undefined') metaUndoStack = [];
if (typeof metaRedoStack === 'undefined') metaRedoStack = [];
if (typeof metaTypingUndoTimeout === 'undefined') metaTypingUndoTimeout = null;
if (typeof metaIsTyping === 'undefined') metaIsTyping = false;
if (typeof lastMetaHistoryTime === 'undefined') lastMetaHistoryTime = 0;

var searchCharsQuery = '';
var searchPronounsQuery = '';
var searchTermsQuery = '';
var metaSearchQuery = ''; 

// 2. TỰ ĐỘNG TIÊM CSS CHO THANH TÌM KIẾM TỪNG MỤC VÀ MODAL NHẬP VĂN XUÔI
(function injectMetadataStyles() {
    const STYLE_ID = 'metadata-custom-styles';
    let style = document.getElementById(STYLE_ID);
    if (!style) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        document.head.appendChild(style);
    }

    style.textContent = `
        /* Thanh tìm kiếm độc lập từng mục */
        .section-search-bar-wrap { padding: 8px 12px; background: var(--bg-card, #ffffff); border-bottom: 1px solid var(--border-color, #e2e8f0); position: sticky; top: 0; z-index: 5; }
        .section-search-inner { display: flex; align-items: center; gap: 8px; background: var(--bg-input, #f8fafc); border: 1px solid var(--border-color, #cbd5e1); border-radius: 8px; padding: 5px 10px; transition: all 0.15s ease; }
        .section-search-inner:focus-within { border-color: #3b82f6; background: #ffffff; box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15); }
        .section-search-icon { font-size: 13px; color: var(--text-muted, #64748b); user-select: none; }
        .section-search-input, #meta-search-input { flex: 1; border: none; background: transparent; outline: none; font-size: 13.5px; color: inherit; font-family: inherit !important; padding: 2px 0; }
        .section-search-input::placeholder, #meta-search-input::placeholder { font-family: inherit !important; color: var(--text-muted, #94a3b8); opacity: 0.85; }
        .btn-clear-section-search { background: none; border: none; color: var(--text-muted, #94a3b8); font-size: 16px; cursor: pointer; line-height: 1; padding: 0 4px; }
        .btn-clear-section-search:hover { color: #ef4444; }
        .meta-no-result { padding: 20px; text-align: center; font-size: 13px; font-family: inherit !important; color: var(--text-muted, #64748b); background: var(--bg-card, #ffffff); border-radius: 8px; margin: 8px; border: 1px dashed var(--border-color, #cbd5e1); }

        /* Nút Text tạo bảng */
        .btn-prose-import-trigger { background: linear-gradient(135deg, #0284c7, #0369a1) !important; color: #ffffff !important; font-weight: 600 !important; border: none !important; box-shadow: 0 2px 4px rgba(2, 132, 199, 0.25); }
        .btn-prose-import-trigger:hover { background: linear-gradient(135deg, #0369a1, #075985) !important; transform: translateY(-1px); }

        /* Chuyên biệt cho Text Tạo Bảng Modal */
        .prose-textarea-wrap { position: relative; }
        .prose-textarea { width: 100%; height: 210px; box-sizing: border-box; font-family: monospace; font-size: 13px; padding: 10px; border: 2px dashed var(--border-color, #cbd5e1); border-radius: 8px; resize: vertical; outline: none; background: var(--bg-input, #ffffff); color: inherit; transition: all 0.2s; }
        .prose-textarea:focus { border-color: #3b82f6; border-style: solid; box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15); }
        .prose-textarea.drag-over { border-color: #10b981; background: rgba(16, 185, 129, 0.05); }
        
        .btn-clear-textarea { position: absolute; top: 10px; right: 20px; background: rgba(0,0,0,0.4); color: #fff; border: none; padding: 4px 8px; border-radius: 4px; font-size: 11px; cursor: pointer; transition: 0.2s; z-index: 10; }
        .btn-clear-textarea:hover { background: #ef4444; }
        
        .prose-preview-box { max-height: 250px; overflow-y: auto; background: var(--bg-tool-group, rgba(248, 250, 252, 0.9)); border: 1px solid var(--border-color, #e2e8f0); border-radius: 8px; padding: 12px; font-size: 13px; }
        .preview-list { list-style: none; margin: 0 0 10px 10px; padding: 0; }
        .preview-list li { position: relative; padding-left: 12px; margin-bottom: 4px; color: var(--text-color); }
        .preview-list li::before { content: '•'; position: absolute; left: 0; color: #3b82f6; font-weight: bold; }
        .warning-item { cursor: pointer; color: #b45309; padding: 4px; border-radius: 4px; transition: 0.2s; display: block; }
        .warning-item:hover { background: rgba(245, 158, 11, 0.2); }
        .warning-item b { display: inline-block; width: 60px; }

        /* ===== Bảng Thống nhất từ ngữ (3 cột: Từ gốc | Cách dịch | Ghi chú) ===== */
        .term-table { width: 100%; border-collapse: separate; border-spacing: 0 6px; table-layout: fixed; font-size: 0.92rem; }
        .term-table col.tc-src { width: 26%; } .term-table col.tc-vi { width: 30%; } .term-table col.tc-del { width: 38px; }
        .term-table th { position: sticky; top: 0; z-index: 2; text-align: left; padding: 6px 10px; font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; color: var(--info-header-text, #475569); background: var(--info-yellow-bg, #fff2cc); border-radius: 6px; }
        .term-table td { padding: 0 3px; vertical-align: top; background: var(--bg-color, #f8fafc); border-top: 1px solid var(--border-color, #e2e8f0); border-bottom: 1px solid var(--border-color, #e2e8f0); }
        .term-table td:first-child { border-left: 1px solid var(--border-color, #e2e8f0); border-radius: 8px 0 0 8px; padding-left: 6px; }
        .term-table td:last-child { border-right: 1px solid var(--border-color, #e2e8f0); border-radius: 0 8px 8px 0; }
        .term-table tr.term-row { cursor: pointer; }
        .term-table tr.term-row:hover td { border-color: var(--btn-warning, #f59e0b); }
        .term-table tr.term-row.active-info-card td { background: rgba(245, 158, 11, 0.10); border-color: var(--btn-warning, #f59e0b); }
        .term-table .term-cell { margin: 4px 0; }
        .term-table .term-del-cell { text-align: center; vertical-align: middle; padding: 0; }

        /* ===== Khung xem trước trước khi lưu ===== */
        .prose-preview-box { max-height: 46vh; }
        .pv-summary { font-size: 13.5px; margin-bottom: 10px; }
        .pv-warn { color: #b45309; }
        .pv-error { color: #ef4444; font-weight: bold; padding: 10px; }
        .pv-title-row { margin-bottom: 8px; }
        .pv-section { margin-bottom: 10px; border: 1px solid var(--border-color, #e2e8f0); border-radius: 8px; overflow: hidden; }
        .pv-section > summary { cursor: pointer; padding: 7px 12px; font-weight: 700; font-size: 13.5px; user-select: none; color: var(--info-header-text, inherit); }
        .pv-section > :not(summary) { margin: 8px; }
        .pv-green > summary { background: var(--info-green-bg, #e2efda); }
        .pv-pink > summary { background: var(--info-pink-bg, #fce4ec); }
        .pv-yellow > summary { background: var(--info-yellow-bg, #fff2cc); }
        .pv-unclassified > summary { background: rgba(245, 158, 11, 0.25); }
        .pv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px; }
        .pv-card { border: 1px solid var(--border-color, #e2e8f0); border-radius: 8px; padding: 8px 10px; background: var(--bg-color, #f8fafc); }
        .pv-card-h { font-weight: 700; font-size: 13px; margin-bottom: 6px; padding-bottom: 4px; border-bottom: 1px dashed var(--border-color, #e2e8f0); }
        .pv-field { display: flex; flex-direction: column; gap: 2px; margin-bottom: 6px; font-size: 12px; }
        .pv-field > span { font-weight: 600; opacity: .8; }
        .pv-field input, .pv-field textarea, .pv-table input { width: 100%; box-sizing: border-box; padding: 4px 7px; font: inherit; font-size: 13px; color: inherit; background: var(--header-bg, #fff); border: 1px solid var(--border-color, #cbd5e1); border-radius: 6px; outline: none; resize: vertical; }
        .pv-field input:focus, .pv-field textarea:focus, .pv-table input:focus, .pv-un-select:focus { border-color: #3b82f6; box-shadow: 0 0 0 3px rgba(59,130,246,.15); }
        .pv-table { width: calc(100% - 16px); border-collapse: collapse; table-layout: fixed; }
        .pv-table th { text-align: left; font-size: 12px; padding: 4px 6px; }
        .pv-table td { padding: 2px 3px; }
        .pv-un-hint { font-size: 12px; color: gray; margin-bottom: 6px; }
        .pv-un-row { display: flex; gap: 10px; align-items: center; justify-content: space-between; padding: 6px 8px; border: 1px dashed #f59e0b; border-radius: 6px; margin-bottom: 6px; background: rgba(245, 158, 11, 0.06); }
        .pv-un-info { min-width: 0; flex: 1; }
        .pv-un-text { font-size: 13px; word-break: break-word; white-space: pre-wrap; }
        .pv-un-reason { font-size: 11px; color: gray; margin-top: 2px; }
        .pv-un-select { flex: 0 0 210px; max-width: 45%; padding: 5px 6px; font-size: 12.5px; border: 1px solid var(--border-color, #cbd5e1); border-radius: 6px; background: var(--header-bg, #fff); color: inherit; }
        @media (max-width: 640px) {
            .pv-un-row { flex-direction: column; align-items: stretch; }
            .pv-un-select { flex-basis: auto; max-width: 100%; }
            .term-table col.tc-src { width: 30%; } .term-table col.tc-vi { width: 34%; }
        }
    `;
})();

// ================= CÁC HÀM TIỆN ÍCH & QUẢN LÝ DỮ LIỆU =================
function stripAccents(str) { return (str||'').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim(); }
function matchSearch(text, query) {
    if (!query) return true;
    if (!text) return false;
    const tLower = String(text).toLowerCase(); const qLower = query.toLowerCase().trim();
    if (tLower.includes(qLower)) return true;
    return stripAccents(tLower).includes(stripAccents(qLower));
}

function normalizeMetadata(imported) {
    if (!imported) return { title: '', characters: [], pronouns: [], terms: [] };
    return {
        title: imported.title || '',
        characters: (imported.characters || []).map(item => ({ c1: item.c1||item.cn||'', c2: item.c2||item.vi||'', c3: item.c3||item.called||'', c4: item.c4||item.desc||'', c5: item.c5||item.pronoun3||'' })),
        pronouns: (imported.pronouns || []).map(item => ({ c1: item.c1||item.a||'', c2: item.c2||item.b||'', c3: item.c3||item.ab||'', c4: item.c4||item.ba||'', c5: item.c5||item.note||'' })),
        // c1 = Từ gốc, c2 = Cách dịch, c3 = Ghi chú (trường mới, dữ liệu cũ không có c3 vẫn đọc bình thường)
        terms: (imported.terms || []).map(item => ({ c1: item.c1||item.orig||'', c2: item.c2||item.changed||'', c3: item.c3||item.note||'' }))
    };
}

function saveMetadata() { localStorage.setItem('storyMetadata', JSON.stringify(metadata)); }
function updateUndoRedoButtonsState() {
    try {
        const u = document.getElementById('btn-meta-undo'), r = document.getElementById('btn-meta-redo');
        if (u) u.disabled = metaUndoStack.length === 0;
        if (r) r.disabled = metaRedoStack.length === 0;
    } catch(e){}
}
function saveMetaUndoState() {
    const s = JSON.stringify(metadata);
    if (metaUndoStack.length > 0 && metaUndoStack[metaUndoStack.length - 1] === s) return;
    metaUndoStack.push(s); if (metaUndoStack.length > 50) metaUndoStack.shift();
    metaRedoStack = []; updateUndoRedoButtonsState();
}
function handleMetaTypingInput() {
    if (!metaIsTyping) { saveMetaUndoState(); metaIsTyping = true; }
    clearTimeout(metaTypingUndoTimeout);
    metaTypingUndoTimeout = setTimeout(() => { saveMetaUndoState(); metaIsTyping = false; }, 1000);
}
let metaSaveTimeout;
function debounceMetaSave() {
    clearTimeout(metaSaveTimeout);
    metaSaveTimeout = setTimeout(() => {
        saveMetadata();
        if (Date.now() - lastMetaHistoryTime > 15000) { if(typeof pushToCloudHistory === 'function') pushToCloudHistory('meta', metadata); lastMetaHistoryTime = Date.now(); }
    }, 500);
}

function metaUndo() {
    if (metaUndoStack.length === 0) return;
    if (metaIsTyping) { clearTimeout(metaTypingUndoTimeout); saveMetaUndoState(); metaIsTyping = false; }
    const cur = JSON.stringify(metadata);
    let prev = metaUndoStack.pop();
    if (prev === cur && metaUndoStack.length > 0) { metaRedoStack.push(prev); prev = metaUndoStack.pop(); }
    metaRedoStack.push(cur);
    metadata = normalizeMetadata(JSON.parse(prev));
    renderMetadata(); saveMetadata(); updateUndoRedoButtonsState();
    if(typeof showToast === 'function') showToast('Đã hoàn tác', 'var(--btn-info)');
}
function metaRedo() {
    if (metaRedoStack.length === 0) return;
    metaUndoStack.push(JSON.stringify(metadata));
    metadata = normalizeMetadata(JSON.parse(metaRedoStack.pop()));
    renderMetadata(); saveMetadata(); updateUndoRedoButtonsState();
    if(typeof showToast === 'function') showToast('Đã làm lại', 'var(--btn-info)');
}

function selectInfoCard(el, section, originalIndex) {
    el.parentNode.querySelectorAll('.active-info-card').forEach(r => r.classList.remove('active-info-card'));
    el.classList.add('active-info-card');
    activeInfoRows[section] = originalIndex;
}

// ================= RENDER GIAO DIỆN & TÌM KIẾM ĐỘC LẬP TỪNG MỤC =================
function renderMetadata() {
    metadata = normalizeMetadata(metadata);
    const t = document.getElementById('story-title-input'); if (t) t.value = metadata.title || '';
    ensureSectionSearchBars(); ensureProseImportButton();
    renderCharacters(); renderPronouns(); renderTerms();
    updateUndoRedoButtonsState();
}

function ensureSectionSearchBars() {
    const setup = (id, wrapId, ph, queryVar, renderFn) => {
        const body = document.getElementById(id);
        if (body && !document.getElementById(wrapId)) {
            const w = document.createElement('div'); w.className = 'section-search-bar-wrap';
            w.innerHTML = `<div class="section-search-inner"><span class="section-search-icon"><svg class=ic aria-hidden=true><use href=#i-search></use></svg></span><input type="text" id="${wrapId}" class="section-search-input" placeholder="${ph}" autocomplete="off"/><button type="button" id="clr-${wrapId}" class="btn-clear-section-search" style="display:none;" title="Xóa">&times;</button></div>`;
            body.parentNode.insertBefore(w, body);
            const input = w.querySelector(`#${wrapId}`), clr = w.querySelector(`#clr-${wrapId}`);
            input.addEventListener('input', (e) => {
                if (id==='body-characters') searchCharsQuery = e.target.value.trim();
                if (id==='body-pronouns') searchPronounsQuery = e.target.value.trim();
                if (id==='body-terms') searchTermsQuery = e.target.value.trim();
                clr.style.display = e.target.value ? 'inline-block' : 'none'; renderFn();
            });
            clr.addEventListener('click', () => {
                input.value=''; clr.style.display='none';
                if (id==='body-characters') searchCharsQuery = '';
                if (id==='body-pronouns') searchPronounsQuery = '';
                if (id==='body-terms') searchTermsQuery = '';
                renderFn(); input.focus();
            });
        }
    };
    setup('body-characters', 'search-chars-input', 'Tìm nhân vật...', 'searchCharsQuery', renderCharacters);
    setup('body-pronouns', 'search-pronouns-input', 'Tìm xưng hô...', 'searchPronounsQuery', renderPronouns);
    setup('body-terms', 'search-terms-input', 'Tìm từ ngữ...', 'searchTermsQuery', renderTerms);
}

function renderCharacters() {
    const c = document.getElementById('body-characters'); if (!c) return;
    c.innerHTML = ''; let match = 0;
    (metadata.characters||[]).forEach((char, idx) => {
        const q = searchCharsQuery || metaSearchQuery;
        if (q && !matchSearch(char.c1,q) && !matchSearch(char.c2,q) && !matchSearch(char.c3,q) && !matchSearch(char.c4,q) && !matchSearch(char.c5,q)) return;
        match++;
        const div = document.createElement('div'); div.className = `meta-card-block ${activeInfoRows.characters === idx ? 'active-info-card' : ''}`;
        div.onclick = () => selectInfoCard(div, 'characters', idx);
        div.innerHTML = `
            <div class="meta-card-header"><span>Nhân vật ${idx + 1}</span><button class="btn-card-del"><svg class=ic aria-hidden=true><use href=#i-trash-2></use></svg></button></div>
            ${['Tên tiếng Trung:c1', 'Tên tiếng Việt:c2', 'Ngôi thứ 3 người khác gọi:c3', 'Miêu tả nhân vật:c4', 'Ngôi thứ ba:c5'].map(f => {
                const [l, k] = f.split(':'); return `<div class="meta-field-row"><span class="meta-field-label">${l}:</span><div class="meta-field-value" contenteditable="true" data-f="${k}">${char[k]}</div></div>`;
            }).join('')}
        `;
        div.querySelectorAll('.meta-field-value').forEach(el => el.addEventListener('input', e => { metadata.characters[idx][e.target.dataset.f] = e.target.innerHTML; handleMetaTypingInput(); debounceMetaSave(); }));
        div.querySelector('.btn-card-del').addEventListener('click', e => { e.stopPropagation(); deleteCharacterRow(idx); });
        c.appendChild(div);
    });
    if (match===0 && metadata.characters.length>0) c.innerHTML = '<div class="meta-no-result"><svg class=ic aria-hidden=true><use href=#i-search></use></svg> Không tìm thấy nhân vật phù hợp.</div>';
}

function renderPronouns() {
    const c = document.getElementById('body-pronouns'); if (!c) return;
    c.innerHTML = ''; let match = 0;
    (metadata.pronouns||[]).forEach((pro, idx) => {
        const q = searchPronounsQuery || metaSearchQuery;
        if (q && !matchSearch(pro.c1,q) && !matchSearch(pro.c2,q) && !matchSearch(pro.c3,q) && !matchSearch(pro.c4,q) && !matchSearch(pro.c5,q)) return;
        match++;
        const div = document.createElement('div'); div.className = `meta-card-block ${activeInfoRows.pronouns === idx ? 'active-info-card' : ''}`;
        div.onclick = () => selectInfoCard(div, 'pronouns', idx);
        div.innerHTML = `
            <div class="meta-card-header"><span>Cặp xưng hô ${idx + 1}</span><button class="btn-card-del"><svg class=ic aria-hidden=true><use href=#i-trash-2></use></svg></button></div>
            ${['A:c1', 'B:c2', 'A-B:c3', 'B-A:c4', 'Ghi chú:c5'].map(f => {
                const [l, k] = f.split(':'); return `<div class="meta-field-row"><span class="meta-field-label">${l}:</span><div class="meta-field-value" contenteditable="true" data-f="${k}">${pro[k]}</div></div>`;
            }).join('')}
        `;
        div.querySelectorAll('.meta-field-value').forEach(el => el.addEventListener('input', e => { metadata.pronouns[idx][e.target.dataset.f] = e.target.innerHTML; handleMetaTypingInput(); debounceMetaSave(); }));
        div.querySelector('.btn-card-del').addEventListener('click', e => { e.stopPropagation(); deletePronounRow(idx); });
        c.appendChild(div);
    });
    if (match===0 && metadata.pronouns.length>0) c.innerHTML = '<div class="meta-no-result"><svg class=ic aria-hidden=true><use href=#i-search></use></svg> Không tìm thấy cặp xưng hô phù hợp.</div>';
}

function renderTerms() {
    const c = document.getElementById('body-terms'); if (!c) return;
    c.innerHTML = ''; let match = 0;
    const table = document.createElement('table'); table.className = 'term-table';
    table.innerHTML = '<colgroup><col class="tc-src"><col class="tc-vi"><col class="tc-note"><col class="tc-del"></colgroup>'
        + '<thead><tr><th>Từ gốc</th><th>Cách dịch</th><th>Ghi chú</th><th></th></tr></thead>';
    const tbody = document.createElement('tbody'); table.appendChild(tbody);
    (metadata.terms||[]).forEach((term, idx) => {
        const q = searchTermsQuery || metaSearchQuery;
        if (q && !matchSearch(term.c1,q) && !matchSearch(term.c2,q) && !matchSearch(term.c3,q)) return;
        match++;
        const tr = document.createElement('tr'); tr.className = `term-row ${activeInfoRows.terms === idx ? 'active-info-card' : ''}`;
        tr.onclick = () => selectInfoCard(tr, 'terms', idx);
        tr.innerHTML = `
            <td><div class="meta-field-value term-cell" contenteditable="true" data-f="c1">${term.c1||''}</div></td>
            <td><div class="meta-field-value term-cell" contenteditable="true" data-f="c2">${term.c2||''}</div></td>
            <td><div class="meta-field-value term-cell" contenteditable="true" data-f="c3">${term.c3||''}</div></td>
            <td class="term-del-cell"><button class="btn-card-del" title="Xóa thuật ngữ này"><svg class=ic aria-hidden=true><use href=#i-trash-2></use></svg></button></td>
        `;
        tr.querySelectorAll('[contenteditable]').forEach(el => el.addEventListener('input', e => { metadata.terms[idx][e.target.dataset.f] = e.target.innerHTML; handleMetaTypingInput(); debounceMetaSave(); }));
        tr.querySelector('.btn-card-del').addEventListener('click', e => { e.stopPropagation(); deleteTermRow(idx); });
        tbody.appendChild(tr);
    });
    if (match===0 && metadata.terms.length>0) c.innerHTML = '<div class="meta-no-result"><svg class=ic aria-hidden=true><use href=#i-search></use></svg> Không tìm thấy từ ngữ phù hợp.</div>';
    else c.appendChild(table);
}

function addCharacterRow() { saveMetaUndoState(); metadata.characters.push({c1:'',c2:'',c3:'',c4:'',c5:''}); activeInfoRows.characters = metadata.characters.length - 1; debounceMetaSave(); renderCharacters(); const c = document.getElementById('body-characters'); if(c) c.scrollTop = c.scrollHeight; }
function addPronounRow() { saveMetaUndoState(); metadata.pronouns.push({c1:'',c2:'',c3:'',c4:'',c5:''}); activeInfoRows.pronouns = metadata.pronouns.length - 1; debounceMetaSave(); renderPronouns(); const c = document.getElementById('body-pronouns'); if(c) c.scrollTop = c.scrollHeight; }
function addTermRow() { saveMetaUndoState(); metadata.terms.push({c1:'',c2:'',c3:''}); activeInfoRows.terms = metadata.terms.length - 1; debounceMetaSave(); renderTerms(); const c = document.getElementById('body-terms'); if(c) c.scrollTop = c.scrollHeight; }

function deleteCharacterRow(targetIndex = null) {
    const idx = targetIndex !== null ? targetIndex : activeInfoRows.characters;
    if (idx >= 0 && idx < metadata.characters.length && confirm(`Xóa "${metadata.characters[idx].c2 || metadata.characters[idx].c1 || 'Nhân vật '+(idx+1)}"?`)) {
        saveMetaUndoState(); metadata.characters.splice(idx, 1);
        if (metadata.characters.length === 0) metadata.characters.push({c1:'',c2:'',c3:'',c4:'',c5:''});
        activeInfoRows.characters = -1; debounceMetaSave(); renderCharacters();
    }
}
function deletePronounRow(targetIndex = null) {
    const idx = targetIndex !== null ? targetIndex : activeInfoRows.pronouns;
    if (idx >= 0 && idx < metadata.pronouns.length && confirm(`Xóa "${metadata.pronouns[idx].c1 ? metadata.pronouns[idx].c1 + ' - ' + metadata.pronouns[idx].c2 : 'Cặp xưng hô '+(idx+1)}"?`)) {
        saveMetaUndoState(); metadata.pronouns.splice(idx, 1);
        if (metadata.pronouns.length === 0) metadata.pronouns.push({c1:'',c2:'',c3:'',c4:'',c5:''});
        activeInfoRows.pronouns = -1; debounceMetaSave(); renderPronouns();
    }
}
function deleteTermRow(targetIndex = null) {
    const idx = targetIndex !== null ? targetIndex : activeInfoRows.terms;
    if (idx >= 0 && idx < metadata.terms.length && confirm(`Xóa từ ngữ này?`)) {
        saveMetaUndoState(); metadata.terms.splice(idx, 1);
        if (metadata.terms.length === 0) metadata.terms.push({c1:'',c2:'',c3:''});
        activeInfoRows.terms = -1; debounceMetaSave(); renderTerms();
    }
}

// ================= SAO CHÉP TEXT =================
function extractCleanText(val) { const t=document.createElement('div'); t.innerHTML=String(val||'').replace(/<br\s*[\/]?>/gi, ' ').replace(/<\/?[^>]+(>|$)/g, ''); return (t.textContent||t.innerText||'').trim(); }
async function copyTextSafely(text, msg) {
    if(!text) return;
    try {
        if(navigator.clipboard) await navigator.clipboard.writeText(text);
        else { const t = document.createElement('textarea'); t.value=text; document.body.appendChild(t); t.select(); document.execCommand('copy'); document.body.removeChild(t); }
        if(typeof showToast === 'function') showToast(msg, 'var(--btn-success)');
    } catch(e){}
}
function getFormattedCharactersText() {
    const out = ['1. Nhân vật trong truyện', ''];
    let n = 0;
    (metadata.characters||[]).forEach(c => {
        if (![c.c1, c.c2, c.c3, c.c4, c.c5].some(v => extractCleanText(v))) return;
        n++;
        out.push(`Nhân vật ${n}`,
            `- Tên tiếng Trung: ${extractCleanText(c.c1)}`,
            `- Tên tiếng Việt: ${extractCleanText(c.c2)}`,
            `- Ngôi thứ 3 người khác gọi: ${extractCleanText(c.c3)}`,
            `- Miêu tả nhân vật: ${extractCleanText(c.c4)}`,
            `- Ngôi thứ ba: ${extractCleanText(c.c5)}`, '');
    });
    return out.join('\n').trim();
}
function getFormattedPronounsText() {
    const out = ['2. Xưng hô', ''];
    let n = 0;
    (metadata.pronouns||[]).forEach(p => {
        if (![p.c1, p.c2, p.c3, p.c4, p.c5].some(v => extractCleanText(v))) return;
        n++;
        out.push(`Cặp xưng hô ${n}`,
            `- A: ${extractCleanText(p.c1)}`,
            `- B: ${extractCleanText(p.c2)}`,
            `- A-B: ${extractCleanText(p.c3)}`,
            `- B-A: ${extractCleanText(p.c4)}`);
        if (extractCleanText(p.c5)) out.push(`- Ghi chú: ${extractCleanText(p.c5)}`);
        out.push('');
    });
    return out.join('\n').trim();
}
function getFormattedTermsText() {
    const cell = v => extractCleanText(v).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
    const out = ['3. Thống nhất từ ngữ', '', '| Từ gốc | Cách dịch | Ghi chú |', '|---|---|---|'];
    (metadata.terms||[]).forEach(t => {
        if (![t.c1, t.c2, t.c3].some(v => extractCleanText(v))) return;
        out.push(`| ${cell(t.c1)} | ${cell(t.c2)} | ${cell(t.c3)} |`);
    });
    return out.join('\n').trim();
}
function getFormattedAllMetadataText() {
    return [`Tên truyện: ${metadata.title || ''}`, getFormattedCharactersText(), getFormattedPronounsText(), getFormattedTermsText()].join('\n\n');
}
// Bảng thuật ngữ dạng Map(từ gốc -> {vi, note}) để các chức năng xử lý bản dịch có thể ưu tiên tra cứu
function getGlossaryMap() {
    const map = new Map();
    (metadata.terms||[]).forEach(t => {
        const src = extractCleanText(t.c1);
        if (src) map.set(src, { vi: extractCleanText(t.c2), note: extractCleanText(t.c3) });
    });
    return map;
}

// ================= TÍNH NĂNG 2: 📄 TEXT TẠO BẢNG (PARSER MẠNH MẼ - ĐÃ SỬA warnings) =================
// ================= PHÂN TÍCH VĂN BẢN THEO MẪU 3 PHẦN (Nhân vật / Xưng hô / Thống nhất từ ngữ) =================
function escapeHtmlText(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// Chuẩn hóa nhãn để so khớp: bỏ dấu, hạ chữ thường, "3" -> "ba", gộp các kiểu gạch ngang ("A - B", "A–B" -> "a-b")
function normLabel(s) {
    return stripAccents(String(s || '').replace(/\*\*|__|`/g, ''))
        .replace(/\s*[-–—−]\s*/g, '-').replace(/\b3\b/g, 'ba').replace(/\s+/g, ' ').trim();
}

// Nhận diện dòng tiêu đề phân vùng: 1 = Nhân vật, 2 = Xưng hô, 3 = Thống nhất từ ngữ
function detectSectionHeading(t) {
    const s = stripAccents(String(t || '').replace(/[*_`#]/g, '')).replace(/\s+/g, ' ').trim().replace(/[:：]\s*$/, '').trim();
    const body = s.replace(/^(?:phan\s*\d+\s*[:.\-)]*\s*|\d+\s*[.):\-]\s*|[ivx]+\s*[.):]\s*)/, '').trim();
    if (/^nhan vat(?: trong truyen)?$/.test(body)) return 1;
    if (/^(?:bang )?xung ho$/.test(body)) return 2;
    if (/^(?:bang )?(?:thong nhat tu ngu|thuat ngu|tu ngu)$/.test(body)) return 3;
    return 0;
}

function charFieldKey(ln) {
    if (ln.includes('nguoi khac goi')) return 'c3';
    if (ln === 'ten tieng trung') return 'c1';
    if (ln === 'ten tieng viet') return 'c2';
    if (ln === 'mieu ta nhan vat' || ln === 'mieu ta') return 'c4';
    if (ln === 'ngoi thu ba') return 'c5';
    return '';
}
function pronounFieldKey(ln) {
    if (ln === 'a') return 'c1';
    if (ln === 'b') return 'c2';
    if (ln === 'a-b') return 'c3';
    if (ln === 'b-a') return 'c4';
    if (ln === 'ghi chu') return 'c5';
    return '';
}

// Trả về { success, data:{title, characters, pronouns, terms}, unclassified:[{line,text,reason,section,owner,dest}] }
// Giá trị trả về là văn bản thuần (chưa escape HTML); việc escape thực hiện khi ghi vào bảng.
function parseMetadataProse(text) {
    if (!text || !text.trim()) return { success: false, message: 'Nội dung đang trống!' };
    const lines = text.normalize('NFC').replace(/\r\n?/g, '\n').split('\n');
    const blankC = () => ({ c1: '', c2: '', c3: '', c4: '', c5: '' });
    const blankT = () => ({ c1: '', c2: '', c3: '' });
    let title = '', chars = [], pros = [], terms = [], unclassified = [];
    let sec = 0, cChar = null, cPro = null, lastField = '', termCols = null;

    const ownerIdx = () => sec === 1 ? chars.length - 1 : sec === 2 ? pros.length - 1 : sec === 3 ? terms.length - 1 : -1;
    const addUn = (i, txt, reason) => { unclassified.push({ line: i + 1, text: txt, reason, section: sec, owner: ownerIdx(), dest: '' }); lastField = ''; };
    const startChar = () => { cChar = blankC(); chars.push(cChar); lastField = ''; };
    const startPro = () => { cPro = blankC(); pros.push(cPro); lastField = ''; };

    for (let i = 0; i < lines.length; i++) {
        let t = lines[i].replace(/^\uFEFF/, '').replace(/\u00a0/g, ' ').trim().replace(/^#{1,6}\s*/, '');
        if (!t) continue;
        if (/^(?:[-*_=~]\s*){3,}$/.test(t)) continue;                 // đường kẻ ngang ---, ***
        t = t.replace(/\*\*/g, '');
        const tb = t.replace(/^[-*•·+–—]\s*/, '').trim();            // bỏ dấu gạch đầu dòng
        if (!tb) continue;
        const tn = stripAccents(tb);

        // 1) Tiêu đề phân vùng lớn
        const head = detectSectionHeading(tb);
        if (head) { sec = head; cChar = null; cPro = null; lastField = ''; continue; }

        // 2) Tiêu đề từng đối tượng (tự chuyển phân vùng nếu thiếu tiêu đề mục lớn)
        let mh = tn.match(/^nhan vat\s*\d+\s*[:：]?\s*/);
        if (mh) {
            sec = 1; startChar();
            const rest = tb.slice(mh[0].length).trim();
            if (rest) addUn(i, rest, 'Nội dung nằm cùng dòng với tiêu đề "Nhân vật"');
            continue;
        }
        mh = tn.match(/^cap xung ho\s*\d+\s*[:：]?\s*/);
        if (mh) {
            sec = 2; startPro();
            const rest = tb.slice(mh[0].length).trim();
            if (rest) addUn(i, rest, 'Nội dung nằm cùng dòng với tiêu đề "Cặp xưng hô"');
            continue;
        }
        if (/^\|\s*tu goc\s*\|/.test(tn)) { sec = 3; }

        const ci = tb.search(/[:：]/);
        const label = ci >= 0 ? tb.slice(0, ci) : '';
        const val = ci >= 0 ? tb.slice(ci + 1).trim() : '';
        const ln = ci >= 0 ? normLabel(label) : '';

        // 3) Tên truyện
        if (ci >= 0 && (ln === 'ten truyen' || ln === 'truyen')) {
            if (!val) continue;
            if (!title) title = val; else addUn(i, tb, 'Có nhiều hơn một dòng "Tên truyện"');
            continue;
        }

        // Chưa có tiêu đề mục lớn: tự suy ra phân vùng từ nhãn trường đặc trưng
        if (sec === 0 && ci >= 0) {
            if (charFieldKey(ln)) sec = 1;
            else if (['a', 'b', 'a-b', 'b-a'].includes(ln)) sec = 2;
        }

        // 4) Phần 1: Nhân vật
        if (sec === 1) {
            const f = ci >= 0 ? charFieldKey(ln) : '';
            if (f) {
                if (!cChar || (f === 'c1' && cChar.c1 !== '')) startChar();   // tự nhận diện nhân vật mới
                if (cChar[f] !== '') { addUn(i, tb, 'Trường bị lặp trong cùng một nhân vật'); continue; }
                cChar[f] = val; lastField = f; continue;
            }
            if (ci < 0 && cChar && lastField === 'c4') { cChar.c4 = cChar.c4 ? cChar.c4 + '\n' + tb : tb; continue; }  // mô tả nhiều dòng
            addUn(i, tb, ci >= 0 ? `Nhãn trường không xác định: "${label.trim()}"` : 'Dòng không thuộc trường nào của nhân vật');
            continue;
        }

        // 5) Phần 2: Xưng hô (giữ nguyên chiều A-B và B-A, không đảo/gộp)
        if (sec === 2) {
            const f = ci >= 0 ? pronounFieldKey(ln) : '';
            if (f) {
                if (!cPro || (f === 'c1' && cPro.c1 !== '')) startPro();
                if (cPro[f] !== '') { addUn(i, tb, 'Trường bị lặp trong cùng một cặp xưng hô'); continue; }
                cPro[f] = val; lastField = f; continue;
            }
            if (ci < 0 && cPro && lastField === 'c5') { cPro.c5 = cPro.c5 ? cPro.c5 + '\n' + tb : tb; continue; }
            addUn(i, tb, ci >= 0 ? `Nhãn trường không xác định: "${label.trim()}"` : 'Dòng không thuộc trường nào của cặp xưng hô');
            continue;
        }

        // 6) Phần 3: Thống nhất từ ngữ (bảng markdown | tab | "gốc = dịch")
        if (sec === 3) {
            let cells = null;
            if (t.includes('\t')) cells = t.split('\t');
            else if (tb.includes('|')) {
                cells = tb.replace(/\\\|/g, '\u0001').replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map(c => c.replace(/\u0001/g, '|'));
            } else {
                const eq = tb.indexOf('=');
                if (eq > 0) cells = [tb.slice(0, eq), tb.slice(eq + 1)];
            }
            if (!cells) { addUn(i, tb, 'Không đúng dạng bảng (| Từ gốc | Cách dịch | Ghi chú |) hoặc "gốc = dịch"'); continue; }
            cells = cells.map(c => c.trim());
            if (cells.every(c => /^:?-{2,}:?$/.test(c) || c === '')) { if (cells.some(c => c)) continue; }   // dòng kẻ của bảng
            const hdr = cells.map(c => {
                const n = normLabel(c);
                if (/^(tu goc|goc|nguyen van|han tu|tieng trung)$/.test(n)) return 'c1';
                if (/^(cach dich|nghia|dich|nghia\/cach dich|tieng viet)$/.test(n)) return 'c2';
                if (/^(ghi chu|chu thich|note)$/.test(n)) return 'c3';
                return '';
            });
            if (hdr.includes('c1') && hdr.includes('c2')) { termCols = hdr; continue; }   // dòng tiêu đề cột
            const cols = termCols || ['c1', 'c2', 'c3'];
            const item = blankT(), extras = [];
            cells.forEach((v, k) => { const key = cols[k]; if (key) item[key] = v; else if (v) extras.push(v); });
            if (extras.length) item.c3 = [item.c3].concat(extras).filter(Boolean).join(' | ');
            if (!item.c1 && !item.c2 && !item.c3) continue;
            if (!item.c1) { addUn(i, tb, 'Dòng thuật ngữ thiếu "Từ gốc"'); continue; }
            terms.push(item); continue;
        }

        // 7) Ngoài mọi phân vùng
        addUn(i, tb, 'Nằm ngoài các phân vùng 1, 2, 3');
    }

    if (!title && !chars.length && !pros.length && !terms.length) {
        return { success: false, message: 'Định dạng văn bản không khớp với mẫu 3 phần (Nhân vật / Xưng hô / Thống nhất từ ngữ).' };
    }
    return { success: true, data: { title, characters: chars, pronouns: pros, terms }, unclassified };
}

// BẢO ĐẢM GÁN ONCLICK CHO NÚT "📄 Text tạo bảng"
function ensureProseImportButton() {
    let btn = document.getElementById('btn-import-prose-meta');
    if (btn) {
        btn.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-file-text></use></svg> Text tạo bảng';
        btn.title = 'Tự động tạo bảng thông tin từ văn bản';
        btn.onclick = openProseImportModal;
        return;
    }
    const copyAllBtn = document.getElementById('btn-copy-all-meta');
    if (!copyAllBtn) return;
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'btn-import-prose-meta';
    btn.className = `${copyAllBtn.className || ''} btn-prose-import-trigger`;
    btn.style.marginLeft = '8px';
    btn.innerHTML = '<svg class=ic aria-hidden=true><use href=#i-file-text></use></svg> Text tạo bảng';
    btn.title = 'Tự động tạo bảng thông tin từ văn bản';
    btn.onclick = openProseImportModal;
    copyAllBtn.parentNode.insertBefore(btn, copyAllBtn.nextSibling);
}

function scrollToTextareaLine(ta, line) {
    const lines = ta.value.split('\n'); let chars = 0;
    for (let i = 0; i < line - 1; i++) chars += lines[i].length + 1;
    ta.focus(); ta.setSelectionRange(chars, chars + lines[line - 1].length);
}

function mergeData(mode, newData) {
    const blankC = () => ({ c1: '', c2: '', c3: '', c4: '', c5: '' });
    const blankT = () => ({ c1: '', c2: '', c3: '' });
    const hasAny = o => Object.values(o).some(v => v);
    if (mode === 'replace') {
        metadata.title = newData.title || metadata.title;
        metadata.characters = newData.characters.length ? newData.characters : [blankC()];
        metadata.pronouns = newData.pronouns.length ? newData.pronouns : [blankC()];
        metadata.terms = newData.terms.length ? newData.terms : [blankT()];
        return;
    }
    // Nhập bổ sung: chỉ ghi đè bằng giá trị KHÔNG rỗng, không bao giờ xóa dữ liệu/ghi chú đang có
    const fill = (target, src) => Object.keys(src).forEach(k => { if (src[k]) target[k] = src[k]; });
    if (newData.title) metadata.title = newData.title;

    newData.characters.forEach(nc => {
        if (!hasAny(nc)) return;
        const ex = nc.c1 ? metadata.characters.find(c => c.c1 === nc.c1)
                         : (nc.c2 ? metadata.characters.find(c => !c.c1 && c.c2 === nc.c2) : null);
        if (ex) fill(ex, nc); else metadata.characters.push(nc);
    });
    newData.pronouns.forEach(np => {
        if (!hasAny(np)) return;
        // Khớp theo đúng thứ tự (A, B): cặp (B, A) là một cặp khác, không tự đảo hay gộp
        const ex = (np.c1 && np.c2) ? metadata.pronouns.find(p => p.c1 === np.c1 && p.c2 === np.c2) : null;
        if (ex) fill(ex, np); else metadata.pronouns.push(np);
    });
    newData.terms.forEach(nt => {
        if (!hasAny(nt)) return;
        const ex = nt.c1 ? metadata.terms.find(t => t.c1 === nt.c1) : null;
        if (ex) fill(ex, nt); else metadata.terms.push(nt);
    });

    if (metadata.characters.length > 1 && !hasAny(metadata.characters[0])) metadata.characters.shift();
    if (metadata.pronouns.length > 1 && !hasAny(metadata.pronouns[0])) metadata.pronouns.shift();
    if (metadata.terms.length > 1 && !hasAny(metadata.terms[0])) metadata.terms.shift();
}

// Gộp các dòng "Chưa phân loại" mà người dùng đã gán đích, rồi escape HTML để ghi vào bảng
function buildFinalProseData(parsed) {
    const d = JSON.parse(JSON.stringify(parsed.data));
    const blank = { c: () => ({ c1: '', c2: '', c3: '', c4: '', c5: '' }), p: () => ({ c1: '', c2: '', c3: '', c4: '', c5: '' }), t: () => ({ c1: '', c2: '', c3: '' }) };
    const arrOf = { c: d.characters, p: d.pronouns, t: d.terms };
    const secOf = { c: 1, p: 2, t: 3 };
    const created = {};
    parsed.unclassified.forEach(u => {
        if (!u.dest) return;
        if (u.dest === 'title') { d.title = d.title ? d.title + ' ' + u.text : u.text; return; }
        const [kind, field] = u.dest.split(':');
        const arr = arrOf[kind]; if (!arr) return;
        let item = (u.section === secOf[kind] && u.owner >= 0 && arr[u.owner]) ? arr[u.owner] : null;
        if (!item) {
            item = (created[kind] && !created[kind][field]) ? created[kind] : null;
            if (!item) { item = blank[kind](); arr.push(item); created[kind] = item; }
        }
        item[field] = item[field] ? item[field] + (field === 'c4' ? '\n' : ' ') + u.text : u.text;
    });
    const esc = o => { Object.keys(o).forEach(k => { o[k] = escapeHtmlText(o[k]); }); return o; };
    d.characters.forEach(esc); d.pronouns.forEach(esc); d.terms.forEach(esc);
    return d;
}

function openProseImportModal() {
    let modal = document.getElementById('modal-import-prose');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-import-prose'; modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-box" style="width: 860px; max-width: 96%; max-height: 94vh; display: flex; flex-direction: column; background: var(--bg-card, #fff); border-radius: 12px; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.3);">
                <div style="padding: 14px 18px; border-bottom: 1px solid var(--border-color); background: var(--header-bg); display: flex; justify-content: space-between; align-items: center;">
                    <h3 style="margin:0; font-size:16px;"><svg class=ic aria-hidden=true><use href=#i-file-text></use></svg> Text tạo bảng thông tin</h3>
                    <button class="btn-close-prose-modal" style="background:none; border:none; font-size:22px; cursor:pointer; color:var(--text-muted);">&times;</button>
                </div>
                <div style="padding: 16px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 12px;">
                    <div style="display:flex; justify-content: space-between; align-items:flex-end; flex-wrap:wrap; gap:8px;">
                        <span style="font-size:13px; color:gray;">Dán toàn bộ nội dung theo mẫu 3 phần (Ctrl+V) hoặc kéo thả file .txt / .md</span>
                        <div style="display:flex; gap:15px; font-size:13px; font-weight:600; color:var(--text-color);">
                            <label style="cursor:pointer;"><input type="radio" name="importMode" value="append" checked> Nhập bổ sung (Cập nhật mục trùng)</label>
                            <label style="cursor:pointer;"><input type="radio" name="importMode" value="replace"> Thay thế toàn bộ</label>
                        </div>
                    </div>
                    <div class="prose-textarea-wrap">
                        <textarea id="prose-import-textarea" class="prose-textarea" placeholder="Dán văn bản có cấu trúc chuẩn vào đây...&#10;&#10;Tên truyện: ...&#10;1. Nhân vật trong truyện&#10;Nhân vật 1&#10;- Tên tiếng Trung: ...&#10;2. Xưng hô&#10;Cặp xưng hô 1&#10;- A: ...&#10;3. Thống nhất từ ngữ&#10;| Từ gốc | Cách dịch | Ghi chú |"></textarea>
                        <button id="btn-clear-textarea" class="btn-clear-textarea" title="Xóa trắng ô nhập liệu"><svg class=ic aria-hidden=true><use href=#i-trash-2></use></svg> Xóa text</button>
                    </div>
                    <div style="display:flex; justify-content: space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span style="font-size:12px; color:gray;">Xem trước &amp; chỉnh sửa bên dưới trước khi lưu. Sửa văn bản gốc sẽ phân tích lại từ đầu.</span>
                        <button id="btn-prose-preview" style="padding: 6px 16px; background:#2563eb; color:#fff; border:none; border-radius:6px; font-weight:600; cursor:pointer; transition:0.15s;"><svg class=ic aria-hidden=true><use href=#i-refresh-cw></use></svg> Phân tích lại</button>
                    </div>
                    <div id="prose-preview-result" class="prose-preview-box" style="display:none;"></div>
                </div>
                <div style="padding: 12px 18px; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; gap: 10px; background: var(--th-bg);">
                    <button class="btn-close-prose-modal" style="padding: 8px 16px; font-weight:600; border: 1px solid #cbd5e1; border-radius: 6px; background: transparent; color: var(--text-color); cursor: pointer;">Hủy</button>
                    <button id="btn-prose-create" disabled style="padding: 8px 20px; font-weight: 600; border: none; border-radius: 6px; background: #10b981; color: #fff; cursor: not-allowed; opacity: 0.5;">Lưu vào bảng</button>
                </div>
            </div>`;
        document.body.appendChild(modal);

        const ta = modal.querySelector('#prose-import-textarea');
        const prvBtn = modal.querySelector('#btn-prose-preview');
        const createBtn = modal.querySelector('#btn-prose-create');
        const resBox = modal.querySelector('#prose-preview-result');
        const clrBtn = modal.querySelector('#btn-clear-textarea');

        let parsed = null;
        let debounce = null;
        const setCreate = on => { createBtn.disabled = !on; createBtn.style.opacity = on ? '1' : '0.5'; createBtn.style.cursor = on ? 'pointer' : 'not-allowed'; };

        const DEST_GROUPS = [
            ['Nhân vật', [['c:c1', 'Tên tiếng Trung'], ['c:c2', 'Tên tiếng Việt'], ['c:c3', 'Ngôi thứ 3 người khác gọi'], ['c:c4', 'Miêu tả nhân vật'], ['c:c5', 'Ngôi thứ ba']]],
            ['Xưng hô', [['p:c1', 'A'], ['p:c2', 'B'], ['p:c3', 'A-B'], ['p:c4', 'B-A'], ['p:c5', 'Ghi chú']]],
            ['Thống nhất từ ngữ', [['t:c1', 'Từ gốc'], ['t:c2', 'Cách dịch'], ['t:c3', 'Ghi chú']]]
        ];
        const OWNER_NAME = { 1: n => `Nhân vật ${n}`, 2: n => `Cặp xưng hô ${n}`, 3: n => `thuật ngữ thứ ${n}` };

        const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
        const mkField = (label, value, onChange, multiline) => {
            const row = el('label', 'pv-field'); row.appendChild(el('span', null, label));
            const inp = document.createElement(multiline ? 'textarea' : 'input');
            if (multiline) inp.rows = 2; else inp.type = 'text';
            inp.value = value || ''; inp.placeholder = '(trống)';
            inp.addEventListener('input', () => onChange(inp.value));
            row.appendChild(inp); return row;
        };
        const mkSection = (titleTxt, count, cls, body) => {
            const d = el('details', `pv-section ${cls}`); d.open = true;
            d.appendChild(el('summary', null, `${titleTxt} (${count})`)); d.appendChild(body); return d;
        };

        const renderPreview = () => {
            const text = ta.value.trim();
            if (!text) { resBox.style.display = 'none'; setCreate(false); parsed = null; return; }
            const res = parseMetadataProse(text);
            resBox.style.display = 'block'; resBox.innerHTML = '';
            if (!res.success) {
                resBox.appendChild(el('div', 'pv-error', '' + res.message));
                setCreate(false); parsed = null; return;
            }
            parsed = res;
            const d = res.data, un = res.unclassified;

            const sum = el('div', 'pv-summary');
            sum.innerHTML = `<b><svg class=ic aria-hidden=true><use href=#i-circle-check></use></svg> Đã phân loại:</b> ${d.title ? 'tên truyện, ' : ''}<b>${d.characters.length}</b> nhân vật · <b>${d.pronouns.length}</b> cặp xưng hô · <b>${d.terms.length}</b> thuật ngữ`
                + (un.length ? ` · <b class="pv-warn">${un.length} dòng chưa phân loại</b>` : '');
            resBox.appendChild(sum);

            // Tên truyện
            const tw = el('div', 'pv-title-row'); tw.appendChild(mkField('Tên truyện', d.title, v => { d.title = v; }));
            resBox.appendChild(tw);

            // Nhân vật
            const cg = el('div', 'pv-grid');
            d.characters.forEach((c, i) => {
                const card = el('div', 'pv-card'); card.appendChild(el('div', 'pv-card-h', `Nhân vật ${i + 1}`));
                [['Tên tiếng Trung', 'c1'], ['Tên tiếng Việt', 'c2'], ['Ngôi thứ 3 người khác gọi', 'c3'], ['Miêu tả nhân vật', 'c4', true], ['Ngôi thứ ba', 'c5']]
                    .forEach(([l, k, ml]) => card.appendChild(mkField(l, c[k], v => { c[k] = v; }, ml)));
                cg.appendChild(card);
            });
            if (d.characters.length) resBox.appendChild(mkSection('1. Nhân vật trong truyện', d.characters.length, 'pv-green', cg));

            // Xưng hô
            const pg = el('div', 'pv-grid');
            d.pronouns.forEach((p, i) => {
                const card = el('div', 'pv-card'); card.appendChild(el('div', 'pv-card-h', `Cặp xưng hô ${i + 1}`));
                [['A', 'c1'], ['B', 'c2'], ['A-B (A gọi B)', 'c3'], ['B-A (B gọi A)', 'c4'], ['Ghi chú', 'c5']]
                    .forEach(([l, k]) => { if (k === 'c5' && !p.c5) return; card.appendChild(mkField(l, p[k], v => { p[k] = v; })); });
                pg.appendChild(card);
            });
            if (d.pronouns.length) resBox.appendChild(mkSection('2. Xưng hô', d.pronouns.length, 'pv-pink', pg));

            // Thống nhất từ ngữ (bảng)
            if (d.terms.length) {
                const tbl = el('table', 'pv-table');
                tbl.innerHTML = '<thead><tr><th>Từ gốc</th><th>Cách dịch</th><th>Ghi chú</th></tr></thead>';
                const tb = document.createElement('tbody');
                d.terms.forEach(t => {
                    const tr = document.createElement('tr');
                    ['c1', 'c2', 'c3'].forEach(k => {
                        const td = document.createElement('td'); const inp = document.createElement('input');
                        inp.type = 'text'; inp.value = t[k] || ''; inp.placeholder = '(trống)';
                        inp.addEventListener('input', () => { t[k] = inp.value; });
                        td.appendChild(inp); tr.appendChild(td);
                    });
                    tb.appendChild(tr);
                });
                tbl.appendChild(tb);
                resBox.appendChild(mkSection('3. Thống nhất từ ngữ', d.terms.length, 'pv-yellow', tbl));
            }

            // Chưa phân loại
            if (un.length) {
                const wrap = el('div', 'pv-un-list');
                wrap.appendChild(el('div', 'pv-un-hint', 'Chọn nơi đưa từng dòng vào. Để "Bỏ qua" nếu không muốn nhập. Dòng được gán vào đúng mục nằm ngay phía trên nó; nếu khác phân vùng thì tạo mục mới.'));
                un.forEach(u => {
                    const row = el('div', 'pv-un-row');
                    const info = el('div', 'pv-un-info');
                    info.appendChild(el('div', 'pv-un-text', u.text));
                    const owner = (u.owner >= 0 && OWNER_NAME[u.section]) ? ` · gần: ${OWNER_NAME[u.section](u.owner + 1)}` : '';
                    info.appendChild(el('div', 'pv-un-reason', `Dòng ${u.line} — ${u.reason}${owner}`));
                    const sel = document.createElement('select'); sel.className = 'pv-un-select';
                    sel.innerHTML = '<option value="">— Bỏ qua (không nhập) —</option><option value="title">Tên truyện</option>';
                    DEST_GROUPS.forEach(([g, opts]) => {
                        const og = document.createElement('optgroup'); og.label = g;
                        opts.forEach(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; og.appendChild(o); });
                        sel.appendChild(og);
                    });
                    sel.addEventListener('change', () => { u.dest = sel.value; });
                    row.appendChild(info); row.appendChild(sel); wrap.appendChild(row);
                });
                resBox.appendChild(mkSection('Chưa phân loại — cần bạn kiểm tra', un.length, 'pv-unclassified', wrap));
            }
            setCreate(true);
        };

        ta.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(renderPreview, 300); });
        prvBtn.onclick = renderPreview;
        clrBtn.onclick = () => { ta.value = ''; renderPreview(); ta.focus(); };

        ta.addEventListener('dragover', e => { e.preventDefault(); ta.classList.add('drag-over'); });
        ta.addEventListener('dragleave', () => ta.classList.remove('drag-over'));
        ta.addEventListener('drop', e => {
            e.preventDefault(); ta.classList.remove('drag-over');
            const file = e.dataTransfer.files[0];
            if (file && (file.name.endsWith('.txt') || file.name.endsWith('.md'))) {
                const reader = new FileReader();
                reader.onload = ev => { ta.value = ev.target.result; renderPreview(); };
                reader.readAsText(file);
            } else if (typeof showToast === 'function') showToast('Chỉ hỗ trợ kéo thả file .txt hoặc .md', 'var(--btn-warning)');
        });

        createBtn.onclick = () => {
            if (!parsed) return;
            const mode = modal.querySelector('input[name="importMode"]:checked').value;
            const pending = parsed.unclassified.filter(u => !u.dest).length;
            if (pending > 0 && !confirm(`Còn ${pending} dòng chưa phân loại sẽ KHÔNG được nhập vào bảng.\n\nBạn có muốn tiếp tục?`)) return;
            if (mode === 'replace' && !confirm("Chế độ THAY THẾ TOÀN BỘ:\nDữ liệu cũ trong tab này sẽ BỊ XÓA HOÀN TOÀN và ghi đè bằng dữ liệu vừa phân tích.\n\nBạn có chắc chắn tiếp tục?")) return;

            saveMetaUndoState();
            mergeData(mode, buildFinalProseData(parsed));
            if (metadata.title) { const ti = document.getElementById('story-title-input'); if (ti) ti.value = metadata.title; }
            saveMetadata();
            renderMetadata();
            lastMetaHistoryTime = 0; debounceMetaSave();   // ghi một mốc lịch sử thông tin truyện

            modal.classList.remove('show');
            if (typeof showToast === 'function') showToast(`Đã nạp thành công (Chế độ: ${mode === 'replace' ? 'Thay thế' : 'Bổ sung'})`, 'var(--btn-success)');
        };

        modal.querySelectorAll('.btn-close-prose-modal').forEach(b => b.onclick = () => modal.classList.remove('show'));
    }

    const m = document.getElementById('modal-import-prose');
    m.classList.add('show');
    m.querySelector('#prose-import-textarea').focus();
}

// ================= RENDER TOÀN BỘ SỰ KIỆN KHỞI TẠO =================
function resetMetadata() {
    if (confirm("Bạn có chắc chắn muốn XÓA TOÀN BỘ thông tin truyện?")) {
        saveMetaUndoState();
        if (typeof addMetaHistoryEntry === 'function') addMetaHistoryEntry();
        metadata = { title: '', characters: [{ c1: '', c2: '', c3: '', c4: '', c5: '' }], pronouns: [{ c1: '', c2: '', c3: '', c4: '', c5: '' }], terms: [{ c1: '', c2: '', c3: '' }] };
        activeInfoRows = { characters: -1, pronouns: -1, terms: -1 };
        saveMetadata(); renderMetadata();
        if (typeof showToast === 'function') showToast('Đã làm mới toàn bộ thông tin truyện!', 'var(--btn-warning)');
    }
}

function exportMetadata() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(metadata, null, 2));
    const dlAnchor = document.createElement('a'); dlAnchor.setAttribute("href", dataStr);
    let safeTitle = metadata.title ? metadata.title.trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_') : "export";
    let fileName = "thong_tin_truyen_" + safeTitle + ".json";
    dlAnchor.setAttribute("download", fileName); dlAnchor.click();
    if(typeof showToast === 'function') showToast(`Đã xuất file [ ${fileName} ]!`, 'var(--btn-success)');
}

function handleMetadataImport(event) {
    const file = event.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
        try {
            const imported = JSON.parse(evt.target.result);
            if (imported && (imported.characters || imported.pronouns || imported.terms)) {
                saveMetaUndoState(); metadata = normalizeMetadata(imported);
                debounceMetaSave(); renderMetadata();
                if (typeof addMetaHistoryEntry === 'function') addMetaHistoryEntry();
                showToast('Nhập thông tin truyện thành công!', 'var(--btn-success)');
            } else alert("Định dạng file không khớp!");
        } catch (err) { alert("Lỗi đọc cấu hình JSON!"); }
    };
    reader.readAsText(file); event.target.value = ''; 
}

function initMetadataEvents() {
    document.getElementById('story-title-input')?.addEventListener('input', (e) => { handleMetaTypingInput(); metadata.title = e.target.value; debounceMetaSave(); });
    
    document.getElementById('btn-add-char')?.addEventListener('click', () => addCharacterRow());
    document.getElementById('btn-add-pro')?.addEventListener('click', () => addPronounRow());
    document.getElementById('btn-add-term')?.addEventListener('click', () => addTermRow());

    const delActive = (key, fn, what) => () => {
        if (activeInfoRows[key] < 0) { if (typeof showToast === 'function') showToast(`Hãy bấm chọn ${what} cần xóa trước`, 'var(--btn-warning)'); return; }
        fn();
    };
    document.getElementById('btn-delete-char')?.addEventListener('click', delActive('characters', deleteCharacterRow, 'một nhân vật'));
    document.getElementById('btn-delete-pro')?.addEventListener('click', delActive('pronouns', deletePronounRow, 'một cặp xưng hô'));
    document.getElementById('btn-delete-term')?.addEventListener('click', delActive('terms', deleteTermRow, 'một thuật ngữ'));

    document.getElementById('btn-meta-undo')?.addEventListener('click', metaUndo);
    document.getElementById('btn-meta-redo')?.addEventListener('click', metaRedo);
    document.getElementById('btn-reset-meta')?.addEventListener('click', resetMetadata);

    document.getElementById('btn-export-meta')?.addEventListener('click', exportMetadata);
    document.getElementById('btn-import-meta')?.addEventListener('click', () => document.getElementById('metadata-file-input')?.click());
    document.getElementById('metadata-file-input')?.addEventListener('change', handleMetadataImport);

    document.getElementById('btn-copy-chars')?.addEventListener('click', () => copyTextSafely(getFormattedCharactersText(), 'Đã sao chép danh sách nhân vật!'));
    document.getElementById('btn-copy-pros')?.addEventListener('click', () => copyTextSafely(getFormattedPronounsText(), 'Đã sao chép danh sách xưng hô!'));
    document.getElementById('btn-copy-terms')?.addEventListener('click', () => copyTextSafely(getFormattedTermsText(), 'Đã sao chép thống nhất từ ngữ!'));
    document.getElementById('btn-copy-all-meta')?.addEventListener('click', () => copyTextSafely(getFormattedAllMetadataText(), 'Đã copy toàn bộ thông tin!'));

    document.getElementById('btn-import-prose-meta')?.addEventListener('click', openProseImportModal);

    document.getElementById('btn-history-meta-show')?.addEventListener('click', () => { if (typeof openHistoryModal === 'function') openHistoryModal('meta'); });

    const searchInput = document.getElementById('meta-search-input');
    const clearSearchBtn = document.getElementById('btn-clear-meta-search');
    searchInput?.addEventListener('input', (e) => {
        metaSearchQuery = e.target.value.trim();
        if (clearSearchBtn) clearSearchBtn.style.display = metaSearchQuery ? 'inline-block' : 'none';
        renderCharacters(); renderPronouns(); renderTerms();
    });
    clearSearchBtn?.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        metaSearchQuery = ''; clearSearchBtn.style.display = 'none';
        renderCharacters(); renderPronouns(); renderTerms(); searchInput?.focus();
    });

    document.addEventListener('click', e => {
        const toggle = e.target.closest('.section-collapse-toggle');
        if(toggle){ const box = toggle.closest('.story-section-box'); if(box) box.classList.toggle('collapsed'); }
    });
}

// 3. GẮN CÁC HÀM ĐIỀU KHIỂN VÀO WINDOW ĐẢM BẢO KHÔNG BAO GIỜ BỊ ReferenceError
window.renderMetadata = renderMetadata;
window.initMetadataEvents = initMetadataEvents;
window.openProseImportModal = openProseImportModal;
window.parseMetadataProse = parseMetadataProse;
window.getGlossaryMap = getGlossaryMap;