/**
 * 关卡：星空流体
 *
 * 直接把 cloydlau/webgl-fluid（PavelDoGreat/WebGL-Fluid-Simulation 的封装，MIT）
 * 调到一张全屏 canvas 上：手划过的每一笔都是真的纳维-斯托克斯涡流。
 * 五秒后把这一帧钉住，留在原地给人看一眼。
 *
 * 这一关接着上一关的雪夜，不另开片场：
 * 背景用第 2 关那片夜空的底色，splat 的颜色在库里的生成函数改成了圣诞色，
 * 雪继续飘在画布上面，进场用 gl-transitions 的 CrossWarp 从雪地那帧揭开。
 */
import { crossWarp } from './transition.js';
import { createSnowfall } from './snowfall.js';

const PALETTE = {
    IMMEDIATE: true,
    TRIGGER: 'hover',
    AUTO: true,
    INTERVAL: 1100,
    SPLAT_COUNT: 6,
    SIM_RESOLUTION: 128,
    DYE_RESOLUTION: 1024,
    CAPTURE_RESOLUTION: 512,
    DENSITY_DISSIPATION: 1.25,
    VELOCITY_DISSIPATION: 0.35,
    PRESSURE: 0.8,
    PRESSURE_ITERATIONS: 20,
    CURL: 32,
    SPLAT_RADIUS: 0.16,
    SPLAT_FORCE: 6200,
    SHADING: true,
    COLORFUL: true,
    COLOR_UPDATE_SPEED: 9,
    PAUSED: false,
    // 和第 2 关同一片天：three 里的雾色是 0x0a1730
    BACK_COLOR: { r: 10, g: 23, b: 48 },
    TRANSPARENT: false,
    BLOOM: true,
    BLOOM_INTENSITY: 0.26,
    BLOOM_THRESHOLD: 0.8,
    SUNRAYS: true,
    SUNRAYS_WEIGHT: 0.3,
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

/**
 * @param {HTMLElement} root 关卡容器
 * @param {() => void} onDone 这一关结束
 * @param {HTMLCanvasElement|null} fromShot 上一关的最后一帧，用来做揭开
 * @param {HTMLCanvasElement|null} cover 进场时盖住初始化的那张静态帧
 */
export async function startFluid(root, onDone, fromShot, cover) {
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

    // 雪接着上一关飘在画布上面
    const stopSnow = createSnowfall(root);

    // 先甩几笔：转场揭开的时候天上已经有光，不是一片空黑
    const w0 = canvas.clientWidth || window.innerWidth;
    const h0 = canvas.clientHeight || window.innerHeight;
    const seedAt = (fx, fy) => {
        canvas.dispatchEvent(new MouseEvent('mousemove', {
            clientX: w0 * fx,
            clientY: h0 * fy,
            bubbles: true,
        }));
    };
    seedAt(0.42, 0.58);
    seedAt(0.52, 0.46);
    seedAt(0.6, 0.55);
    seedAt(0.48, 0.62);

    // 从雪地那帧揭成一片会流动的暖色夜空
    // （gl-transitions / Directional：整块画面往上推出去，像抬头看向天）
    if (fromShot) {
        if (cover) cover.remove();
        await crossWarp({
            from: fromShot,
            to: canvas,
            live: true,
            ms: 900,
            variant: 'directional',
            direction: [0, 1],
        });
    }
    if (cover && cover.isConnected) cover.remove();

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
        stopSnow();
        await new Promise((r) => setTimeout(r, 700));
        img.remove();
    } else {
        canvas.classList.add('q-fade');
        stopSnow();
        await new Promise((r) => setTimeout(r, 700));
        canvas.remove();
    }

    onDone();
}
