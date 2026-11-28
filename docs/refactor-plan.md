# QQPet 第一阶段源码分析

分析基线为 `main` 的 `82651bb`。以下路径均相对仓库根目录。第一阶段沿用 Electron、TypeScript、DOM 和 Ruffle。改动后的行为和验收记录见 [阶段报告](stage-1-report.md)。

## 启动与进程边界

1. `package.json` 指向 `out/main/index.js`。`electron.vite.config.ts` 分别构建主进程、沙箱内使用的 CommonJS preload 和 renderer。原桌面构建另有 game、swf 页面。
2. `src/main/index.ts` 获取单实例锁，注册协议，等待 Electron 就绪，加载存档，创建窗口和托盘并注册 IPC。`src/main/protocol.ts` 将 `app://bundle` 分发到构建产物或 `resources/pet`。Ruffle 通过该协议加载原版 SWF 和关联资源。
3. `src/main/window.ts` 和 `desktop.ts` 负责透明悬浮窗、屏幕工作区、缩放和跨屏坐标。主进程约每 33 ms 发送鼠标位置；渲染端根据宠物、面板命中和拖拽状态切换鼠标穿透。`src/main/tray.ts` 管理菜单事件和动画图标，`src/shared/tray.ts` 提供状态对应的帧数与提示。
4. `src/shared/ipc.ts` 定义消息与类型，`src/preload/index.ts` 通过 contextBridge 暴露 `window.qqpet`。`src/renderer/index.html` 加载 Ruffle 和 `bootstrap.ts`，后者等待宿主和存档就绪后再加载 `main.ts`。已领养进入活动恢复及宠物启动；首次领养通过 `ui/adopt.ts` 的 SWF 回调设置性别并启动。
5. 窗口与游戏界面均由 renderer 驱动。右键和托盘复用 `ui/menu.ts`；macOS 将菜单发送给原生托盘，Windows 在悬浮层内显示，Linux 另有 AppIndicator 入口。开机自启由设置经 IPC 调用 Electron 登录项 API，免打扰由渲染层处理。

## 功能与源码映射

下表中 `pet/`、`ui/`、`swf/` 均位于 `src/renderer/`。

| 能力 | 主要文件 | 原有依赖和边界 |
| --- | --- | --- |
| 拖动、点击、贴边 | `main.ts`、`pet/input.ts`、`ui/face.ts`、`ui/control.ts`、`src/shared/layout.ts` | DOM 与宿主输入共用手势处理。拖动写入坐标，点击弹出动作栏，部位点击会播放动作；原抛掷速度也供丢丢乐使用。 |
| 姿态与播放 | `pet/machine.ts`、`pet/router.ts`、`pet/level.ts`、`swf/pet-swf.ts`、`swf/player.ts` | Machine 每秒检查 12 次，play 抢占、add 排队；依据末帧、停帧和等待时间切换。路由按性别、阶段、成人心情选片，双播放器在下一段完成绘制后切换。原健康值 1 会强制覆盖姿态。 |
| 空闲与活动时钟 | `pet/pet.ts`、`pet/activity.ts`、`pet/store.ts` | 站立后 20–60 秒随机休息、走动、玩耍或说话。独立分钟时钟计算实际经过时间、成长和限时物品；单活动槽保存活动类型、目标和已进行分钟。 |
| 旅行、奇遇、成就 | `pet/jobs.ts`、`pet/data/travel.json`、`pet/data/pool.json`、`ui/travel.ts` | 与打工、课程共用启动检查及活动槽；随机目的地，60 分钟到期，超过 55 分钟有机会提前返程。访问计数写入 travel_china，奇遇物品使用同一背包。原返程还计每日任务，地图成就重置消耗元宝。 |
| 明信片和相册 | `pet/album.ts`、`pet/data/album.json`、`ui/album.ts`、`pet/mail.ts` | 从目的地或通用照片中选未收集项，写入 album，邮件通过照片 ID 引用。同一目的地的可用照片耗尽后仍可完成旅行。 |
| 内部邮件 | `pet/mail.ts`、`ui/email.ts`、`pet/calendar.ts` | 欢迎、生日、节日及旅行邮件存于 saveJsonData.email。领取通过 items/goods 入包；删除保留标记以避免重复发放。原节日等礼包含元宝物品。 |
| 背包与物品 | `pet/goods.ts`、`pet/data/goods.ts`、`pet/items.ts`、`ui/control.ts`、`ui/shop.ts` | selfGoodDatas 按类别保存数量，格式为 `_id*数量`；illustrated 记录已见物品，selfGoodUseOption 保存限时效果。商城左右栏原本分别处理背包和购物。 |
| 保存与离线 | `pet/store.ts`、`src/main/save.ts`、`src/shared/save.ts`、`src/shared/save-logic.ts` | 渲染层合并 200 ms 内补丁，主进程用临时文件重命名写入 userData/save.json。旧 Arctic Penguin 配置取 petInfoData，导入会备份当前文件。活动恢复使用原 nowTimeLine 与 saveJsonData.activity；关机时间只补活动，普通成长和限时道具按在线时钟推进。 |
| AI、天气与日期 | `pet/ai.ts`、`ui/chat.ts`、`ui/setup.ts`、`pet/weather.ts`、`pet/calendar.ts`、`src/shared/{ai,weather,calendar}.ts` | 主进程代理网络请求，渲染端生成角色提示、闲聊、旅行对白及天气提醒；聊天原能触发工作和照料。天气严酷度原可放大患病概率。 |
| 照料、经济与会员 | `pet/pet.ts`、`pet/store.ts`、`pet/items.ts`、`pet/vip.ts`、`pet/data/ills.ts`、`ui/{state,petinfo,setup,shop}.ts` | 饥饿、清洁、心情下降导致疲劳；疲劳及天气影响患病和死亡。健康影响活动和动画，元宝不足会触发催促。粉钻和贴心宝贝影响幸运、成长、购物和自动照料。README 所称甜蜜情侣在这条执行链上对应 sweetHeart 相关字段与服务入口。 |
| 打工、考试、任务与签到 | `pet/jobs.ts`、`ui/exam.ts`、`pet/{tasks,signin}.ts`、`ui/{task,signin}.ts` | 工资、学历、在线礼包和跨日刷新曾挂入活动完成、物品使用、点击及分钟时钟。 |
| 独立游戏 | `ui/{farm,fishing,mstx,games,diudiule,community,island}.ts`、`pet/{harvest,fishing}.ts`、`game.ts`、`src/main/window.ts` | 入口包括动作栏、社区、独立游戏窗口和拖拽释放；另有农场收获提醒。原 SWF、小游戏工具和跨平台入口分别存于 resources、tools 和各平台目录。 |
| 剪贴板 | `src/main/index.ts`、`src/preload/index.ts`、`src/renderer/main.ts`、`pet/ai.ts` | 原主进程每 500 ms 读取剪贴板，开启后发给宠物和 AI。用户主动复制文本另走 copyText。 |

## 实施顺序与存档边界

先收敛菜单、动作栏、状态面板、设置和聊天动作，再从分钟时钟、返程、物品使用和点击回调解除经济与照料依赖。读档时恢复原企鹅，以原活动名称和时间恢复旅行；归档字段保留在原位置。游戏平台和数据目录仍有共用代码，因此仅裁去桌面构建入口和运行时调用。本阶段验证以 Windows Electron 为目标；Android、iOS 和 Harmony 的宿主目录独立于桌面工程，共享 renderer 的改动仍会进入未来的移动构建。
