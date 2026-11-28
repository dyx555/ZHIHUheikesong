# 苔苔角色素材接入

桌面角色从 `resources/taitai/character.json` 读取配置。修改源码目录的清单后重新构建；安装包内的 PNG 可按同一路径等尺寸替换。将清单的 `renderer` 改为 `qqpet` 并重新构建，可切回原版桌宠。旅行窗口继续使用原资源。

## 画布与文件

| 内容 | 命名示例 | 约定 |
| --- | --- | --- |
| 角色部位 | `rig/body.png`、`rig/leaves.png`、`rig/hand.png`、`rig/foot.png` | RGBA 透明背景，分别贴合苔藓轮廓、叶簇、手和脚 |
| 头像和试穿 | `rig/portrait.png` | 用桌面角色的中性姿势绘制，透明正方形，和衣柜共用坐标 |
| 装扮 | `outfits/hat/hat.png` | 独立透明图层，文件可以紧裁；佩戴位置按图层中心计算 |

文件名使用小写英文、数字和连字符，资源路径相对清单所在目录。造型按用户提供的苔苔设定图调整，部位和装扮以透明水彩素材分层。

## 调整动作

`src/renderer/character/taitai-motion.ts` 给出各动作的时间点和身体、叶簇、表情与手脚的变化。`taitai-art.ts` 在 Canvas 上组合部位，绘制表情和活动道具。`taitai.ts` 在生活姿态、鼠标交互和待机动作之间切换，并让装扮跟随对应部位。

清单中的 `activities` 对应生活例程，例如 `garden → gardening`，`poses` 对应姿态。编辑动作时保持动作结尾和下一个姿态能够平滑衔接。指定了 `onEnd` 的有限姿态结束时，仍会派发一次 `taitai-animation-end`，供界面上的后续表现使用。

```ts
window.addEventListener('taitai-animation-end', event => {
  const { callback } = (event as CustomEvent).detail
  if (callback === 'hold') console.debug('苔苔完成了当前姿态')
})
```

浇水、阅读、绘画、写信和旅行回程沿用现有生活事件。右键苔苔，选择「一起玩耍 → 给苔藓浇水」可以直接预览浇水动画。

## 尺寸、图层和衣柜

`size` 是对现有桌宠尺寸的倍率，支持 0.25 至 2；窗口边界、拖拽和工具栏使用同一尺寸。`anchor: [50, 50]` 表示把角色画布中心放在宠物框的中心，坐标以宠物框百分比表示。请保持主体处于宠物框内，桌面点选使用贴合主体的椭圆区域。

下例为可直接使用的帽子条目，锚点坐标按画布宽高的百分比填写，`width` 表示图层宽度占画布的百分比。预览与桌面使用相同的绘制顺序。

```json
{"id":"taitai-hat","slot":"hat","name":"橡果帽","path":"outfits/hat/hat.png","x":53,"y":24,"width":39,"unlock":"starter"}
```

同一槽位最多穿戴一件。六个现有槽位为 hat、head、scarf、bag、hand、accessory。数组顺序从底层到顶层。物品 ID 用于存档，正式替换图片时请保留原 ID。`unlock` 可以填 starter、生活事件种类（如 read、garden），或 souvenir（旅行奇遇实际带回物品）。用户在工具栏或右键菜单进入「背包 → 装饰」，点击物品预览，再确认穿戴或卸下。

帽子和花饰的中性锚点会随叶簇摆动，手持物会随右手移动。围巾在桌面和试穿预览中都沿身体两侧包合，绘制在身体与手之间，随躯干呼吸和倾斜。待机只调整躯干的高度，脚的位置保持固定。

## 验证与发布

运行 `npm run dev` 预览桌面角色。运行 `npm run typecheck`、`npm run test:compat` 和 `npm run build`，再运行 `node scripts/test-taitai-desktop.cjs`，可在临时存档验证待机、点击、拖拽、浇水和衣柜。运行 `npm run dist` 生成安装包。打包资源由 electron-builder 的 extraResources 复制，桌面请求经 app 协议读取。

原仓库 README 声明 QQ 宠物原画与 SWF、旅行照片分别属于对应权利方，代码许可证见根目录 LICENSE。发布前需逐项核对并替换或取得授权的内容包括原角色兼容动画、旅行场景和照片、界面切片、图标、头像、音效及品牌标识。苔苔部位和多数装扮图由 ImageGen 根据角色参考图生成，围巾沿身体轮廓绘制，桌面动作由项目内的程序绘制。
