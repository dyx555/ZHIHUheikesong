# 苔苔角色素材接入

桌面角色从 `resources/taitai/character.json` 读取配置。修改源码目录的清单后重新构建；安装包内的 PNG 可按同一路径等尺寸替换。将清单的 `renderer` 改为 `qqpet` 并重新构建，可切回原版桌宠。旅行窗口继续使用原资源。

## 画布与文件

| 内容 | 命名示例 | 约定 |
| --- | --- | --- |
| 动作序列 | `animations/greet/greet-00.png` | RGBA 透明背景，同动作使用等大方形画布，脚底基线一致，从 00 编号 |
| 装扮 | `outfits/hat/hat.png` | 独立透明图层，文件可以紧裁；佩戴位置按图层中心计算 |
| 活动道具 | `props/paint-palette.png` | 透明图层，放在角色与装扮之间，随动作自动收起 |

文件名使用小写英文、数字和连字符，动作键保留 `travel_ready`、`travel_return`。所有资源路径相对清单所在目录。当前提供原创几何占位图；设定图用于确认配色和轮廓，未切割成精灵帧。

## 新增动作

例如新增“看地图”，将两张透明 PNG 放入 `animations/map/`。在 `animations` 中加入下列成员，然后把 `activities.explore` 改为 `map`。

```json
"map": {
  "frames": ["animations/map/map-00.png", "animations/map/map-01.png", "animations/map/map-00.png"],
  "fps": 4,
  "loop": false,
  "onEnd": "map-folded"
}
```

`frames` 数组就是播放顺序，可重复或倒序。`loop` 为 false 时保持末帧，姿态队列可以继续。有限动画自然结束时，窗口派发一次完成事件。程序员可在角色模块初始化时注册监听器，按配置名称调用自己的表现层回调。

```ts
window.addEventListener('taitai-animation-end', event => {
  const { callback } = (event as CustomEvent).detail
  if (callback === 'map-folded') console.debug('地图已收起')
})
```

`activities` 的键对应第二阶段的 `routines`，例如 `garden → gardening`。`poses` 对应交互姿态，例如 `drag → hug`。书信和返程可在排队时指定表现。旅行意愿对应 `travel_ready`，动画完成事件只用于表现；旅行由旅行窗口确认出发。

找不到动作、帧文件缺失或 PNG 解码失败时，该动作在本次窗口会话回退到 idle。idle 也不可用时以绿芽符号占位。补齐资源后重新加载窗口。道具或装扮图片损坏仅隐藏对应图层。

## 尺寸、图层和衣柜

`size` 是对现有桌宠尺寸的倍率，支持 0.25 至 2；窗口边界、拖拽和工具栏使用同一尺寸。`anchor: [50, 50]` 表示把角色画布中心放在宠物框的中心，坐标以宠物框百分比表示。请保持主体处于宠物框内，桌面点选使用贴合主体的椭圆区域。

下例为可直接使用的帽子条目，锚点坐标按画布宽高的百分比填写，`width` 表示图层宽度占画布的百分比。预览与桌面使用相同的绘制顺序。

```json
{"id":"taitai-hat","slot":"hat","name":"橡果帽","path":"outfits/hat/hat.png","x":50,"y":24,"width":44,"unlock":"starter"}
```

同一槽位最多穿戴一件。六个现有槽位为 hat、head、scarf、bag、hand、accessory。数组顺序从底层到顶层。物品 ID 用于存档，正式替换图片时请保留原 ID。`unlock` 可以填 starter、生活事件种类（如 read、garden），或 souvenir（旅行奇遇实际带回物品）。用户在工具栏或右键菜单进入「背包 → 装饰」，点击物品预览，再确认穿戴或卸下。

```json
"anchors": {
  "greet": {
    "hand": [64, 59],
    "1": { "hand": [68, 51] }
  }
}
```

以帧序号（播放数组从 0 计）优先，其次取动作锚点，最后取物品自身锚点。绘画动作另有一个完整的 `prop` 示例，包含 path、x、y、width。

## 验证与发布

运行 `npm run typecheck`、`npm run test:compat`、`npm run build`。Windows 可继续运行 `node scripts/test-taitai-desktop.cjs`，在临时档验证衣柜。运行 `npm run dist` 生成安装包。打包资源由 electron-builder 的 extraResources 复制，桌面请求经 app 协议读取。

原仓库 README 声明 QQ 宠物原画与 SWF、旅行照片分别属于对应权利方，代码许可证见根目录 LICENSE。发布前需逐项核对并替换或取得授权的内容包括原角色兼容动画、旅行场景和照片、界面切片、图标、头像、音效及品牌标识。本阶段仅提供本地验证所用的苔苔占位图，正式美术交付时应一并保存作者、来源和授权范围。
