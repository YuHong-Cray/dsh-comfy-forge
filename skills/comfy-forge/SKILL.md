---
name: comfy-forge
description: 部署并驱动 GPU 视频生成栈（ComfyUI + Wan 2.2）——环境体检、自动安装、文生视频、图生视频锁人物。
---

# Video Forge

把「一条镜头描述」变成「一个 mp4」，跑在你自己（或内网）的 GPU 机器上。
视频模型不进 DSH 进程：DSH 只负责通过 SSH 部署、通过 HTTP 排队，GPU 机器上跑 ComfyUI。

## 先决条件（部署前必须逐条确认）

部署一次要下 17–44GB 权重、装 8GB 依赖，**条件不满足会在中途失败**。
开工前先问清下面这些，或用 `video_doctor` 直接体检。

### 硬件

| 项目 | 最低 | 推荐 | 不满足的后果 |
|------|------|------|--------------|
| GPU 显存 | 16GB（跑 5B） | 24GB 以上（跑 14B） | 直接 OOM，跑不动 |
| 系统内存 | 32GB | 64GB | 14B 换载会频繁换页，极慢 |
| 磁盘可用 | 60GB | 120GB | 下载中途写满 |
| 网络 | 5MB/s | 10MB/s 以上 | 下载 30–80 分钟甚至失败 |
| 多卡 | 不需要 | — | ComfyUI 单卡生成，多卡不会加速 |

### 软件

| 项目 | 要求 |
|------|------|
| 系统 | Ubuntu 22.04 / 24.04 或 Debian 12（apt 系最省事） |
| 驱动 | `nvidia-smi` 正常；RTX 50 系（sm_120）需驱动 ≥570 |
| Python | 3.10–3.13，且 `python3-venv` 可用 |
| git / curl | 必需 |
| PyTorch | 插件自装；**CUDA 构建必须匹配显卡**：sm_120 要 cu128+ |

**不需要**：Docker、nvcc、系统 ffmpeg、图形界面、HuggingFace 可达（权重走 ModelScope）。

### 环境

| 条件 | 要求 |
|------|------|
| SSH | 22 端口可达，root 或免密 sudo |
| 出网 | pypi、download.pytorch.org、modelscope.cn、github.com 全通 |
| 端口 | 8188（可改）可监听 |
| 显存余量 | 目标卡要留出 14GB（5B）/ 24GB（14B） |
| 共用机器 | 先 `nvidia-smi` 看清是否已有 vLLM/训练任务占卡，必要时改 `comfyui.gpuIndex` |

**不要**用系统 Python 装依赖：Ubuntu 24.04 有 PEP 668 保护，会直接失败。插件用独立 venv 规避。


## 标准流程

```
1. 配置     插件设置里填 ssh.host / user / password（或 keyPath）
2. 体检     video_doctor          → 确认 GPU、磁盘、网络、端口
3. 预览     video_deploy(plan)    → 看步骤与耗时预估
4. 部署     video_deploy(run)     → 后台执行，返回日志路径
5. 轮询     video_status          → 日志出现 DEPLOY_OK 即完成
6. 出片     video_generate        → 得到 mp4
```

部署是**幂等**的：中断后重跑会跳过已完成阶段，不会重复下载 17GB。

## 生成视频

**纯文生视频**：只给 `prompt`。

**图生视频（推荐用于多镜头）**：再给 `image`。首帧会被钉死在这张图上，
后续镜头沿用同一张定妆图，人物长相就是同一个。

```text
先抽卡 → 挑人物最好的一条 → video_reference 抽一帧做定妆图
      → 之后所有镜头都带 image 参数
```

## 提示词：先查库，再动手

**生成前必须先调用 `video_prompt`**，用具体动作或场景词检索。库里有 25 条经过组织的模板，
直接照抄比自己即兴写一句 "cinematic" 强得多。

```
video_prompt  query="煎香肠"     → 拿到 food-sizzle-pan 的完整提示词
video_generate template="food-sizzle-pan"
```

模板里已经写好了运镜、光线、运动强度，`video_generate` 传 `template` 即可直接用；
想加自己的内容就同时给 `prompt`，会拼在模板后面。

### 七段结构

```
风格标签 → 主体与动作 → 神态/材质细节 → 背景层次 → 光线 → 运镜 → 质感收束
```

Wan2.2 的训练数据带有光线、构图、对比度、色调的结构化标注，所以这些维度不写出来，
模型只能给你一个"大概像"的画面。

### 唯一一条硬规则

**动作必须是可拍摄的物理事件。**

| ❌ 不work | ✅ work |
|---|---|
| sausages sway gently | oil droplets spitting upward, steam curling off the surface |
| she smiles softly | the corners of her mouth lift, a breath moves her shoulders |
| camera slowly moves | camera pushes in from chest height to a close-up |

"轻微摆动""缓缓"这类描述，模型几乎不动，出来就是一张会抖的照片。
要写**油花溅起、刀刃下行、手指按下、翅膀下扑**这种有明确起止的事件。

### 其他要点

- 英文比中文准。中文概念先翻成英文的摄影术语再写。
- 「逆光」要明说——它是发丝轮廓光的物理成因，不是"光洒在身上"。
- 推镜要写起止位置，否则模型容易做成变焦。

## 参数与代价

| 参数 | 默认 | 说明 |
|------|------|------|
| `width`×`height` | 1280×704 | 16:9；竖屏改 704×1280 |
| `seconds` | 5 | 帧数自动对齐 `4n+1`（Wan 的时间维按 4 压缩） |
| `steps` | 20 | 20 够用；提高到 30 更细但慢 50% |
| `seed` | 随机 | 固定它便于同一构图对比多次抽卡 |

实测：**5 秒 720p ≈ 136 秒**（RTX 5090，20 步）。8 秒约 3.5–4 分钟。

## 出片率

这类写实人物镜头，**4 条里挑 1 条**是正常的。手部、杯子、侧脸五官是最容易崩的三处。
批量抽卡时固定 seed 一次只改一个变量，否则无法归因。

## 常见问题

| 现象 | 原因 | 处理 |
|------|------|------|
| `ComfyUI 无响应` | 服务没起或端口不对 | 跑 `video_status`，看日志 |
| 部署卡在 models | 网络慢或 ModelScope 不可达 | `video_status` 看下载百分比 |
| 生成报工作流校验失败 | 权重文件名与预设不匹配 | 确认 `stack.preset` 与已下载权重一致 |
| i2v 首帧抖动 | 参考图分辨率与目标差异大 | 定妆图裁到与 `width`×`height` 同比例 |
| torch CUDA 不可用 | 卡太新（Blackwell）而装了 cu12x 旧版 | 用 `stack.torchIndex` 指定 cu128+ |

## 不要做的事

- 不要在目标机上重复 `pip install` 到系统 Python（Ubuntu 24.04 有 PEP 668 保护，会失败）——插件已用独立 venv。
- 不要覆盖正在运行的远程脚本文件——用唯一文件名，否则 bash 会读到半截内容崩掉。
- 不要同时打断部署和生产推理：两者抢显存，先 `video_status` 看占用。
