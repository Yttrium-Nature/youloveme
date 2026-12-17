/**
 * 密码门：先拆信，再核对口令。
 *
 * 这个仓库是公开的，明文口令不能出现在任何源码里 —— 这里只存两个归一化形式的
 * SHA-256，比对时同样先归一化再哈希。两种归一化分别对应「照抄原样」和「只打
 * 字母」两种输入习惯，避免对方因为多打一个空格或漏了个字就进不来。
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

    function openEnvelope() {
        if (opened) return;
        opened = true;

        env.classList.add('open');

        // 等封盖翻完再把输入框递上来，两段动画不打架
        setTimeout(() => {
            form.hidden = false;
            requestAnimationFrame(() => {
                form.classList.add('on');
                input.focus();
            });
        }, 430);
    }

    env.addEventListener('click', openEnvelope);
    env.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openEnvelope();
        }
    });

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

        openStage(gate);
    });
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
