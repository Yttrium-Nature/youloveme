/**
 * 密码门：先拆信，再核对口令。
 *
 * 这个仓库是公开的，明文口令不能出现在任何源码里 —— 这里只存两个归一化形式的
 * SHA-256，比对时同样先归一化再哈希。两种归一化分别对应「照抄原样」和「只打
 * 字母」两种输入习惯，避免对方因为多打一个空格或漏了个字就进不来。
 *
 * 信封与展开成信纸这一下不是自己画的：用 devAndreotti/crumple（MIT）渲染，
 * 它把信封做成真的纸，点开时纸飞到屏幕中间摊平，褶皱、折痕、蜡封都由它算。
 */

const HASH_FULL = 'a90942c1d309257dee1ade4454993f1b3c155c9b5b1a47a0cfe078f54c62a9a8';
const HASH_ASCII = '950e0420d90a1a402292aa9fbc262c8e1dbb2426d9347c542bf493007b24d1f1';

const SESSION_KEY = 'ys:ok';

/** 小写、去空白与标点，汉字保留。 */
function normalizeFull(raw) {
    return raw.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
}

/** 只留英文字母和数字。 */
function normalizeAscii(raw) {
    return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function sha256(text) {
    const data = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

async function accept(raw) {
    if (!raw) return false;

    const full = normalizeFull(raw);
    if (full && (await sha256(full)) === HASH_FULL) return true;

    const ascii = normalizeAscii(raw);
    return ascii.length > 0 && (await sha256(ascii)) === HASH_ASCII;
}

export function initGate() {
    const gate = document.getElementById('gate');
    const env = document.getElementById('env');
    const form = document.getElementById('gateForm');
    const input = document.getElementById('pw');
    const tip = document.getElementById('gateTip');
    if (!gate || !env || !form || !input) return;

    let passed = false;
    try {
        passed = sessionStorage.getItem(SESSION_KEY) === '1';
    } catch {
        // 隐私模式下读不到，重输一遍而已
    }

    if (passed) {
        openStage(gate);
        return;
    }

    let opened = false;

    // crumple 的画布是挂在 body 上的（z-index 顶格），#gate 自己是个层叠上下文，
    // 表单留在里面就会被那张纸盖住，所以把它挪到 body，直接压在纸上。
    document.body.appendChild(form);

    /** 信摊平之后才把输入框递上来。 */
    function offerPassword() {
        if (!form.hidden) return;
        opened = true;
        form.hidden = false;
        requestAnimationFrame(() => {
            form.classList.add('on');
            input.focus();
        });
    }

    /** 把信收回信封（点「收好」或按 Esc）时，输入框跟着收走。 */
    function putPasswordAway() {
        opened = false;
        form.classList.remove('on');
        form.hidden = true;
        tip.textContent = '';
        if (input.value) input.value = '';
    }

    if (!mountLetter(env, offerPassword, putPasswordAway)) {
        // 万一 crumple 没起来，至少保住一条能进门的台阶
        env.addEventListener('click', () => {
            if (!opened) offerPassword();
        });
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const raw = input.value.trim();
        if (!raw) return;

        const ok = await accept(raw);
        if (!ok) {
            form.classList.remove('shake');
            void form.offsetWidth; // 强制回流，否则同一个动画不会重播
            form.classList.add('shake');
            tip.textContent = '不对';
            input.select();
            return;
        }

        try {
            sessionStorage.setItem(SESSION_KEY, '1');
        } catch {
            // 存不下也无所谓，本次照样放行
        }

        // 信收回信封，别把它留在关卡上面
        putPasswordAway();
        dismissLetter();
        openStage(gate);
    });
}

/**
 * 用 crumple 把 #env 这颗按钮变成一只真信封：点一下，纸飞到屏幕中央摊开成信纸。
 * 输入框是 HTML，压在摊平后那张纸的下半部分。
 */
function mountLetter(env, onOpen, onClose) {
    const C = window.Crumple;
    if (!C || !C.Scene || !C.config) return false;

    C.config.assets = 'assets/crumple/assets/';
    C.Scene.init({
        labels: { open: '拆开', close: '收好', flip: '翻面', hint: '捏住拉开', tear: '[ 撕票根 ]', back: '背面' },
    });

    attachWhenTexturesReady(C, env);

    // open 事件是在动画起点发出的，等纸摊平了再递输入框
    env.addEventListener('crumple:open', () => setTimeout(onOpen, 1900));
    env.addEventListener('crumple:close', onClose);
    return true;
}

/**
 * crumple 建纸前要 load 四张纹理图，在 GitHub Pages 上 img 直连会挂住，
 * 所以先等 crumple-textures.js 把图取成 blob（最多等 3 秒，取不到也照常挂）。
 */
function attachWhenTexturesReady(C, env) {
    const ready = window.crumpleTextureReady || Promise.resolve();
    const timeout = new Promise((done) => setTimeout(done, 3000));
    Promise.race([ready, timeout]).then(() => {
        C.Scene.attach(env, {
            id: 'dr-letter',
            type: 'envelope',
            address: '给 Dr.\n成都',
            letter: 'typed',
            text: '# 给 Dr.\n\n先证明是你。',
            seed: 12,
        });
    });
}

/**
 * 进门那一瞬间：不播「纸收回信封」的动画，直接整层撤掉（css 里的 html.paper-off），
 * 免得那张纸压在第一个关卡上面。crumple 自己的状态照旧收尾。
 */
function dismissLetter() {
    document.documentElement.classList.add('paper-off');
    try {
        window.Crumple?.Scene?.close?.();
    } catch {
        // 收尾失败无所谓，层已经被 css 摘掉了
    }
}

function openStage(gate) {
    gate.classList.add('gone');
    document.body.classList.add('stage-ready');
    window.dispatchEvent(new CustomEvent('stage:ready'));

    // 动画结束后彻底移出渲染树，免得透明层继续吃指针事件
    setTimeout(() => {
        gate.style.display = 'none';
    }, 1400);
}
