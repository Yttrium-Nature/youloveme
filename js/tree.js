/**
 * 树身：装饰物（方块 / 球 / 拐杖糖）、顶端的星星、悬浮金尘。
 *
 * 装饰物和金尘全部走 InstancedMesh：同一种「几何体 + 材质」的组合只提交一次
 * draw call。合起来 3500 个粒子从 3500 次 draw call 降到 6 次，
 * 这是中低端设备能跑满帧的关键。
 */
import * as THREE from 'three';
// three 官方示例里的镜头光晕（和 OrbitControls 同一个仓库，MIT）
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';
// anime.js v4（MIT）只用来做「最后一瓢」那下弹性收尾
import { animate } from '../assets/vendor/anime.esm.js';
import { CONFIG } from './config.js';
import { mainGroup, camera, clock } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture } from './utils.js';
import { beatPulse } from './beat.js';

let star = null;
let flare = null;

/**
 * 生长裁剪面（three 自带的 clippingPlanes）。
 *
 * 法线朝下，所以只有 `y < constant` 的部分会被保留 —— 把 constant
 * 从树根一路推上去，树就是「从下往上长」而不是整体放大了。
 * 不在第 4 关时把 constant 放到很高，等于没有裁剪。
 */
export const GROW_CLIP = new THREE.Plane(new THREE.Vector3(0, -1, 0), 999);
const CLIP_PLANES = [GROW_CLIP];
export const TREE_BOTTOM = -CONFIG.particles.treeHeight / 2;
// 树顶那颗星的中心在 treeHeight/2 + 1.2，外接半径 1.5，留足余量再收尾
export const TREE_TOP = CONFIG.particles.treeHeight / 2 + 3.2;

/** 把裁剪面挪到某个高度；只是赋值，不做动画。 */
export function setGrowClip(y) {
    GROW_CLIP.constant = y;
}

/** 裁剪面动画到某个高度（elastic 用于最后一瓢）。 */
export function growTo(y, duration = 520, elastic = false) {
    const state = { y: GROW_CLIP.constant };
    animate(state, {
        y,
        duration,
        ease: elastic ? 'outElastic(1, .45)' : 'outCubic',
        onUpdate: () => { GROW_CLIP.constant = state.y; },
    });
}

export function createTree() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        sphere: new THREE.SphereGeometry(0.5, 32, 32),
        box: new THREE.BoxGeometry(0.55, 0.55, 0.55),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.08, 8, false),
    };

    const mat = {
        gold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.champagneGold,
            metalness: 1.0, roughness: 0.1,
            envMapIntensity: 2.0,
            emissive: 0x443300, emissiveIntensity: 0.3,
        }),
        green: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.deepGreen,
            metalness: 0.2, roughness: 0.8,
            emissive: 0x002200, emissiveIntensity: 0.2,
        }),
        red: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentRed,
            metalness: 0.3, roughness: 0.2, clearcoat: 1.0,
            emissive: 0x330000,
        }),
        cane: new THREE.MeshStandardMaterial({ map: createCaneTexture(), roughness: 0.4 }),
    };

    // 生长裁剪：树身每一块都跟着同一个平面走，长得才整齐
    Object.values(mat).forEach((m) => { m.clippingPlanes = CLIP_PLANES; });

    // 每种装饰物的出现权重，加起来是 1
    const kinds = [
        { type: 'BOX',          geo: geo.box,    mat: mat.green, weight: 0.40 },
        { type: 'GOLD_BOX',     geo: geo.box,    mat: mat.gold,  weight: 0.30 },
        { type: 'GOLD_SPHERE',  geo: geo.sphere, mat: mat.gold,  weight: 0.22 },
        { type: 'RED',          geo: geo.sphere, mat: mat.red,   weight: 0.05 },
        { type: 'CANE',         geo: geo.cane,   mat: mat.cane,  weight: 0.03 },
    ];

    // InstancedMesh 的容量必须提前确定，所以先掷骰子决定每种各有几个
    const assignments = rollKinds(kinds, CONFIG.particles.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            holder.scale.setScalar(0.4 + Math.random() * 0.5);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });

    star = createStar();
    mainGroup.add(star);
    createStarFlare();
}

/** 按权重把 total 个名额分配给各种装饰物。 */
function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);

    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }

    return counts;
}

function makeInstancedMesh(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 粒子散开后会远超初始包围球，交给 GPU 画就好，不值得每帧重算
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    return registerInstancedMesh(mesh);
}

/**
 * 让星星始终正对镜头。
 *
 * 星星是一个沿 Z 轴挤出的扁平五角星，而整棵树是持续自转的 —— 每转过 90°
 * 就会看到它的侧面，变成一块没有形状的金片。做成 billboard 之后，
 * 无论树怎么转、用户怎么拖动视角，星星都保持完整的五角形。
 */
export function updateStar() {
    if (!star) return;

    star.lookAt(camera.position);

    const beat = beatPulse();

    // 轻微的明暗呼吸，让树顶不至于死板；音乐在放时再叠一层跟着鼓点的闪
    star.material.emissiveIntensity = 1.0 + 0.3 * Math.sin(clock.elapsedTime * 1.6) + beat * 0.55;
    star.scale.setScalar(1 + beat * 0.04);
}

/**
 * 树顶的镜头光晕。
 *
 * 用的是 three 官方示例里那套 Lensflare（贴图也是 three 仓库自带的 lensflare0 / 3），
 * 挂在一盏零功率的 PointLight 上 —— 它只负责定位，不参与照明。
 * 默认关着：第 4 关浇水时树是「裁剪出来的」，光晕不认裁剪面，
 * 会悬在半空，所以要等树长成之后才打开。
 */
function createStarFlare() {
    if (CONFIG.activeQuality === 'low') return; // 每帧有一次显存回读，低配档不要

    const loader = new THREE.TextureLoader();
    const texMain = loader.load('./assets/textures/lensflare/lensflare0.png');
    texMain.colorSpace = THREE.SRGBColorSpace;

    const anchor = new THREE.PointLight(0xffffff, 0, 0);
    anchor.position.copy(star.position);

    flare = new Lensflare();
    // 只留星星本身那一层光。官方示例里那几颗「远端鬼影」是沿「光源—画面中心」
    // 这条轴排开的，而我们的星星正好在画面中线上，挂上去会在树中央拉出一条竖光，
    // 看起来像划痕，所以只保留 distance=0 的主光斑。
    flare.addElement(new LensflareElement(texMain, 340, 0, new THREE.Color(0xffd27a)));
    flare.visible = false;

    anchor.add(flare);
    mainGroup.add(anchor);
}

/** 亮起 / 收起树顶的光晕（第 4 关长成之后才开）。 */
export function setFlare(on) {
    if (flare) flare.visible = !!on;
}

function createStar() {
    const shape = new THREE.Shape();
    const points = 5;
    const outerRadius = 1.5;
    const innerRadius = 0.7;

    for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.4,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.1,
        bevelSegments: 2,
    });
    geometry.center();

    const material = new THREE.MeshStandardMaterial({
        color: 0xffdd88,
        emissive: 0xffaa00, emissiveIntensity: 1.0,
        metalness: 1.0, roughness: 0,
        clippingPlanes: CLIP_PLANES,
    });

    const star = new THREE.Mesh(geometry, material);
    star.position.set(0, CONFIG.particles.treeHeight / 2 + 1.2, 0);
    return star;
}

/** 悬浮的金色尘埃，只在「散开」状态下可见。 */
export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.08, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
