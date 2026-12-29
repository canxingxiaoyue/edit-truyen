// Chế độ đọc: chỉ hiển thị cột Bản bê ta (khóa 'edit'), không sửa dữ liệu gốc
document.addEventListener('DOMContentLoaded', () => {
    const openBtn = document.getElementById('btn-reading-mode');
    if (!openBtn) return;
    const KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'SUP', 'SUB', 'BR', 'DIV', 'P']);
    const icon = n => `<svg class=ic aria-hidden=true><use href=#i-${n}></use></svg>`;

    const view = document.createElement('div');
    view.id = 'reading-view';
    view.hidden = true;
    view.innerHTML = `
        <div class="rv-bar">
            <button type="button" data-act="back">${icon('file-pen')} Quay lại biên tập</button>
            <button type="button" data-act="down" title="Giảm cỡ chữ">A-</button>
            <button type="button" data-act="up" title="Tăng cỡ chữ">A+</button>
            <span class="rv-selects"></span>
            <button type="button" data-act="full">${icon('maximize-2')} Toàn màn hình</button>
            <span class="rv-pos">0%</span>
            <div class="rv-progress"></div>
        </div>
        <div class="rv-scroll" tabindex="0"><article class="rv-page"></article></div>`;
    document.body.appendChild(view);
    const scroller = view.querySelector('.rv-scroll');
    const page = view.querySelector('.rv-page');

    // Bản sao hai ô chọn font và giao diện, điều khiển chính ô gốc
    const selects = ['font-family', 'theme-select'].map(id => {
        const src = document.getElementById(id);
        if (!src) return null;
        const copy = src.cloneNode(true);
        copy.removeAttribute('id');
        copy.addEventListener('change', () => {
            src.value = copy.value;
            src.dispatchEvent(new Event('change', { bubbles: true }));
        });
        view.querySelector('.rv-selects').appendChild(copy);
        return [src, copy];
    }).filter(Boolean);

    // Lọc định dạng: giữ đậm/nghiêng/gạch chân/xuống dòng, bỏ mọi thuộc tính
    function clean(html) {
        const out = document.createDocumentFragment();
        const walk = (from, to) => from.childNodes.forEach(n => {
            if (n.nodeType === 3) to.append(n.textContent);
            else if (n.nodeType === 1 && !['SCRIPT', 'STYLE'].includes(n.tagName)) {
                const el = KEEP.has(n.tagName) ? document.createElement(n.tagName) : null;
                if (el) to.appendChild(el);
                walk(n, el || to);
            }
        });
        walk(new DOMParser().parseFromString(html || '', 'text/html').body, out);
        return out;
    }

    function add(tag, text, cls) {
        const el = document.createElement(tag);
        el.textContent = text;
        if (cls) el.className = cls;
        page.appendChild(el);
        return el;
    }

    function render() {
        page.textContent = '';
        add('h1', document.getElementById('chapter-title-input')?.value.trim() || 'Chưa đặt tên chương');
        const notes = [];
        let count = 0;
        data.forEach((row, i) => {
            if (!clean(row.edit).textContent.trim()) return;
            // Sửa trực tiếp: giữ nguyên HTML của ô để không mất định dạng và chú thích
            const para = add('div', '', 'rv-para');
            para.innerHTML = cellOf(i)?.innerHTML ?? row.edit;
            para.contentEditable = 'true';
            para.spellcheck = false;
            para.dataset.col = 'edit';
            para.dataset.row = i;
            count++;
            (row.footnotes || []).filter(f => f.col === 'edit').forEach(f => notes.push(f));
        });
        if (!count) add('p', 'Cột Bản bê ta chưa có nội dung.');
        if (notes.length) {
            add('h2', 'Chú giải');
            notes.forEach(f => {
                const el = add('div', `[${f.num}] `, 'rv-note');
                el.appendChild(clean(f.note));
            });
        }
    }

    const cellOf = i => document.querySelector(`#table-body tr[data-index="${i}"] td[data-col="edit"] .cell-content`);

    // Đưa chữ vừa sửa vào đúng ô Bản bê ta, để bảng lo việc lưu và Lịch sử như khi gõ trong bảng
    page.addEventListener('input', e => {
        const para = e.target.closest('.rv-para');
        const cell = para && cellOf(para.dataset.row);
        if (!cell) return;
        cell.innerHTML = para.innerHTML;
        cell.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Dán chữ thuần, không kéo theo định dạng lạ
    page.addEventListener('paste', e => {
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    });

    function progress() {
        const max = scroller.scrollHeight - scroller.clientHeight;
        const pct = max > 0 ? Math.min(100, Math.round(scroller.scrollTop / max * 100)) : 100;
        view.querySelector('.rv-pos').textContent = pct + '%';
        view.querySelector('.rv-progress').style.width = pct + '%';
    }

    let locked = [];
    function open() {
        document.activeElement?.blur();
        render();
        selects.forEach(([src, copy]) => copy.value = src.value);
        // Khóa phần biên tập phía sau, không render lại bảng nên giữ nguyên vị trí cuộn
        locked = [...document.body.children].filter(el => el !== view && !el.inert);
        locked.forEach(el => el.inert = true);
        view.hidden = false;
        scroller.scrollTop = 0;
        scroller.focus();
        progress();
    }
    function close() {
        view.hidden = true;
        locked.forEach(el => el.inert = false);
        if (document.fullscreenElement) document.exitFullscreen();
    }

    openBtn.addEventListener('click', open);
    scroller.addEventListener('scroll', progress, { passive: true });
    view.addEventListener('click', e => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'back') close();
        if (act === 'up' || act === 'down') {
            document.getElementById('btn-font-' + act)?.click();
            progress();
        }
        if (act === 'full') {
            if (document.fullscreenElement) document.exitFullscreen();
            else document.documentElement.requestFullscreen?.();
        }
    });
    // Chặn phím tắt biên tập khi đang đọc
    window.addEventListener('keydown', e => {
        if (view.hidden) return;
        const editing = !!e.target.closest?.('.rv-para');
        const mod = e.ctrlKey || e.metaKey || e.altKey;
        // Gõ bình thường trong đoạn văn thì để Viết tắt xử lý
        if (editing && !mod && e.key !== 'Escape') return;
        if (e.key === 'Escape') close();
        const k = e.key.toLowerCase();
        const blocked = editing ? ['s', 'h'] : ['z', 'y', 's', 'h'];
        if (e.altKey || ((e.ctrlKey || e.metaKey) && blocked.includes(k))) e.preventDefault();
        e.stopImmediatePropagation();
    }, true);

    // Nhớ màn hình đang xem để tải lại trang vẫn ở chỗ cũ
    const KEY = 'viewState';
    const table = () => document.getElementById('table-container');
    const max = el => Math.max(1, el.scrollHeight - el.clientHeight);
    window.addEventListener('pagehide', () => {
        try {
            sessionStorage.setItem(KEY, JSON.stringify({
                reading: !view.hidden,
                read: scroller.scrollTop / max(scroller),
                table: table()?.scrollTop || 0,
                win: window.scrollY
            }));
        } catch (e) {}
    });
    window.addEventListener('load', () => setTimeout(() => {
        let st;
        try { st = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
        if (!st) return;
        if (table()) table().scrollTop = st.table;
        window.scrollTo(0, st.win);
        if (!st.reading) return;
        open();
        scroller.style.scrollBehavior = 'auto';
        scroller.scrollTop = st.read * max(scroller);
        scroller.style.scrollBehavior = '';
        progress();
    }, 100));
});
