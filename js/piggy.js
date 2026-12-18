/**
 * 关卡：雪地小猪
 *
 * 猪、爱心、圣诞树、礼物全部是 Twemoji 的开源 SVG（CC-BY 4.0）栅格化成的贴图，
 * 场景本身用 three 现成的 Sprite / Plane / Points 拼出来，没有一笔是手绘的。
 * 目标只有一个：把小猪开到那顆大爱心下面。
 */
import * as THREE from 'three';

// 本地化的一份 Twemoji（CC-BY 4.0），避免现场去 CDN 拉图导致白屏
const TWEMOJI = './assets/twemoji/';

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
    camera.position.set(0, 12, 28);
    camera.lookAt(0, 5, -10);

    scene.add(new THREE.AmbientLight(0xbfd4ff, 1.5));
    const moon = new THREE.DirectionalLight(0xfff3d6, 1.6);
    moon.position.set(-18, 30, 8);
    scene.add(moon);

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

    // 小猪
    const pigGroup = new THREE.Group();
    const pig = texPig ? sprite(texPig, 3.4) : null;
    if (pig) {
        pig.position.y = 1.7;
        pigGroup.add(pig);
    }
    pigGroup.position.set(0, 0, 0);
    scene.add(pigGroup);

    // 大爱心
    const heartY = 10;
    const heartZ = -72;
    const heartGroup = new THREE.Group();
    if (texHeart) {
        const h = sprite(texHeart, 24);
        heartGroup.add(h);
    }
    heartGroup.position.set(0, heartY, heartZ);
    scene.add(heartGroup);

    // 爱心底下的一圈光
    const halo = new THREE.Mesh(
        new THREE.CircleGeometry(16, 48),
        new THREE.MeshBasicMaterial({ color: 0xff8ab5, transparent: true, opacity: 0.18, depthWrite: false })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(0, 0.05, heartZ);
    scene.add(halo);

    // 沿路把路标摆出来
    const pathSprites = [texTree, texGift, texSnowman, texBell, texCandy].filter(Boolean);
    if (pathSprites.length) {
        for (let z = -6; z > -68; z -= 9) {
            for (const side of [-1, 1]) {
                const tex = pathSprites[Math.floor(Math.random() * pathSprites.length)];
                const s = sprite(tex, 3 + Math.random() * 1.6);
                s.position.set(side * (10 + Math.random() * 6), s.scale.y / 2, z + Math.random() * 4);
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
    window.__piggy = () => ({ x: state.x, z: state.z, keys: [...keys], t: state.t });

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

    function resize() {
        const w = root.clientWidth;
        const h = root.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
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

        // 小猪朝行进方向轻微倾斜
        pigGroup.position.set(state.x, Math.abs(Math.sin(state.t * 9)) * 0.5, state.z);
        if (pig) {
            const lean = Math.max(-0.32, Math.min(0.32, state.vx * 0.016));
            pig.material.rotation = -lean;
            pig.position.y = 1.7 + Math.sin(state.t * 9) * 0.12;
        }

        // 相机跟随
        camera.position.x += (state.x * 0.55 - camera.position.x) * 3.2 * dt;
        camera.position.y += (12 - camera.position.y) * 2.4 * dt;
        camera.position.z += (state.z + 27 - camera.position.z) * 3.2 * dt;
        camera.lookAt(state.x * 0.4, 5.2, state.z - 12);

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

    function finish() {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('pointerup', onUp);

        // 小猪被爱心吸进去，整个画面泛粉光再交出控制权
        const t0 = performance.now();
        const dur = 1100;
        (function rise() {
            const p = Math.min(1, (performance.now() - t0) / dur);
            pigGroup.position.y = p * 8;
            heartGroup.scale.setScalar(1 + p * 0.55);
            heartGroup.position.y = heartY + p * 4;
            renderer.render(scene, camera);
            if (p < 1) requestAnimationFrame(rise);
            else {
                canvas.classList.add('q-fade');
                setTimeout(() => {
                    canvas.remove();
                    renderer.dispose();
                    onDone();
                }, 520);
            }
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
