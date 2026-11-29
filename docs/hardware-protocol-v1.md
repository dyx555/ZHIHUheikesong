# 苔苔局域网显示协议 v1

本页记录第一阶段协议。当前固件的会话能力、授权和黑屏恢复规则见[第二阶段空间状态机](hardware-space-state-machine.md)。


电脑为服务端。每次连接使用新的会话，只接纳一个已配对身份。设备只能报告状态、确认结果，电脑拥有生活状态的写入权。

## 帧与认证

地址为 `ws://<选定网卡>:<端口>/taitai`。每个 WebSocket 文本消息是一份 UTF-8 JSON，上限 4096 字节。电脑端禁用压缩，设备使用单个未分片文本帧。双方都拒绝二进制控制数据。

| 字段 | 约定 |
| --- | --- |
| v | 数字 1 |
| type | 下表中的消息名 |
| id | uint32，从 1 起，每个方向独立递增。同一条指令的重试原样重发 |
| session | PC 为每条连接新生成的 16 个随机字节，32 位小写十六进制 |
| stateVersion | uint32。握手为 0，完整状态从正整数开始，在同一会话内比较 |
| body | JSON 对象的序列化字符串。固定签名输入，允许不同 JSON 库使用不同键序 |
| mac | 小写十六进制 HMAC-SHA256，初始 PC hello 免签 |

配对时在电脑设置中生成随机密钥，通过本地配置交给板子。HMAC 的 key 是显示的 **64 个 ASCII 字符**。签名输入依次为方向（`pc` 或 `esp`）、设备 nonce、v、type、id、session、stateVersion、body，各段用一个 LF 连接，末尾无 LF。整数使用十进制，body 使用解析外层 JSON 后的原字符串。设备每次握手生成新 nonce（16 个随机字节，32 位小写十六进制）。

1. PC 发 `hello`，id=1，stateVersion=0，body 为 `{}`。
2. ESP 回带签名的 `hello`，body 包含 `device` 和 `nonce`。PC 校验签名、配对 ID 和会话。握手空闲约 4–5 秒即关闭。
3. PC 发签名的 `sync_state`。设备验证 PC 签名，应用完整状态并回 ACK。此时画面隐藏。
4. 后续每条消息都绑定两个随机值与方向。重新连接后必须重新握手与同步。应用日志只保留最近 60 条摘要。局域网内的报文内容可见，配对密钥不会随报文传输。

## 指令和上报

下列示例为解码后的 body。显示状态仅含硬件所需的角色、活动、旅行阶段、装扮、可见性和空间信息。生活引擎、邮件与模型密钥均留在电脑。

| type | 方向 | body 与行为 |
| --- | --- | --- |
| hello | 双向 | 如上 |
| sync_state | PC → ESP | `{"character":"taitai","activity":"read","outfits":["taitai-hat"],"phase":"none","visible":false,"space":"desktop","lease":null}`。完整替换设备待显示活动，同时隐藏。装扮和旅行阶段为快照元数据，当前屏幕使用预置活动资源 |
| play_animation | PC → ESP | `{"activity":"paint"}`。按本地映射取资源号和循环方式，切换并显示 |
| show / hide | PC → ESP | `{}`。show 显示最近选定的活动，hide 黑屏。show 和播放要求独立开发档案 |
| heartbeat | ESP → PC | 每 4 秒发送 `{"driver":"mock","visible":false}`。真实屏幕驱动接入后使用 uart |
| heartbeat | PC → ESP | `{"replyTo":8}`。回执也须验证签名 |
| ack | ESP → PC | `{"replyTo":3,"ok":true}`。回显指令的 stateVersion；false 表示拒绝或执行失败。Mock 的成功仅表示驱动调用成功 |
| error | ESP → PC | `{"code":"invalid_command"}`。设备报告异常后断开，重连重新同步 |

每次仅有一条待确认控制指令。PC 在 1.5 秒后以相同 ID 重发一次，3.5 秒仍未确认即断开。ESP 缓存本会话最近的指令结果，重复 ID 回 ACK，较旧 ID 或状态版本无法重新播放。后续手动控制必须引用已同步版本。等待 ACK 期间的状态更新合并成最新快照。PC 空闲超过 16 秒清除设备，ESP 超过 15 秒未收到有效服务端响应则隐藏并重连。

`space` 与 `lease` 是后续空间切换的预留字段。v1 只接受桌面持有空间和空租约，正常同步永远隐藏硬件。解绑在 PC 立即撤销身份并断开；突发断网下，屏幕的实际熄灭时间取决于设备检测及具体驱动。
