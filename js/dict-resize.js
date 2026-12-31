// Kéo góc dưới trái để đổi cỡ khung "Tra từ điển"; bấm đúp để về mặc định
(function () {
    const KEY = 'dict_lookup_size';
    const style = document.createElement('style');
    style.textContent = `
        #dict-lookup-panel.sized { width: var(--dw) !important; transition: none; }
        #dict-lookup-panel.sized:not(.collapsed) { height: var(--dh) !important; max-height: calc(100vh - 20px) !important; }
        #dict-lookup-panel .dict-results-scroll { min-height: 0; }
        #dict-resize { position: absolute; left: 0; bottom: 0; width: 18px; height: 18px; cursor: nesw-resize; touch-action: none; z-index: 2;
            background: linear-gradient(45deg, var(--btn-primary, #2563eb) 35%, transparent 36%); opacity: .6; }
        #dict-lookup-panel.collapsed #dict-resize { display: none; }`;
    document.head.appendChild(style);

    function apply(panel, w, h) {
        panel.style.setProperty('--dw', Math.max(260, Math.min(w, innerWidth - 20)) + 'px');
        panel.style.setProperty('--dh', Math.max(200, Math.min(h, innerHeight - 20)) + 'px');
        panel.classList.add('sized');
    }

    function init() {
        const panel = document.getElementById('dict-lookup-panel');
        if (!panel) return;
        const grip = document.createElement('div');
        grip.id = 'dict-resize';
        grip.title = 'Kéo để đổi cỡ, bấm đúp để về mặc định';
        panel.appendChild(grip);

        try {
            const s = JSON.parse(localStorage.getItem(KEY));
            if (s) apply(panel, s.w, s.h);
        } catch (e) { /* bỏ qua dữ liệu lỗi */ }

        grip.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const box = panel.getBoundingClientRect();
            grip.setPointerCapture(e.pointerId);
            grip.onpointermove = (m) => {
                apply(panel, box.right - m.clientX, m.clientY - box.top);
                // giữ nguyên mép phải khi khung đã được kéo đi chỗ khác
                panel.style.left = (box.right - panel.offsetWidth) + 'px';
                panel.style.top = box.top + 'px';
                panel.style.right = 'auto';
                panel.style.bottom = 'auto';
            };
            grip.onlostpointercapture = () => {
                grip.onpointermove = null;
                try { localStorage.setItem(KEY, JSON.stringify({ w: panel.offsetWidth, h: panel.offsetHeight })); } catch (e) {}
            };
        });

        grip.addEventListener('dblclick', () => {
            panel.classList.remove('sized');
            localStorage.removeItem(KEY);
        });
    }

    if (document.readyState === 'complete') init();
    else window.addEventListener('load', init);
})();
