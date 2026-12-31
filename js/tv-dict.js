// Từ điển Trung - Việt (TrungViet-big + Thiều Chửu), tải từng phần từ data/tv/
(function () {
    const cache = new Map();

    function load(name) {
        if (!cache.has(name)) {
            const p = fetch(`data/tv/${name}.json`).then(r => {
                if (!r.ok) throw new Error(`Không tải được từ điển (${r.status})`);
                return r.json();
            });
            p.catch(() => cache.delete(name)); // lỗi mạng thì lần sau thử lại
            cache.set(name, p);
        }
        return cache.get(name);
    }

    async function simplify(text) {
        const t2s = await load('t2s');
        return Array.from(text, c => t2s[c] || c).join('');
    }

    // Tra đúng chữ trước, không có thì tra dạng giản thể
    async function find(table, word) {
        for (const key of [word, await simplify(word)]) {
            const shard = await load(key.codePointAt(0) % 256);
            if (Object.hasOwn(shard[table], key)) return shard[table][key];
        }
        return null;
    }

    async function hanViet(word) {
        const out = [];
        for (const c of word) {
            const tc = await find('t', c);
            const hv = (tc && tc[1].split(',')[0]) || (await find('d', c))?.[1];
            if (!hv) return '';
            out.push(hv);
        }
        return out.join(' ');
    }

    async function exact(word) {
        const [main, tc] = [await find('d', word), await find('t', word)];
        if (!main && !tc) return [];
        const single = Array.from(word).length === 1;
        const pinyin = (single && tc?.[0]) || main?.[0] || tc?.[0] || '';
        const hv = (single && tc?.[1]) || main?.[1] || tc?.[1] || await hanViet(await simplify(word));
        const head = `[${pinyin}]${hv ? '  Hán Việt: ' + hv : ''}\n`;
        const list = [];
        if (main) list.push({ fileName: 'TrungViet-big', keyword: word, value: head + main[2] });
        if (tc) list.push({ fileName: 'Thiều Chửu', keyword: word, value: head + tc[2] });
        return single ? list.reverse() : list;
    }

    // Không có nguyên cụm thì tách theo từ dài nhất (tối đa 8 chữ)
    async function lookup(word) {
        const whole = await exact(word);
        if (whole.length) return whole;
        const chars = Array.from(word), out = [];
        for (let i = 0; i < chars.length;) {
            let step = 1;
            for (let n = Math.min(8, chars.length - i); n > 0; n--) {
                const found = await exact(chars.slice(i, i + n).join(''));
                if (found.length) { out.push(...found); step = n; break; }
            }
            i += step;
        }
        return out;
    }

    window.TVDict = { lookup };
})();
