# models

这两个 glb 都是 **CC0 1.0**（公共领域，可商用、不用署名），作者 **Quaternius**，
从 poly.pizza 的官方分发下载，**没有改模型本身**，只在代码里做了缩放、朝向和材质微调。

| 文件 | 模型 | 来源 | 授权 |
| --- | --- | --- | --- |
| `pig.glb` | Quaternius · Pig（带骨骼动画：Idle / Idle_Eating / Walk / Run / Jump_Start / Jump_Loop / Headbutt / Death） | https://poly.pizza/m/u35l6uP5vj （Quaternius，Animated = true） | CC0 1.0 |
| `star.glb` | Quaternius · Star（单网格、单材质） | https://poly.pizza/m/Tyau1aS2r0 | CC0 1.0 |

用法（`js/piggy.js`）：

- 猪：`normalizeModel()` 把模型按高度归一化到 3.0 个单位、脚底落到 y=0；
  `AnimationMixer` 按速度在 idle / walk / run 之间交叉淡入；站住不动时朝镜头、走起来朝速度方向。
- 星星：归一化到 1.55，始终用 `quaternion.copy(camera.quaternion)` 面向镜头再绕视线轴自转，
  所以不会转到侧面看不见；拾取后用项目里已有的暖光 Sprite 做爆散（没有引入额外粒子引擎，
  three-nebula 钉在 three@0.122，我们是 0.160，接进来风险大于收益）。

如果要换猪：只要换成同样「Y 轴朝上、+Z 朝前、有 Walk/Run clip」的 glb，改 `PIG_GLB` 一行即可。

---

## 第 2 关收尾与关间转场用到的现成件

没有新模型，全部复用上面两个 glb 和项目里已有的暖光 Sprite：

| 用途 | 实现 | 出处 / 授权 |
| --- | --- | --- |
| 爱心炸成星屑 | `js/piggy.js` 的 `shatter()`：`star.glb` 克隆 12 颗（跟着相机四元数朝向、绕视轴自转）+ 80 个暖光 Sprite 往上飞 | 复用本目录 `star.glb`（CC0）与 `piggy.js` 里的 `glowSprite()` |
| 关间转场 | `js/transition.js`：CrossWarp / Directional 两个 shader 原样搬运，外面只加取帧、上屏、推进度的胶水 | https://gl-transitions.com （MIT），作者 gre / Gaëtan Renaudeau |
| 雪接着飘 | `js/snowfall.js`：2D 画布上 150 片雪，接住第 2 关那场雪 | 项目自己的雪，参数对齐 `piggy.js` 里的 Snow |
| 流体换成圣诞色 | `assets/webgl-fluid.umd.js` 里 `it()` 一个函数：原本 `HSV(random,1,1)` 改成在圣诞红/金/月白/酒红里取，亮度系数同样 `×.115` | cloydlau/webgl-fluid（PavelDoGreat，MIT），只改这一个函数，其余原样 |

改配色只需动 `it()` 里那个 `P` 数组；转场想换效果就把 `crossWarp({ variant })` 换成 `directional`，
再到 gl-transitions 里挑一个 shader 贴进 `transition.js` 的 `FS()` 即可。

