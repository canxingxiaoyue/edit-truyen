// =========================================================================
// KHÔNG GIAN BIÊN TẬP (lớp giao diện bổ sung, không đổi cấu trúc dữ liệu)
// Chỉ thêm khóa LocalStorage mới: ws_col_widths, ws_row_mode
// =========================================================================
(() => {
    const WIDTH_KEY = 'ws_col_widths';
    const MODE_KEY = 'ws_row_mode';
    const MIN_W = 60, BATCH_W = 45;
    const $ = id => document.getElementById(id);
    const store = {
        get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
        set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
    };
    const isDesktop = () => window.innerWidth > 768;
    let container, table, tbody, widths = null;

    // ---------- ĐỘ RỘNG CỘT ----------
    const headers = () => Array.from(table.querySelectorAll('th[data-wscol]'));
    const batchOn = () => !!table.querySelector('th.batch-select-cell') && table.querySelector('th.batch-select-cell').style.display !== 'none';

    function loadWidths() {
        try {
            const w = JSON.parse(store.get(WIDTH_KEY));
            return w && columns.every(c => Number.isFinite(w[c])) ? w : null;
        } catch (e) { return null; }
    }
    // Độ rộng được lưu như tỉ lệ, nên bảng luôn vừa khung dù phóng to hay thu nhỏ
    function applyWidths() {
        const custom = widths && isDesktop();
        const total = custom ? columns.reduce((s, c) => s + widths[c], 0) : 0;
        headers().forEach(th => { th.style.width = custom ? (widths[th.dataset.wscol] * 100 / total).toFixed(3) + '%' : ''; });
        measure();
    }
    function measure() {
        const raw = table.querySelector('th[data-wscol="raw"]');
        const extra = batchOn() ? BATCH_W : 0;
        container.style.setProperty('--ws-batch-w', extra + 'px');
        if (raw && raw.offsetWidth) {
            container.style.setProperty('--ws-raw-w', raw.offsetWidth + extra + 'px');
            container.style.setProperty('--ws-head-h', raw.offsetHeight + 'px');
        }
    }
    function snapshot() {
        const w = {};
        headers().forEach(th => { w[th.dataset.wscol] = Math.round(th.offsetWidth); });
        return w;
    }
    // Cột kéo rộng ra thì cột bên cạnh hẹp lại, tổng bề ngang không đổi
    function setWidth(col, value, save) {
        const w = snapshot();
        const i = columns.indexOf(col);
        const next = columns[i + 1] || columns[i - 1];
        const pair = w[col] + w[next];
        w[col] = Math.round(Math.max(MIN_W, Math.min(pair - MIN_W, value)));
        w[next] = pair - w[col];
        widths = w;
        applyWidths();
        if (save) store.set(WIDTH_KEY, JSON.stringify(widths));
    }

    // Đo dòng dài nhất của từng ô; lấy phân vị 90 để một ô quá dài không kéo giãn cả cột
    function contentWidth(col, ctx) {
        const list = [];
        for (const row of data) {
            const text = String(row[col] || '')
                .replace(/<sup[^>]*fn-marker[^>]*>.*?<\/sup>/gi, '')
                .replace(/<(br|\/div|\/p)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&\w+;/g, 'x');
            if (!text.trim()) continue;
            list.push(Math.max(...text.split('\n').map(line => ctx.measureText(line.slice(0, 300)).width)));
        }
        if (!list.length) return 140;
        list.sort((a, b) => a - b);
        return Math.min(560, Math.max(140, list[Math.floor((list.length - 1) * 0.9)] + 26));
    }
    function autoFit(only) {
        if (!isDesktop()) return;
        syncActiveCellToData();
        const ctx = document.createElement('canvas').getContext('2d');
        const sample = tbody.querySelector('.cell-content') || document.body;
        const cs = getComputedStyle(sample);
        ctx.font = `${cs.fontSize} ${cs.fontFamily}`;
        if (only) return setWidth(only, contentWidth(only, ctx), true);
        const w = {};
        columns.forEach(c => { w[c] = contentWidth(c, ctx); });
        // Chia bề rộng khung theo tỉ lệ nội dung để thấy đủ 6 cột; cột không nhỏ hơn MIN_W
        const room = container.clientWidth - (batchOn() ? BATCH_W : 0);
        const sum = columns.reduce((s, c) => s + w[c], 0);
        columns.forEach(c => { w[c] = Math.max(MIN_W, Math.floor(w[c] * room / sum)); });
        widths = w;
        applyWidths();
        store.set(WIDTH_KEY, JSON.stringify(widths));
    }
    function resetWidths() {
        widths = null;
        store.set(WIDTH_KEY, null);
        applyWidths();
    }
    function initResizers() {
        headers().forEach(th => {
            const col = th.dataset.wscol;
            const grip = document.createElement('div');
            grip.className = 'ws-resizer';
            grip.tabIndex = 0;
            grip.setAttribute('role', 'separator');
            grip.setAttribute('aria-orientation', 'vertical');
            grip.setAttribute('aria-label', 'Đổi độ rộng cột');
            grip.dataset.tip = 'Kéo để đổi độ rộng, nhấp đúp để tự căn';
            th.appendChild(grip);
            grip.addEventListener('pointerdown', e => {
                if (e.button !== 0) return;
                e.preventDefault();
                const startX = e.clientX, startW = th.offsetWidth;
                let frame = 0, x = startX, moved = false;
                grip.setPointerCapture(e.pointerId);
                grip.classList.add('dragging');
                document.body.classList.add('ws-resizing');
                const move = ev => {
                    x = ev.clientX;
                    moved = true;
                    if (!frame) frame = requestAnimationFrame(() => { frame = 0; setWidth(col, startW + x - startX); });
                };
                const up = () => {
                    cancelAnimationFrame(frame);
                    grip.removeEventListener('pointermove', move);
                    grip.removeEventListener('lostpointercapture', up);
                    grip.classList.remove('dragging');
                    document.body.classList.remove('ws-resizing');
                    if (moved) setWidth(col, startW + x - startX, true);
                };
                grip.addEventListener('pointermove', move);
                grip.addEventListener('lostpointercapture', up);
            });
            grip.addEventListener('dblclick', () => autoFit(col));
            grip.addEventListener('keydown', e => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                setWidth(col, th.offsetWidth + (e.key === 'ArrowRight' ? 20 : -20), true);
            });
        });
    }

    // ---------- CHIỀU CAO HÀNG ----------
    const rowMode = () => document.body.dataset.wsRows;
    function markClipped(tr) {
        const compact = rowMode() === 'compact';
        const parts = Array.from(tr.querySelectorAll('.cell-content'));
        const flags = parts.map(el => compact && !tr.classList.contains('ws-open') && el.scrollHeight > el.clientHeight + 2);
        parts.forEach((el, i) => el.classList.toggle('ws-clipped', flags[i]));
    }
    function markAllClipped() {
        // Đọc hết kích thước trước rồi mới ghi, tránh tính lại bố cục liên tục
        const compact = rowMode() === 'compact';
        const parts = Array.from(tbody.querySelectorAll('.cell-content'));
        const flags = parts.map(el => compact && !el.closest('tr').classList.contains('ws-open') && el.scrollHeight > el.clientHeight + 2);
        parts.forEach((el, i) => el.classList.toggle('ws-clipped', flags[i]));
    }
    function openRow(tr) {
        if (tr.classList.contains('ws-open')) return;
        const scroller = isDesktop() ? container : document.scrollingElement;
        const before = tr.getBoundingClientRect().top;
        tbody.querySelectorAll('tr.ws-open').forEach(old => {
            old.classList.remove('ws-open');
            if (rowMode() === 'compact') {
                old.querySelectorAll('.cell-content, .cell-footnotes-area').forEach(el => { el.scrollTop = 0; });
                markClipped(old);
            }
        });
        tr.classList.add('ws-open');
        if (rowMode() === 'compact') {
            markClipped(tr);
            scroller.scrollTop += tr.getBoundingClientRect().top - before; // giữ hàng đang bấm đứng yên
        }
    }
    function setRowMode(mode) {
        if (!['auto', 'fixed', 'compact'].includes(mode)) mode = 'auto';
        // Giữ nguyên hàng đang nhìn thấy khi đổi chế độ
        const top = container.getBoundingClientRect().top + (parseInt(container.style.getPropertyValue('--ws-head-h'), 10) || 0);
        const anchor = Array.from(tbody.rows).find(tr => tr.getBoundingClientRect().bottom > top + 4);
        const before = anchor ? anchor.getBoundingClientRect().top : 0;
        document.body.dataset.wsRows = mode;
        store.set(MODE_KEY, mode);
        document.querySelectorAll('[data-row-mode]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.rowMode === mode)));
        tbody.querySelectorAll('.cell-content, .cell-footnotes-area').forEach(el => { el.scrollTop = 0; });
        markAllClipped();
        if (anchor) container.scrollTop += anchor.getBoundingClientRect().top - before;
    }

    // ---------- CON TRỎ: giữ nguyên khi bảng được vẽ lại ----------
    const CELL = '.cell-content, .fn-note-editor';
    function caretOffset(el) {
        const sel = window.getSelection();
        if (!sel.rangeCount || !el.contains(sel.anchorNode)) return null;
        const r = document.createRange();
        r.selectNodeContents(el);
        r.setEnd(sel.anchorNode, sel.anchorOffset);
        return r.toString().length;
    }
    function placeCaret(el, offset) {
        el.focus({ preventScroll: true });
        const sel = window.getSelection();
        const r = document.createRange();
        r.selectNodeContents(el);
        r.collapse(false);
        if (offset !== null && offset !== undefined) {
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            let left = offset, node;
            while ((node = walker.nextNode())) {
                if (left <= node.length) { r.setStart(node, left); r.collapse(true); break; }
                left -= node.length;
            }
        }
        sel.removeAllRanges();
        sel.addRange(r);
    }
    function rememberFocus() {
        const el = document.activeElement?.closest?.(CELL);
        if (!el || !tbody.contains(el)) return null;
        const tr = el.closest('tr');
        return {
            rowId: active?.rowId,
            col: el.closest('td').dataset.col, fnId: el.dataset.fnId || null, offset: caretOffset(el)
        };
    }
    function restoreFocus(memo) {
        if (!memo) return;
        const index = data.findIndex(r => r.id === memo.rowId); // hàng không còn thì không chọn hàng khác thay
        const td = tbody.rows[index]?.querySelector(`td[data-col="${memo.col}"]`);
        const el = td && ((memo.fnId && td.querySelector(`.fn-note-editor[data-fn-id="${memo.fnId}"]`)) || td.querySelector('.cell-content'));
        if (el) placeCaret(el, memo.offset);
    }

    // Hàng/ô đang chọn được nhớ theo id, nên không lệch khi thêm, xóa hàng hay mở dự án khác
    let active = null;
    function syncActiveIndex() {
        if (!active) { currentRowIndex = -1; return; }
        currentRowIndex = data.findIndex(r => r.id === active.rowId);
        if (currentRowIndex < 0) active = null;
        selectedRowIndices = currentRowIndex < 0 ? [] : [currentRowIndex];
    }
    function showActiveCell() {
        if (active) tbody.rows[currentRowIndex]?.querySelector(`td[data-col="${active.col}"]`)?.classList.add('ws-selected');
    }

    // Bọc các hàm vẽ lại có sẵn: giữ vị trí cuộn, con trỏ, trạng thái thu gọn
    function wrapExisting() {
        const render = window.renderTable;
        window.renderTable = function (...args) {
            const x = container.scrollLeft, y = container.scrollTop;
            const memo = rememberFocus();
            syncActiveIndex();
            const result = render.apply(this, args);
            markAllClipped();
            applyWidths();
            container.scrollLeft = x;
            container.scrollTop = y;
            restoreFocus(memo);
            showActiveCell();
            return result;
        };
        const batch = window.toggleBatchDeleteMode;
        window.toggleBatchDeleteMode = function (...args) {
            const result = batch.apply(this, args);
            applyWidths();
            return result;
        };
    }

    // ---------- BÀN PHÍM & TRẠNG THÁI Ô ----------
    function initCells() {
        // Tab / Shift+Tab. Popup chính tả bắt phím ở pha capture nên luôn được ưu tiên.
        tbody.addEventListener('keydown', e => {
            if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
            const td = e.target.closest('td[data-col]');
            if (!td) return;
            const cells = Array.from(tbody.querySelectorAll('td[data-col] > .cell-content'));
            let i = cells.indexOf(td.querySelector('.cell-content')) + (e.shiftKey ? -1 : 1);
            const step = e.shiftKey ? -1 : 1;
            while (cells[i] && !cells[i].getClientRects().length) i += step;
            if (!cells[i]) return; // ô đầu/cuối bảng: để trình duyệt đưa focus ra ngoài
            e.preventDefault();
            placeCaret(cells[i]);
            cells[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
        tbody.addEventListener('focusin', e => {
            const td = e.target.closest('td[data-col]');
            if (!td) return;
            tbody.querySelectorAll('.ws-selected, .ws-editing').forEach(el => el.classList.remove('ws-selected', 'ws-editing'));
            td.classList.add('ws-selected');
            active = { rowId: data[td.parentElement.dataset.index]?.id, col: td.dataset.col };
            openRow(td.parentElement);
        });
        tbody.addEventListener('input', e => e.target.closest('td[data-col]')?.classList.add('ws-editing'));
        tbody.addEventListener('focusout', e => e.target.closest('td[data-col]')?.classList.remove('ws-editing'));
        // Bấm vào khoảng trống trong ô cũng đặt con trỏ vào ô đó
        tbody.addEventListener('mousedown', e => {
            if (e.button !== 0 || !e.target.matches('td[data-col]') || $('btn-toggle-batch')?.classList.contains('active')) return;
            const el = e.target.querySelector('.cell-content');
            if (el) { e.preventDefault(); placeCaret(el); }
        });
    }

    // ---------- ĐỊNH DẠNG ----------
    let lastRange = null;
    function initFormatting() {
        document.addEventListener('selectionchange', () => {
            const sel = window.getSelection();
            const node = sel.rangeCount && sel.anchorNode;
            const el = node && (node.nodeType === 3 ? node.parentElement : node);
            if (el && el.closest('#table-body .cell-content, #table-body .fn-note-editor')) lastRange = sel.getRangeAt(0).cloneRange();
        });
        // Bấm nút không được lấy mất con trỏ trong ô (nếu mất, định dạng sẽ không được lưu)
        ['btn-undo', 'btn-redo', 'btn-bold', 'btn-italic', 'btn-underline', 'btn-add-footnote', 'btn-menu-format',
            'btn-clear-hilite', 'btn-align-left', 'btn-align-center', 'btn-align-right', 'btn-clear-format']
            .forEach(id => $(id)?.addEventListener('mousedown', e => e.preventDefault()));
        // Ô chọn màu / danh sách chiếm focus: trả lại vùng chọn trước khi lệnh định dạng chạy
        const restore = e => {
            if (!['ribbon-forecolor', 'ribbon-hilitecolor', 'ribbon-case'].includes(e.target.id)) return;
            if (!lastRange || !lastRange.startContainer.isConnected) return;
            const range = lastRange.cloneRange();
            const node = range.startContainer;
            (node.nodeType === 3 ? node.parentElement : node).closest(CELL)?.focus({ preventScroll: true });
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        };
        document.addEventListener('input', restore, true);
        document.addEventListener('change', restore, true);
        $('btn-clear-hilite')?.addEventListener('click', () => execFormat('hiliteColor', 'transparent'));
        $('ribbon-case')?.addEventListener('change', e => {
            const kind = e.target.value;
            e.target.value = '';
            if (kind) changeCase(kind);
        });
    }
    function changeCase(kind) {
        const sel = window.getSelection();
        const range = sel.rangeCount ? sel.getRangeAt(0) : null;
        const node = range && range.commonAncestorContainer;
        const el = node && (node.nodeType === 3 ? node.parentElement : node).closest(CELL);
        if (!el || !tbody.contains(el) || range.collapsed) {
            showToast('Hãy bôi đen đoạn chữ cần đổi trong một ô', 'var(--btn-warning)');
            return;
        }
        saveEditorUndoState();
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const parts = [];
        let n;
        while ((n = walker.nextNode())) {
            if (!range.intersectsNode(n) || n.parentElement.closest('sup.fn-marker')) continue;
            const start = n === range.startContainer ? range.startOffset : 0;
            const end = n === range.endContainer ? range.endOffset : n.length;
            if (end > start) parts.push({ n, start, end });
        }
        if (!parts.length) return;
        const lo = s => s.toLocaleLowerCase('vi'), up = s => s.toLocaleUpperCase('vi');
        let sentenceStart = true, wordStart = true;
        const convert = text => {
            if (kind === 'lowercase') return lo(text);
            if (kind === 'uppercase') return up(text);
            if (kind === 'toggle') return Array.from(text, c => c === up(c) ? lo(c) : up(c)).join('');
            if (kind === 'half') return text.replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ');
            if (kind === 'full') return text.replace(/[!-~]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xFEE0)).replace(/ /g, '\u3000');
            return Array.from(text, c => {
                const isLetter = /[\p{L}\p{N}]/u.test(c);
                const capital = isLetter && (kind === 'sentence' ? sentenceStart : wordStart);
                if (isLetter) { sentenceStart = false; wordStart = false; }
                else {
                    if (/[.!?…。！？\n]/.test(c)) sentenceStart = true;
                    if (!/[\p{M}'’]/u.test(c)) wordStart = true;
                }
                return capital ? up(c) : lo(c);
            }).join('');
        };
        const result = document.createRange();
        parts.forEach((p, i) => {
            const out = convert(p.n.data.slice(p.start, p.end).normalize('NFC'));
            p.n.replaceData(p.start, p.end - p.start, out);
            if (i === 0) result.setStart(p.n, p.start);
            if (i === parts.length - 1) result.setEnd(p.n, p.start + out.length);
        });
        sel.removeAllRanges();
        sel.addRange(result);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // ---------- MENU, TOOLTIP, TẬP TRUNG ----------
    function closeMenus() {
        document.querySelectorAll('.ws-menu').forEach(m => { m.hidden = true; });
        document.querySelectorAll('[data-menu]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    }
    function initMenus() {
        document.querySelectorAll('[data-menu]').forEach(btn => btn.addEventListener('click', () => {
            const menu = $(btn.dataset.menu);
            const open = menu.hidden;
            closeMenus();
            if (!open) return;
            menu.hidden = false;
            btn.setAttribute('aria-expanded', 'true');
            const r = btn.getBoundingClientRect();
            menu.style.top = r.bottom + 4 + 'px';
            menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
        }));
        document.addEventListener('pointerdown', e => { if (!e.target.closest('.ws-menu, [data-menu]')) closeMenus(); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
        window.addEventListener('resize', closeMenus);
        document.querySelectorAll('[data-row-mode]').forEach(b => b.addEventListener('click', () => { setRowMode(b.dataset.rowMode); closeMenus(); }));
        $('btn-cols-fit').addEventListener('click', () => { autoFit(); closeMenus(); });
        $('btn-cols-reset').addEventListener('click', () => { resetWidths(); closeMenus(); });
        $('btn-tb-projects').addEventListener('click', () => $('nav-my-projects')?.click());
    }
    function initTooltips() {
        const tip = document.createElement('div');
        tip.id = 'ws-tip';
        tip.setAttribute('role', 'tooltip');
        tip.hidden = true;
        document.body.appendChild(tip);
        const hide = () => { tip.hidden = true; };
        const show = e => {
            const el = e.target.closest?.('[data-tip]');
            if (!el) return hide();
            tip.textContent = el.dataset.tip;
            tip.hidden = false;
            const r = el.getBoundingClientRect();
            tip.style.left = Math.max(6, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, window.innerWidth - tip.offsetWidth - 6)) + 'px';
            tip.style.top = (r.bottom + 6 + tip.offsetHeight > window.innerHeight ? r.top - tip.offsetHeight - 6 : r.bottom + 6) + 'px';
        };
        document.addEventListener('mouseover', show);
        document.addEventListener('focusin', show);
        document.addEventListener('focusout', hide);
        document.addEventListener('pointerdown', hide);
        window.addEventListener('scroll', hide, true);
    }
    function initFocusMode() {
        const btn = $('btn-focus-mode');
        const toggle = () => {
            const on = document.body.classList.toggle('ws-focus'); // chỉ đổi CSS, không vẽ lại bảng
            btn.setAttribute('aria-pressed', String(on));
            btn.querySelector('.tb-label').textContent = on ? 'Thoát' : 'Tập trung';
            closeMenus();
            measure();
        };
        btn.addEventListener('mousedown', e => e.preventDefault());
        btn.addEventListener('click', toggle);
        document.addEventListener('keydown', e => {
            if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyF' && $('edit-tool-section').classList.contains('active')) {
                e.preventDefault();
                toggle();
            }
        });
    }

    // Khung từ điển mở rộng ở tab biên tập thì bảng nhường chỗ cho nó
    function initDictDock() {
        const panel = $('dict-lookup-panel');
        if (!panel) return;
        const update = () => {
            const docked = panel.style.display !== 'none' && !panel.classList.contains('collapsed');
            document.body.classList.toggle('ws-dict-docked', docked);
            measure();
        };
        new MutationObserver(update).observe(panel, { attributes: true, attributeFilter: ['style', 'class'] });
        update();
    }

    document.addEventListener('DOMContentLoaded', () => {
        container = $('table-container');
        tbody = $('table-body');
        table = container?.querySelector('table');
        if (!table || !tbody) return;
        widths = loadWidths();
        wrapExisting();
        initResizers();
        initCells();
        initFormatting();
        initMenus();
        initTooltips();
        initFocusMode();
        initDictDock();
        setRowMode(store.get(MODE_KEY) || 'auto');
        applyWidths();
        container.addEventListener('scroll', () => container.classList.toggle('ws-scrolled-x', container.scrollLeft > 0), { passive: true });
        window.addEventListener('resize', () => { applyWidths(); markAllClipped(); });
        new ResizeObserver(measure).observe(table.querySelector('th[data-wscol="raw"]'));
        const header = document.querySelector('header');
        new ResizeObserver(() => document.body.style.setProperty('--ws-header-h', header.offsetHeight + 'px')).observe(header);
    });
})();
