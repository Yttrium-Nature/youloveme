/**
 * 关卡串联。
 *
 * 密码门放行后接管画面，一关一关往下走；全部走完才把树交给对方。
 * 每一关自己建容器、自己清理，串在这里只负责顺序和过渡。
 */
import { startPiggy } from './piggy.js';
import { startFluid } from './fluid.js';

let root = null;
let running = false;

function ensureRoot() {
    if (root && root.isConnected) return root;
    root = document.createElement('div');
    root.id = 'quest';
    document.body.appendChild(root);
    return root;
}

function makeStage(extra = '') {
    const el = document.createElement('div');
    el.className = `q-stage ${extra}`.trim();
    ensureRoot().appendChild(el);
    // 等一帧，让容器先拿到尺寸，canvas 才不会按 0×0 初始化
    return new Promise((resolve) => requestAnimationFrame(() => resolve(el)));
}

function closeStage(el) {
    el.classList.add('q-out');
    setTimeout(() => el.remove(), 700);
}

/** 第一关：雪地里把小猪开到爱心下面。 */
async function piggyStage() {
    const el = await makeStage('q-night q-piggy');
    await new Promise((resolve) => {
        startPiggy(el, resolve).catch((err) => {
            console.warn('[quest] 小猪关卡初始化失败，跳过', err);
            resolve();
        });
    });
    closeStage(el);
    await new Promise((r) => setTimeout(r, 620));
}

/** 第二关：星空流体，随手划，五秒后定格成一张能带走的背景。 */
async function fluidStage() {
    const el = await makeStage('q-night q-fluidstage');
    await new Promise((resolve) => {
        startFluid(el, resolve).catch((err) => {
            console.warn('[quest] 流体关卡失败，跳过', err);
            resolve();
        });
    });
    closeStage(el);
    await new Promise((r) => setTimeout(r, 620));
}

async function run() {    if (running) return;
    running = true;

    ensureRoot().classList.add('active');

    try {
        await piggyStage();
        await fluidStage();
    } catch (err) {
        console.warn('[quest] 关卡异常，直接进入树', err);
    }

    ensureRoot().classList.remove('active');
    running = false;
    document.body.classList.add('quest-done');
    window.dispatchEvent(new CustomEvent('quest:done'));
}

export function startQuest() {
    run();
}
