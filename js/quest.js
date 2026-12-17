/**
 * 关卡串联。
 *
 * 密码门放行后接管画面，一关接一关往下走，最后停在落款牌上。
 * 每一关自己建容器、自己清理；图形全部来自 Twemoji（CC-BY 4.0），没有手绘。
 */
import { startPiggy } from './piggy.js';
import { startFluid } from './fluid.js';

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

/** 树的整组对象，拿不到就当没有（关卡自动降级成纯 UI）。 */
async function treeGroup() {
    try {
        const mod = await import('./scene.js');
        if (!mod.mainGroup) {
            await wait(1200);
        }
        return mod.mainGroup || null;
    } catch (err) {
        return null;
    }
}

/* ---------------- 1. 雪地小猪 ---------------- */

async function piggyStage() {
    const el = await makeStage('q-night q-piggy');
    await new Promise((resolve) => {
        startPiggy(el, resolve).catch((err) => {
            console.warn('[quest] 小猪关卡失败，跳过', err);
            resolve();
        });
    });
    closeStage(el);
    await wait(620);
}

/* ---------------- 2. 星空流体 ---------------- */

async function fluidStage() {
    const el = await makeStage('q-night q-fluidstage');
    await new Promise((resolve) => {
        startFluid(el, resolve).catch((err) => {
            console.warn('[quest] 流体关卡失败，跳过', err);
            resolve();
        });
    });
    closeStage(el);
    await wait(620);
}

/* ---------------- 3. 浇水，让它长大 ---------------- */

async function growStage() {
    const g = await treeGroup();
    const el = await makeStage('q-clear q-grow', `
        <button class="q-drop" type="button" aria-label="浇水">
            <img src="${art('1f4a7')}" alt="">
        </button>
    `);

    let step = 0;
    const total = 6;
    if (g) g.scale.setScalar(0.06);

    const btn = el.querySelector('.q-drop');

    await new Promise((resolve) => {
        const water = (e) => {
            if (e) e.preventDefault();
            if (step >= total) return;
            step += 1;
            const target = 0.06 + (step / total) * 0.94;
            if (g) {
                g.scale.setScalar(target);
                clearTimeout(g.userData.growTimer);
                g.userData.growTimer = setTimeout(() => {
                    if (g) g.scale.setScalar(target);
                }, 0);
            }
            btn.classList.remove('q-pop');
            void btn.offsetWidth;
            btn.classList.add('q-pop');

            if (step >= total) {
                // 最后一瓢水：猛地窜上去再回弹
                if (g) {
                    g.scale.setScalar(1.22);
                    setTimeout(() => { if (g) g.scale.setScalar(1.04); }, 260);
                    setTimeout(() => { if (g) g.scale.setScalar(1); }, 460);
                }
                setTimeout(resolve, 1100);
            }
        };

        btn.addEventListener('click', water);
        el.addEventListener('pointerdown', (e) => {
            if (e.target === el) water(e);
        });
    });

    closeStage(el);
    await wait(600);
}

/* ---------------- 4. 挥手洒星 ---------------- */

async function starStage() {
    const el = await makeStage('q-clear q-stars');

    let spawned = 0;
    const need = 30;
    let last = 0;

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
    };

    await new Promise((resolve) => {
        const onMove = (e) => {
            const now = performance.now();
            if (now - last < 55) return;
            last = now;
            spawn(e.clientX, e.clientY);
            if (spawned >= need) {
                el.removeEventListener('pointermove', onMove);
                setTimeout(resolve, 1200);
            }
        };
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerdown', (e) => spawn(e.clientX, e.clientY));

        // 兜底：六秒还没洒够就自己补，别把人钉在这一关
        setTimeout(() => {
            if (spawned >= need) return;
            const assist = setInterval(() => {
                spawn(window.innerWidth * Math.random(), window.innerHeight * 0.22);
                if (spawned >= need) {
                    clearInterval(assist);
                    setTimeout(resolve, 900);
                }
            }, 90);
        }, 6000);
    });

    closeStage(el);
    await wait(560);
}

/* ---------------- 5. 比心，点灯 ---------------- */

async function heartStage() {
    const el = await makeStage('q-clear q-heart', `
        <div class="q-ring"><i></i></div>
        <div class="q-glow"></div>
    `);

    const ring = el.querySelector('.q-ring');
    const hold = 1500;
    let startAt = 0;
    let raf = 0;
    let done = false;

    await new Promise((resolve) => {
        const tick = () => {
            if (!startAt) return;
            const p = Math.min(1, (performance.now() - startAt) / hold);
            ring.style.setProperty('--p', p.toFixed(3));
            if (p >= 1 && !done) {
                done = true;
                el.classList.add('q-lit');
                setTimeout(resolve, 1600);
                return;
            }
            raf = requestAnimationFrame(tick);
        };
        const down = (e) => {
            if (done) return;
            e.preventDefault();
            startAt = performance.now();
            ring.classList.add('q-holding');
            tick();
        };
        const up = () => {
            if (done) return;
            startAt = 0;
            cancelAnimationFrame(raf);
            ring.classList.remove('q-holding');
            ring.style.setProperty('--p', '0');
        };
        el.addEventListener('pointerdown', down);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
        el.addEventListener('pointerleave', up);
    });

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

                // 落在树身上就挂住
                const inTree = e.clientY < window.innerHeight * 0.72 && e.clientY > window.innerHeight * 0.12;
                if (inTree) {
                    item.classList.add('q-hung');
                    item.style.left = `${e.clientX - offX}px`;
                    item.style.top = `${e.clientY - offY}px`;
                    item.style.pointerEvents = 'none';
                    placed += 1;
                    if (placed >= items.length) {
                        tray.classList.add('q-tray-done');
                        setTimeout(resolve, 900);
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

/* ---------------- 7. 许愿 ---------------- */

async function wishStage() {
    const el = await makeStage('q-clear q-wish', `
        <form class="q-wishform" autocomplete="off">
            <input type="text" maxlength="16" placeholder="…" aria-label="愿望">
            <button type="submit" aria-label="挂上去">→</button>
        </form>
    `);

    const form = el.querySelector('.q-wishform');
    const input = el.querySelector('input');

    await new Promise((resolve) => {
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const text = (input.value || '').trim();
            if (!text) {
                input.focus();
                return;
            }
            form.classList.add('q-wish-fly');

            const star = document.createElement('div');
            star.className = 'q-wishstar';
            star.innerHTML = `<img src="${art('1f31f')}" alt=""><span>${text.replace(/[<>&]/g, '')}</span>`;
            el.appendChild(star);

            setTimeout(resolve, 2200);
        });
        setTimeout(() => input.focus(), 400);
    });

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
    // 树稍微收一点、往上让让，给牌子留出干净的落款区
    const g = await treeGroup();
    if (g) {
        g.scale.setScalar(0.84);
        g.position.y = 2.6;
    }

    const el = await makeStage('q-clear q-signstage', `
        <div class="q-sign">
            <img class="q-smirk" src="${art('1f60f')}" alt="">
            <p class="q-line1">亲爱的Dr.</p>
            <p class="q-line2">我的DR呢</p>
            <time class="q-date">2026·12·25</time>
        </div>
    `);
    // 落款牌常驻，不再收走
    ensureRoot().classList.add('q-final');
    el.dataset.keep = '1';
}

/* ---------------- 主流程 ---------------- */

async function run() {
    if (running) return;
    running = true;

    ensureRoot().classList.add('active');

    try {
        await piggyStage();
        await fluidStage();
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
    run();
}
