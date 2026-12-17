/**
 * 关卡：星空流体
 *
 * 直接把 cloydlau/webgl-fluid（PavelDoGreat/WebGL-Fluid-Simulation 的封装，MIT）
 * 调到一张全屏 canvas 上：手划过的每一笔都是真的纳维-斯托克斯涡流。
 * 五秒后把这一帧钉住，留在原地给人看一眼。
 */
const PALETTE = {
    IMMEDIATE: true,
    TRIGGER: 'hover',
    AUTO: true,
    INTERVAL: 900,
    SPLAT_COUNT: 12,
    SIM_RESOLUTION: 128,
    DYE_RESOLUTION: 1024,
    CAPTURE_RESOLUTION: 512,
    DENSITY_DISSIPATION: 1.05,
    VELOCITY_DISSIPATION: 0.35,
    PRESSURE: 0.8,
    PRESSURE_ITERATIONS: 20,
    CURL: 32,
    SPLAT_RADIUS: 0.2,
    SPLAT_FORCE: 6200,
    SHADING: true,
    COLORFUL: true,
    COLOR_UPDATE_SPEED: 9,
    PAUSED: false,
    BACK_COLOR: { r: 3, g: 6, b: 18 },
    TRANSPARENT: false,
    BLOOM: true,
    BLOOM_INTENSITY: 0.45,
    BLOOM_THRESHOLD: 0.68,
    SUNRAYS: true,
    SUNRAYS_WEIGHT: 0.6,
};

/** 在下一帧绘制前把 webgl canvas 抄到 2D canvas 上，否则拿到的是空图。 */
function snapshot(canvas) {
    return new Promise((resolve) => {
        requestAnimationFrame(() => {
            try {
                const snap = document.createElement('canvas');
                snap.width = canvas.width || 1;
                snap.height = canvas.height || 1;
                const ctx = snap.getContext('2d');
                ctx.drawImage(canvas, 0, 0);
                const url = snap.toDataURL('image/png');
                if (url && url.length > 5000) {
                    resolve(url);
                    return;
                }
            } catch (err) {
                console.warn('[fluid] 取帧失败', err);
            }
            resolve('');
        });
    });
}

export async function startFluid(root, onDone) {
    if (typeof window.WebGLFluid !== 'function') {
        console.warn('[fluid] 没拿到 WebGLFluid，跳过这一关');
        onDone();
        return;
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'q-canvas q-fluid';
    // 先抢一个保留缓冲的上下文，库后面 getContext 拿到的就是这一个
    try {
        canvas.getContext('webgl2', {
            alpha: true,
            depth: false,
            stencil: false,
            antialias: false,
            preserveDrawingBuffer: true,
        });
    } catch (err) {
        /* 拿不到就让库自己建 */
    }
    root.appendChild(canvas);
    await new Promise((r) => requestAnimationFrame(() => r()));

    try {
        window.WebGLFluid(canvas, PALETTE);
    } catch (err) {
        console.warn('[fluid] 初始化失败，跳过', err);
        canvas.remove();
        onDone();
        return;
    }

    // 没人动的时候也得有东西在流
    const auto = setInterval(() => {
        const w = canvas.clientWidth || 1;
        const h = canvas.clientHeight || 1;
        const t = performance.now() / 1000;
        const x = w * (0.5 + 0.34 * Math.cos(t * 1.3));
        const y = h * (0.5 + 0.32 * Math.sin(t * 1.9));
        canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
    }, 380);

    await new Promise((resolve) => setTimeout(resolve, 5000));
    clearInterval(auto);

    const url = await snapshot(canvas);

    if (url) {
        const img = document.createElement('img');
        img.className = 'q-canvas q-fluid q-freeze';
        img.src = url;
        root.appendChild(img);
        window.__fluidBackdrop = url;
        canvas.remove();

        await new Promise((r) => setTimeout(r, 1500));
        img.classList.add('q-fade');
        await new Promise((r) => setTimeout(r, 700));
        img.remove();
    } else {
        canvas.classList.add('q-fade');
        await new Promise((r) => setTimeout(r, 700));
        canvas.remove();
    }

    onDone();
}
