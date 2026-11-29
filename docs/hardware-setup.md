# 硬件接入与联调

## 电脑与测试板

1. 电脑和 ESP32 加入同一私有 IPv4 子网，允许两个终端直接互访。电脑设置页只列出 10/8、172.16/12、192.168/16 范围内的本机网卡。选择板子可达的 Wi-Fi 或以太网地址。系统防火墙如需放行，应限定专用网络、本地子网和所选端口。避免路由器端口转发、公网代理或隧道。
2. 在仓库执行 `npm.cmd ci`。常规桌宠用 `npm.cmd run dev`。显示测试在 PowerShell 设置 `$env:TAITAI_DEBUG = '1'` 后运行同一命令，沿用独立开发档案。结束后执行 `Remove-Item Env:TAITAI_DEBUG`。配对保存在相应档案，普通档案与开发档案均通过空间管理器执行回家和召唤。
3. 打开「系统设置 → 硬件管理」，填写设备 ID（1–32 位字母、数字、下划线或连字符），点击「生成配对密钥」。在当页复制一次性密钥。选择网卡和端口并启动服务。下次启动软件会尝试恢复已开启的监听服务。更换密钥时先解绑，再生成新密钥并重新配置板子。配对信息独立于宠物存档，由系统密钥存储保护。
4. 独立固件在 `firmware/taitai`。现有产品固件可移植协议处理和映射到原工程，保留其 UART 驱动。仓库提供的默认编译目标是通用 ESP32 Dev Module。实际刷写前核对测试板芯片、Flash 配置和既有程序备份。COM 号标识 USB 串口，无法据此确定屏幕型号。[PlatformIO 板型说明](https://docs.platformio.org/en/latest/boards/espressif32/esp32dev.html)
5. 将 `include/config.example.h` 复制为同目录的 `taitai_config.h`，在本地填写 SSID、Wi-Fi 密码、电脑私有 IPv4、端口、相同设备 ID 和配对密钥。此文件和编译产物已加入 Git 忽略。含真实配置的二进制也含凭据。缺省样例只启动黑屏 Mock，等待配置。
6. 安装 PlatformIO Core。在仓库根目录运行 `pio run -d firmware/taitai` 完成交叉编译。核实实际板型、端口并允许替换旧程序后，使用对应环境的 `pio run -d firmware/taitai -t upload --upload-port <实际端口>`。通过 115200 波特率的 USB 日志观察 Mock。客户端使用 arduinoWebSockets。[库文档](https://github.com/Links2004/arduinoWebSockets)
7. 硬件页应先出现「设备已认证」「sync_state · 已确认」，随后心跳显示驱动与可见性。使用桌宠或托盘菜单的「回家」「召唤苔苔」执行授权显示和撤销。断开 Wi-Fi、恢复、重新上电，各次都应重新认证、同步为隐藏状态。解绑后旧密钥应无法再接入。

## 屏幕、棱镜与资源

活动映射在 `firmware/taitai/animations.json`，键是活动 ID，asset 指向现有苔苔资源，resource 为计划使用的屏内资源号，loop 控制循环。多个活动可复用资源。映射修改后重建桌面和固件，按同一编号导入屏幕工程。

复用 `resources/taitai/character.json` 引用的序列帧。导出器使用 Python 和 Pillow。下面的尺寸、旋转和帧率仅用于演示，实际值按屏幕能力与棱镜方向确定。输出目录必须为空。

```powershell
python scripts/export-hardware-frames.py ./panel-frames --width 240 --height 320 --fps 6 --rotate 90 --mirror
```

每个资源号对应一个黑底 RGB PNG 序列，manifest 记录实际帧率、帧数和活动映射。省略 fps 保留素材帧率。镜像发生在旋转之后，缩放保留比例并补黑边。使用厂商工程工具导入序列、设置帧率和资源号，将结果预存到屏。运行时 Wi-Fi 只传控制消息。

当前 `include/screen.h` 的 Mock 在 USB 日志输出资源号、循环标志或 black。第二阶段真实驱动的接口和回执语义见[空间状态机与硬件交接](hardware-space-state-machine.md)。取得屏幕型号、官方协议、引脚与电平、波特率、资源工程后，将调用适配到原驱动，并根据厂商回执决定成功或失败。显示模组可能先于 ESP32 启动，其上电默认页也须在屏幕工程设为纯黑；随后验证冷启动、ESP32 单独复位、切换、循环和拔网后的真实屏面。
