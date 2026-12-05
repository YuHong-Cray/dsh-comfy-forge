# 视频锻造（Video forge）

在你自己（或内网）的 GPU 机器上，把 DSH 变成一条视频生产线：
**一条镜头描述 → 一个 mp4**。模型不跑在 DSH 里——DSH 用 SSH 部署、用 HTTP 排队，
ComfyUI 在 GPU 机器上干活。

---

## 一、它能做什么

| 工具 | 作用 | 是否改动目标机 |
|------|------|----------------|
| `video_prompt` | **提示词库检索**：按动作/场景取回经过验证的模板 | 否 |
| `video_doctor` | 体检：硬件、系统、依赖、出网、组件、端口、服务 | 否，只读 |
| `video_deploy` | `plan` 预览步骤；`run` 后台执行幂等部署 | 是 |
| `video_status` | 部署日志尾部 + GPU 占用 + 服务健康 | 否 |
| `video_generate` | 文生视频 / 图生视频，返回本地 mp4 | 否 |
| `video_reference` | 从成片抽一帧做定妆图（需本机 ffmpeg） | 否 |

同时注册 `comfy-forge` 技能，告诉模型何时用、提示词怎么写。

---

## 二、提示词库

**这是本插件与"随便写一句 cinematic"的关键差异。**

Wan2.2 的训练数据带有**光线、构图、对比度、色调**的结构化标注（官方 README 明示），
所以提示词必须把这些维度写出来。官方示例本身也是长段落，不是一句话。

库内 25 条模板，按 10 个类别组织：食物饮品、产品广告、人物、动物、自然风景、
城市街景、动作运动、微距细节、室内空间、抽象概念。

每条模板包含：

| 字段 | 说明 |
|------|------|
| `prompt` | 完整英文提示词，按官方示例顺序组织 |
| `camera` | 运镜（微距推近 / 环绕 / 后退跟拍 / 固定延时 …） |
| `light` | 光线（侧逆光 / 柔光箱 / 黄金时刻 / 霓虹实用光 …） |
| `motion` | 运动强度，标注动作类型 |
| `tags` | 中英双语检索词 |

### 提示词的七段结构

```
风格标签 → 主体与动作 → 神态/材质细节 → 背景层次 → 光线 → 运镜 → 质感收束
```

实例（`food-sizzle-pan`）：

> Food commercial macro shot. **Thick pork sausages searing in a cast-iron pan, rendered fat
> bubbling around the casings, tiny oil droplets spitting upward and catching the light,
> dense steam curling off the surface.** Golden crust forming on the underside, moisture
> beading on the skin. Shallow depth of field, background falls into warm kitchen bokeh.
> Harsh warm side light rakes across the pan, specular highlights sliding over the oil.
> Camera low and close, slow push-in on the sausages. Photorealistic, high detail,
> appetizing warm tones.

### 一条硬规则：动作必须是可拍摄的物理事件

| 写法 | 结果 |
|------|------|
| ❌ "sausages sway gently" | 生成结果接近静态照片，只多了点抖动 |
| ✅ "oil droplets spitting upward, steam curling off the surface" | 有真实的物理运动 |

轻微摆动、轻微呼吸这类描述，模型几乎不动。要写**油花溅起、刀刃下行、手指按下、
翅膀下扑**这种有明确起止的事件。

### 用法

```
video_prompt  query="煎香肠"        → 返回命中模板与完整提示词
video_generate template="food-sizzle-pan"   → 直接用库里的提示词生成
video_generate template="..."  prompt="额外补充"  → 模板 + 补充拼接
```

---

## 三、部署前置条件

`video_doctor` 会逐条检查下面每一项，缺项会以 `[fail]` 或 `[warn]` 标出。

### 3.1 硬件

| 项目 | 最低 | 推荐 | 说明 |
|---|---|---|---|
| **GPU** | 1 张 NVIDIA，**16GB 显存** | **24GB 以上**（如 4090 / 5090） | 显存是硬门槛，不够直接跑不动 |
| **系统内存** | 32GB | 64GB | 14B 双专家要在显存/内存间换载，内存小会频繁换页 |
| **磁盘** | 60GB 可用 | **120GB 可用** | 5B 权重 17.5GB；再加 14B 共约 44GB；venv 约 8.5GB；pip 缓存约 7.5GB |
| **CPU** | 4 核 | 16 核 | 只用于分词与 IO，不是瓶颈 |
| **网络** | 能稳定跑到 5MB/s | 10MB/s 以上 | 首次部署要下 17.5GB（5B）或 +28.6GB（14B）。10MB/s 下 5B 约 30 分钟 |
| **多卡** | 非必需 | — | ComfyUI 默认**单卡**生成，多卡不会自动并行 |

**显存与预设的对应关系**：

| 预设 | 权重体积 | 实测显存占用 | 单卡可行性 |
|---|---|---|---|
| `wan22-ti2v-5b` | 17.5GB | **13.9GB** | 16GB 卡可跑 |
| `wan22-t2v-14b` | 44GB（含 5B） | **23.2GB** | 24GB 卡临界，32GB 舒适 |

### 3.2 软件

| 项目 | 要求 | 备注 |
|---|---|---|
| **操作系统** | Ubuntu 22.04 / 24.04，或 Debian 12 | apt 系最省事；非 Debian 系需自行替换 `apt install python3-venv` 这一步 |
| **NVIDIA 驱动** | 能正常执行 `nvidia-smi` | RTX 50 系（Blackwell / sm_120）需要 **570 以上**驱动 |
| **Python** | 3.10 – 3.13 | 目标机自带的 `python3` 即可，插件会建独立 venv |
| **python3-venv** | 必须可用 | Ubuntu 需 `apt install python3-venv`，否则建 venv 失败 |
| **git** | 任意版本 | 用于 clone ComfyUI |
| **curl** | 任意版本 | 健康检查与出网探测 |
| **PyTorch** | 由插件安装 | **必须匹配显卡架构**：sm_120（5090）要 cu128+，老卡 cu121 即可 |

**不需要的东西**（常见误解）：

- ❌ 不需要 Docker——插件用 venv 直装，日志更好读
- ❌ 不需要 nvcc / CUDA Toolkit——PyTorch wheel 自带 CUDA runtime
- ❌ 不需要系统级 ffmpeg——生成链路不依赖它（只有 `video_reference` 抽帧需要本机 ffmpeg）
- ❌ 不需要图形界面 / 显示器
- ❌ 不需要 HuggingFace 可达——权重走 ModelScope

### 3.3 部署环境条件

| 条件 | 要求 | 不满足会怎样 |
|---|---|---|
| **SSH 可达** | 能连上 22 端口（可改） | 部署与体检全部无法进行 |
| **账号权限** | root，或可免密 sudo 的账号 | 装 venv / 建目录会失败 |
| **认证方式** | 密码或私钥二选一 | 插件支持两者 |
| **出网** | pypi、download.pytorch.org、modelscope.cn、github.com 可达 | 下载阶段失败 |
| **端口占用** | `comfyui.port`（默认 8188）可监听 | 启动失败 |
| **磁盘挂载** | 安装目录所在分区有足够空间 | 下载中途写满 |
| **显存余量** | 目标卡上**至少留出 14GB（5B）/ 24GB（14B）** | 与其他负载抢显存，会 OOM |

**关于系统 Python 的保护（PEP 668）**：Ubuntu 24.04 默认禁止 `pip install` 到系统 Python。
插件所有依赖都装在独立 venv（`comfyui.venvDir`），不碰系统环境，因此**不受影响**。

**关于与他人共用 GPU 机器**：部署前务必确认目标卡空闲。
如果机器上已有 vLLM / 训练任务占着卡，先用 `nvidia-smi` 看清占用，再决定是否停掉或换一张卡
（改 `comfyui.gpuIndex`）。

### 3.4 参数如何影响资源需求

| 参数 | 提高后 | 影响 |
|---|---|---|
| `width` × `height` | 1280×704 → 1920×1080 | 显存与时长大致随**像素数线性**增长；704p→1080p 约 2.4 倍像素 |
| `seconds` | 5 → 8 | 帧数增加 60%，显存与耗时同步上升 |
| `steps` | 20 → 30 | 耗时 +50%，显存几乎不变 |
| `stack.preset` | 5B → 14B | 显存 13.9→23.2GB，耗时 **7.6 倍** |

---

## 四、参数表

### 4.1 连接

| 字段 | 说明 |
|------|------|
| `ssh.host` / `ssh.port` / `ssh.user` | 目标机 |
| `ssh.password` / `ssh.keyPath` | 二选一；`keyPath` 指向私钥文件 |

### 4.2 运行位置

| 字段 | 默认 | 说明 |
|------|------|------|
| `comfyui.url` | 空时由 host+port 推导 | 生成时访问的地址 |
| `comfyui.port` | 8188 | 服务端口 |
| `comfyui.gpuIndex` | 0 | 用哪张卡 |
| `comfyui.installDir` | `/root/ComfyUI` | 安装目录 |
| `comfyui.venvDir` | `/root/venv-comfy` | 独立 venv（避开 PEP 668） |
| `comfyui.modelsDir` | `/root/models_wan` | 权重目录 |

### 4.3 软件栈

| 字段 | 默认 | 说明 |
|------|------|------|
| `stack.preset` | `wan22-ti2v-5b` | 另有 `wan22-t2v-14b` |
| `stack.torchIndex` | `cu128` | **必须匹配显卡架构** |
| `stack.modelRepo` | `Comfy-Org/Wan_2.2_ComfyUI_Repackaged` | ModelScope 上的 ComfyUI 单文件权重 |
| `stack.pipIndex` | 空 | 需要国内镜像时填 |

### 4.4 生成默认值

`defaults.width` 1280、`height` 704、`seconds` 5、`fps` 24、`steps` 20、`cfg` 5、
`negative`（中文负面词）、`outputDir` `output/comfy-forge`。

---

## 五、部署做了什么

1. **体检并校验**：GPU 数量与显存、内存、磁盘、git/curl/python、venv 模块、出网
2. `git clone` ComfyUI（已存在则跳过）
3. 建独立 venv，装 `torch/torchvision/torchaudio`（指定 index；已装则跳过）
4. 装 ComfyUI `requirements.txt`（用标记文件 `.vf_deps_ok` 判定）
5. 用独立 modelscope venv 下权重（已存在则跳过），软链进 `ComfyUI/models`
6. `CUDA_VISIBLE_DEVICES=<gpuIndex>` 启动，监听 `0.0.0.0:<port>`
7. 轮询 `/system_stats` 直到响应，输出 `DEPLOY_OK`

**全程幂等**：每步先查状态，断线重跑不会重复下载。部署在后台执行并写日志，
用 `video_status` 轮询进度。

---

## 六、已知限制

- **只支持 Wan 2.2 预设**。换其他模型需自备 API 格式工作流。
- **单卡生成**，多卡不自动并行。
- **14B 只支持 T2V**，没有 14B 的图生视频权重。
- **ffmpeg 不在依赖内**：`video_reference` 需要本机安装；没有就自己提供参考图。
- **抽卡率**：写实人物镜头约 4 条挑 1 条，手部 / 杯子 / 侧脸最容易崩。
- **速度**：5 秒 720p，5B 约 136 秒，14B 约 1032 秒。

---

## 七、实测配置（可作为对照基准）

```
8 × RTX 5090 32GB / 驱动 595.99.02
AMD EPYC 9754 (512 线程) / 62GB 内存 / 300GB 可用磁盘
Ubuntu 24.04.5 / Python 3.12.3
PyTorch 2.11.0+cu128（capability 12.0 = sm_120，8 卡全识别）
```

| 项目 | 实测值 |
|---|---|
| 5B 出片（5 秒 1280×704） | **136 秒**，显存 13.9GB |
| 14B 出片（5 秒 1280×704） | **1032 秒**，显存 23.2GB |
| i2v 首帧与定妆图差异 | 平均像素差 2.24（几乎一致） |
| 超分 704p→1080p | 秒级，锐度指标约翻倍 |
| 权重目录总占用 | 44GB（含 5B + 14B + 两套 VAE） |
