/**
 * 背景音乐。
 *
 * 线上默认放 assets/music/dreamy-ambient.mp3（Dreamy Ambient Background Music，
 * Free Sounds Library，CC BY 4.0）。如果你在自己电脑里放了 assets/music/local.mp3，
 * 本机打开时就用那一首；这个文件被 .gitignore 忽略，不会进仓库、不会出现在公开链接里。
 * 浏览器的自动播放策略要求先有用户操作，所以在第一次点击/按键时淡入。
 */

const audio = document.getElementById('bgm');
const btn = document.getElementById('sound');

const DEFAULT_SRC = 'assets/music/dreamy-ambient.mp3';
const LOCAL_SRC = 'assets/music/local.mp3';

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

/** 本机有 local.mp3 就换成它，没有就继续用线上那首。 */
function probeLocal() {
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.addEventListener('loadedmetadata', () => {
        const playing = started && !audio.paused;
        audio.src = LOCAL_SRC;
        audio.load();
        if (playing) {
            audio.currentTime = 0;
            audio.play().catch(() => {});
        }
        console.info('[audio] 用本机音乐 assets/music/local.mp3');
    }, { once: true });
    probe.addEventListener('error', () => {}, { once: true });
    probe.src = LOCAL_SRC;
}

export function initAudio() {
    if (!audio) return;
    audio.volume = 0;
    probeLocal();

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
