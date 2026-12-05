# dsh-comfy-forge

在**你自己的 GPU 机器**上部署 ComfyUI + Wan 2.2，然后从 DeepSeek Harness 直接出片。

DSH 本身不加载模型：它通过 **SSH 部署**、通过 **HTTP 排队**，ComfyUI 在目标机上干活。

- **部署**：体检 → 装 PyTorch（按卡选 CUDA 构建）→ 装 ComfyUI → 下权重 → 起服务，全程幂等
- **出片**：文生视频 / 图生视频（图生视频锁住人物，保证多镜头同一张脸）

> 与 npm 上另一个 DSH 视频插件 `dsh-video-forge` 的区别：那个走**在线模型 API**（seedance / sora），
> 本项目走**自建 ComfyUI + 本地权重**，适合有卡、要私有化、要控成本的场景。

## 安装

DSH 的插件管理接受 npm 包名、`github:` 规格或本地目录。任选其一：

```bash
# 从 npm（首次发布后可用）
dsh-comfy-forge

# 从 GitHub 源码
github:YuHong-Cray/dsh-video-forge

# 本地克隆目录
link:C:\path\to\dsh-video-forge
```

然后：**设置 → 插件** 里打开 *Comfy video forge*，填写 `ssh.host` 和密码（或 `keyPath`）。

## 快速开始

1. 对模型说「检查一下视频环境」→ 走 `video_doctor`
2. 「部署视频环境」→ `video_deploy(run)`，再用 `video_status` 轮询到 `DEPLOY_OK`
3. 「生成一段 5 秒的咖啡店晨光镜头」→ `video_generate`

## 工具

| 工具 | 作用 |
|---|---|
| `video_prompt` | **提示词库检索**：25 条模板，按动作/场景取回成熟提示词 |
| `video_doctor` | 只读体检：8 组 24 项条件，输出 `[ok]/[warn]/[fail]` |
| `video_deploy` | `plan` 预览步骤；`run` 后台执行幂等部署 |
| `video_status` | 部署日志尾部 + GPU 占用 + 服务健康 |
| `video_generate` | 文生视频 / 图生视频，返回本地 mp4 |
| `video_reference` | 从成片抽一帧做定妆图 |

## 提示词库

生成效果主要由提示词决定。库内 25 条模板按 10 类组织，每条都标注运镜、光线、运动强度，
并按 Wan 官方示例的七段结构写完整：

```
风格标签 → 主体与动作 → 神态/材质细节 → 背景层次 → 光线 → 运镜 → 质感收束
```

一条硬规则：**动作必须是可拍摄的物理事件**。"肠子微微摆动"只会生成会抖的照片；
"油花溅起、蒸汽升腾"才有真实运动。

```
video_prompt query="煎香肠"               → 命中模板与完整提示词
video_generate template="food-sizzle-pan"  → 直接用库里的提示词生成
```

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

## 预设

| 预设 | 权重 | 显存 | 帧率 | 模式 | 5 秒出片 |
|---|---|---|---|---|---|
| `wan22-ti2v-5b` | 17.5GB | 13.9GB | 24fps | T2V + I2V | **136 秒** |
| `wan22-t2v-14b` | 44GB | 23.2GB | 16fps | 仅 T2V | **1032 秒** |

14B 是双噪声专家结构，靠两个 `KSamplerAdvanced` 在步数中点交接。

## 已知限制

- 只支持 Wan 2.2 预设，换模型需自备 API 格式工作流
- 单卡生成，多卡不自动并行
- 14B 没有图生视频权重
- `video_reference` 需要本机有 ffmpeg
- 写实人物镜头约 4 条挑 1 条，手部 / 杯子 / 侧脸最容易崩

## 本地开发

以 `link:` 方式安装时，pnpm 只链接包本身、不装依赖，`ssh2` 会报 `ERR_MODULE_NOT_FOUND`：

```bash
cd dsh-video-forge
npm install ssh2 --no-audit --no-fund
```

从 npm 或 `github:` 规格安装则不需要这一步。

## 许可

MIT
