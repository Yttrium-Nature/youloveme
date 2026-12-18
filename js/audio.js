/**
 * 背景音乐。
 *
 * 线上放 assets/music/stay-with-me.mp3（CHANYEOL & Punch《Stay With Me》，
 * 由站主自行放入仓库，仅用于这一个私人圣诞页）。
 * 浏览器的自动播放策略要求先有用户操作，所以在第一次点击/按键时淡入。
 */

const audio = document.getElementById('bgm');
const btn = document.getElementById('sound');

const DEFAULT_SRC = 'assets/music/stay-with-me.mp3';

const TARGET = 0.34;
const ICON_ON = 'assets/twemoji/1f3b5.svg';
const ICON_OFF = 'assets/twemoji/1f507.svg';

let started = false;
let fadeRaf = 0;

function fadeTo(to, ms = 2200) {
    cancelAnimationFrame(fadeRaf);
    const from = audio.volume;
    const t0 = performance.now();
    const step = () => {
        const p = Math.min(1, (performance.now() - t0) / ms);
        audio.volume = Math.max(0, Math.min(1, from + (to - from) * p));
        if (p < 1) fadeRaf = requestAnimationFrame(step);
    };
    step();
}

function start() {
    if (started || !audio) return;
    started = true;
    if (!audio.muted) {
        audio.volume = 0;
        fadeTo(TARGET);
    }
    const p = audio.play();
    if (p && typeof p.then === 'function') {
        p.catch(() => {
            // 还没拿到用户手势，等下一次点击再试
            started = false;
            audio.volume = TARGET;
        });
    }
}

export function initAudio() {
    if (!audio) return;
    audio.volume = 0;

    const kick = () => start();
    document.addEventListener('pointerdown', kick, { once: true, capture: true });
    document.addEventListener('keydown', kick, { once: true, capture: true });
    document.addEventListener('touchstart', kick, { once: true, capture: true, passive: true });

    if (!btn) return;
    const icon = btn.querySelector('img');
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        start();
        const mute = !audio.muted;
        audio.muted = mute;
        if (icon) icon.src = mute ? ICON_OFF : ICON_ON;
        btn.classList.toggle('sound-off', mute);
    });
}
