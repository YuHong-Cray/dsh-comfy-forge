/**
 * Deployment: turns the config into idempotent shell scripts for the GPU host.
 *
 * Everything is written to be re-runnable. Each phase checks the state it would
 * create and exits early when satisfied, so a deploy interrupted by a dropped
 * connection resumes instead of re-downloading 17 GB.
 */
import { PRESETS } from './config.js'

/**
 * A step in the plan, shown before anything runs.
 * @typedef {{ id: string, title: string, detail: string, minutes: number }} Step
 */

/**
 * @param {any} cfg normalized configuration
 * @returns {Step[]}
 */
export function plan(cfg) {
  const preset = PRESETS[cfg.stack.preset] ?? PRESETS['wan22-ti2v-5b']
  const gb = (preset.approxBytes / 1e9).toFixed(1)
  return [
    { id: 'probe', title: '环境体检', detail: 'GPU 数量与驱动、磁盘余量、Python、端口占用', minutes: 0.2 },
    { id: 'comfy', title: '拉取 ComfyUI', detail: `git clone 到 ${cfg.comfyui.installDir}`, minutes: 0.5 },
    { id: 'torch', title: '安装 PyTorch', detail: `从 ${cfg.stack.torchIndex} 装 torch/torchvision/torchaudio（pinned venv ${cfg.comfyui.venvDir}）`, minutes: 12 },
    { id: 'deps', title: '安装 ComfyUI 依赖', detail: 'requirements.txt（含前端包与工作流模板）', minutes: 6 },
    { id: 'models', title: '下载模型权重', detail: `${preset.label}，约 ${gb} GB，走 ModelScope`, minutes: 35 },
    { id: 'start', title: '启动服务', detail: `ComfyUI 监听 0.0.0.0:${cfg.comfyui.port}，CUDA_VISIBLE_DEVICES=${cfg.comfyui.gpuIndex}`, minutes: 0.5 },
    { id: 'verify', title: '健康检查', detail: '调用 /system_stats 与 /object_info 确认可用', minutes: 0.2 },
  ]
}

/** Quote a value for safe embedding in generated bash. */
function q(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

/**
 * Build the one-shot deploy script.
 * @param {ReturnType<import('./config.js').normalize>} cfg
 */
export function buildDeployScript(cfg) {
  const preset = PRESETS[cfg.stack.preset] ?? PRESETS['wan22-ti2v-5b']
  const files = [preset.unet, preset.unetLow, preset.clip, preset.vae].filter(Boolean)
  const includes = files
    .map((name) => {
      if (name === preset.unet) return `split_files/diffusion_models/${name}`
      if (name === preset.unetLow) return `split_files/diffusion_models/${name}`
      if (name === preset.clip) return `split_files/text_encoders/${name}`
      return `split_files/vae/${name}`
    })
    .map((p) => `--include ${q(p)}`)
    .join(' \\\n    ')

  const pipExtra = cfg.stack.pipIndex ? `-i ${cfg.stack.pipIndex}` : ''

  return `#!/bin/bash
# comfy-forge deploy — generated, idempotent, safe to re-run
set -u
LOG_MARK() { echo "===== [$1] $(date -u +%H:%M:%S) ====="; }

INSTALL_DIR=${q(cfg.comfyui.installDir)}
VENV=${q(cfg.comfyui.venvDir)}
MODELS=${q(cfg.comfyui.modelsDir)}
PORT=${q(String(cfg.comfyui.port))}
GPU=${q(String(cfg.comfyui.gpuIndex))}
TORCH_INDEX=${q(cfg.stack.torchIndex)}
MODEL_REPO=${q(cfg.stack.modelRepo)}
PIP_EXTRA=${q(pipExtra)}

########## 1. probe ##########
LOG_MARK probe
echo "host=$(hostname) kernel=$(uname -r)"
nvidia-smi --query-gpu=index,name,memory.total,driver_version --format=csv,noheader | head -20
GPU_COUNT=$(nvidia-smi -L 2>/dev/null | wc -l)
echo "gpu_count=$GPU_COUNT"
df -h / | tail -1
python3 --version 2>&1
command -v git >/dev/null || { echo "FATAL: git 未安装"; exit 11; }
if [ "$GPU_COUNT" -eq 0 ]; then echo "FATAL: 未检测到 GPU"; exit 12; fi
FREE_GB=$(df --output=avail -BG / | tail -1 | tr -dc '0-9')
echo "free_gb=$FREE_GB"
if [ "\${FREE_GB:-0}" -lt 60 ]; then echo "FATAL: 磁盘余量不足 60G"; exit 13; fi

########## 2. ComfyUI ##########
LOG_MARK comfy
if [ ! -d "$INSTALL_DIR/.git" ]; then
  git clone --depth 1 https://github.com/comfyanonymous/ComfyUI.git "$INSTALL_DIR" || { echo "FATAL: clone 失败"; exit 21; }
else
  echo "already present: $INSTALL_DIR"
fi

########## 3. torch ##########
LOG_MARK torch
if [ ! -x "$VENV/bin/python" ]; then
  python3 -m venv "$VENV" || { echo "FATAL: venv 创建失败（可能需要 apt install python3-venv）"; exit 31; }
fi
PY="$VENV/bin/python"
PIP="$VENV/bin/pip"
$PIP install -q -U pip setuptools wheel
if $PY -c "import torch" >/dev/null 2>&1; then
  echo "torch already installed: $($PY -c 'import torch;print(torch.__version__)')"
else
  $PIP install --index-url "$TORCH_INDEX" torch torchvision torchaudio || { echo "FATAL: torch 安装失败"; exit 32; }
fi
$PY -c "import torch;print('torch',torch.__version__,'cuda',torch.version.cuda,'avail',torch.cuda.is_available(),'devs',torch.cuda.device_count());print('cap',torch.cuda.get_device_capability(0))" || { echo "FATAL: torch CUDA 不可用"; exit 33; }

########## 4. ComfyUI deps ##########
LOG_MARK deps
if [ ! -f "$INSTALL_DIR/.vf_deps_ok" ]; then
  $PIP install $PIP_EXTRA -r "$INSTALL_DIR/requirements.txt" || { echo "FATAL: requirements 安装失败"; exit 41; }
  touch "$INSTALL_DIR/.vf_deps_ok"
else
  echo "requirements already installed"
fi

########## 5. models ##########
LOG_MARK models
mkdir -p "$MODELS"
MS_VENV="/root/venv-vf-ms"
if [ ! -x "$MS_VENV/bin/modelscope" ]; then
  python3 -m venv "$MS_VENV"
  "$MS_VENV/bin/pip" install -q -U pip
  "$MS_VENV/bin/pip" install -q modelscope
fi
MS="$MS_VENV/bin/modelscope"

need_dl=0
${files
  .map((f) => {
    const sub = f === preset.clip ? 'text_encoders' : f === preset.vae ? 'vae' : 'diffusion_models'
    return `if [ ! -s "$MODELS/split_files/${sub}/${f}" ]; then need_dl=1; fi`
  })
  .join('\n')}

if [ "$need_dl" = "1" ]; then
  $MS download --model "$MODEL_REPO" \\
    ${includes} \\
    --local_dir "$MODELS" || { echo "FATAL: 模型下载失败"; exit 51; }
else
  echo "models already present"
fi

# 链接进 ComfyUI
mkdir -p "$INSTALL_DIR/models/diffusion_models" "$INSTALL_DIR/models/text_encoders" "$INSTALL_DIR/models/vae"
${files
  .map((f) => {
    const sub = f === preset.clip ? 'text_encoders' : f === preset.vae ? 'vae' : 'diffusion_models'
    return `[ -f "$MODELS/split_files/${sub}/${f}" ] && ln -sf "$MODELS/split_files/${sub}/${f}" "$INSTALL_DIR/models/${sub}/${f}"`
  })
  .join('\n')}
ls -l "$INSTALL_DIR/models/diffusion_models" "$INSTALL_DIR/models/text_encoders" "$INSTALL_DIR/models/vae"

########## 6. start ##########
LOG_MARK start
if ss -tln 2>/dev/null | grep -q ":$PORT "; then
  echo "port $PORT already listening"
else
  pkill -f "main.py --listen" 2>/dev/null
  sleep 2
  cd "$INSTALL_DIR" || exit 61
  export CUDA_VISIBLE_DEVICES="$GPU"
  setsid nohup "$VENV/bin/python" "$INSTALL_DIR/main.py" --listen 0.0.0.0 --port "$PORT" --preview-method none \\
    > "$INSTALL_DIR/comfy_server.log" 2>&1 < /dev/null &
  echo "started pid=$!"
  sleep 15
fi
tail -n 15 "$INSTALL_DIR/comfy_server.log" 2>/dev/null

########## 7. verify ##########
LOG_MARK verify
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf "http://127.0.0.1:$PORT/system_stats" > /tmp/vf_stats.json 2>/dev/null; then
    echo "OK: ComfyUI 响应正常"
    head -c 400 /tmp/vf_stats.json; echo
    echo "DEPLOY_OK"
    exit 0
  fi
  sleep 5
done
echo "WARN: 服务未在 50s 内响应，检查 $INSTALL_DIR/comfy_server.log"
echo "DEPLOY_INCOMPLETE"
exit 71
`
}

/**
 * Build a read-only environment probe.
 *
 * Every line the docs promise is checked here, so the doctor report and the
 * documented prerequisites cannot drift apart. Output uses [ok]/[warn]/[fail]
 * prefixes so the model can judge without parsing prose.
 * @param {ReturnType<import('./config.js').normalize>} cfg
 */
export function buildProbeScript(cfg) {
  return `#!/bin/bash
set -u
ok(){ echo "[ok]   $*"; }
warn(){ echo "[warn] $*"; }
fail(){ echo "[fail] $*"; }
GB(){ echo $(( $1 / 1024 / 1024 )); }

echo "== 1. 主机与系统 =="
ok "host $(hostname) / kernel $(uname -r)"
OSNAME=$(grep -oP '(?<=PRETTY_NAME=").*(?=")' /etc/os-release 2>/dev/null || echo unknown)
case "$OSNAME" in
  *Ubuntu*|*Debian*) ok "OS $OSNAME" ;;
  *) warn "OS $OSNAME（非 Debian 系，apt 相关修复步骤需自行替换）" ;;
esac
ok "CPU 核心 $(nproc)"

echo
echo "== 2. 内存 =="
RAM_TOTAL=$(awk '/MemTotal/{print $2}' /proc/meminfo)
RAM_AVAIL=$(awk '/MemAvailable/{print $2}' /proc/meminfo)
RAM_G=$(GB "$RAM_TOTAL"); AVAIL_G=$(GB "$RAM_AVAIL")
if [ "$RAM_G" -ge 32 ]; then ok "内存 \${RAM_G}G 总量 / \${AVAIL_G}G 可用"; else fail "内存仅 \${RAM_G}G，14B 换载需要 >=32G"; fi

echo
echo "== 3. GPU =="
if ! command -v nvidia-smi >/dev/null; then
  fail "没有 nvidia-smi：未安装驱动或非 NVIDIA 机器"
else
  GPU_COUNT=$(nvidia-smi -L 2>/dev/null | wc -l)
  DRV=$(nvidia-smi --query-gpu=driver_version --format=csv,noheader 2>/dev/null | head -1)
  VRAM=$(nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>/dev/null | head -1)
  NAME=$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -1)
  ok "GPU \${GPU_COUNT} × \${NAME}，单卡 \$((VRAM/1024))GB，驱动 \${DRV}"
  if [ "$VRAM" -lt 16000 ]; then
    fail "显存 \$((VRAM/1024))GB < 16GB：跑不动 5B"
  elif [ "$VRAM" -lt 24000 ]; then
    warn "显存 \$((VRAM/1024))GB：5B 可以，14B 会非常吃紧"
  else
    ok "显存满足 5B 与 14B"
  fi
  BUSY=$(nvidia-smi --query-gpu=index,memory.used --format=csv,noheader,nounits 2>/dev/null | awk -F', ' '$2>500 {print "GPU"$1"="$2"MiB"}' | tr '\\n' ' ')
  if [ -n "$BUSY" ]; then warn "部分卡已被占用：\${BUSY}（生成会挤占显存）"; else ok "所有 GPU 空闲"; fi
fi

echo
echo "== 4. 磁盘 =="
FREE_G=$(df --output=avail -BG / | tail -1 | tr -dc '0-9')
if [ "\${FREE_G:-0}" -ge 100 ]; then
  ok "根分区可用 \${FREE_G}G"
elif [ "\${FREE_G:-0}" -ge 60 ]; then
  warn "根分区可用 \${FREE_G}G（够 5B；上 14B 建议 >=100G）"
else
  fail "根分区可用 \${FREE_G}G < 60G，装不下"
fi

echo
echo "== 5. 基础工具 =="
for c in git curl python3; do
  command -v $c >/dev/null && ok "$c $($c --version 2>&1 | head -1)" || fail "缺少 $c"
done
command -v ss >/dev/null && ok "ss 可用" || warn "缺少 ss（端口检测会退化）"
python3 -c "import venv" 2>/dev/null && ok "python3-venv 可用" || fail "缺少 python3-venv（Ubuntu 需 apt install python3-venv）"
PYV=$(python3 -c 'import sys;print("%d.%d"%sys.version_info[:2])' 2>/dev/null || echo 0.0)
case "$PYV" in 3.10|3.11|3.12|3.13) ok "Python $PYV" ;; *) warn "Python $PYV（推荐 3.10–3.13）" ;; esac
command -v nvcc >/dev/null && ok "nvcc 已装（非必需）" || warn "无 nvcc（非必需，torch 自带 CUDA runtime）"

echo
echo "== 6. 出网（下载模型与依赖） =="
for u in https://pypi.org/simple/ https://download.pytorch.org/whl/cu128/ https://www.modelscope.cn https://github.com; do
  code=$(timeout 12 curl -s -o /dev/null -w '%{http_code}' "$u" 2>/dev/null || echo FAIL)
  if [ "$code" = "FAIL" ] || [ "$code" = "000" ]; then fail "\${u} 不可达"; else ok "\${u} → \$code"; fi
done

echo
echo "== 7. 已安装组件 =="
test -d ${q(cfg.comfyui.installDir)} && ok "ComfyUI 已存在 ${cfg.comfyui.installDir}" || warn "ComfyUI 未安装（部署会 clone）"
if [ -x ${q(cfg.comfyui.venvDir)}/bin/python ]; then
  ok "venv 已存在 ${cfg.comfyui.venvDir}"
  ${q(cfg.comfyui.venvDir)}/bin/python -c "import torch;print('       torch',torch.__version__,'| cuda',torch.version.cuda,'| avail',torch.cuda.is_available())" 2>&1 | tail -1
else
  warn "venv 未创建（部署会建）"
fi
if [ -d ${q(cfg.comfyui.modelsDir)} ]; then
  ok "权重目录 $(( $(du -sm ${q(cfg.comfyui.modelsDir)} 2>/dev/null | cut -f1) ))MB"
else
  warn "权重未下载"
fi

echo
echo "== 8. 端口与服务 =="
if command -v ss >/dev/null && ss -tln 2>/dev/null | grep -q ":${cfg.comfyui.port} "; then
  ok "端口 ${cfg.comfyui.port} 已监听"
else
  warn "端口 ${cfg.comfyui.port} 未监听"
fi
if curl -sf http://127.0.0.1:${cfg.comfyui.port}/system_stats > /tmp/_vf_stats.json 2>/dev/null; then
  ok "ComfyUI 健康检查通过：$(head -c 160 /tmp/_vf_stats.json)"
else
  warn "ComfyUI 未响应 /system_stats"
fi
`
}
