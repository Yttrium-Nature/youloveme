/**
 * 从第 2 关飘到第 3 关的那场雪。
 *
 * 第 2 关的雪是 three.js 的点云，屏幕上只剩流体画布时它跟着 3D 场景一起没了，
 * 切场就像换了片场。这里用一张 2D 画布接着飘同样的雪：同一档大小、同样的下落速度。
 * 只负责"别断"，不改变任何一关的玩法。
 */
export function createSnowfall(root) {
    const canvas = document.createElement('canvas');
    canvas.className = 'q-snowfall';
    root.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const flakes = [];
    for (let i = 0; i < 150; i++) {
        flakes.push({
            x: Math.random(),
            y: Math.random(),
            r: 0.5 + Math.random() * 1.7,
            vy: 0.01 + Math.random() * 0.03,
            sway: 6 + Math.random() * 22,
            ph: Math.random() * Math.PI * 2,
        });
    }

    let w = 1;
    let h = 1;
    let raf = 0;
    let prev = performance.now();
    let stopped = false;

    function resize() {
        w = root.clientWidth || window.innerWidth;
        h = root.clientHeight || window.innerHeight;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    resize();
    window.addEventListener('resize', resize);

    function frame(now) {
        if (stopped) return;
        raf = requestAnimationFrame(frame);
        // 切标签页回来时 dt 会很大，钳一下免得雪瞬间窜到底
        const dt = Math.min(0.05, (now - prev) / 1000);
        prev = now;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';

        const pxW = w;
        const pxH = h;
        for (const f of flakes) {
            f.y += f.vy * dt * 6;
            if (f.y > 1.05) {
                f.y = -0.05;
                f.x = Math.random();
            }
            const x = f.x * pxW + Math.sin(now / 1000 + f.ph) * f.sway;
            const y = f.y * pxH;
            ctx.beginPath();
            ctx.arc(x, y, f.r, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    raf = requestAnimationFrame(frame);

    return function stop() {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        canvas.classList.add('q-fade');
        setTimeout(() => canvas.remove(), 700);
    };
}
