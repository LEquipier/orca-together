# Orca Together

在 Orca 右侧栏里和朋友聊开发进展。创建一个房间，私下分享邀请码，大家就能发截图、引用消息、贴代码和回应表情。无需注册额外账号。

**[English guide](docs/EN.md) · [连接与排障](docs/CONNECTIONS.md)**

<p>
  <img src="docs/zh-CN.png" width="30%" alt="Orca Together 创建房间">
  <img src="docs/room.png" width="30%" alt="群聊、截图和引用回复">
  <img src="docs/light.png" width="30%" alt="English UI in a light theme">
</p>

## 快速开始

需要 Orca 桌面版 1.4.290 或更高版本。每位成员都安装一次。在仓库页面点击 **Code → Download ZIP**，解压后在包含 `orca-plugin.json` 的目录中运行以下命令。

```sh
orca plugin install .
```

核对来源、版本和权限，确认信任后执行 Orca 打印的带 `--approve` 的命令。也可以将本仓库的 GitHub 地址直接传给 `orca plugin install`。无须安装 npm 依赖。

1. 打开右侧栏的 **Orca Together**。输入昵称，房间名称可选。异地使用默认 EMQX 即可。
2. 点击 **创建房间**，在房间设置里复制邀请码，私下发给朋友。其他人选择 **加入房间**，粘贴邀请码。加入自定义地址前请核对目标。
3. 点击顶部房间名查看在线成员，点击底部状态切换开发中、调试中、等 Agent 或休息中。只分享手动选择的状态。
4. **Enter** 发送，**Shift+Enter** 换行。可粘贴、选图或点工具栏的框选图标。预览后点击发送。用 `</>` 切换代码格式，点击消息旁的引用或表情按钮互动。

界面跟随 Orca 主题和语言，提供简体中文、繁體中文、English、日本語、한국어。其他语言回退至英语。截图为示例房间和模拟主题，实际配色由 Orca 决定。

## 使用边界

- **邀请码就是共享密钥，可重复使用**。任何持有者都能加入、解密并冒用昵称。请勿放到公开仓库或问题截图中。若泄露，请新建房间。无独立账号认证或前向保密，尚未经过独立安全审计。
- 默认通过公共测试 MQTT 中继转发密文。服务方能看到连接信息、主题、流量和时间。请勿发送敏感数据。也可选择 HiveMQ、局域网直连或自托管 MQTT over WSS。
- 每个 Orca 配置同时使用一个房间。记录只在本机保留，最多 120 条或约 465 KB，图片会压缩。新成员不会下载旧记录。离开会清除本机记录和密钥。
- 发送时最好保持侧栏打开。无人在线时消息留在本机，收到首份回执后停止重发。勾号旁的数值表示确认收到的客户端数。未上线成员可能错过消息。
- 社区插件，独立开发。欢迎提交可复现的问题，请附 Orca 版本、系统和连接方式，并删除邀请码与私人内容。

## 开发验证

```sh
orca plugin validate .
orca plugin test .
orca plugin check .
```

源代码使用 Node.js 内置模块和 Orca 面板 API。测试不连接公网。Windows 框选组件支持 `powershell -NoProfile -File src/select.ps1 -SelfTest`，只处理合成图片。
