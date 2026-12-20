/**
 * 让树跟着歌呼吸。
 *
 * BPM 不是自己猜的：整首歌交给 bpm-detective（MIT，见 assets/vendor/bpm-detect.js）
 * 算一次，之后只按 audio.currentTime 推出「现在是第几拍的第几个百分比」，
 * 运行时零开销。
 *
 * 之所以没用最初列出的 web-audio-beat-detector：那个包是 worker + broker 三个包
 * 互相 require 的结构，静态站上没法直接 import；bpm-detective 是同一类算法的
 * 单文件实现，改一处 export 就能用。
 */
import detectBPM from '../assets/vendor/bpm-detect.js';

const audio = document.getElementById('bgm');

let bpm = 0;
let started = false;

/** 测出来的 BPM，没测到就是 0。 */
export function getBPM() {
    return bpm;
}

/**
 * 拍内相位：每拍开头冲到 1，然后回落，像灯被鼓点敲一下。
 * 音乐没在放（或被静音）时返回 0，树的呼吸就退回自己那条淡淡的正弦。
 */
export function beatPulse() {
    if (!bpm || !audio || audio.paused || audio.muted) return 0;

    const beats = (audio.currentTime || 0) * (bpm / 60);
    const p = beats - Math.floor(beats);
    // 前 16% 起亮，其余时间衰减
    return p < 0.16 ? p / 0.16 : Math.max(0, 1 - (p - 0.16) / 0.46);
}

/** 解码整首歌算 BPM；只跑一次，失败就当没有节拍。 */
export async function initBeat() {
    if (started || !audio) return;
    started = true;

    // 手机上解码整首歌要几十 MB 内存，低配档直接放弃（树还有自己的呼吸）
    const lowMem = (navigator.deviceMemory || 4) <= 2;
    if (lowMem) return;

    try {
        const src = audio.currentSrc || audio.getAttribute('src');
        if (!src) return;

        const res = await fetch(src);
        if (!res.ok) return;
        const raw = await res.arrayBuffer();

        // 用 22.05kHz 解码：节拍只需要低频包络，采样率砍一半，内存也砍一半
        const Ctx = window.AudioContext || window.webkitAudioContext;
        let ctx;
        try {
            ctx = new Ctx({ sampleRate: 22050 });
        } catch {
            ctx = new Ctx();
        }

        const data = await ctx.decodeAudioData(raw);
        const value = await detectBPM(data);

        if (typeof value === 'number' && value > 40 && value < 220) {
            bpm = value;
            // 调试用：控制台里 __bpm 一眼看到测出来多少
            window.__bpm = value;
        }

        ctx.close?.();
    } catch (err) {
        console.info('[beat] 没能算出 BPM，树按自己的节奏呼吸', err?.message || err);
    }
}
