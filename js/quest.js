/**
 * 关卡串联。
 *
 * 密码门放行后接管画面，一关接一关往下走，最后停在落款牌上。
 * 图形全部来自 Twemoji（CC-BY 4.0），手势来自 MediaPipe 官方 GestureRecognizer（Apache-2.0），
 * 树本身来自 Timo8848/gesture-Christmas_tree-3d_with_photo（MIT）—— 没有一笔是手绘的。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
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

    // 顺序很重要：先把裁剪面按到树根，再把 mainGroup 放大回 1。
    // 反过来（旧写法）就会有一两帧是「满尺寸 + 没裁剪」= 完整的大树闪一下。
    const tree = await import('./tree.js');
    const span = tree.TREE_TOP - tree.TREE_BOTTOM;
    tree.setGrowClip(tree.TREE_BOTTOM + span * 0.03);
    if (g) g.scale.setScalar(1);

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
                // 一瓢一成，裁剪面往上挪
                tree.growTo(tree.TREE_BOTTOM + span * GROW_STEPS[clicks - 1], 520);
            } else {
                // 最后一瓢：一口气窜到树顶，弹性收尾（anime.js 的 outElastic）
                tree.growTo(tree.TREE_TOP, 900, true);
                setTimeout(resolve, 1250);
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

    // 长成之后把裁剪面撤掉，后面几关的缩放/位移就都正常了；
    // 同时点亮树顶的镜头光晕（长成之前它不认裁剪面，会悬在半空）
    tree.setGrowClip(999);
    tree.setFlare(true);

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

/**
 * 点灯那一下的亮度：直接把 pmndrs/postprocessing 的 BloomEffect.intensity 抬上去再落回。
 * 这是已经装好的库自带的能力，没有多写任何新效果，只是把参数动了一下。
 */
async function pulseBloom(peak = 1.7, ms = 1700) {
    const { postBloom } = await import('./scene.js');
    if (!postBloom) return;

    const base = postBloom.intensity;
    const t0 = performance.now();
    const step = () => {
        const p = Math.min(1, (performance.now() - t0) / ms);
        const k = p < 0.16 ? p / 0.16 : Math.max(0, 1 - (p - 0.16) / 0.84);
        postBloom.intensity = base + (peak - base) * k;
        if (p < 1) requestAnimationFrame(step);
        else postBloom.intensity = base;
    };
    step();
}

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
                pulseBloom(1.15, 1400);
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

/**
 * 十个挂饰都用 Twemoji（15.1.0，图形 CC BY 4.0，仓库里本来就用它）。
 * 选它是因为同一套画风、没有黑描边，46px 的小尺寸下每件都还认得出是什么；
 * 单色剪影那一类挂在发光的树上会糊成一团浅灰。
 */
const ORNAMENTS = [
    '1f381',   // 礼物盒
    '1f514',   // 铃铛
    '1f36c',   // 拐杖糖
    '1f384',   // 圣诞树
    '2b50',    // 星星
    '2603',    // 雪人
    '2744',    // 雪花
    '1f36a',   // 曲奇
    '1f385',   // 圣诞老人
    '1f56f',   // 蜡烛
];
const ornSrc = (n) => `./assets/twemoji/${n}.svg`;

/**
 * 挂饰往树身外面推多远。树是一层球壳，珠子本身凸出锥面半个球径，
 * 挂饰贴太近会被珠子挡住、只能从缝里透出来（看着像褪色的残影）。
 * 推 0.95 刚好浮在珠子前面，又不会飘出轮廓。
 */
const ORN_OUT = 0.95;

/** 把矢量图先画成 256px 位图再当纹理：纹理要位图，直接塞 SVG 会按 16×16 采样。 */
function iconTexture(url, size = 256) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const c = document.createElement('canvas');
            c.width = size;
            c.height = size;
            c.getContext('2d').drawImage(img, 0, 0, size, size);
            const tex = new THREE.CanvasTexture(c);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = 4;
            resolve(tex);
        };
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

async function ornamentStage() {
    const el = await makeStage('q-clear q-orn', `
        <div class="q-tray">
            ${ORNAMENTS.map((n) => `<img class="q-orn-item" src="${ornSrc(n)}" data-src="${ornSrc(n)}" alt="">`).join('')}
        </div>
    `);

    const tray = el.querySelector('.q-tray');
    let placed = 0;

    const [scene, photos, tree] = await Promise.all([
        import('./scene.js'),
        import('./photos.js'),
        import('./tree.js'),
    ]);
    const { camera, mainGroup } = scene;

    // 一颗看不见的锥体，尺寸就是树身：拖到哪里，就用它接住落点。
    // 半径比树身放大 18%：视觉上的树是一层球壳，比数学锥面要宽一圈，
    // 按实际尺寸做代理的话，拖到可见轮廓边缘那一圈会判「没打到树」白拖一次。
    const cone = new THREE.Mesh(
        new THREE.ConeGeometry(CONFIG.particles.treeRadius * 1.18, CONFIG.particles.treeHeight * 1.02, 32),
        new THREE.MeshBasicMaterial({ visible: false })
    );
    mainGroup.add(cone);

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const halfH = CONFIG.particles.treeHeight / 2;
    const full = CONFIG.particles.treeHeight;
    const rBase = CONFIG.particles.treeRadius;

    /** 把屏幕坐标打到树面上，返回 mainGroup 的局部坐标；没打到树就返回 null。 */
    const hitTree = (x, y) => {
        ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
        mainGroup.updateMatrixWorld(true);
        raycaster.setFromCamera(ndc, camera);
        const hit = raycaster.intersectObject(cone, false)[0];
        if (!hit) return null;

        const local = mainGroup.worldToLocal(hit.point.clone());

        // 落点收进树身里一点：拖到轮廓最外边时，射线打到的正是锥体的边缘，
        // 直接挂上去挂饰会半个飘在空中。这里把高度夹在树身范围内、半径压到 88%，
        // 再沿径向往外推 0.45，让它刚好浮在装饰物外面。
        local.y = Math.max(-halfH + 2.6, Math.min(halfH - 2.2, local.y));
        const h = (local.y + halfH) / full;              // 0 在树根，1 在树尖
        const rMax = Math.max(rBase * (1 - h), 0.8) * 0.88;

        let rx = local.x;
        let rz = local.z;
        let r = Math.hypot(rx, rz);
        if (r < 1e-4) { rx = 0; rz = 1; r = 1; }
        const k = (rMax + ORN_OUT) / r;
        local.x = rx * k;
        local.z = rz * k;
        return local;
    };

    // 已经在树上的位置。同一点连续挂两件会叠成一坨，这里让后来的一件
    // 绕树转个角度、往上错半格，直到不再和已有的挤在一起。
    const hung = [];
    const spreadOut = (pos) => {
        for (let i = 0; i < 12; i++) {
            const clash = hung.some((q) => q.distanceToSquared(pos) < 3.6 * 3.6);
            if (!clash) break;
            const a = 0.34;
            const cos = Math.cos(a);
            const sin = Math.sin(a);
            const x = pos.x * cos - pos.z * sin;
            const z = pos.x * sin + pos.z * cos;
            pos.x = x;
            pos.z = z;
            pos.y = Math.min(pos.y + 0.45, halfH - 2.2);
            const h = (pos.y + halfH) / full;
            const rMax = Math.max(rBase * (1 - h), 0.8) * 0.88 + ORN_OUT;
            const r = Math.hypot(pos.x, pos.z) || 1;
            if (r > rMax) {
                pos.x *= rMax / r;
                pos.z *= rMax / r;
            }
        }
        hung.push(pos.clone());
        return pos;
    };
    // 调试用：控制台里可以 __ornHit(x, y) 看某个屏幕点打没打到树上
    window.__ornHit = hitTree;

    await new Promise((resolve) => {
        el.querySelectorAll('.q-tray .q-orn-item').forEach((item) => {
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

                const pos = hitTree(e.clientX, e.clientY);
                if (pos) {
                    // 真的挂到树上：这一件交给 3D，托盘里那一件就撤掉
                    const spot = spreadOut(pos);
                    iconTexture(item.dataset.src).then((tex) => {
                        if (tex) photos.addOrnamentToScene(tex, spot);
                    });
                    item.classList.add('q-hung');
                    item.remove();

                    placed += 1;
                    if (placed >= ORNAMENTS.length) {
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

    tree.setGrowClip(999);
    mainGroup.remove(cone);
    cone.geometry.dispose();
    cone.material.dispose();

    closeStage(el);
    await wait(600);
}

/* ---------------- 7. 许愿：文字绕树 ---------------- */

/**
 * 许愿字用 troika-three-text（MIT）的 SDF 文字，不再是贴在镜头上的 canvas 贴图 ——
 * 这样字是真的待在三维里：远处会变小、会被树挡住，最后一个字也是「进到树里」消失的。
 * 字体沿用信纸上那套马善政（OFL）。
 */
const WISH_FONT = './assets/fonts/MaShanZheng-Regular.ttf';
let troikaModule = null;
const troika = () => (troikaModule ||= import('../assets/vendor/troika-three-text.esm.js'));

/**
 * troika 这一版的 sync() / preloadFont() 只走回调、不返回 Promise，
 * 传空回调会在内部 SDF 那一步抛 "callback is not a function"，所以统一包一层。
 */
function troikaReady(start, ms = 6000) {
    return new Promise((resolve) => {
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            resolve();
        };
        try {
            start(finish);
        } catch (err) {
            console.warn('[quest] troika 排版失败', err);
            finish();
        }
        setTimeout(finish, ms);
    });
}

/** 一句话拆成单字，串成一条螺旋，从树底一路转到树顶消失。 */
async function flyWish(text) {
    const mod = await import('./scene.js');
    const parent = mod.mainGroup;
    if (!parent) {
        await wait(1800);
        return;
    }

    const chars = [...text].slice(0, 16);

    const H = 19;         // 螺旋从树根爬到树顶的高度
    const R = 7.4;        // 树根处的盘旋半径
    const TURNS = 1.6;    // 绕树一圈半
    const SPEED = 6.6;    // 每秒爬升多少
    const SPACING = 1.12; // 相邻两片之间沿螺旋隔开多远
    const START_Y = -2.6;

    const { Text, preloadFont } = await troika();
    await troikaReady((cb) => preloadFont({ font: WISH_FONT, characters: chars.join('') }, cb));

    const group = new THREE.Group();
    const bits = [];

    await Promise.all(chars.map(async (ch, i) => {
        const t = new Text();
        t.text = ch;
        t.font = WISH_FONT;
        t.fontSize = 2.4;
        t.color = '#fff8e6';
        t.outlineWidth = 0.09;       // 单位是 fontSize 的比例
        t.outlineColor = '#ff9a3c';
        t.anchorX = 'center';
        t.anchorY = 'middle';
        t.material.transparent = true;
        t.material.depthWrite = false;
        t.material.depthTest = false;   // 绕到树背面也还看得见，跟原来 Sprite 的行为一致
        t.material.blending = THREE.NormalBlending;
        group.add(t);
        await troikaReady((cb) => t.sync(cb));
        bits.push({ sp: t, mat: t.material, offset: i * SPACING });
    }));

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
    bits.forEach((b) => b.sp.dispose());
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

/**
 * canvas-confetti（ISC）自带三种形状：star / circle / square。
 * 1.9.4 里只有 shapeFromPath 与 shapeFromText，没有 shapeFromImage，
 * 单色描边也放不下 Twemoji 的多色，所以这里就用库原本的形状，
 * 只把颜色换成站点这套香槟金 / 红 / 松绿。
 */
const GIFT_CONFETTI = {
    shapes: ['star', 'circle', 'square'],
    colors: ['#ffd76a', '#ffcf8a', '#ff5d5d', '#7fe3b0', '#fff6e0'],
    scalar: 1.35,
    ticks: 210,
    gravity: 0.9,
    decay: 0.92,
    zIndex: 240,
    disableForReducedMotion: true,
};

/** 没有 canvas-confetti 时的旧做法，兜底用，保证盒子点得开。 */
function fallbackBits(el) {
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
}

async function giftStage() {
    const el = await makeStage('q-clear q-gift', `
        <button class="q-box" type="button" aria-label="打开">
            <img src="./assets/twemoji/1f381.svg" alt="">
        </button>
    `);

    const box = el.querySelector('.q-box');
    const hasLib = typeof window.confetti === 'function' && typeof window.confetti.create === 'function';

    await new Promise((resolve) => {
        let opened = false;
        box.addEventListener('click', () => {
            if (opened) return;
            opened = true;
            box.classList.add('q-burst');

            if (!hasLib) {
                fallbackBits(el);
            } else {
                // 三发：中间炸开、两侧斜喷 —— 物理全是库自带的
                confetti({ ...GIFT_CONFETTI, particleCount: 80, spread: 360, startVelocity: 33, origin: { x: 0.5, y: 0.5 } });
                confetti({ ...GIFT_CONFETTI, particleCount: 45, angle: 58, spread: 72, startVelocity: 46, origin: { x: 0.02, y: 0.72 } });
                confetti({ ...GIFT_CONFETTI, particleCount: 45, angle: 122, spread: 72, startVelocity: 46, origin: { x: 0.98, y: 0.72 } });
            }

            setTimeout(resolve, 1800);
        });
    });

    closeStage(el);
    await wait(600);
}

/* ---------------- 9. 落款 ---------------- */

/**
 * 落款那一下的烟花：fireworks-js 2.10.8（MIT，crashmax-dev）。
 * 它自己带一块透明底的 canvas，只画火星 —— 树还透得出来。
 * sound 必须显式关掉：整站不要音效。
 */
const FIREWORKS_OPTIONS = {
    hue: { min: 30, max: 50 },       // 香槟金 / 暖橙这一段，别放成迪斯科
    rocketsPoint: { min: 16, max: 84 },
    intensity: 12,                    // 自动发射的密度：约莫一秒一朵，不抢戏
    explosion: 6,
    particles: 80,
    traceLength: 3,
    traceSpeed: 10,
    decay: { min: 0.012, max: 0.026 },
    gravity: 1.4,
    friction: 0.95,
    acceleration: 1.03,
    opacity: 0.34,                    // 拖尾留得久一点，才是「慢慢散开」而不是「一闪即灭」
    brightness: { min: 55, max: 80 },
    lineStyle: 'round',
    mouse: { click: false, move: false, max: 1 },
    delay: { min: 30, max: 60 },
    sound: { enabled: false },
    autoresize: true,
};

/** 放一场，到点自己收干净（div 和 canvas 都删掉，不留后患）。 */
async function startFireworks(ms = 12000) {
    try {
        const { Fireworks } = await import('../assets/vendor/fireworks.esm.js');

        let layer = document.getElementById('fireworks');
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'fireworks';
            document.body.appendChild(layer);
        }
        void layer.offsetWidth;          // 先让 div 有尺寸，库建 canvas 时才好量
        layer.classList.add('on');

        const fw = new Fireworks(layer, FIREWORKS_OPTIONS);
        fw.start();

        setTimeout(() => {
            layer.classList.remove('on');
            try { fw.stop(true); } catch { /* 已经停了 */ }
            setTimeout(() => layer.remove(), 1200);
        }, ms);
    } catch (err) {
        console.warn('[quest] 烟花没放起来，落款照旧', err);
    }
}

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
    startFireworks();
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

/**
 * 把树先「按」成只有树根那一小截。
 *
 * 前几关的幕布、流体画布淡出的时候都是半透明的，只要树在那几帧里是完整形态就会穿帮。
 * 所以不等第 4 关开场：一进关卡就把裁剪面停在树根，后面无论哪一层淡出，
 * 露出来的都只是树根。
 */
async function stubTree() {
    try {
        const tree = await import('./tree.js');
        const span = tree.TREE_TOP - tree.TREE_BOTTOM;
        tree.setGrowClip(tree.TREE_BOTTOM + span * 0.03);
    } catch (err) {
        console.warn('[quest] 树裁剪面没设上', err);
    }
}

export function startQuest() {
    preloadHands();
    // 许愿字要用马善政那套字体，提前拉进缓存，别等许愿那一关再站在那儿转圈
    fetch(WISH_FONT).catch(() => {});

    stubTree();

    // 让树跟着歌呼吸：整首歌解码一次算出 BPM，算不出来就退回自己那条正弦
    import('./beat.js').then((m) => m.initBeat()).catch(() => {});

    run();
}



