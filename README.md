# Video forge

在 GPU 机器上部署 ComfyUI + Wan 2.2，然后从 DSH 直接出片。

- **部署**：SSH 体检 → 装 PyTorch（按卡选 CUDA 构建）→ 装 ComfyUI → 下权重 → 起服务，全程幂等
- **出片**：文生视频 / 图生视频（图生视频锁住人物，保证多镜头同一张脸）

## 部署前置条件（摘要）

| 类别 | 要求 |
|---|---|
| GPU | NVIDIA，**≥16GB 显存**（5B 需 14GB / 14B 需 24GB）；多卡不会自动并行 |
| 内存 | ≥32GB（14B 换载需要） |
| 磁盘 | ≥60GB 可用（5B）；含 14B 建议 ≥120GB |
| 网络 | 能跑到 5MB/s 以上；需访问 pypi、download.pytorch.org、modelscope.cn、github.com |
| 系统 | Ubuntu 22.04/24.04 或 Debian 12；`python3-venv` 可用 |
| 驱动 | `nvidia-smi` 正常；RTX 50 系需驱动 ≥570 |
| Python | 3.10–3.13（插件自带独立 venv） |
| 权限 | SSH 可达，root 或免密 sudo |
| 端口 | 8188（可改）可监听 |

**不需要**：Docker、nvcc、系统 ffmpeg、图形界面、HuggingFace 可达。

完整条件、参数影响与实测数据见 [docs/DETAIL.md](docs/DETAIL.md)。

## 快速开始

1. 在 **设置 → 插件** 里打开 Video forge，填 `ssh.host` 和密码（或 `keyPath`）
2. 对模型说「检查一下视频环境」→ 走 `video_doctor`（会逐条核对上面的条件）
3. 「部署视频环境」→ `video_deploy(run)`，再用 `video_status` 轮询到 `DEPLOY_OK`
4. 「生成一段 5 秒的咖啡店晨光镜头」→ `video_generate`

## 本地目录安装（link）的注意点

以本地目录方式安装时，pnpm 只链接包本身、**不会安装它的依赖**，
`ssh2` 会解析失败（`ERR_MODULE_NOT_FOUND`）。安装前先在插件目录里执行：

```bash
cd dsh-video-forge
npm install ssh2 --no-audit --no-fund
```

然后再 `install_bundle`。装完如果仍报 import 失败，重新触发一次启用即可
（`set_bundle enabled:true`）。

## 验证状态

- 自测脚本：`vf_selftest.mjs`（工作区根目录），覆盖配置归一化、帧数对齐、
  工作流占位符类型、部署脚本片段、以及真实 SSH 探针
- `video_doctor` 已按本文件的 8 个分组逐条实检（硬件 / 内存 / GPU / 磁盘 / 工具 / 出网 / 组件 / 端口）
- 工具面（`video_doctor` 等）需要**新会话**才会出现在工具列表里
- 插件详情页与图标的渲染未做视觉确认
