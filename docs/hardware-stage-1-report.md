# 硬件联动第一阶段验收记录

2026-11-29，Windows，ZHIHUheikesong 工作区。电脑端、固件交叉编译、主机指令测试与模拟设备联调已验证。USB 枚举到 CH340（COM5），没有刷写或复位板子。ESP32 无线链路、UART 和棱镜成像留待实物验收。

## 与前期系统的连接

第一阶段提供 Electron 设置、受控 preload 和现有保存入口。第二阶段将自主活动与旅行阶段保存在 life 检查点。第三阶段的书信、日记和记忆不参与显示协议。第四阶段的角色清单提供活动名、PNG 序列和装扮标识。硬件桥读取保存后的显示字段，复用第五阶段独立开发档案开放测试播放。所有设备消息仅进入硬件桥；未修改生命引擎。服务默认关闭，开启服务后正常档案仍由桌面持有角色。

## 对照验收

| 验收项 | 此次证据 | 实物状态 |
| --- | --- | --- |
| 1. Wi-Fi 连接 | 同一 Windows 主机通过私有虚拟网卡建立真实 TCP/WebSocket；拒绝错误密钥与不安全监听地址。实际 WLAN 地址在允许的私有范围之外 | ESP32 加入私有 Wi-Fi 待测 |
| 2. 下发指令 | 主进程使用的服务实现向模拟客户端发出同步、测试播放、显示和隐藏，校验签名并等待设备回执 | 板端接收待测 |
| 3. 解析与确认 | 模拟端丢弃首个 ACK 后同 ID 重试；持续丢弃触发超时断链。固件使用的 C++ 显示处理器在主机通过真实 ArduinoJson 解析后的对象执行，重复指令未重复驱动屏幕 | ESP32 签名、解析和回 ACK 全链待测 |
| 4. 动画切换与隐藏 | 固件 C++ 测试覆盖 read → paint、显示、隐藏、未知活动、过期状态及重复 ID。Mock 驱动保留资源号、循环方式和可见性。导出 9 组资源、73 张 240×320 RGB 帧，验证尺寸与黑角像素 | 屏幕型号、官方协议、原驱动和屏内资源编号待核对 |
| 5. 掉线重连 | 已认证的模拟设备停止心跳，服务端超时清除会话，新的连接完成认证。固件包含 Wi-Fi 和 WebSocket 重连逻辑 | 路由器断开、恢复后的自动重连待测 |
| 6. 重启同步 | 清空设备状态后建立新会话，收到离线期间最新活动和隐藏快照；在线活动变化再次同步 | 实板冷启动、ESP 单独复位、物理黑屏待测 |
| 7. 桌宠回归 | 完整兼容测试 146/146，零跳过。Windows Electron 两次进程启动验证领养、穿脱与持久化、呼吸、点击、拖动、贴边和浇水。硬件设置页验过生成密钥、正常档播放限制和解绑 | 测试使用临时桌宠档案 |
| 8. 证据分层 | 真实 Electron、真实本机网络栈、模拟 ESP、主机 C++ 和交叉编译分别记录 | 本阶段尚无真实屏面或板端无线测量 |

一次与固件编译并行的 Electron 回归在围巾颜色的单像素断言处超时。当次页面已标记穿戴，无法仅据此确定超时原因。随后对同一最终构建独立重跑，两个 Electron 进程的完整回归均通过。

## 复现

- 电脑端使用 `npm.cmd run typecheck`、`npm.cmd run build`、`npm.cmd run test:compat`、`node scripts/test-taitai-desktop.cjs`。网络集成用例要求至少一块已分配私有 IPv4 的网卡；本次该用例实际运行。
- 固件使用 `pio run -d firmware/taitai`。通用 esp32dev 默认样例及临时填入虚构配网信息的配置都成功交叉编译。前者保持未配置状态，后者覆盖构建时可达的 Wi-Fi 与协议路径。二者均未上传。
- 在仓库根目录、完成一次固件构建后执行下列 PowerShell 命令，使用实际固件显示处理器、生成的资源表和同版 JSON 库运行主机测试。

```powershell
g++ -std=c++17 '-Ifirmware/taitai/include' '-Ifirmware/taitai/.pio/build/esp32dev/generated' '-Ifirmware/taitai/.pio/libdeps/esp32dev/ArduinoJson/src' firmware/taitai/test/display.cpp -o "$env:TEMP/taitai-display-test.exe"
& "$env:TEMP/taitai-display-test.exe"
```

入网条件、生成资源、配对和屏面验收步骤见[硬件接入说明](hardware-setup.md)。消息格式、认证与重试规则见[协议 v1](hardware-protocol-v1.md)。
