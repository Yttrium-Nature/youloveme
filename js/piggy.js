/**
 * 关卡：雪地小猪
 *
 * 猪、爱心、圣诞树、礼物全部是 Twemoji 的开源 SVG（CC-BY 4.0）栅格化成的贴图，
 * 场景本身用 three 现成的 Sprite / Plane / Points 拼出来，没有一笔是手绘的。
 * 目标只有一个：把小猪开到那顆大爱心下面。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { grab } from './transition.js';

// 本地化的一份 Twemoji（CC-BY 4.0），避免现场去 CDN 拉图导致白屏
const TWEMOJI = './assets/twemoji/';

// 3D 模型（都是 CC0）：Quaternius 的动画猪 + Quaternius 的星星
const PIG_GLB = './assets/models/pig.glb';
const STAR_GLB = './assets/models/star.glb';

const ART = {
    pig: '1f437.svg',
    heart: '1f496.svg',
    tree: '1f384.svg',
    gift: '1f381.svg',
    star: '2b50.svg',
    snowman: '2603.svg',
    bell: '1f514.svg',
    candy: '1f36c.svg',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 进场前预取好的 SVG 二进制，小猪关卡直接拿它解码，不再现场等网络。 */
const svgCache = new Map();

/** 取 SVG 二进制；网络抖一下会重试三次，仍失败返回 null。 */
async function fetchSvg(file) {
    if (svgCache.has(file)) return svgCache.get(file);
    for (let i = 0; i < 3; i++) {
        try {
            const res = await fetch(TWEMOJI + file, { cache: 'force-cache' });
            if (res.ok) {
                const blob = await res.blob();
                svgCache.set(file, blob);
                return blob;
            }
        } catch (e) {
            // 忽略，走重试
        }
        await sleep(200 + i * 300);
    }
    return null;
}

/** 在密码门那几秒里把图先取回来缓存，小猪一进场就有图可用。 */
export function preloadPiggy() {
    // 顺手把两个模型也拉进缓存：不然线上要等 10 秒才看见猪和星星
    getGlbBuffer(PIG_GLB).catch(() => null);
    getGlbBuffer(STAR_GLB).catch(() => null);
    return Promise.all(Object.values(ART).map((f) => fetchSvg(f).catch(() => null)));
}

/** 用 createImageBitmap 解码；不支持或失败时退回 Image + objectURL。 */
async function decode(blob) {
    if (typeof createImageBitmap === 'function') {
        try {
            return await Promise.race([createImageBitmap(blob), sleep(8000).then(() => null)]);
        } catch (e) {
            // 退回 Image
        }
    }
    const url = URL.createObjectURL(blob);
    try {
        return await new Promise((resolve) => {
            const img = new Image();
            const timer = setTimeout(() => resolve(null), 8000);
            img.onload = () => {
                clearTimeout(timer);
                resolve(img);
            };
            img.onerror = () => {
                clearTimeout(timer);
                resolve(null);
            };
            img.src = url;
        });
    } finally {
        setTimeout(() => URL.revokeObjectURL(url), 20000);
    }
}

/** 把 SVG 栅格化成 canvas 贴图；失败返回 null，上层就跳过这一个装饰。 */
async function svgTexture(file, size = 256) {
    const blob = await fetchSvg(file);
    if (!blob) return null;
    const img = await decode(blob);
    if (!img) return null;
    try {
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        c.getContext('2d').drawImage(img, 0, 0, size, size);
        if (img.close) img.close();
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        return tex;
    } catch (e) {
        return null;
    }
}

function sprite(tex, w, h = w) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
    }));
    s.scale.set(w, h, 1);
    return s;
}

const glbBuffers = new Map();

/** 取 glb 的 ArrayBuffer：整条链路带超时 + 一次重试，结果进缓存（密码门那几秒就会先取一遍）。 */
function getGlbBuffer(url) {
    if (glbBuffers.has(url)) return glbBuffers.get(url);

    const attempt = async (opt) => {
        // 注意：不要用 cache:'force-cache'。在 GitHub Pages 上它会让 body 流卡住不回调
        // （和之前 <img> 直连远程 URL 挂住是同一类问题），只能等到超时。
        const res = await fetch(url, opt);
        if (!res.ok) throw new Error('glb ' + res.status);
        return res.arrayBuffer();
    };

    const p = (async () => {
        try {
            return await Promise.race([
                attempt(undefined),
                new Promise((_, rej) => setTimeout(() => rej(new Error('fetch timeout')), 7000)),
            ]);
        } catch (e) {
            return await Promise.race([
                attempt({ cache: 'reload' }),
                new Promise((_, rej) => setTimeout(() => rej(new Error('fetch retry timeout')), 9000)),
            ]);
        }
    })();

    glbBuffers.set(url, p);
    p.catch(() => glbBuffers.delete(url)); // 失败不留在缓存里，下次还能再试
    return p;
}

/**
 * 读 glb：先 fetch 成 ArrayBuffer 再 parse。
 * 这个项目在 GitHub Pages 上踩过「图片/请求卡住不回调」的坑，
 * 所以整条链路都带超时：卡住就重试一次，再卡就抛错让上层退回贴图，
 * 绝不允许出现「猪和星星都没出现、画面空着」的状态。
 */
async function loadGlb(url) {
    const started = performance.now();
    const dbg = { url, stage: 'fetch', ms: 0, err: '' };
    window.__glb = dbg;

    const buf = await getGlbBuffer(url);

    dbg.stage = 'parse';
    dbg.bytes = buf.byteLength;
    const loader = new GLTFLoader();
    const gltf = await Promise.race([
        new Promise((resolve, reject) => loader.parse(buf, './assets/models/', resolve, reject)),
        new Promise((_, rej) => setTimeout(() => rej(new Error('parse timeout')), 8000)),
    ]);
    dbg.stage = 'ok';
    dbg.ms = Math.round(performance.now() - started);
    return gltf;
}

/** 把模型按「指定高度」归一化，并把脚底落到 y=0。返回 { model, size } */
function normalizeModel(obj, targetHeight) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const s = targetHeight / Math.max(0.0001, size.y);
    obj.scale.multiplyScalar(s);
    obj.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(obj);
    const c = box2.getCenter(new THREE.Vector3());
    obj.position.x -= c.x;
    obj.position.z -= c.z;
    obj.position.y -= box2.min.y;
    return { model: obj, size: size.multiplyScalar(s) };
}

export async function startPiggy(root, onDone) {
    const canvas = document.createElement('canvas');
    canvas.className = 'q-canvas';
    root.appendChild(canvas);

    // 按键从进场那一刻就监听：贴图还在下载时按下的键也不会丢
    const keys = new Set();
    const onKey = (e) => {
        const k = e.key.toLowerCase();
        if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
            keys.add(k);
            e.preventDefault();
        }
    };
    const onKeyUp = (e) => keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(root.clientWidth, root.clientHeight);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0a1730, 90, 330);

    const camera = new THREE.PerspectiveCamera(52, root.clientWidth / root.clientHeight, 0.1, 400);
    camera.position.set(8, 7, 13);
    camera.lookAt(0, 3.8, -16);

    scene.add(new THREE.AmbientLight(0xbfd4ff, 1.5));
    const moon = new THREE.DirectionalLight(0xfff3d6, 1.6);
    moon.position.set(-18, 30, 8);
    scene.add(moon);
    // 给雪地补一层冷色天光：不然低多边形模型在地面阴影里会发闷发黑
    scene.add(new THREE.HemisphereLight(0xf4ecff, 0x93a9c9, 0.9));

    // 雪地
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(600, 600, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0xdfe8fb, roughness: 0.95, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -120;
    scene.add(ground);

    // 贴图：最多等 9 秒，等不到的装饰直接不画，绝不让关卡停在空场
    const texAll = Promise.all([
        svgTexture(ART.pig, 256),
        svgTexture(ART.heart, 320),
        svgTexture(ART.tree, 256),
        svgTexture(ART.gift, 256),
        svgTexture(ART.snowman, 256),
        svgTexture(ART.bell, 256),
        svgTexture(ART.candy, 256),
        svgTexture(ART.star, 192),
    ]);
    const [texPig, texHeart, texTree, texGift, texSnowman, texBell, texCandy, texStar] =
        (await Promise.race([texAll, sleep(9000).then(() => [])])) || [];

    if (canvas.isConnected === false) return () => {};
    console.info('[piggy] 贴图就绪', !!texPig, !!texHeart, !!texTree);

    // ---------- 小猪：Quaternius 的动画猪（CC0） ----------
    const pigGroup = new THREE.Group();
    pigGroup.position.set(0, 0, 0);
    scene.add(pigGroup);

    // 跟着猪走的一盏暖光：不管它跑到雪地哪一段，身上都不会发黑
    const pigLight = new THREE.PointLight(0xffe6da, 30, 30, 2);
    pigLight.position.set(3, 8, 7);
    pigGroup.add(pigLight);

    // 贴图猪只做兜底：模型挂了也不至于空场
    const pigSprite = texPig ? sprite(texPig, 3.4) : null;

    let pigModel = null;
    let mixer = null;
    let actIdle = null;
    let actWalk = null;
    let actRun = null;
    let pigYaw = 0.62; // 进场时先面朝镜头（atan2(9, 12.5)）
    let pigBaseScale = 1;
    let pigPulse = 0;
    const MODEL_YAW = 0; // 模型自身朝向校正（先按 +Z 处理）

    // 6 秒还没等到模型就先放贴图猪顶班，模型到了再换上（避免空场）
    const pigFallbackTimer = setTimeout(() => {
        if (pigModel || !pigSprite || pigSprite.parent) return;
        pigSprite.position.y = 1.7;
        pigGroup.add(pigSprite);
    }, 6000);

    loadGlb(PIG_GLB).then((gltf) => {
        clearTimeout(pigFallbackTimer);
        if (pigSprite && pigSprite.parent) pigGroup.remove(pigSprite);
        const { model } = normalizeModel(gltf.scene, 3.0);
        model.traverse((o) => {
            if (o.isMesh || o.isSkinnedMesh) {
                o.frustumCulled = false; // 骨骼动画会把包围盒算偏，别让它被裁掉
                o.castShadow = false;
                if (o.material) {
                    // Quaternius 的材质在雪地冷光下会发闷，给一点自发光把粉色提起来；
                    // 同时把粗糙度压低的下限抬起来，否则眼睛里会出现两个刺眼的高光点。
                    o.material.emissive = new THREE.Color(0xffb9a8);
                    o.material.emissiveIntensity = 0.3;
                    o.material.roughness = Math.max(0.62, o.material.roughness || 1);
                }
            }
        });
        pigModel = model;
        pigBaseScale = model.scale.x;
        pigGroup.add(model);

        const clips = gltf.animations || [];
        if (clips.length) {
            const pick = (kw) => clips.find((a) => a.name.toLowerCase().includes(kw));
            mixer = new THREE.AnimationMixer(model);
            const cIdle = pick('idle_eating') || pick('idle');
            const cWalk = pick('walk');
            const cRun = pick('run');
            if (cIdle) {
                actIdle = mixer.clipAction(cIdle);
                actIdle.play();
                actIdle.setEffectiveWeight(1);
            }
            if (cWalk) {
                actWalk = mixer.clipAction(cWalk);
                actWalk.play();
                actWalk.setEffectiveWeight(0);
            }
            if (cRun) {
                actRun = mixer.clipAction(cRun);
                actRun.play();
                actRun.setEffectiveWeight(0);
            }
        }
    }).catch((e) => {
        console.warn('[piggy] 3D 猪加载失败，退回 Twemoji 贴图', e && e.message);
        if (pigSprite) {
            pigSprite.position.y = 1.7;
            pigGroup.add(pigSprite);
        }
    });

    // 大爱心
    const heartY = 10;
    const heartZ = -72;
    const heartGroup = new THREE.Group();
    let heartSprite = null;
    if (texHeart) {
        heartSprite = sprite(texHeart, 24);
        heartGroup.add(heartSprite);
    }
    heartGroup.position.set(0, heartY, heartZ);
    scene.add(heartGroup);

    // 爱心底下的一圈光
    const halo = new THREE.Mesh(
        new THREE.CircleGeometry(11, 48),
        new THREE.MeshBasicMaterial({ color: 0xff8ab5, transparent: true, opacity: 0.1, depthWrite: false })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(0, 0.05, heartZ);
    scene.add(halo);

    // 沿路把路标摆出来（压低、往两侧推远，别抢小猪的镜头）
    const pathSprites = [texTree, texGift, texSnowman, texBell, texCandy].filter(Boolean);
    if (pathSprites.length) {
        for (let z = -12; z > -70; z -= 9) {
            for (const side of [-1, 1]) {
                const tex = pathSprites[Math.floor(Math.random() * pathSprites.length)];
                const s = sprite(tex, 1.6 + Math.random() * 1.0);
                s.position.set(side * (18 + Math.random() * 12), s.scale.y / 2, z + Math.random() * 4);
                scene.add(s);
            }
        }
    }

    // 头顶的星
    if (texStar) {
        for (let i = 0; i < 14; i++) {
            const s = sprite(texStar, 1.2 + Math.random() * 1.4);
            s.position.set((Math.random() - 0.5) * 170, 24 + Math.random() * 34, -20 - Math.random() * 110);
            s.material.opacity = 0.35 + Math.random() * 0.5;
            scene.add(s);
        }
    }

    // ---------- 路线上的星星：路过就得到，星星当场消失（纯视觉，不显示数量） ----------
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 128;
    {
        const gc = glowCanvas.getContext('2d');
        const g = gc.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, 'rgba(255,240,190,0.95)');
        g.addColorStop(0.35, 'rgba(255,214,120,0.55)');
        g.addColorStop(1, 'rgba(255,190,90,0)');
        gc.fillStyle = g;
        gc.fillRect(0, 0, 128, 128);
    }
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    glowTex.colorSpace = THREE.SRGBColorSpace;

    const glowSprite = (size, opacity) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
            map: glowTex,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            opacity,
        }));
        s.scale.set(size, size, 1);
        return s;
    };

    // 星星就摆在「跑到爱心底下」这条路上：先左右轻微摆，最后收进爱心正下方
    const STAR_LINE = [
        [-2.2, -8], [2.0, -12.5], [-1.6, -17], [2.4, -21.5],
        [-2.0, -26], [1.6, -30.5], [0, -35],
    ];
    const stars = [];
    const sparks = [];
    let starTemplate = null;

    loadGlb(STAR_GLB).then((gltf) => {
        const inner = gltf.scene;
        inner.traverse((o) => {
            if (o.isMesh) {
                o.frustumCulled = false;
                if (o.material) {
                    o.material.emissive = new THREE.Color(0xffcf5c);
                    o.material.emissiveIntensity = 0.6;
                    o.material.roughness = 0.35;
                    o.material.metalness = 0.1;
                }
            }
        });
        const { model, size } = normalizeModel(inner, 1.55);
        model.position.y -= size.y * 0.5; // 让星心对着悬挂点
        starTemplate = model;
        buildStars();
    }).catch((e) => console.warn('[piggy] 星星模型加载失败', e && e.message));

    function buildStars() {
        STAR_LINE.forEach(([x, z], i) => {
            const g = new THREE.Group();
            g.add(starTemplate.clone(true));
            g.add(glowSprite(2.6, 0.4));
            g.position.set(x, 2.3, z);
            g.userData = { phase: i * 0.9, taken: false, t0: 0 };
            scene.add(g);
            stars.push(g);
        });
    }

    function takeStar(s) {
        s.userData.taken = true;
        s.userData.t0 = performance.now();
        pigPulse = 1;
        const now0 = performance.now();
        for (let k = 0; k < 10; k++) {
            const p = glowSprite(0.85, 0.95);
            p.position.copy(s.position);
            scene.add(p);
            const a = (k / 10) * Math.PI * 2 + Math.random() * 0.6;
            const sp = 3.2 + Math.random() * 4.2;
            sparks.push({
                s: p,
                vx: Math.cos(a) * sp,
                vy: 1.6 + Math.random() * 3.2,
                vz: Math.sin(a) * sp,
                t0: now0,
                life: 520,
            });
        }
    }

    // 雪
    const SNOW = 1400;
    const snowGeo = new THREE.BufferGeometry();
    const snowPos = new Float32Array(SNOW * 3);
    for (let i = 0; i < SNOW; i++) {
        snowPos[i * 3] = (Math.random() - 0.5) * 160;
        snowPos[i * 3 + 1] = Math.random() * 55;
        snowPos[i * 3 + 2] = 30 - Math.random() * 190;
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    // 圆形雪点贴图，避免默认方块在近处变成一个个白痦子
    const dotCanvas = document.createElement('canvas');
    dotCanvas.width = dotCanvas.height = 64;
    {
        const dc = dotCanvas.getContext('2d');
        const grd = dc.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, 'rgba(255,255,255,1)');
        grd.addColorStop(0.45, 'rgba(255,255,255,0.85)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        dc.fillStyle = grd;
        dc.fillRect(0, 0, 64, 64);
    }
    const snowTex = new THREE.CanvasTexture(dotCanvas);

    const snow = new THREE.Points(
        snowGeo,
        new THREE.PointsMaterial({
            map: snowTex,
            color: 0xffffff,
            size: 1.05,
            sizeAttenuation: true,
            transparent: true,
            opacity: 0.9,
            depthWrite: false,
            alphaTest: 0.01,
        })
    );
    scene.add(snow);

    // 控制（按键监听已在进场时挂好，这里只留调试钩子）
    // 调试用：控制台里 __piggy() 可看到猪的坐标和当前按下的键
    window.__piggy = () => ({
        x: state.x,
        z: state.z,
        keys: [...keys],
        t: state.t,
        starsLeft: stars.filter((s) => !s.userData.taken).length,
    });

    // 触摸/鼠标拖拽：往哪拖就往哪走
    let pointerActive = false;
    let dragX = 0;
    let dragY = 0;
    const onDown = (e) => {
        pointerActive = true;
        dragX = 0;
        dragY = 0;
        if (e.pointerType) canvas.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e) => {
        if (!pointerActive) return;
        dragX = e.movementX || 0;
        dragY = e.movementY || 0;
    };
    const onUp = () => { pointerActive = false; dragX = 0; dragY = 0; };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const state = { x: 0, z: 0, vx: 0, vz: 0, finished: false, t: 0 };
    let raf = 0;
    let last = performance.now();
    const clock = new THREE.Clock();

    // 机位跟着画幅走：竖屏手机横向视场窄，侧移和距离都要收，不然猪会跑到画面外
    const cam = { side: 8, up: 7, back: 13, ahead: 16 };

    function resize() {
        const w = root.clientWidth;
        const h = root.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h);
        const aspect = w / h;
        camera.aspect = aspect;
        camera.fov = aspect < 0.85 ? 64 : 52;
        camera.updateProjectionMatrix();

        const pull = Math.min(1.6, Math.max(1, 1.45 / Math.max(0.4, aspect)));
        const sideK = Math.min(1, aspect / 1.55);
        cam.side = 8 * sideK;
        cam.back = 13 * pull;
        cam.ahead = 16 * pull;
        cam.up = 7 + (pull - 1) * 3;
    }
    window.addEventListener('resize', resize);

    function tick() {
        raf = requestAnimationFrame(tick);
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        state.t += dt;

        // 输入 → 速度
        const accel = 130;
        const maxSpeed = 30;
        let ax = 0;
        let az = 0;
        if (keys.has('a') || keys.has('arrowleft')) ax -= 1;
        if (keys.has('d') || keys.has('arrowright')) ax += 1;
        if (keys.has('w') || keys.has('arrowup') || keys.has(' ')) az -= 1;
        if (keys.has('s') || keys.has('arrowdown')) az += 1;

        if (pointerActive && (Math.abs(dragX) > 0.6 || Math.abs(dragY) > 0.6)) {
            ax = Math.max(-1, Math.min(1, dragX * 0.08));
            az = Math.max(-1, Math.min(1, dragY * 0.08));
        }

        state.vx += ax * accel * dt;
        state.vz += az * accel * dt;
        state.vx *= 0.90;
        state.vz *= 0.90;
        state.vx = Math.max(-maxSpeed, Math.min(maxSpeed, state.vx));
        state.vz = Math.max(-maxSpeed, Math.min(maxSpeed, state.vz));

        state.x += state.vx * dt;
        state.z += state.vz * dt;
        state.x = Math.max(-26, Math.min(26, state.x));
        state.z = Math.max(heartZ + 2, Math.min(6, state.z));

        // 小猪：朝向 + 步态 + 落地弹跳
        const spd = Math.hypot(state.vx, state.vz);
        pigGroup.position.set(state.x, pigModel ? 0 : Math.abs(Math.sin(state.t * 9)) * 0.5, state.z);

        if (pigModel) {
            // 走着就朝行进方向；站住不动就转过来看着你（不然只能看见一个屁股）
            if (spd > 0.9) {
                const target = Math.atan2(state.vx, state.vz) + MODEL_YAW;
                let d = target - pigYaw;
                while (d > Math.PI) d -= Math.PI * 2;
                while (d < -Math.PI) d += Math.PI * 2;
                pigYaw += d * Math.min(1, dt * 9);
            } else {
                // 站住时不是死板地正对镜头，偏 25° 左右，露出脸和一点身子
                const target = Math.atan2(
                    camera.position.x - state.x,
                    camera.position.z - state.z
                ) + 0.45 + MODEL_YAW;
                let d = target - pigYaw;
                while (d > Math.PI) d -= Math.PI * 2;
                while (d < -Math.PI) d += Math.PI * 2;
                pigYaw += d * Math.min(1, dt * 3.2);
            }
            pigModel.rotation.y = pigYaw;

            // idle / walk / run 三态按速度交叉淡入
            if (mixer) {
                const runW = Math.min(1, Math.max(0, (spd - 8) / 16));
                const walkW = spd > 1.2 ? 1 - runW : 0;
                const idleW = spd > 1.2 ? 0 : 1;
                if (actIdle) actIdle.setEffectiveWeight(idleW);
                if (actWalk) {
                    actWalk.setEffectiveWeight(walkW);
                    actWalk.timeScale = Math.max(0.7, Math.min(1.9, spd / 5));
                }
                if (actRun) {
                    actRun.setEffectiveWeight(runW);
                    actRun.timeScale = Math.max(0.8, Math.min(1.7, spd / 20));
                }
                mixer.update(dt);
            }

            // 吃到星星时轻轻一弹
            if (pigPulse > 0) {
                pigPulse = Math.max(0, pigPulse - dt * 3.4);
                const k = 1 + Math.sin((1 - pigPulse) * Math.PI) * 0.08;
                pigModel.scale.setScalar(pigBaseScale * k);
            } else if (pigModel.scale.x !== pigBaseScale) {
                pigModel.scale.setScalar(pigBaseScale);
            }
        } else if (pigSprite) {
            const lean = Math.max(-0.32, Math.min(0.32, state.vx * 0.016));
            pigSprite.material.rotation = -lean;
            pigSprite.position.y = 1.7 + Math.sin(state.t * 9) * 0.12;
        }

        // 星星：吸附 → 拾取 → 旋着缩没
        for (const s of stars) {
            if (s.userData.taken) {
                const p = (now - s.userData.t0) / 240;
                s.quaternion.copy(camera.quaternion);
                s.rotateZ(state.t * 9);
                s.scale.setScalar(Math.max(0.01, 1 + p * 0.7 - p * p * 1.9));
                if (p >= 1) s.visible = false;
                continue;
            }
            const dx = state.x - s.position.x;
            const dz = state.z - s.position.z;
            const d = Math.hypot(dx, dz);
            if (d < 3.2) {
                takeStar(s);
                continue;
            }
            if (d < 6.5) {
                // 走近了星星朝猪飘一点，避免手快漏星
                s.position.x += dx * 0.12;
                s.position.z += dz * 0.12;
            }
            s.position.y = 2.3 + Math.sin(state.t * 2.2 + s.userData.phase) * 0.22;
            s.quaternion.copy(camera.quaternion); // 始终面向镜头，平星不会转到看不见
            s.rotateZ(state.t * 1.6 + s.userData.phase);
        }

        // 吃掉星星时炸开的那把光点
        for (let i = sparks.length - 1; i >= 0; i--) {
            const k = sparks[i];
            const p = (now - k.t0) / k.life;
            if (p >= 1) {
                scene.remove(k.s);
                sparks.splice(i, 1);
                continue;
            }
            k.s.position.x += k.vx * dt;
            k.s.position.y += k.vy * dt;
            k.s.position.z += k.vz * dt;
            k.vy -= 6 * dt;
            k.s.material.opacity = 0.95 * (1 - p);
            k.s.scale.setScalar(0.9 * (1 - p * 0.72));
        }

        // 相机跟随：明显偏到右侧，走成 3/4 侧后方视角，能看到猪的脸和卷尾巴
        camera.position.x += (state.x + cam.side - camera.position.x) * 3.0 * dt;
        camera.position.y += (cam.up - camera.position.y) * 2.4 * dt;
        camera.position.z += (state.z + cam.back - camera.position.z) * 3.4 * dt;
        camera.lookAt(state.x * 0.5, 3.8, state.z - cam.ahead);

        // 爱心跳动
        const beat = 1 + Math.sin(state.t * 2.6) * 0.045;
        heartGroup.scale.setScalar(beat);

        // 雪往下落
        const pos = snowGeo.attributes.position.array;
        for (let i = 0; i < SNOW; i++) {
            pos[i * 3 + 1] -= (1.8 + (i % 5) * 0.5) * dt * 4;
            pos[i * 3] += Math.sin(state.t * 0.5 + i) * dt * 0.8;
            if (pos[i * 3 + 1] < 0) {
                pos[i * 3 + 1] = 52;
                pos[i * 3] = (Math.random() - 0.5) * 160;
                pos[i * 3 + 2] = 30 - Math.random() * 190;
            }
        }
        snowGeo.attributes.position.needsUpdate = true;

        // 到爱心下面
        const dx = state.x - 0;
        const dz = state.z - heartZ;
        if (!state.finished && Math.hypot(dx, dz) < 34) {
            state.finished = true;
            finish();
        }

        renderer.render(scene, camera);
    }

    // 爱心炸成星屑：猪跑到心底下，心越跳越急，然后碎成一把星星往上飞进夜空
    function finish() {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('pointerup', onUp);

        const t0 = performance.now();
        const DUR = 2000;
        const BURST_AT = 0.4;
        const dust = [];
        let burst = false;
        let prev = t0;

        function shatter() {
            // 光点：一把暖色星屑
            for (let k = 0; k < 80; k++) {
                const p = glowSprite(0.7 + Math.random() * 1.6, 0.95);
                p.position.set(
                    (Math.random() - 0.5) * 18,
                    heartY + (Math.random() - 0.5) * 16,
                    heartZ + (Math.random() - 0.5) * 5
                );
                scene.add(p);
                dust.push({
                    s: p,
                    vx: (Math.random() - 0.5) * 8,
                    vy: 10 + Math.random() * 17,
                    vz: (Math.random() - 0.5) * 5,
                    spin: 0,
                    size: p.scale.x,
                    t0: performance.now(),
                    life: 900 + Math.random() * 900,
                });
            }

            // 星星模型本体也撒几颗，别只剩一团光斑
            if (starTemplate) {
                for (let k = 0; k < 12; k++) {
                    const s = starTemplate.clone(true);
                    // 扁星的正面就是它自己的 Y 轴：跟着相机转就已经正面朝镜头，
                    // 再绕视轴自转才有跑酷里那种"星星翻着飞"
                    s.scale.multiplyScalar(0.45 + Math.random() * 0.55);
                    // 外面套一层：整个组跟着相机转，星屑才不会是斜着的黄片
                    const wrap = new THREE.Group();
                    wrap.add(s);
                    wrap.position.set(
                        (Math.random() - 0.5) * 16,
                        heartY + (Math.random() - 0.5) * 14,
                        heartZ + (Math.random() - 0.5) * 5
                    );
                    scene.add(wrap);
                    dust.push({
                        s: wrap,
                        inner: s,
                        isStar: true,
                        angle: Math.random() * Math.PI * 2,
                        vx: (Math.random() - 0.5) * 7,
                        vy: 9 + Math.random() * 15,
                        vz: (Math.random() - 0.5) * 4,
                        spin: 0.8 + Math.random() * 1.6,
                        size: s.scale.x,
                        t0: performance.now(),
                        life: 1100 + Math.random() * 700,
                    });
                }
            }

            if (heartSprite) heartSprite.material.opacity = 0;
            halo.material.opacity = 0;
        }

        (function rush() {
            const now = performance.now();
            const dt = Math.min(0.05, (now - prev) / 1000);
            prev = now;
            const p = Math.min(1, (now - t0) / DUR);

            // 前半段：猪被爱心吸过去，脚离开雪地一点点
            const suck = Math.min(1, p / BURST_AT);
            pigGroup.position.y = Math.sin(suck * Math.PI) * 3.4;

            if (!burst) {
                // 心跳越来越急、越跳越大
                const beat = 1 + Math.sin(((now - t0) / 1000) * (5 + p * 22)) * (0.05 + p * 0.13) + p * 0.5;
                heartGroup.scale.setScalar(beat);
                if (p >= BURST_AT) {
                    burst = true;
                    shatter();
                }
            }

            // 星屑往上飞，被风吹散
            for (let i = dust.length - 1; i >= 0; i--) {
                const d = dust[i];
                const age = (now - d.t0) / 1000;
                const life = d.life / 1000;
                if (age > life) {
                    scene.remove(d.s);
                    dust.splice(i, 1);
                    continue;
                }
                d.s.position.x += d.vx * dt;
                d.s.position.y += d.vy * dt;
                d.s.position.z += d.vz * dt;
                d.vy *= 1 - 0.55 * dt;
                d.vx *= 1 - 0.35 * dt;

                const q = age / life;
                if (d.isStar) {
                    // 始终正面朝向镜头，再绕视轴自转
                    d.s.quaternion.copy(camera.quaternion);
                    d.angle += d.spin * dt;
                    d.s.rotateZ(d.angle);
                    d.inner.scale.setScalar(d.size * (1 - q * 0.7));
                } else {
                    d.s.scale.setScalar(d.size * (1 - q * 0.7));
                    // 只有光点是每颗独立材质，星星模型共用材质，别去改它的透明度
                    if (d.s.material) d.s.material.opacity = 0.95 * (1 - q);
                }
            }

            if (mixer) mixer.update(dt);
            renderer.render(scene, camera);

            if (p < 1) {
                requestAnimationFrame(rush);
                return;
            }

            // 最后一帧交给下一关做转场：必须在 render() 同一个任务里立刻抄，
            // 抄完就把画布撤掉，别留一段"淡到黑"的过渡
            const shot = skyShot(renderer.domElement);
            canvas.remove();
            renderer.dispose();
            onDone(shot);
        })();
    }

    resize();
    tick();

    return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('pointerup', onUp);
    };
}

/**
 * 抄一帧带夜空底色的画面。
 * three 的画布是透明底（天空其实画在 .q-night 这个 div 上），
 * 直接抄出来只有猪和雪地，转场时会从一片黑里翻出来。
 */
function skyShot(gl) {
    const src = grab(gl);
    if (!src) return null;

    const c = document.createElement('canvas');
    c.width = src.width;

    c.height = src.height;
    const ctx = c.getContext('2d');

    // 跟 css 里 .q-night 同一个渐变：radial-gradient(120% 85% at 50% -10%, ...)
    const cx = c.width * 0.5;
    const cy = -c.height * 0.1;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(c.width * 1.2, c.height * 0.95));
    grad.addColorStop(0, '#1b3b6b');
    grad.addColorStop(0.42, '#0d1c38');
    grad.addColorStop(1, '#050d1a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.drawImage(src, 0, 0);
    return c;
}
