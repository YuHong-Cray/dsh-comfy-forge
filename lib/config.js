/**
 * Config normalization for the comfy-forge bundle.
 *
 * Every value the loader row may omit gets a working default here, so the tools
 * can be written against one shape. Validation returns messages instead of
 * throwing: the settings surface shows them, and a tool call repeats them.
 */

/** Defaults applied when the loader row omits a field. */
const DEFAULTS = {
  sshPort: 22,
  sshUser: 'root',
  comfyPort: 8188,
  gpuIndex: 0,
  installDir: '/root/ComfyUI',
  venvDir: '/root/venv-comfy',
  modelsDir: '/root/models_wan',
  preset: 'wan22-ti2v-5b',
  torchIndex: 'https://download.pytorch.org/whl/cu128',
  modelRepo: 'Comfy-Org/Wan_2.2_ComfyUI_Repackaged',
  width: 1280,
  height: 704,
  seconds: 5,
  fps: 24,
  steps: 20,
  cfg: 5,
  negative: '',
  outputDir: 'output/comfy-forge',
}

/** Model presets: which weight files a preset needs and how they are used. */
export const PRESETS = {
  'wan22-ti2v-5b': {
    label: 'Wan 2.2 TI2V-5B (fast, 720p, T2V + I2V)',
    unet: 'wan2.2_ti2v_5B_fp16.safetensors',
    clip: 'umt5_xxl_fp8_e4m3fn_scaled.safetensors',
    vae: 'wan2.2_vae.safetensors',
    approxBytes: 17.5e9,
    fps: 24,
    supportsI2V: true,
    workflowT2V: 'wan22_ti2v_5b.api.json',
    workflowI2V: 'wan22_ti2v_5b.i2v.api.json',
  },
  'wan22-t2v-14b': {
    label: 'Wan 2.2 T2V-A14B (quality, slower, needs both experts)',
    unet: 'wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors',
    unetLow: 'wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors',
    clip: 'umt5_xxl_fp8_e4m3fn_scaled.safetensors',
    vae: 'wan_2.1_vae.safetensors',
    approxBytes: 44e9,
    fps: 16,
    supportsI2V: false,
    workflowT2V: 'wan22_t2v_a14b.api.json',
    workflowI2V: null,
  },
}

/**
 * Build the canonical config from a possibly partial loader row.
 * @param {Record<string, any>} [raw]
 */
export function normalize(raw = {}) {
  const ssh = raw.ssh ?? {}
  const comfy = raw.comfyui ?? {}
  const stack = raw.stack ?? {}
  const d = raw.defaults ?? {}
  const port = Number(comfy.port ?? DEFAULTS.comfyPort)
  const host = String(ssh.host ?? '').trim()
  const url = String(comfy.url ?? '').trim() || (host ? `http://${host}:${port}` : '')
  return {
    ssh: {
      host,
      port: Number(ssh.port ?? DEFAULTS.sshPort),
      user: String(ssh.user ?? DEFAULTS.sshUser),
      password: String(ssh.password ?? ''),
      keyPath: String(ssh.keyPath ?? ''),
    },
    comfyui: {
      url,
      port,
      gpuIndex: Number(comfy.gpuIndex ?? DEFAULTS.gpuIndex),
      installDir: String(comfy.installDir ?? DEFAULTS.installDir),
      venvDir: String(comfy.venvDir ?? DEFAULTS.venvDir),
      modelsDir: String(comfy.modelsDir ?? DEFAULTS.modelsDir),
    },
    stack: {
      preset: String(stack.preset ?? DEFAULTS.preset),
      torchIndex: String(stack.torchIndex ?? DEFAULTS.torchIndex),
      modelRepo: String(stack.modelRepo ?? DEFAULTS.modelRepo),
      pipIndex: String(stack.pipIndex ?? ''),
    },
    defaults: {
      width: Number(d.width ?? DEFAULTS.width),
      height: Number(d.height ?? DEFAULTS.height),
      seconds: Number(d.seconds ?? DEFAULTS.seconds),
      fps: Number(d.fps ?? DEFAULTS.fps),
      steps: Number(d.steps ?? DEFAULTS.steps),
      cfg: Number(d.cfg ?? DEFAULTS.cfg),
      negative: String(d.negative ?? DEFAULTS.negative),
    },
    outputDir: String(raw.outputDir ?? DEFAULTS.outputDir),
  }
}

/**
 * Check the fields a deployment or generation needs.
 * @param {ReturnType<typeof normalize>} cfg
 * @returns {string[]} human-readable problems; empty when usable
 */
export function validate(cfg) {
  const issues = []
  if (!cfg.ssh.host) issues.push('ssh.host 未配置：需要填写 GPU 机器的 IP 或主机名。')
  if (!cfg.ssh.password && !cfg.ssh.keyPath) {
    issues.push('ssh 缺少凭据：password 与 keyPath 至少要有一个。')
  }
  if (!PRESETS[cfg.stack.preset]) {
    issues.push(`stack.preset "${cfg.stack.preset}" 不是已知预设；可选：${Object.keys(PRESETS).join(', ')}`)
  }
  if (!Number.isInteger(cfg.comfyui.gpuIndex) || cfg.comfyui.gpuIndex < 0) {
    issues.push('comfyui.gpuIndex 必须是非负整数。')
  }
  if (!(cfg.defaults.width > 0) || !(cfg.defaults.height > 0)) {
    issues.push('defaults.width / height 必须为正数。')
  }
  return issues
}

/**
 * Frames for Wan must satisfy (n-1) % 4 == 0 because the temporal axis is
 * compressed 4x. Round up to the nearest valid length instead of failing.
 * @param {number} seconds
 * @param {number} fps
 */
export function framesFor(seconds, fps) {
  const wanted = Math.max(9, Math.round(seconds * fps))
  return Math.round((wanted - 1) / 4) * 4 + 1
}
