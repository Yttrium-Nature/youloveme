/**
 * 关卡串联。
 *
 * 密码门放行后接管画面，一关接一关往下走，最后停在落款牌上。
 * 图形全部来自 Twemoji（CC-BY 4.0），手势来自 MediaPipe 官方 GestureRecognizer（Apache-2.0），
 * 树本身来自 Timo8848/gesture-Christmas_tree-3d_with_photo（MIT）—— 没有一笔是手绘的。
 */
import * as THREE from 'three';
import { startPiggy } from './piggy.js';
import { startFluid } from './fluid.js';
import { startHandTracking, preloadHands } from './hands.js';

const TW = './assets/twemoji/';
const art = (n) => `${TW}${n}.svg`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let root = null;
let running = false;

function ensureRoot() {
    if (root && root.isConnected) return root;
    root = document.createElement('div');
    root.id = 'quest';
    document.body.appendChild(root);
    return root;
}

function makeStage(extra = '', html = '') {
    const el = document.createElement('div');
    el.className = `q-stage ${extra}`.trim();
    el.innerHTML = html;
    ensureRoot().appendChild(el);
    return new Promise((resolve) => requestAnimationFrame(() => resolve(el)));
}

function closeStage(el) {
    el.classList.add('q-out');
    setTimeout(() => el.remove(), 700);
}

/** 树整组；拿不到就当没有，关卡自动降级成纯 UI。 */
async function treeGroup() {
    try {
        const mod = await import('./scene.js');
        return mod.mainGroup || null;
    } catch (err) {
        return null;
    }
}

/* ---------------- 1. 雪地小猪 ---------------- */

async function piggyStage() {
    const el = await makeStage('q-night q-piggy');
    const shot = await new Promise((resolve) => {
        startPiggy(el, resolve).catch((err) => {
            console.warn('[quest] 小猪关卡失败，跳过', err);
            resolve(null);
        });
    });

    // 猪关淡出的那几百毫秒里，后面露出来的是完整大树 —— 先把树收掉再退场
    const g = await treeGroup();
    if (g) g.scale.setScalar(0.08);

    // 最后一帧交给第 3 关做转场，所以这里直接撤场，不再叠一段黑
    el.remove();
    return shot;
}

/* ---------------- 2. 星空流体 ---------------- */

async function fluidStage(shot) {
    const el = await makeStage('q-night q-fluidstage');

    // 流体初始化要几百毫秒：这段时间把上一关的最后一帧钉在屏幕上盖住，
    // 等到转场真正开始再交给 CrossWarp
    let cover = null;
    if (shot) {
        cover = document.createElement('canvas');
        cover.className = 'q-cover';
        cover.width = shot.width;
        cover.height = shot.height;
        cover.getContext('2d').drawImage(shot, 0, 0);
        el.appendChild(cover);
    }

    await new Promise((resolve) => {
        startFluid(el, resolve, shot, cover).catch((err) => {
            console.warn('[quest] 流体关卡失败，跳过', err);
            resolve();
        });
    });

    // 趁流体画面还在，先把树下回苗，再用一块不透明的幕布接住，
    // 免得切场的时候把一整棵大树漏出来
    const g = await treeGroup();
    if (g) g.scale.setScalar(0.08);

    const veil = await makeStage('q-veil');
    el.remove();
    await wait(380);
    veil.classList.add('q-out');
    await wait(620);
    veil.remove();
}

/* ---------------- 3. 浇水：五瓢各长一成，第六瓢直接长成 ---------------- */

const GROW_STEPS = [0.1, 0.2, 0.3, 0.4, 0.5];

async function growStage() {
    const g = await treeGroup();
    if (g) g.scale.setScalar(0.08);

    const el = await makeStage('q-clear q-grow', `
        <button class="q-drop" type="button" aria-label="浇水">
            <img src="${art('1f4a7')}" alt="">
        </button>
    `);

    const btn = el.querySelector('.q-drop');
    let clicks = 0;

    await new Promise((resolve) => {
        const water = (e) => {
            if (e) e.preventDefault();
            if (clicks >= GROW_STEPS.length + 1) return;
            clicks += 1;

            if (clicks <= GROW_STEPS.length) {
                // 一瓢一成
                if (g) g.scale.setScalar(GROW_STEPS[clicks - 1]);
            } else {
                // 最后一瓢：直接窜成一棵完整的树
                if (g) {
                    g.scale.setScalar(1.24);
                    setTimeout(() => { if (g) g.scale.setScalar(1.06); }, 240);
                    setTimeout(() => { if (g) g.scale.setScalar(1); }, 430);
                }
                setTimeout(resolve, 1150);
            }

            btn.classList.remove('q-pop');
            void btn.offsetWidth;
            btn.classList.add('q-pop');
        };

        btn.addEventListener('click', water);
        el.addEventListener('pointerdown', (e) => {
            if (e.target === el) water(e);
        });
    });

    closeStage(el);
    await wait(620);
}

/* ---------------- 4. 挥手洒星 ---------------- */

async function starStage() {
    const el = await makeStage('q-clear q-stars');

    let spawned = 0;
    const need = 30;
    let finished = false;
    let handAt = 0;
    let stopHand = () => {};
    let finish;

    const done = new Promise((r) => { finish = r; });

    const spawn = (x, y) => {
        const img = document.createElement('img');
        img.className = 'q-star';
        img.src = art('2b50');
        const size = 14 + Math.random() * 26;
        img.style.width = `${size}px`;
        img.style.left = `${x + (Math.random() - 0.5) * 70}px`;
        img.style.top = `${y}px`;
        img.style.setProperty('--dx', `${(Math.random() - 0.5) * 220}px`);
        img.style.setProperty('--dy', `${260 + Math.random() * 320}px`);
        img.style.setProperty('--rot', `${(Math.random() - 0.5) * 540}deg`);
        el.appendChild(img);
        setTimeout(() => img.remove(), 2800);

        spawned += 1;
        if (!finished && spawned >= need) {
            finished = true;
            setTimeout(finish, 1100);
        }
    };

    // 摄像头：张开手掌对着镜头晃，星子跟着手落下来
    startHandTracking((g, cx, cy) => {
        if (!g) return;
        if (g.name !== 'Open_Palm' && g.name !== 'ILove_You' && g.name !== 'Victory') return;
        const now = performance.now();
        if (now - handAt < 95) return;
        handAt = now;
        spawn(cx * window.innerWidth, cy * window.innerHeight);
    }).then((stop) => { stopHand = stop; });

    // 手指 / 鼠标也能划
    let last = 0;
    const onMove = (e) => {
        const now = performance.now();
        if (now - last < 55) return;
        last = now;
        spawn(e.clientX, e.clientY);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerdown', onMove);

    // 兜底：六秒还没洒够就自己补
    setTimeout(() => {
        if (finished) return;
        const assist = setInterval(() => {
            if (finished) {
                clearInterval(assist);
                return;
            }
            spawn(window.innerWidth * Math.random(), window.innerHeight * 0.22);
        }, 90);
    }, 6000);

    await done;
    stopHand();
    closeStage(el);
    await wait(560);
}

/* ---------------- 5. 比心点灯 ---------------- */

async function heartStage() {
    const el = await makeStage('q-clear q-heart', `
        <div class="q-ring">
            <img class="q-hint" src="${art('1f91f')}" alt="">
        </div>
        <div class="q-glow"></div>
    `);

    const ring = el.querySelector('.q-ring');
    const HOLD = 1200;
    let touchAt = 0;
    let gestureAt = 0;
    let lit = false;
    let raf = 0;
    let stopHand = () => {};

    // 摄像头：比出「爱你」的手势（🤟）保持一秒半，树顶就亮
    startHandTracking((g) => {
        if (lit) return;
        if (g && g.name === 'ILove_You') {
            if (!gestureAt) gestureAt = performance.now();
        } else {
            gestureAt = 0;
        }
    }).then((stop) => { stopHand = stop; });

    await new Promise((resolve) => {
        const tick = () => {
            const now = performance.now();
            const pTouch = touchAt ? Math.min(1, (now - touchAt) / HOLD) : 0;
            const pHand = gestureAt ? Math.min(1, (now - gestureAt) / HOLD) : 0;
            const p = Math.max(pTouch, pHand);
            ring.style.setProperty('--p', p.toFixed(3));

            if (p >= 1 && !lit) {
                lit = true;
                el.classList.add('q-lit');
                cancelAnimationFrame(raf);
                setTimeout(resolve, 1600);
                return;
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);

        el.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            if (!touchAt) touchAt = performance.now();
            ring.classList.add('q-holding');
        });
        const release = () => {
            if (lit) return;
            touchAt = 0;
            ring.classList.remove('q-holding');
            ring.style.setProperty('--p', '0');
        };
        el.addEventListener('pointerup', release);
        el.addEventListener('pointercancel', release);
        el.addEventListener('pointerleave', release);
    });

    stopHand();
    closeStage(el);
    await wait(600);
}

/* ---------------- 6. 挂饰 ---------------- */

async function ornamentStage() {
    const items = ['1f514', '1f36c', '1f381'];
    const el = await makeStage('q-clear q-orn', `
        <div class="q-tray">
            ${items.map((n) => `<img class="q-orn-item" src="${art(n)}" data-n="${n}" alt="">`).join('')}
        </div>
    `);

    const tray = el.querySelector('.q-tray');
    let placed = 0;

    await new Promise((resolve) => {
        el.querySelectorAll('.q-orn-item').forEach((item) => {
            let dragging = false;
            let offX = 0;
            let offY = 0;

            item.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                const r = item.getBoundingClientRect();
                offX = e.clientX - r.left;
                offY = e.clientY - r.top;
                dragging = true;
                item.classList.add('q-dragging');
                item.setPointerCapture?.(e.pointerId);
            });

            item.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                item.style.left = `${e.clientX - offX}px`;
                item.style.top = `${e.clientY - offY}px`;
            });

            item.addEventListener('pointerup', (e) => {
                if (!dragging) return;
                dragging = false;
                item.classList.remove('q-dragging');

                const inTree = e.clientY < window.innerHeight * 0.72 && e.clientY > window.innerHeight * 0.12;
                if (inTree) {
                    item.classList.add('q-hung');
                    item.style.left = `${e.clientX - offX}px`;
                    item.style.top = `${e.clientY - offY}px`;
                    item.style.pointerEvents = 'none';
                    // 挂上去就从托盘里挪出来，托盘那一排会一件件变少，最后整条退场
                    el.appendChild(item);
                    placed += 1;
                    if (placed >= items.length) {
                        tray.classList.add('q-tray-done');
                        setTimeout(() => {
                            tray.style.display = 'none';
                            resolve();
                        }, 650);
                    }
                } else {
                    item.classList.add('q-back');
                    setTimeout(() => {
                        item.style.left = '';
                        item.style.top = '';
                        item.classList.remove('q-back');
                    }, 320);
                }
            });
        });
    });

    closeStage(el);
    await wait(600);
}

/* ---------------- 7. 许愿：文字绕树 ---------------- */

function textTexture(str) {
    const size = 96;
    const pad = 26;
    const font = `700 ${size}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = font;
    const tw = Math.ceil(probe.measureText(str).width);

    const c = document.createElement('canvas');
    c.width = tw + pad * 2;
    c.height = size + pad * 2;
    const ctx = c.getContext('2d');
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 190, 110, .95)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#fff0c8';
    ctx.fillText(str, c.width / 2, c.height / 2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fffbf2';
    ctx.fillText(str, c.width / 2, c.height / 2);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return { tex, aspect: c.width / c.height };
}

/** 把一句话拆成两字一片，串成一条螺旋，从树底一路转到树顶消失。 */
async function flyWish(text) {
    const mod = await import('./scene.js');
    const parent = mod.mainGroup;
    if (!parent) {
        await wait(1800);
        return;
    }

    const chars = [...text];
    const chunks = chars.slice(0, 16);

    const H = 19;         // 螺旋从树根爬到树顶的高度
    const R = 7.4;        // 树根处的盘旋半径
    const TURNS = 1.6;    // 绕树一圈半
    const SPEED = 6.6;    // 每秒爬升多少
    const SPACING = 1.12; // 相邻两片之间沿螺旋隔开多远
    const START_Y = -2.6;

    const group = new THREE.Group();
    const bits = [];

    chunks.forEach((chunk, i) => {
        const { tex, aspect } = textTexture(chunk);
        const mat = new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            blending: THREE.AdditiveBlending,
        });
        const sp = new THREE.Sprite(mat);
        const h = 2.05;
        sp.scale.set(h * aspect, h, 1);
        group.add(sp);
        bits.push({ sp, tex, mat, offset: i * SPACING });
    });

    parent.add(group);

    const t0 = performance.now();
    // 整串像一条会爬树的珠帘，一起往上走，前一个字先到树顶消失
    const top = H + 0.6;

    await new Promise((resolve) => {
        const step = () => {
            const elapsed = (performance.now() - t0) / 1000;
            let allDone = true;

            for (const b of bits) {
                const y = START_Y - b.offset + elapsed * SPEED;
                if (y > top) {
                    b.mat.opacity = 0;
                    continue;
                }
                allDone = false;

                const u = Math.max(0, Math.min(1, y / H));
                const angle = u * TURNS * Math.PI * 2;
                const r = R * (1 - u * 0.76) + 1.4;
                b.sp.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);

                let op = Math.min(1, (y - START_Y + 0.4) / 2.2);
                if (y > H - 3) op = Math.min(op, Math.max(0, (top - y) / 3.6));
                b.mat.opacity = Math.max(0, op);
            }

            if (allDone || elapsed > 18) {
                resolve();
                return;
            }
            requestAnimationFrame(step);
        };
        step();
    });

    parent.remove(group);
    bits.forEach((b) => {
        b.sp.material.dispose();
        b.tex.dispose();
    });
}

async function wishStage() {
    const el = await makeStage('q-clear q-wish', `
        <form class="q-wishform" autocomplete="off">
            <input type="text" maxlength="16" placeholder="…" aria-label="愿望">
            <button type="submit" aria-label="挂上去">→</button>
        </form>
    `);

    const form = el.querySelector('.q-wishform');
    const input = el.querySelector('input');

    const text = await new Promise((resolve) => {
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const v = (input.value || '').trim();
            if (!v) {
                input.focus();
                return;
            }
            form.classList.add('q-wish-fly');
            resolve(v.replace(/[<>&]/g, ''));
        });
        setTimeout(() => input.focus(), 400);
    });

    await wait(500);
    await flyWish(text);

    closeStage(el);
    await wait(700);
}

/* ---------------- 8. 砸礼物盒 ---------------- */

async function giftStage() {
    const el = await makeStage('q-clear q-gift', `
        <button class="q-box" type="button" aria-label="打开">
            <img src="${art('1f381')}" alt="">
        </button>
    `);

    const box = el.querySelector('.q-box');

    await new Promise((resolve) => {
        let opened = false;
        box.addEventListener('click', () => {
            if (opened) return;
            opened = true;
            box.classList.add('q-burst');

            for (let i = 0; i < 26; i++) {
                const bit = document.createElement('img');
                bit.className = 'q-confetti';
                bit.src = art(i % 3 === 0 ? '2b50' : i % 3 === 1 ? '1f36c' : '1f514');
                bit.style.setProperty('--ax', `${(Math.random() - 0.5) * 620}px`);
                bit.style.setProperty('--ay', `${-180 - Math.random() * 420}px`);
                bit.style.setProperty('--rt', `${(Math.random() - 0.5) * 720}deg`);
                bit.style.left = '50%';
                bit.style.top = '52%';
                el.appendChild(bit);
                setTimeout(() => bit.remove(), 2200);
            }

            setTimeout(resolve, 1800);
        });
    });

    closeStage(el);
    await wait(600);
}

/* ---------------- 9. 落款 ---------------- */

async function signStage() {
    const g = await treeGroup();
    if (g) {
        g.scale.setScalar(0.84);
        g.position.y = 2.6;
    }

    await makeStage('q-clear q-signstage', `
        <div class="q-sign">
            <span class="q-smirk">😏</span>
            <p class="q-line1">亲爱的Dr.</p>
            <p class="q-line2">我的DR呢</p>
            <time class="q-date">2026·12·25</time>
        </div>
    `);

    ensureRoot().classList.add('q-final');
}

/* ---------------- 主流程 ---------------- */

async function run() {
    if (running) return;
    running = true;

    ensureRoot().classList.add('active');

    try {
        const shot = await piggyStage();
        await fluidStage(shot);
        await growStage();
        await starStage();
        await heartStage();
        await ornamentStage();
        await wishStage();
        await giftStage();
        await signStage();
    } catch (err) {
        console.warn('[quest] 关卡异常，直接进入树', err);
    }

    running = false;
    document.body.classList.add('quest-done');
    window.dispatchEvent(new CustomEvent('quest:done'));
}

export function startQuest() {
    preloadHands();
    run();
}



