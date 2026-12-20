# assets/vendor —— 这几个开源库的本地副本

全部按 npm 上的原始构建文件下载，**只做了一件事：把裸导入改成相对路径**
（浏览器没有 node 的模块解析，改完才能直接 `<script type="module">` / importmap 用）。

| 文件 | 项目 | 版本 | 许可 | 用在哪 |
| --- | --- | --- | --- | --- |
| `postprocessing.esm.js` | [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | 6.39.5 | Zlib | `js/scene.js`：把 three 自带的 `UnrealBloomPass` 换成它的 `BloomEffect`（mipmap 模糊，边缘更干净）。导入名 `postprocessing` 由 `index.html` 的 importmap 指过来 |
| `confetti.min.js` | [catdad/canvas-confetti](https://github.com/catdad/canvas-confetti) | 1.9.4 | ISC | `js/quest.js` 第 9 关：礼物盒炸开的纸屑，三发（中心 + 两侧斜喷） |
| `anime.esm.js` | [juliangarnier/anime](https://github.com/juliangarnier/anime) | 4.0.2 | MIT | `js/tree.js`：最后一瓢浇水时，裁剪面上移用 `outElastic` 收尾 |
| `troika-three-text.esm.js` 及四个依赖 | [protectwise/troika](https://github.com/protectwise/troika) | 0.52.4 | MIT | `js/quest.js` 第 8 关：许愿字改成 SDF 文字，真的待在三维里绕树 |
| `fireworks.esm.js` | [crashmax-dev/fireworks-js](https://github.com/crashmax-dev/fireworks-js) | 2.10.8 | MIT | `js/quest.js` 第 10 关：落款时的一场金色烟花（`sound.enabled` 显式关掉） |
| `bpm-detect.js` | [tornqvist/bpm-detective](https://github.com/tornqvist/bpm-detective) | 2.0.5 | MIT | `js/beat.js`：整首歌解码一次算出 BPM，树顶星跟着鼓点闪。取的是包里的 `lib/detect.js`（`lib/index.js` 只有一行 `require`，包里没有 ESM 构建），把 Babel 的 CJS 头换成 `export default`，算法未动 |

troika 的四个依赖也一并放在这里（`troika-worker-utils.esm.js`、`troika-three-utils.esm.js`、
`webgl-sdf-generator.mjs`、`bidi.mjs`），`troika-three-text.esm.js` 里对它们的
`from 'troika-worker-utils'` 之类已经改成 `from './troika-worker-utils.esm.js'`。

树顶的镜头光晕没有 vendor：直接 `import { Lensflare } from 'three/addons/objects/Lensflare.js'`，
和 `OrbitControls` 走同一个 importmap；它要的贴图 `lensflare0.png` 来自 three 仓库
（`examples/textures/lensflare/`，npm 包里没有），放在 `assets/textures/lensflare/`。

## troika 的两个坑

1. 这一版的 `Text#sync(callback)` 和 `preloadFont(options, callback)` **只走回调、不返回 Promise**。
   直接 `await text.sync()` 会立刻返回，文字永远排不出来，还会在内部 SDF 那一步抛
   `callback is not a function`。`js/quest.js` 里的 `troikaReady()` 就是给它们套 Promise 的。
2. 汉字要走 `assets/fonts/MaShanZheng-Regular.ttf`（完整字表），因为许愿内容是当场输入的。

## 升级方式

```
https://cdn.jsdelivr.net/npm/postprocessing@6.39.5/build/index.js
https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.4/dist/confetti.browser.min.js
https://cdn.jsdelivr.net/npm/animejs@4.0.2/lib/anime.esm.min.js
https://cdn.jsdelivr.net/npm/troika-three-text@0.52.4/dist/troika-three-text.esm.js
https://cdn.jsdelivr.net/npm/fireworks-js@2.10.8/dist/index.es.js
https://cdn.jsdelivr.net/npm/bpm-detective@2.0.5/lib/detect.js
https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/lensflare/lensflare0.png
```

换版本后记得再跑一遍改导入的替换（见上），否则浏览器会报找不到 `troika-worker-utils`。
`bpm-detect.js` 换版本后要重新补一行 `export default detect;`。
