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
