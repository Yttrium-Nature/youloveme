/**
 * 关卡之间的转场。
 *
 * 用的都是 gl-transitions 里的现成 shader（MIT，gl-transitions.com）：
 *   CrossWarp  作者 gre
 *   Directional 作者 Gaëtan Renaudeau
 * 那套规范只要求一个函数：给两张图和 0→1 的进度，返回这一像素的混合色；
 * 取帧、上屏、推进度是外面这几行胶水。
 *
 * "to" 可以是一张现成的画布，也可以是正在渲染的画布 —— 传 live: true，
 * 每帧把它的当前画面重新传成纹理，于是流体那关是"活着"被揭开的。
 */

const VS = `
attribute vec2 aPos;
varying vec2 uv;
void main(){ uv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const HEAD = `
precision highp float;
varying vec2 uv;
uniform sampler2D fromTex;
uniform sampler2D toTex;
uniform float progress;

vec4 getFromColor(vec2 p){ return texture2D(fromTex, p); }
vec4 getToColor(vec2 p){ return texture2D(toTex, p); }
`;

const CROSSWARP = `
// ---- gl-transitions / CrossWarp ----
vec4 transition (vec2 uv) {
  float x = progress;
  x = smoothstep(.0, 1.0, (x * 2.0 + uv.x - 1.0));
  return mix(getFromColor((uv - .5) * (1. - x) + .5), getToColor((uv - .5) * x + .5), x);
}
`;

// 一整块画面往上推出去，新的从下面顶上来 —— 像雪地里抬头看向天
const DIRECTIONAL = `
// ---- gl-transitions / Directional ----
uniform vec2 direction;
vec4 transition (vec2 uv) {
  vec2 p = uv + progress * sign(direction);
  vec2 f = fract(p);
  return mix(
    getToColor(f),
    getFromColor(f),
    step(0.0, p.y) * step(p.y, 1.0) * step(0.0, p.x) * step(p.x, 1.0)
  );
}
`;

const FS = (body) => `${HEAD}${body}
void main(){ gl_FragColor = transition(uv); }
`;

/**
 * 把一张 canvas 抄成 2D 画布。
 * WebGL 画布默认在合成后清空绘制缓冲，所以必须在 render() 同一个任务里立刻抄。
 * @returns {HTMLCanvasElement|null}
 */
export function grab(source) {
    try {
        const w = source.width || 1;
        const h = source.height || 1;
        if (!w || !h) return null;
        const k = Math.min(1, 1400 / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.max(2, Math.round(w * k));
        c.height = Math.max(2, Math.round(h * k));
        const ctx = c.getContext('2d');
        ctx.drawImage(source, 0, 0, c.width, c.height);
        return c;
    } catch (err) {
        console.warn('[transition] 取帧失败', err);
        return null;
    }
}

function shade(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('[transition] 着色器编译失败', gl.getShaderInfoLog(s));
        return null;
    }
    return s;
}

function emptyTexture(gl) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
}

/**
 * @param {{from: HTMLCanvasElement, to: HTMLCanvasElement, ms?: number, live?: boolean,
 *          variant?: 'crosswarp'|'directional', direction?: [number, number]}} o
 * @returns {Promise<void>} 转场结束（或降级结束）时 resolve
 */
export function crossWarp({ from, to, ms = 1000, live = false, variant = 'crosswarp', direction = [0, 1] }) {
    return new Promise((resolve) => {
        const srcFrom = grab(from);
        if (!srcFrom || !to) {
            resolve();
            return;
        }

        const host = document.getElementById('quest') || document.body;
        const canvas = document.createElement('canvas');
        canvas.className = 'q-trans';
        host.appendChild(canvas);

        const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
        const body = variant === 'directional' ? DIRECTIONAL : CROSSWARP;
        const vs = gl && shade(gl, gl.VERTEX_SHADER, VS);
        const fs = gl && shade(gl, gl.FRAGMENT_SHADER, FS(body));
        if (!vs || !fs) {
            fadeFallback(canvas, srcFrom, ms).then(() => {
                canvas.remove();
                resolve();
            });
            return;
        }

        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            console.warn('[transition] 链接失败', gl.getProgramInfoLog(prog));
            fadeFallback(canvas, srcFrom, ms).then(() => {
                canvas.remove();
                resolve();
            });
            return;
        }
        gl.useProgram(prog);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(prog, 'aPos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        const fromTex = emptyTexture(gl);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcFrom);

        const toTex = emptyTexture(gl);
        const uFrom = gl.getUniformLocation(prog, 'fromTex');
        const uTo = gl.getUniformLocation(prog, 'toTex');
        const uProgress = gl.getUniformLocation(prog, 'progress');
        const uDir = gl.getUniformLocation(prog, 'direction');
        gl.uniform1i(uFrom, 0);
        gl.uniform1i(uTo, 1);
        if (uDir) gl.uniform2f(uDir, direction[0], direction[1]);

        // 第二张图缩一份再上传，每帧整张往上搬也不会太贵
        const scratch = document.createElement('canvas');
        scratch.width = canvas.width;
        scratch.height = canvas.height;
        const sctx = scratch.getContext('2d');

        function size() {
            const w = window.innerWidth || 1;
            const h = window.innerHeight || 1;
            const k = Math.min(0.8, 1280 / Math.max(w, h));
            canvas.width = Math.max(2, Math.round(w * k));
            canvas.height = Math.max(2, Math.round(h * k));
            scratch.width = canvas.width;
            scratch.height = canvas.height;
        }
        size();

        const t0 = performance.now();
        let raf = 0;

        function frame() {
            const p = Math.min(1, (performance.now() - t0) / ms);

            sctx.clearRect(0, 0, scratch.width, scratch.height);
            sctx.drawImage(to, 0, 0, scratch.width, scratch.height);

            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, fromTex);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, toTex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scratch);
            gl.uniform1f(uProgress, p);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

            if (p < 1) {
                raf = requestAnimationFrame(frame);
            } else {
                canvas.remove();
                gl.deleteTexture(fromTex);
                gl.deleteTexture(toTex);
                gl.deleteBuffer(buf);
                resolve();
            }
        }
        raf = requestAnimationFrame(frame);

        // 极端情况下（标签页切走、rAF 被暂停）也保证流程能往下走
        setTimeout(() => {
            if (!canvas.isConnected) return;
            cancelAnimationFrame(raf);
            canvas.remove();
            resolve();
        }, ms + 1600);

        if (live) {
            // live 只影响外面的取图来源，这里标一下便于排查
            canvas.dataset.live = '1';
        }
    });
}

/** 没有 WebGL 时的退路：把上一关的最后一帧盖上去淡掉。 */
function fadeFallback(canvas, srcFrom, ms) {
    return new Promise((resolve) => {
        canvas.classList.add('q-trans-flat');
        canvas.style.backgroundImage = `url(${srcFrom.toDataURL('image/jpeg', 0.86)})`;
        requestAnimationFrame(() => {
            canvas.classList.add('q-trans-out');
            setTimeout(resolve, Math.min(900, ms));
        });
    });
}
