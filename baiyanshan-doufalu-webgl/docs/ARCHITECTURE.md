# 架构与渲染管线

## 模块地图

```
src/js/
├─ main.js                    启动：选渲染器、铺头像、启动 App
├─ data/
│  ├─ fighters.js             侠客数据（由原站抽出，数值/文案不变）
│  ├─ profile-copy.js         档案正文（由原站模板抽出，只更换立绘节点）
│  └─ (atlas metrics 在 core/config.js)
├─ core/
│  ├─ config.js               场地、武器、阵法、全局常量、赛季与六维配置
│  ├─ rng.js                  seededRandom / mixSeed
│  ├─ duel.js                 战斗核心、createArts、事件与帧快照
│  ├─ season.js               联赛、积分、八人淘汰赛
│  └─ timeline.js             30fps 帧插值 / 当前帧对象 / 最近事件
├─ render/
│  ├─ stage-renderer.js       WebGL2 舞台总控
│  ├─ gl.js                   程序/FBO/纹理/四边形/随机数辅助
│  ├─ textures.js             印章字与六类法器的 Canvas2D 程序化贴图
│  ├─ visuals.js              侠客视觉配置、颜色转换、统一视觉半径
│  ├─ trails.js               法器扇形残影与灵珠拖尾 GPU 批次
│  ├─ particles.js            GPU 解析粒子的数据生成与实例化绘制
│  ├─ overlay.js              2D 标注层（药丸血条、状态点、飘字）
│  ├─ portrait-studio.js      512×512 灵珠立绘生成
│  ├─ radar.js                高 DPI 六维雷达图
│  ├─ canvas-stage.js         无 WebGL2 时的 Canvas2D 兼容舞台
│  └─ shaders/
│     ├─ common.js            全屏顶点着色器、噪声、SDF、ACES、sRGB
│     ├─ surface.js           背景、玄玉斗法台
│     ├─ orb.js               灵珠、法器
│     ├─ effects.js           灵阵、束、朱绳、贴图法器、拖尾、粒子、浮尘
│     └─ post.js              亮部、下采样、模糊、合成
├─ ui/
│  ├─ app.js                  对局状态、事件循环、HUD、战报、播放、导入导出入口
│  ├─ bracket.js              赛季侧栏 DOM
│  ├─ atlas.js                名册、六维对照、档案弹窗
│  ├─ export.js               WebCodecs H.264 + MP4 muxer + 720×720 回放画框
│  └─ dom.js
└─ audio/
   └─ sfx.js                  合成打击音与「雨爱」DJ 循环
```

## 数据流

```
fighters ──► duel(left, right, seededRandom) ──► match { frames[], events[], objects, ending }
                                  │
                                  ├─► buildSeason(seed) 由轻量模拟生成 112 场联赛 + 淘汰赛
                                  │
App.loadMatch(index)
  hydrateMatch() 按需运行完整 duel
  mountHud() / updateHud()
  frame loop:
    推进 elapsed → 逐事件 record / sfx / highlight → finishMatch
    recentEvents(0.78s) ─┐
                         ├─► StageRenderer.render(match, time, recent)
                         │      ├─ interpolate(match,time) → 位置/朝向/HP/气/状态
                         │      ├─ frameAt(match,time)     → 当前技能对象
                         │      └─ 多通道 HDR 绘制 + Bloom + 合成
                         └─► Overlay.draw() 2D 标注层
```

渲染只读取 `match`、`time`、`recent`，不写任何战斗状态。因此暂停、逐帧回看、MP4 导出共享同一条确定性渲染路径。

## WebGL2 帧结构

每帧先绑定 `scene` FBO（`RGBA16F`，缺能力时为 `RGBA8`），再按以下顺序绘制：

1. **背景**：全屏 quad 采样原站山景；cover 裁切 + 视差；去饱和、压暗、冷暖分离；两层层流动雾带与暗角；颗粒。
2. **玄玉斗法台**：单个全屏片元着色器。场坐标映射 → 圆角台面 SDF；砖块错缝、玉脉、金线内盘、刻度/暗纹/莲心；四角方胜；外框金线；缩圈的暗带与暖色圈线；灵珠的投影、倒影与贴地光晕；台外柔和投影。背景图不参与几何，所有台面结构均为程序化。
3. **环境浮尘**：48 个实例化光点，位置由实例号与时间直接生成。
4. **后场阵法与预警**：听潮阵、涟漪/回音/震地、门/伞/葫芦的辉光、风线与落旒斩的虚线预警；道具有各自的 scissor 包围盒。
5. **后场贴图法器**：门（木纹/金箍/符牌）、上视纸伞、葫芦、花瓣、风羽用程序化贴图 billboard 绘制；飞剑、飞刀、反震刃调用法器 SDF 着色器作为飞行物。
6. **拖尾**：所有条带在同一动态批次中上传，按历史 0.16s 采样；灵珠拖尾双层（宽晕 + 白芯），法器是扇形扫掠残影。
7. **法器**：主手武器围绕灵珠旋转（梨剑三把并列）；折扇为扇面 + 扇骨；SDF 金属渐变与聚气辉光。
8. **灵珠**：`ORB_VS` 只负责把一个以球心为中心的 quad 放大；`ORB_FS` 完整负责球体、内部星云、印章、面相、发帽、头饰、灵环、护盾与受击闪白。
9. **前场大招**：风线/落旒斩的在效束、门的火花环、伞阵爆炸、心念扇、雷钉、事件重击环；均在屏幕空间片元着色器内完成。
10. **粒子**：实例化四边形批次，读出当前时间对应的解析轨迹并加法混合。

然后进行后处理：

- **亮部提取**：4 点双线性下采样到半分辨率并做软膝阈值；
- **五级 mip 链**：每一级由上一步下采样再用可分离高斯 H/V 模糊（5 tap 采样 9 tap 权重）；
- **合成**：采样场景 + 五级 bloom；冲击波环形折射与 RGB 通道分离；ACES；冷暖调色；暗角；颗粒；sRGB（近似精确 OETF）与轻 S 曲线；最终输出到默认帧缓冲。

所有场景空间都按场坐标计算（520×420），再由 `uBoardRect` 映射到实际设备像素/画布比例；`fitBoard` 会为 HUD 以外的标题区预留底部空间并保持 1.238 的场地比例。

## 灵珠着色器

`ORB_FS` 在一个 2.36×半径的 quad 内完成整个角色：

- `p = VP` 是半径单位的本地球坐标；`n = vec3(p.x, -p.y, sqrt(1-r²))` 给球面法线；
- **内部星云**：`fbm3(n*2.35 + 时间)`、旋转、第二层扭曲噪声和高频细纹；代入 `uDeep/uRobe/uColor` 得到有体积的琉璃感；
- **印章**：从 256×256 的 Canvas 字体纹理读取 alpha，按法线投影贴在球心附近，只抬一点内部亮度；
- **球面光照**：形式近似玻璃：菲涅尔边缘、反射环境、窄高光、窗形主高光与右下反光；球缘再做一圈墨线；
- **饰物**：九种 `look` 分支，几何形状全部用 SDF/2D 距离场画在球体前或后；`sdFlower`、`sdRibbon` 这类小工具保留在着色器内部；
- **状态**：`uCharge` 画旋转断续灵环，`uShield` 画六角格护盾球壳，`uWine` 画绿色灵雾，`uHurt` 做受击泛白；
- **直接模式**：`#define DIRECT` 时在片元内部做 ACES + sRGB，供头像室在不透明底图上使用；
- 面相只随 `uFacing` 水平翻转，所有饰物与光效不翻，保证左右站位的表情也是“面向对手”。

`WEAPON_FS` 用 6 种法器分支与 SDF 胶囊/三角形/盒体，在局部坐标（长轴为 x）里画出刀柄、护手、刃、扇面、葫芦与藤叶；四类剑/刀共用金属边缘渐变、刃脊亮线与聚气流光。

## 粒子与拖尾

- 招式粒子由 `recent` 里的原始事件确定性派生：相同事件永远生成同一组粒子。每个粒子记录原位、初速、起始时间、寿命、形状、颜色、重力、阻力与种子，共 15 个 float；Vertex 端用解析积分推进位置，Fragment 端做柔边光斑。
- 环境浮尘没有 VBO，顶点着色器用 `gl_InstanceID` 的 hash 做环绕运动与闪烁。
- 拖尾是普通三角形批次：位置(2)+颜色(4)+边距(1)。边距在片元端做 `1-|edge|` 羽化，让条带两侧过渡到透明。
- 事件发生点不依赖粒子批次累积：每次 `render()` 都只从当前 `recent` 窗口重建，因此时间轴来回拖动也不会出现粒子残留或重复爆发。

## 标注层

独立 2D Canvas 上画：

- 当前 HP 药丸（字号/胶囊尺寸独立于场地缩放，按 DPR 放大）；
- 梨印、旧痕、风缠、雨势、重势、酒意的状态点；
- 80% 拉拽闪避提示；
- 攻击/受击/回复飘字；对风线类连击会合并同一 `castId` 的伤害；同一攻击者只保留最近一条，防止刷屏。

标注层不参与 WebGL 混合，不遮挡点击。

## 兼容舞台

`CanvasStageRenderer` 与 WebGL 舞台使用同一 `layout`、HUD、控制条和标注层，在每次 `render()` 中用 Canvas2D 画出玄玉台、灵珠、法器、阵法、弹道与飞行物。它是降级实现，不是主画质路径：当 `getContext('webgl2')` 失败或 `StageRenderer.init()` 抛错时，启动器会把它替换为 Canvas2D 渲染器，并在页面顶部显示“已切换至兼容渲染”。

## 导出

`ui/export.js`：

1. 生成 `replayFramePlan()`：30fps 主时间线，为每个重击插入 2 帧停顿，最后附加 51 帧尾声；
2. 新建独立的 672×525 WebGL 舞台和 2D 标注画布；
3. 每帧渲染 → 画入 720×720 视频框（双方名条、HP、场面、标题、时间、尾声胜负牌）；
4. `VideoEncoder` 编码 H.264（`avc1.42001f`，4.2 Mbps），收集样本；
5. 用自带的 MP4 box 写入器写 `ftyp/mdat/moov`，生成可保存的 Blob；
6. 释放独立 WebGL 上下文，避免多次导出把浏览器上下文额度耗尽。

## 性能策略

- 分辨率：CSS 尺寸 × `min(devicePixelRatio, 2)`，再受总像素上限（主舞台约 340 万、导出 600 万）约束；
- 全屏 Aura/Beam 仍用全屏 quad，但每个效果都按包围盒开启 scissor，片段成本主要留在效果附近；
- Bloom 从半分辨率开始，五级 mip 只在各自尺寸上模糊；
- 拖尾/粒子使用普通数组暂存后一次性 `bufferSubData`，避免多次重绑定；
- 每帧 `interpolate` 只对拖尾历史额外采样 8 次；灵珠/标注共用同一当前姿态；
- FBO 仅在 resize 时重建；WebGL2 不可用时整体换渲染器而不是在页面内做双份工作。

## 测试

- `tests/simulation.test.mjs`：从原站 HTML 内嵌脚本中切出 `paintFighter` 之前的纯模拟段，在 Node `vm` 中执行；逐场比较 7 组对局 × 3 个种子（包含 `createArts` 的每帧素材），以及 3 个赛季种子的全部比赛摘要（含轮次、种子、胜者、时长、标题）。目前 27 项全部通过。
- QA 截图脚本为开发期使用，不属于运行时依赖。
