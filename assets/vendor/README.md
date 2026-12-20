# assets/vendor —— 这四个开源库的本地副本

全部按 npm 上的原始构建文件下载，**只做了一件事：把裸导入改成相对路径**
（浏览器没有 node 的模块解析，改完才能直接 `<script type="module">` / importmap 用）。

| 文件 | 项目 | 版本 | 许可 | 用在哪 |
| --- | --- | --- | --- | --- |
| `postprocessing.esm.js` | [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | 6.39.5 | Zlib | `js/scene.js`：把 three 自带的 `UnrealBloomPass` 换成它的 `BloomEffect`（mipmap 模糊，边缘更干净）。导入名 `postprocessing` 由 `index.html` 的 importmap 指过来 |
| `confetti.min.js` | [catdad/canvas-confetti](https://github.com/catdad/canvas-confetti) | 1.9.4 | ISC | `js/quest.js` 第 9 关：礼物盒炸开的纸屑，三发（中心 + 两侧斜喷） |
| `anime.esm.js` | [juliangarnier/anime](https://github.com/juliangarnier/anime) | 4.0.2 | MIT | `js/tree.js`：最后一瓢浇水时，裁剪面上移用 `outElastic` 收尾 |
| `troika-three-text.esm.js` 及四个依赖 | [protectwise/troika](https://github.com/protectwise/troika) | 0.52.4 | MIT | `js/quest.js` 第 8 关：许愿字改成 SDF 文字，真的待在三维里绕树 |

troika 的四个依赖也一并放在这里（`troika-worker-utils.esm.js`、`troika-three-utils.esm.js`、
`webgl-sdf-generator.mjs`、`bidi.mjs`），`troika-three-text.esm.js` 里对它们的
`from 'troika-worker-utils'` 之类已经改成 `from './troika-worker-utils.esm.js'`。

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
```

换版本后记得再跑一遍改导入的替换（见上），否则浏览器会报找不到 `troika-worker-utils`。
