// =========================================================================
// KIỂM TRA CHÍNH TẢ TIẾNG VIỆT THEO THỜI GIAN THỰC
// - Chỉ kiểm tra cột Bản ê đít, Bản bê ta, Chú thích (bỏ qua Raw, Pinyin, Bản QT)
// - Gạch chân bằng CSS Custom Highlight API: KHÔNG chèn thẻ vào ô, nên dữ liệu
//   lưu, sao chép, Undo/Redo và vị trí con trỏ không bị ảnh hưởng
// - Cần js/spell-dict-vi.js (nạp trước tệp này)
// =========================================================================
(function () {
    'use strict';

    const CHECKED_COLS = ['translation', 'edit', 'meaning'];
    const PERSONAL_KEY = 'spellPersonalDict';
    const ENABLED_KEY = 'spellCheckEnabled';
    const HL_NAME = 'spell-error';
    const MAX_SUGGESTIONS = 5;
    const supportsHighlight = typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight !== 'undefined';

    // ---------------------------------------------------------------------
    // 1. XỬ LÝ ÂM TIẾT
    // ---------------------------------------------------------------------
    const TONE_MARKS = ['\u0301', '\u0300', '\u0309', '\u0303', '\u0323']; // sắc huyền hỏi ngã nặng
    const TONE_RE = /[\u0301\u0300\u0309\u0303\u0323]/g;

    const lower = w => w.normalize('NFC').toLocaleLowerCase('vi');

    // Đưa kiểu đặt dấu cũ (hòa, thủy) về kiểu mới (hoà, thuỷ) để so với từ điển
    function canon(word) {
        const w = lower(word);
        const m = w.match(/^(.*?)([òóỏõọ])([ae])$/) || w.match(/^(.*?)([ùúủũụ])(y)$/);
        if (!m || (m[2].normalize('NFD')[0] === 'u' && m[1].endsWith('q'))) return w;
        const d = m[2].normalize('NFD');
        return m[1] + d[0] + (m[3] + d[1]).normalize('NFC');
    }

    // Ngược lại: trả gợi ý theo kiểu đặt dấu mà người dùng đang gõ
    function toOldStyle(word) {
        const m = word.match(/^(.*?)([ou])([àáảãạèéẻẽẹỳýỷỹỵ])$/);
        if (!m || (m[2] === 'u' && m[1].endsWith('q'))) return word;
        const d = m[3].normalize('NFD');
        const tone = d.match(TONE_RE)[0];
        return m[1] + (m[2] + tone).normalize('NFC') + d.replace(TONE_RE, '').normalize('NFC');
    }

    function splitTone(word) {
        const d = word.normalize('NFD');
        const marks = d.match(TONE_RE);
        return {
            base: d.replace(TONE_RE, '').normalize('NFC'),
            tone: marks ? TONE_MARKS.indexOf(marks[0]) + 1 : 0
        };
    }

    const dictSet = new Set();
    let dictList = null; // [{w, base, tone}]
    function loadDictionary() {
        if (dictSet.size) return true;
        if (!window.VI_SYLLABLES) return false;
        window.VI_SYLLABLES.split(' ').forEach(w => dictSet.add(canon(w)));
        return true;
    }
    function getDictList() {
        if (!dictList) dictList = Array.from(dictSet, w => Object.assign({ w }, splitTone(w)));
        return dictList;
    }

    // Những âm tiết hay gặp (xếp theo mức phổ biến) giúp gợi ý đầu tiên đáng tin hơn
    const COMMON = ('là và của có không được một người trong cho đã với này đó những các cũng như khi lại ra ' +
        'đến nói thì mà về ta nhưng còn phải làm thế nào đi vào rồi chỉ từ để rất hơn nhiều sau trước ' +
        'mình hắn nàng chàng cô anh em ông bà tôi chúng nó gì ai đâu sao vậy đây kia ấy thật quá lắm ' +
        'đều vẫn đang sẽ mới hay nếu vì nên bị bởi do tại trên dưới ngoài giữa bên cùng theo ' +
        'biết thấy nghe nhìn muốn cần thích yêu nghĩ hiểu nhớ quên đứng ngồi nằm chạy bước quay ' +
        'lên xuống qua tới lấy đưa giữ mở đóng gọi hỏi đáp trả cười khóc giận sợ lo vui buồn ' +
        'mắt mặt tay chân đầu tóc miệng môi tim lòng tâm thân hình tiếng giọng lời chuyện việc điều ' +
        'nhà cửa đường phố núi sông trời đất nước lửa gió mưa ngày đêm năm tháng giờ lúc nơi chỗ ' +
        'con cha mẹ chị huynh đệ tỷ muội sư phụ tử đại tiểu thiên nhân vương hoàng đế phủ tướng quân ' +
        'đột nhiên bỗng liền bèn càng cứ hãy đừng chớ chưa từng luôn thường ít mấy bao mỗi mọi cả ' +
        'sửa sữa chữa chia sẻ xử sử dụng suy nghỉ ngơi giúp đỡ sắp xếp bổ sung dành giành giấu giếm ' +
        'hoàn thành toàn bộ tự dường hồi trở bắt đầu kết thúc tiếp tục quyết định xuất hiện').split(' ');
    const commonRank = new Map(COMMON.map((w, i) => [canon(w), i]));

    // Lỗi đúng âm tiết nhưng sai trong cụm từ. [cụm sai, cụm đúng]
    const PHRASES = [
        ['sữa chữa', 'sửa chữa'], ['chia sẽ', 'chia sẻ'], ['sử lý', 'xử lý'], ['sử lí', 'xử lí'],
        ['xử dụng', 'sử dụng'], ['bổ xung', 'bổ sung'], ['suy nghỉ', 'suy nghĩ'], ['nghĩ ngơi', 'nghỉ ngơi'],
        ['giúp đở', 'giúp đỡ'], ['sắp sếp', 'sắp xếp'], ['xắp xếp', 'sắp xếp'], ['chuẩn đoán', 'chẩn đoán'],
        ['thăm quan', 'tham quan'], ['dành giật', 'giành giật'], ['giành cho', 'dành cho'],
        ['xúi dục', 'xúi giục'], ['che dấu', 'che giấu'], ['dấu diếm', 'giấu giếm'],
        ['sơ xuất', 'sơ suất'], ['trao chuốt', 'trau chuốt'], ['lãng mạng', 'lãng mạn'],
        ['đọc giả', 'độc giả'], ['chỉnh chu', 'chỉn chu'], ['chín mùi', 'chín muồi'],
        ['tựu chung', 'tựu trung'], ['vô hình chung', 'vô hình trung'], ['sáng lạng', 'xán lạn']
    ].map(([bad, good]) => {
        const b = bad.split(' ').map(canon), g = good.split(' ');
        return { bad: b, good: g, at: b.findIndex((s, i) => s !== canon(g[i])) };
    });

    // ---------------------------------------------------------------------
    // 2. TỪ ĐIỂN CÁ NHÂN + TÊN RIÊNG TRONG "THÔNG TIN TRUYỆN"
    // ---------------------------------------------------------------------
    let personal = [];          // các mục người dùng đã thêm (từ hoặc cụm từ)
    let personalSet = new Set(); // từng âm tiết đã canon
    let metaSet = new Set();
    const ignored = new Set();   // "bỏ qua" trong phiên làm việc

    const syllablesOf = text => (String(text).normalize('NFC').match(/[\p{L}\p{M}]+/gu) || []).map(canon);

    function loadPersonal() {
        try {
            const list = JSON.parse(localStorage.getItem(PERSONAL_KEY));
            personal = Array.isArray(list) ? list.filter(x => typeof x === 'string') : [];
        } catch (e) { personal = []; }
        personalSet = new Set(personal.flatMap(syllablesOf));
    }
    function savePersonal() {
        try { localStorage.setItem(PERSONAL_KEY, JSON.stringify(personal)); }
        catch (e) { toast('⚠️ Không lưu được từ điển cá nhân (bộ nhớ trình duyệt đầy?)'); }
        personalSet = new Set(personal.flatMap(syllablesOf));
    }
    function addPersonal(entry) {
        const value = String(entry || '').normalize('NFC').trim().replace(/\s+/g, ' ');
        if (!syllablesOf(value).length) return false;
        if (personal.some(p => lower(p) === lower(value))) return false;
        personal.push(value);
        savePersonal();
        rescanAll();
        return true;
    }
    function removePersonal(value) {
        personal = personal.filter(p => p !== value);
        savePersonal();
        rescanAll();
    }

    function refreshMetaWords() {
        const words = [];
        try {
            const m = (typeof metadata !== 'undefined') ? metadata : null;
            (m?.characters || []).forEach(c => words.push(c.c2 || c.vi || '', c.c3 || c.called || ''));
            (m?.terms || []).forEach(t => words.push(t.c2 || t.changed || ''));
        } catch (e) { }
        metaSet = new Set(words.flatMap(syllablesOf));
    }

    function isValid(word) {
        const c = canon(word);
        if (dictSet.has(c) || personalSet.has(c) || metaSet.has(c) || ignored.has(c)) return true;
        const squeezed = c.replace(/(.)\1{2,}$/u, '$1'); // "aaaa", "ơiiii"
        return squeezed !== c && dictSet.has(squeezed);
    }

    // Bỏ qua: chữ Hán/Nhật/Hàn, từ có số, viết tắt IN HOA, số La Mã, chữ đơn
    function skipToken(word) {
        return word.length < 2
            || /[\p{N}_\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word)
            || (word === word.toLocaleUpperCase('vi') && word.length <= 6)
            || /^[IVXLCDM]+$/.test(word);
    }

    // ---------------------------------------------------------------------
    // 3. SINH GỢI Ý
    // ---------------------------------------------------------------------
    // Cặp hay nhầm (tính trên dạng đã bỏ thanh điệu): [a, b, chi phí]
    const CONFUSIONS = [
        ['ch', 'tr', .8], ['s', 'x', .8], ['d', 'gi', .8], ['d', 'r', 1.1], ['gi', 'r', 1], ['d', 'đ', .9],
        ['l', 'n', 1], ['c', 'k', .6], ['c', 'q', 1], ['g', 'gh', .5], ['ng', 'ngh', .5], ['n', 'ng', .9],
        ['t', 'c', .9], ['i', 'y', .7], ['nh', 'n', 1.1], ['ch', 't', 1.1], ['v', 'd', 1.3],
        ['a', 'ă', .8], ['a', 'â', .8], ['ă', 'â', .9], ['e', 'ê', .8], ['o', 'ô', .8], ['o', 'ơ', .9],
        ['ô', 'ơ', .9], ['u', 'ư', .8], ['uo', 'ươ', .8], ['ưo', 'ươ', .3], ['uơ', 'ươ', .5],
        ['ie', 'iê', .4], ['uye', 'uyê', .4], ['ye', 'yê', .4]
    ];
    const CONF = [];
    CONFUSIONS.forEach(([a, b, c]) => { CONF.push([a, b, c]); CONF.push([b, a, c]); });

    const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    function adjacentKeys(a, b) {
        for (let r = 0; r < 3; r++) {
            const i = KEY_ROWS[r].indexOf(a);
            if (i < 0) continue;
            for (let s = Math.max(0, r - 1); s <= Math.min(2, r + 1); s++) {
                const j = KEY_ROWS[s].indexOf(b);
                if (j >= 0 && Math.abs(i - j) <= 1) return true;
            }
        }
        return false;
    }

    // Khoảng cách chỉnh sửa có trọng số (Damerau + cặp dễ nhầm)
    function distance(a, b, limit) {
        const n = a.length, m = b.length;
        if (Math.abs(n - m) * 1.2 > limit + 1) return Infinity;
        const D = [];
        for (let i = 0; i <= n; i++) {
            D.push(new Array(m + 1).fill(Infinity));
            for (let j = 0; j <= m; j++) {
                if (i === 0 && j === 0) { D[0][0] = 0; continue; }
                let best = Infinity;
                if (i) best = Math.min(best, D[i - 1][j] + 1.6);
                if (j) best = Math.min(best, D[i][j - 1] + 1.6);
                if (i && j) {
                    const x = a[i - 1], y = b[j - 1];
                    best = Math.min(best, D[i - 1][j - 1] + (x === y ? 0 : adjacentKeys(x, y) ? 1.5 : 2));
                }
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                    best = Math.min(best, D[i - 2][j - 2] + 1.1);
                }
                for (const [from, to, cost] of CONF) {
                    const li = from.length, lj = to.length;
                    if (i >= li && j >= lj && a.startsWith(from, i - li) && b.startsWith(to, j - lj)) {
                        best = Math.min(best, D[i - li][j - lj] + cost);
                    }
                }
                D[i][j] = best;
            }
        }
        return D[n][m];
    }

    // Giải mã chuỗi Telex bị sót (vd: "dduwowcj" -> "được")
    function decodeTelex(word) {
        if (!/^[a-zăâđêôơư]+$/i.test(word.normalize('NFD').replace(TONE_RE, '').normalize('NFC'))) return null;
        let { base, tone } = splitTone(word);
        const m = base.match(/^(.*[aeiouyăâêôơư].*?)([sfrxj])([a-z]{0,2})$/);
        if (m && !tone) { tone = 'sfrxj'.indexOf(m[2]) + 1; base = m[1] + m[3]; }
        base = base.replace(/dd/g, 'đ').replace(/aa/g, 'â').replace(/aw/g, 'ă').replace(/ee/g, 'ê')
            .replace(/oo/g, 'ô').replace(/uow|uwow/g, 'ươ').replace(/ow/g, 'ơ').replace(/uw/g, 'ư');
        return { base, tone };
    }

    const suggestionCache = new Map();
    let docFreq = new Map();
    let docFreqAt = -Infinity;
    function buildDocFreq() {
        if (performance.now() - docFreqAt < 30000) return; // đếm lại tối đa mỗi 30 giây
        docFreqAt = performance.now();
        docFreq = new Map();
        try {
            data.forEach(row => ['translation', 'edit'].forEach(col => {
                syllablesOf(String(row[col] || '').replace(/<[^>]+>/g, ' ')).forEach(s => {
                    if (dictSet.has(s)) docFreq.set(s, (docFreq.get(s) || 0) + 1);
                });
            }));
        } catch (e) { }
    }

    function rawCandidates(word) {
        const key = canon(word);
        if (suggestionCache.has(key)) return suggestionCache.get(key);
        const src = splitTone(key);
        const telex = decodeTelex(key);
        const limit = src.base.length <= 2 ? 1.8 : 3;
        const found = [];
        for (const cand of getDictList()) {
            if (cand.w === key) continue;
            let score = distance(src.base, cand.base, limit);
            if (src.tone !== cand.tone) {
                const pair = [src.tone, cand.tone].sort().join('');
                score += pair === '34' ? .6 : (!src.tone || !cand.tone) ? 1.1 : 1.3; // hỏi/ngã dễ nhầm nhất
            } else if (src.base === cand.base) {
                score = .2; // chỉ đặt dấu sai chỗ
            }
            if (telex && telex.base === cand.base && telex.tone === cand.tone) score = Math.min(score, .15);
            if (score <= limit) found.push({ w: cand.w, score });
        }
        suggestionCache.set(key, found);
        return found;
    }

    function matchCase(source, target) {
        if (source === source.toLocaleUpperCase('vi') && source.length > 1) return target.toLocaleUpperCase('vi');
        const first = source.charAt(0);
        if (first !== first.toLocaleLowerCase('vi')) return target.charAt(0).toLocaleUpperCase('vi') + target.slice(1);
        return target;
    }

    function suggest(word) {
        buildDocFreq();
        const newStyle = /o[àáảãạèéẻẽẹ]$|[^q]u[ỳýỷỹỵ]$/.test(lower(word));
        const ranked = rawCandidates(word).map(c => {
            const rank = commonRank.get(c.w);
            const common = rank === undefined ? 0 : .45 - .2 * (rank / COMMON.length);
            const used = Math.min(.4, Math.log2(1 + (docFreq.get(c.w) || 0)) * .12);
            return { w: c.w, score: c.score - common - used };
        }).sort((a, b) => a.score - b.score || a.w.localeCompare(b.w, 'vi'));
        return ranked.slice(0, MAX_SUGGESTIONS).map(c => matchCase(word, newStyle ? c.w : toOldStyle(c.w)));
    }

    // ---------------------------------------------------------------------
    // 4. ĐỌC Ô SOẠN THẢO VÀ TÌM LỖI
    // ---------------------------------------------------------------------
    const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'TR', 'H1', 'H2', 'H3', 'H4']);

    // Ghép chữ trong ô (bỏ qua ký hiệu chú thích), ghi nhớ vị trí từng đoạn text node
    function readText(root) {
        let text = '';
        const segments = [];
        const br = () => { if (text && !text.endsWith('\n')) text += '\n'; };
        (function walk(node) {
            for (let child = node.firstChild; child; child = child.nextSibling) {
                if (child.nodeType === 3) {
                    segments.push({ node: child, start: text.length, len: child.data.length });
                    text += child.data;
                } else if (child.nodeType === 1) {
                    if (child.tagName === 'BR') { text += '\n'; continue; }
                    if (child.tagName === 'SUP') { text += ' '; continue; }
                    const block = BLOCK_TAGS.has(child.tagName);
                    if (block) br();
                    walk(child);
                    if (block) br();
                }
            }
        })(root);
        return { text, segments };
    }

    function tokenize(text) {
        // Giữ nguyên độ dài khi che liên kết / email để không lệch vị trí
        const masked = text.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+/g, m => ' '.repeat(m.length));
        const tokens = [];
        const re = /[\p{L}\p{M}\p{N}_]+/gu;
        let m;
        while ((m = re.exec(masked))) tokens.push({ word: m[0], start: m.index, end: m.index + m[0].length });
        return tokens;
    }

    function findErrors(text) {
        const tokens = tokenize(text);
        const errors = new Map();
        const canons = tokens.map(t => canon(t.word));
        tokens.forEach((t, i) => {
            if (!skipToken(t.word) && !isValid(t.word)) errors.set(i, { ...t, fixed: null });
        });
        // Lỗi theo cụm từ
        PHRASES.forEach(p => {
            for (let i = 0; i + p.bad.length <= tokens.length; i++) {
                const hit = p.bad.every((s, k) => canons[i + k] === s &&
                    (k === 0 || /^[ \t\u00a0]+$/.test(text.slice(tokens[i + k - 1].end, tokens[i + k].start))));
                const at = i + p.at;
                if (hit && !personalSet.has(canons[at]) && !ignored.has(p.bad.join(' '))) {
                    errors.set(at, {
                        ...tokens[at], fixed: matchCase(tokens[at].word, p.good[p.at]),
                        phrase: p.bad.join(' ')
                    });
                }
            }
        });
        return Array.from(errors.values()).sort((a, b) => a.start - b.start);
    }

    function pointAt(segments, offset, isEnd) {
        for (const s of segments) {
            const end = s.start + s.len;
            if (isEnd ? (offset > s.start && offset <= end) : (offset >= s.start && offset < end)) {
                return { node: s.node, offset: offset - s.start };
            }
        }
        return null;
    }
    function offsetOf(segments, node, offset) {
        const s = segments.find(x => x.node === node);
        return s ? s.start + offset : -1;
    }
    function makeRange(segments, start, end) {
        const a = pointAt(segments, start, false), b = pointAt(segments, end, true);
        if (!a || !b) return null;
        const r = document.createRange();
        r.setStart(a.node, a.offset);
        r.setEnd(b.node, b.offset);
        return r;
    }

    // Vị trí con trỏ. Trình duyệt đôi khi đặt con trỏ ở phần tử thay vì text node
    function caretIn(el, segments) {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount || !sel.isCollapsed || !el.contains(sel.anchorNode)) return -1;
        if (sel.anchorNode.nodeType === 3) return offsetOf(segments, sel.anchorNode, sel.anchorOffset);
        const before = document.createRange();
        before.setStart(sel.anchorNode, sel.anchorOffset);
        let pos = -1;
        for (const s of segments) {
            if (before.comparePoint(s.node, s.len) <= 0) pos = s.start + s.len;
        }
        return pos;
    }

    function isCheckable(el) {
        const td = el && el.closest ? el.closest('#table-body td[data-col]') : null;
        return !!td && CHECKED_COLS.includes(td.dataset.col);
    }
    function editableOf(node) {
        const el = node && (node.nodeType === 1 ? node : node.parentElement);
        const editor = el ? el.closest('#table-body .cell-content, #table-body .fn-note-editor') : null;
        return editor && isCheckable(editor) ? editor : null;
    }

    let enabled = localStorage.getItem(ENABLED_KEY) !== 'false';
    let typingEl = null;          // ô đang gõ dở một từ
    let composing = false;        // bộ gõ IME đang ghép chữ
    const cellRanges = new Map(); // element -> Range[]
    let highlight = null;

    function clearCell(el) {
        const old = cellRanges.get(el);
        if (old && highlight) old.forEach(r => highlight.delete(r));
        cellRanges.delete(el);
    }

    function scanCell(el) {
        clearCell(el);
        if (!enabled || !highlight || !el.isConnected || !isCheckable(el)) return;
        const { text, segments } = readText(el);
        if (!text.trim()) return;
        const caret = el === typingEl ? caretIn(el, segments) : -1;
        const ranges = [];
        findErrors(text).forEach(err => {
            if (caret > err.start && caret <= err.end) return; // từ chưa gõ xong
            const r = makeRange(segments, err.start, err.end);
            if (r) { ranges.push(r); highlight.add(r); }
        });
        if (ranges.length) cellRanges.set(el, ranges);
    }

    const dirty = new Set();
    let flushScheduled = false;
    function scheduleScan(el) {
        dirty.add(el);
        if (flushScheduled) return;
        flushScheduled = true;
        setTimeout(flushScans, 0);
    }
    // Quét theo từng đợt để chương dài không làm đứng giao diện
    function flushScans() {
        const started = performance.now();
        for (const el of dirty) {
            if (composing) break;
            dirty.delete(el);
            scanCell(el);
            if (performance.now() - started > 12) break;
        }
        flushScheduled = dirty.size > 0 && !composing;
        if (flushScheduled) setTimeout(flushScans, 0);
    }

    function rescanAll() {
        if (!highlight) return;
        refreshMetaWords();
        highlight.clear();
        cellRanges.clear();
        document.querySelectorAll('#table-body .cell-content, #table-body .fn-note-editor').forEach(el => {
            if (isCheckable(el)) scheduleScan(el);
        });
    }

    // ---------------------------------------------------------------------
    // 5. POPUP GỢI Ý
    // ---------------------------------------------------------------------
    let popup = null;
    let state = null;      // { el, range, word, items, index, phrase }
    let dismissed = null;  // từ vừa nhấn Esc: không tự bật lại

    function closePopup() {
        state = null;
        if (popup) popup.hidden = true;
    }

    function openPopup(el, segments, err) {
        const range = makeRange(segments, err.start, err.end);
        if (!range) return;
        const suggestions = err.fixed ? [err.fixed] : suggest(err.word);
        state = {
            el, range, word: err.word, phrase: err.phrase, suggestions,
            index: suggestions.length ? 0 : -1
        };
        renderPopup();
    }

    function element(tag, className, text) {
        const n = document.createElement(tag);
        if (className) n.className = className;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    function renderPopup() {
        if (!popup) {
            popup = element('div', 'spell-popup');
            popup.setAttribute('role', 'listbox');
            popup.setAttribute('translate', 'no');
            popup.addEventListener('mousedown', e => e.preventDefault()); // giữ con trỏ trong ô
            document.body.appendChild(popup);
        }
        popup.textContent = '';

        const head = element('div', 'spell-head');
        head.append(element('span', 'spell-word', state.word),
            element('span', 'spell-note', state.phrase ? 'dùng sai trong cụm' : 'nghi sai chính tả'));
        popup.appendChild(head);

        const option = (label, i, extraClass) => {
            const b = element('button', 'spell-option' + (extraClass ? ' ' + extraClass : ''), label);
            b.type = 'button';
            b.setAttribute('role', 'option');
            b.setAttribute('aria-selected', String(i === state.index));
            b.addEventListener('click', () => confirmChoice(i));
            popup.appendChild(b);
        };
        state.suggestions.forEach((s, i) => option(s, i));
        if (!state.suggestions.length) popup.appendChild(element('div', 'spell-empty', 'Không có gợi ý phù hợp'));
        option('➕ Thêm vào từ điển', state.suggestions.length, 'spell-add');
        option('Bỏ qua lần này', state.suggestions.length + 1, 'spell-ignore');

        popup.appendChild(element('div', 'spell-hint',
            state.suggestions.length ? 'Tab: sửa · ↑↓: chọn · Enter: xác nhận · Esc: đóng' : '↑↓: chọn · Enter: xác nhận · Esc: đóng'));
        popup.hidden = false;
        positionPopup();
    }

    function positionPopup() {
        if (!state || !popup) return;
        const rect = state.range.getBoundingClientRect();
        if (!state.el.isConnected || (!rect.width && !rect.height) || rect.bottom < 0 || rect.top > window.innerHeight) {
            closePopup();
            return;
        }
        const w = popup.offsetWidth, h = popup.offsetHeight;
        const left = Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - w - 8));
        let top = rect.bottom + 6;
        if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 6);
        popup.style.left = left + 'px';
        popup.style.top = top + 'px';
    }

    function confirmChoice(i) {
        if (!state) return;
        const n = state.suggestions.length;
        if (i < n) { applySuggestion(state.suggestions[i]); return; }
        const { word, phrase } = state;
        closePopup();
        if (i === n) {
            // Lỗi cụm từ: thêm cả cụm để không đánh dấu nữa
            if (addPersonal(phrase || word)) toast(`Đã thêm "${phrase || word}" vào từ điển cá nhân`);
        } else {
            ignored.add(phrase || canon(word));
            rescanAll();
        }
    }

    // Thay từ sai. Sửa trực tiếp text node để giữ định dạng và con trỏ; lưu mốc Undo trước khi sửa
    function applySuggestion(replacement) {
        const { el, range, word } = state;
        closePopup();
        if (!el.isConnected || range.toString() !== word) return; // nội dung đã đổi

        if (typeof editorIsTyping !== 'undefined' && editorIsTyping) {
            clearTimeout(editorTypingUndoTimeout);
            editorIsTyping = false;
        }
        const sel = window.getSelection();
        if (document.activeElement !== el) el.focus({ preventScroll: true });
        if (typeof saveEditorUndoState === 'function') saveEditorUndoState();

        const { segments } = readText(el);
        const start = offsetOf(segments, range.startContainer, range.startOffset);
        const end = offsetOf(segments, range.endContainer, range.endOffset);
        if (start < 0 || end < 0) return;
        let caret = caretIn(el, segments);
        if (caret < 0) caret = end;

        // Từ có thể nằm vắt qua nhiều thẻ định dạng: chia chữ mới theo độ dài từng phần
        const parts = segments.filter(s => s.start < end && s.start + s.len > start);
        let used = 0;
        parts.forEach((s, i) => {
            const from = Math.max(0, start - s.start);
            const count = Math.min(s.len, end - s.start) - from;
            const piece = i === parts.length - 1 ? replacement.slice(used) : replacement.slice(used, used + count);
            used += piece.length;
            s.node.replaceData(from, count, piece);
        });

        const delta = replacement.length - (end - start);
        const newCaret = caret >= end ? caret + delta : caret > start ? start + replacement.length : caret;
        const after = readText(el).segments;
        const point = pointAt(after, newCaret, true) || pointAt(after, newCaret, false);
        if (point && sel) sel.collapse(point.node, point.offset);

        typingEl = null;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
    }

    // Tìm lỗi ngay trước / ngay tại con trỏ
    function errorAtCaret(el, justFinished) {
        const { text, segments } = readText(el);
        const caret = caretIn(el, segments);
        if (caret < 0) return null;
        const errors = findErrors(text);
        let err;
        if (justFinished) {
            const prev = tokenize(text.slice(0, caret)).pop();
            if (!prev || !/^[^\S\n]*[.,;:!?…"'”’)\]}»\-–—]*[^\S\n]*$/.test(text.slice(prev.end, caret))) return null;
            err = errors.find(e => e.start === prev.start);
        } else {
            err = errors.find(e => caret >= e.start && caret <= e.end);
        }
        return err ? { err, segments } : null;
    }

    function maybePopup(el, justFinished) {
        const hit = errorAtCaret(el, justFinished);
        if (!hit) return;
        const node = pointAt(hit.segments, hit.err.start, false)?.node;
        if (dismissed && dismissed.node === node && dismissed.word === hit.err.word) return;
        openPopup(el, hit.segments, hit.err);
    }

    // ---------------------------------------------------------------------
    // 6. SỰ KIỆN
    // ---------------------------------------------------------------------
    function onInput(e) {
        const el = editableOf(e.target);
        if (!el || !enabled) return;
        closePopup();
        if (composing || e.isComposing) return;

        const type = e.inputType || '';
        const last = (e.data || '').slice(-1);
        const delimiter = type === 'insertText' && /[\s.,;:!?…"”’)\]}»]/.test(last);
        const newLine = type === 'insertParagraph' || type === 'insertLineBreak';
        typingEl = (type === 'insertText' && !delimiter) || type.startsWith('delete') || type === 'insertCompositionText' ? el : null;
        scheduleScan(el);
        if (delimiter && !newLine) maybePopup(el, true);
    }

    function onKeyDown(e) {
        if (!state || composing || e.isComposing || e.keyCode === 229) return;
        if (e.ctrlKey || e.metaKey || e.altKey) { closePopup(); return; }
        if (['Shift', 'CapsLock', 'Control', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return;
        if (!state.el.contains(window.getSelection()?.anchorNode)) { closePopup(); return; }

        const count = state.suggestions.length + 2;
        const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };

        if (e.key === 'Tab' && !e.shiftKey && state.suggestions.length) {
            take(); applySuggestion(state.suggestions[0]);
        } else if (e.key === 'ArrowDown' && !e.shiftKey) {
            take(); state.index = (state.index + 1) % count; renderPopup();
        } else if (e.key === 'ArrowUp' && !e.shiftKey) {
            take(); state.index = state.index <= 0 ? count - 1 : state.index - 1; renderPopup();
        } else if (e.key === 'Enter' && !e.shiftKey && state.index >= 0) {
            take(); confirmChoice(state.index);
        } else if (e.key === 'Escape') {
            take();
            dismissed = { node: state.range.startContainer, word: state.word };
            closePopup();
        } else {
            closePopup(); // mọi phím khác giữ hành vi bình thường
        }
    }

    let lastClickAt = 0;
    function onClick(e) {
        if (popup && popup.contains(e.target)) return;
        const el = editableOf(e.target);
        closePopup();
        if (!el || !enabled || composing) return;
        const sel = window.getSelection();
        if (!sel || !sel.isCollapsed) return;
        lastClickAt = Date.now();
        dismissed = null;
        typingEl = null;
        scheduleScan(el);
        maybePopup(el, false);
    }

    let lastTypingEl = null;
    function onSelectionChange() {
        const sel = window.getSelection();
        const node = sel && sel.anchorNode;
        // Rời ô đang gõ dở -> kiểm tra luôn từ cuối
        if (lastTypingEl && lastTypingEl !== editableOf(node)) {
            if (typingEl === lastTypingEl) typingEl = null;
            scheduleScan(lastTypingEl);
        }
        lastTypingEl = typingEl;
        if (state && Date.now() - lastClickAt > 100) {
            if (!node || !state.el.contains(node) || !sel.isCollapsed) closePopup();
        }
    }

    function toast(message) {
        if (typeof showToast === 'function') showToast(message, 'var(--btn-info)');
    }

    // ---------------------------------------------------------------------
    // 7. QUẢN LÝ TỪ ĐIỂN CÁ NHÂN
    // ---------------------------------------------------------------------
    function renderWordList() {
        const list = document.getElementById('spell-word-list');
        if (!list) return;
        const q = lower(document.getElementById('spell-word-search')?.value || '').trim();
        const shown = personal.filter(w => lower(w).includes(q)).sort((a, b) => a.localeCompare(b, 'vi'));
        list.textContent = '';
        shown.forEach(word => {
            const li = element('li');
            const del = element('button', 'spell-remove', '✕');
            del.type = 'button';
            del.title = `Xóa "${word}" khỏi từ điển`;
            del.addEventListener('click', () => { removePersonal(word); renderWordList(); });
            li.append(element('span', '', word), del);
            list.appendChild(li);
        });
        if (!shown.length) list.appendChild(element('li', 'spell-empty', q ? 'Không tìm thấy' : 'Chưa có từ nào'));
        const count = document.getElementById('spell-word-count');
        if (count) count.textContent = personal.length;
    }

    function setEnabled(value) {
        enabled = value;
        localStorage.setItem(ENABLED_KEY, String(value));
        closePopup();
        rescanAll();
    }

    function initManager() {
        const modal = document.getElementById('modal-spell');
        if (!modal) return;
        document.getElementById('btn-spell-manager')?.addEventListener('click', () => {
            modal.classList.add('show');
            renderWordList();
            const note = document.getElementById('spell-unsupported');
            if (note) note.hidden = supportsHighlight;
        });
        document.getElementById('btn-spell-close')?.addEventListener('click', () => modal.classList.remove('show'));
        document.getElementById('spell-word-search')?.addEventListener('input', renderWordList);

        const toggle = document.getElementById('spell-enabled');
        if (toggle) {
            toggle.checked = enabled;
            toggle.addEventListener('change', () => setEnabled(toggle.checked));
        }
        const input = document.getElementById('spell-word-input');
        const add = () => {
            const values = (input?.value || '').split(/[,;\n]/).map(v => v.trim()).filter(Boolean);
            const added = values.filter(addPersonal).length;
            if (input) input.value = '';
            if (values.length && !added) toast('Từ này đã có trong từ điển');
            renderWordList();
        };
        document.getElementById('btn-spell-add')?.addEventListener('click', add);
        input?.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } });

        document.getElementById('btn-spell-export')?.addEventListener('click', () => {
            const a = element('a');
            a.href = URL.createObjectURL(new Blob([JSON.stringify(personal, null, 2)], { type: 'application/json' }));
            a.download = 'TuDienCaNhan.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        });
        const file = document.getElementById('spell-import-file');
        document.getElementById('btn-spell-import')?.addEventListener('click', () => file?.click());
        file?.addEventListener('change', async () => {
            try {
                const list = JSON.parse(await file.files[0].text());
                if (!Array.isArray(list)) throw new Error('not a list');
                const added = list.filter(x => typeof x === 'string').filter(addPersonal).length;
                toast(`Đã nhập thêm ${added} từ`);
            } catch (e) {
                toast('⚠️ Tệp không đúng định dạng');
            }
            file.value = '';
            renderWordList();
        });
    }

    function init() {
        if (!loadDictionary()) { console.error('Thiếu js/spell-dict-vi.js'); return; }
        loadPersonal();
        initManager();
        if (supportsHighlight) {
            highlight = new Highlight();
            CSS.highlights.set(HL_NAME, highlight);
        }
        const tbody = document.getElementById('table-body');
        if (!tbody) return;

        // Mọi thay đổi bảng (vẽ lại, dán, Undo, tìm & thay thế...) đều được quét lại
        new MutationObserver(records => {
            let rebuilt = false;
            records.forEach(rec => {
                const el = editableOf(rec.target);
                if (el) { scheduleScan(el); return; }
                rec.addedNodes.forEach(n => {
                    if (n.nodeType !== 1) return;
                    rebuilt = true;
                    const found = n.matches('.cell-content, .fn-note-editor') ? [n] : n.querySelectorAll('.cell-content, .fn-note-editor');
                    found.forEach(x => { if (isCheckable(x)) scheduleScan(x); });
                });
                if (rec.removedNodes.length) rebuilt = true;
            });
            if (rebuilt) {
                refreshMetaWords();
                cellRanges.forEach((_, el) => { if (!el.isConnected) clearCell(el); });
                if (state && !state.el.isConnected) closePopup();
            }
        }).observe(tbody, { childList: true, subtree: true, characterData: true });

        document.addEventListener('input', onInput);
        document.addEventListener('click', onClick);
        document.addEventListener('selectionchange', onSelectionChange);
        document.addEventListener('focusout', e => {
            const el = editableOf(e.target);
            if (!el) return;
            if (typingEl === el) typingEl = null;
            scheduleScan(el);
            if (state && state.el === el) closePopup();
        });
        document.addEventListener('compositionstart', () => { composing = true; closePopup(); });
        document.addEventListener('compositionend', e => {
            composing = false;
            const el = editableOf(e.target);
            if (el) { typingEl = el; scheduleScan(el); }
            else if (dirty.size) scheduleScan(dirty.values().next().value);
        });
        window.addEventListener('scroll', positionPopup, true);
        window.addEventListener('resize', positionPopup);

        rescanAll();
    }

    // Bắt phím ở pha capture để popup được ưu tiên hơn gõ tắt (Enter) và các phím tắt khác
    window.addEventListener('keydown', onKeyDown, true);

    if (document.readyState === 'complete') init();
    else window.addEventListener('load', init);

    window.spellCheck = { suggest, findErrors, addPersonal, removePersonal, rescanAll, setEnabled };
})();
