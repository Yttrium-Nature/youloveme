/**
 * 手势：直接用 MediaPipe 官方的 GestureRecognizer（tasks-vision，Apache-2.0），
 * 不再自己写判定规则。
 *
 * 它给的是现成的八类手势（Open_Palm / Closed_Fist / Thumb_Up / Victory / ILove_You …），
 * 我们只挑两个用：挥手洒星用 Open_Palm，比心点灯用 ILove_You（🤟 就是「爱你」那个）。
 * 摄像头或模型拿不到时静默降级，让关卡退回触摸操作。
 */
import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm';
const MODEL =
    'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

let recognizer = null;
let loading = null;

/** 21 个关节里哪几根手指是伸直的（按离手腕的距离粗判，够用且稳）。 */
function fingerState(lm) {
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
    const wrist = lm[0];
    const tips = [8, 12, 16, 20];
    const pips = [6, 10, 14, 18];
    const up = tips.map((t, i) => d(lm[t], wrist) > d(lm[pips[i]], wrist) * 1.08);
    return {
        thumb: d(lm[4], lm[17]) > d(lm[2], lm[17]) * 1.04,
        index: up[0],
        middle: up[1],
        ring: up[2],
        pinky: up[3],
    };
}

async function ensureRecognizer() {
    if (recognizer) return recognizer;
    if (loading) return loading;

    loading = (async () => {
        try {
            const fileset = await FilesetResolver.forVisionTasks(WASM);
            const opts = {
                baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
                runningMode: 'VIDEO',
                numHands: 1,
                minHandDetectionConfidence: 0.34,
                minHandPresenceConfidence: 0.34,
                minTrackingConfidence: 0.34,
            };
            try {
                recognizer = await GestureRecognizer.createFromOptions(fileset, opts);
            } catch (err) {
                opts.baseOptions.delegate = 'CPU';
                recognizer = await GestureRecognizer.createFromOptions(fileset, opts);
            }
            return recognizer;
        } catch (err) {
            console.warn('[hands] 手势模型没起来，退回触摸', err);
            return null;
        }
    })();

    return loading;
}

/** 提前把模型下下来，等真的要用的时候就不用干等了。 */
export function preloadHands() {
    ensureRecognizer();
}

function loop(video, onFrame, state) {
    const tick = () => {
        state.raf = requestAnimationFrame(tick);
        if (!recognizer || video.readyState < 2) return;
        const ts = performance.now();
        if (ts - state.last < 66) return;
        state.last = ts;

        try {
            const res = recognizer.recognizeForVideo(video, ts);
            const g = res.gestures?.[0]?.[0];
            const lm = res.landmarks?.[0];
            let cx = 0.5;
            let cy = 0.5;
            if (lm && lm.length) {
                cx = 1 - lm[9].x; // 镜像，手上左就是屏上右
                cy = lm[9].y;
            }

            let name = g && g.score > 0.4 ? g.categoryName : null;
            // 分类器给分低的时候，用关节位置兜一下「爱你」那个手势：
            // 拇指、食指、小指伸着，中指无名指收着
            if (lm && lm.length === 21 && (name !== 'ILove_You')) {
                const p = fingerState(lm);
                if (p.thumb && p.index && p.pinky && !p.middle && !p.ring) {
                    name = 'ILove_You';
                } else if (!name && p.thumb && p.index && p.middle && p.ring && p.pinky) {
                    name = 'Open_Palm';
                }
            }

            onFrame(name ? { name, score: g ? g.score : 0 } : null, cx, cy);
        } catch (err) {
            /* 单帧失败无所谓 */
        }
    };
    tick();
}

/**
 * 开始跟踪。
 * @returns {Promise<() => void>} 停止函数；拿不到摄像头时是一个空函数。
 */
export async function startHandTracking(onFrame) {
    const video = document.getElementById('webcam');
    if (!video) return () => {};

    try {
        if (!video.srcObject) {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: 640, height: 480, facingMode: 'user' },
                audio: false,
            });
            video.srcObject = stream;
            video.muted = true;
            await video.play().catch(() => {});
        }
    } catch (err) {
        return () => {};
    }

    const rec = await ensureRecognizer();
    if (!rec) return () => {};

    const state = { raf: 0, last: 0 };
    loop(video, onFrame, state);

    return () => {
        cancelAnimationFrame(state.raf);
    };
}
