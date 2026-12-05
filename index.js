/**
 * Video Forge — deploy and drive a GPU video-generation stack from DSH.
 *
 * One bundle, two halves:
 *  - deployment: probe a Linux GPU host, install PyTorch (CUDA build matched to
 *    the card), ComfyUI, and a Wan 2.2 weight set, then start the server;
 *  - generation: queue a workflow, poll it, and save the artifact locally.
 *
 * Tools are model-facing and return prose; the skill teaches when to use them.
 */
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import { normalize, validate, framesFor, PRESETS } from './lib/config.js'
import { connect, exec, startDetached, tailLog } from './lib/ssh.js'
import * as comfy from './lib/comfy.js'
import { buildGraph } from './lib/workflows.js'
import { plan, buildDeployScript, buildProbeScript } from './lib/deploy.js'
import { search as searchPrompts, format as formatPrompts, byId as promptById, CATEGORIES } from './lib/prompt-library.js'

const ROOT = dirname(fileURLToPath(import.meta.url))
const SKILL_URL = new URL('./skills/comfy-forge/SKILL.md', import.meta.url)

/** Tools depend on the registries only. */
export const inject = ['tools', 'skills']

/**
 * Loader-row validation.
 *
 * An unconfigured row is allowed: installation precedes configuration, and the
 * tools report missing fields when called. Once a host is set, the rest must be
 * coherent.
 */
export const Config = {
  '~standard': {
    version: 1,
    vendor: 'dsh-comfy-forge',
    validate(value) {
      const cfg = normalize(value ?? {})
      if (!cfg.ssh.host) return { value }
      const issues = validate(cfg)
      if (issues.length > 0) return { issues: issues.map((message) => ({ message })) }
      return { value }
    },
  },
}

/** The canonical text render for every tool in this bundle. */
const PLAIN_OUTPUT = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: value }],
}

/**
 * Resolve a user-supplied path against the session working directory.
 * @param {string} p
 */
function resolvePath(p) {
  return isAbsolute(p) ? p : resolve(process.cwd(), p)
}

/**
 * Run one SSH operation with a connection that always closes.
 * @template T
 * @param {ReturnType<typeof normalize>} cfg
 * @param {(client: any) => Promise<T>} body
 */
async function withSsh(cfg, body) {
  const client = await connect(cfg)
  try {
    return await body(client)
  } finally {
    client.end()
  }
}

/** Locate an ffmpeg binary without assuming a Python environment. */
function findFfmpeg() {
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg'], { encoding: 'utf8' })
  if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.trim().split(/\r?\n/)[0]
  return ''
}

/**
 * @param {any} ctx
 * @param {any} rawConfig
 */
export async function apply(ctx, rawConfig) {
  const cfg = normalize(rawConfig ?? {})

  // ---------------------------------------------------------------- doctor
  ctx.tools.register({
    name: 'video_doctor',
    description:
      '检查视频生成目标机是否满足部署条件，按硬件/内存/GPU/磁盘/基础工具/出网/已装组件/端口服务 八组逐条核对，输出 [ok]/[warn]/[fail]。只读，不改动目标机。部署前必须先跑这个：显存、内存、磁盘、python3-venv、出网可达性任一项不满足都会让部署中途失败。',
    parameters: {},
    timeoutMs: 240000,
    output: PLAIN_OUTPUT,
    async execute() {
      const issues = validate(cfg)
      const missing = []
      if (!cfg.ssh.host) missing.push('ssh.host')
      if (missing.length > 0) {
        return `未配置目标机：缺少 ${missing.join(', ')}。请在插件设置里填写 ssh.host / ssh.password 或 keyPath。`
      }
      if (issues.length > 0) return `配置有问题：\n- ${issues.join('\n- ')}`

      const report = await withSsh(cfg, async (client) => {
        const script = buildProbeScript(cfg)
        const stamp = Date.now()
        const remote = `/root/_vf_probe_${stamp}.sh`
        const { putFile } = await import('./lib/ssh.js')
        await putFile(client, await writeTemp(script), remote)
        const result = await exec(client, `bash ${remote}; rm -f ${remote}`, { timeoutMs: 180000 })
        return result.stdout + (result.stderr ? `\n[stderr]\n${result.stderr.slice(0, 800)}` : '')
      })
      return `目标机 ${cfg.ssh.host} 体检结果：\n\n${report.trim()}`
    },
  })

  // ---------------------------------------------------------------- deploy
  ctx.tools.register({
    name: 'video_deploy',
    description:
      '在目标 GPU 机上自动部署视频生成环境（ComfyUI + PyTorch + Wan 2.2 权重 + 启动服务）。action=plan 只列出将要执行的步骤和耗时预估，不产生任何改动；action=run 生成幂等部署脚本并在目标机后台执行，立即返回日志路径。部署耗时主要在下模型（约 35 分钟），用 video_status 轮询进度。',
    parameters: {
      action: {
        type: 'string',
        required: true,
        enum: ['plan', 'run'],
        description: 'plan 只预览步骤；run 后台执行部署。',
      },
    },
    timeoutMs: 180000,
    output: PLAIN_OUTPUT,
    async execute(args) {
      const action = String(args.action ?? 'plan')
      const issues = validate(cfg)
      if (!cfg.ssh.host) return '未配置 ssh.host，无法部署。'
      if (issues.length > 0) return `配置有问题：\n- ${issues.join('\n- ')}`

      const steps = plan(cfg)
      const preset = PRESETS[cfg.stack.preset]
      if (action === 'plan') {
        const lines = steps.map((s, i) => `${i + 1}. ${s.title} — ${s.detail}（约 ${s.minutes} 分钟）`)
        const total = steps.reduce((sum, s) => sum + s.minutes, 0)
        return [
          `部署计划（目标 ${cfg.ssh.host}，预设 ${preset?.label ?? cfg.stack.preset}）：`,
          '',
          ...lines,
          '',
          `预计总耗时约 ${Math.round(total)} 分钟（带宽是主要变量）。`,
          '全部步骤幂等：中断后重跑会跳过已完成的阶段。',
        ].join('\n')
      }

      const result = await withSsh(cfg, async (client) => {
        const scriptPath = await writeTemp(buildDeployScript(cfg))
        const logPath = `/root/comfy-forge-deploy.log`
        return startDetached(client, scriptPath, logPath, { timeoutMs: 30000 })
      })

      return [
        `已在 ${cfg.ssh.host} 后台启动部署（pid ${result.pid}）。`,
        `日志：${result.logPath}`,
        `脚本：${result.scriptPath}`,
        '',
        `预计 ${Math.round(steps.reduce((sum, s) => sum + s.minutes, 0))} 分钟后完成。`,
        '用 video_status 查看进度；出现 DEPLOY_OK 即表示服务已就绪。',
      ].join('\n')
    },
  })

  // ---------------------------------------------------------------- status
  ctx.tools.register({
    name: 'video_status',
    description:
      '查看部署与服务状态：部署日志尾部、ComfyUI 健康检查、GPU 显存占用。部署进行中时用它判断进度（日志出现 DEPLOY_OK 即完成）。',
    parameters: {
      tail: {
        type: 'integer',
        description: '日志尾部行数，默认 30，最大 200。',
      },
    },
    timeoutMs: 120000,
    output: PLAIN_OUTPUT,
    async execute(args) {
      if (!cfg.ssh.host) return '未配置 ssh.host。'
      const lines = Math.min(200, Math.max(5, Number(args.tail ?? 30)))

      const report = await withSsh(cfg, async (client) => {
        const parts = []
        parts.push('### 部署日志 /root/comfy-forge-deploy.log')
        parts.push(await tailLog(client, '/root/comfy-forge-deploy.log', lines))
        parts.push('### GPU')
        const gpu = await exec(client, 'nvidia-smi --query-gpu=index,memory.used,utilization.gpu --format=csv,noheader 2>/dev/null | head -10', { timeoutMs: 30000 })
        parts.push(gpu.stdout.trim() || '(no nvidia-smi)')
        parts.push('### 服务')
        const health = await exec(client, `curl -sf http://127.0.0.1:${cfg.comfyui.port}/system_stats | head -c 400 || echo 'not responding'`, { timeoutMs: 30000 })
        parts.push(health.stdout.trim())
        return parts.join('\n')
      })
      return report
    },
  })

  // ---------------------------------------------------------------- generate
  ctx.tools.register({
    name: 'video_generate',
    description:
      '用已部署的 ComfyUI 生成一段视频。给 image 走图生视频（首帧锁定在该图上，用于多镜头保持同一人物），不给则纯文生视频。提示词用英文效果更准。返回保存到本地的 mp4 路径。生成 5 秒 720p 约需 2–3 分钟。',
    parameters: {
      prompt: {
        type: 'string',
        required: true,
        description: '镜头描述。写清主体、动作、光线、景深、色彩。',
      },
      image: {
        type: 'string',
        description: '定妆图/参考图的本地路径。给了就走 i2v，首帧被固定在该图。',
      },
      negative: {
        type: 'string',
        description: '负面提示词；省略时用设置里的 defaults.negative。',
      },
      width: { type: 'integer', description: '宽度，默认取设置值（1280）。16:9 建议 1280×704。' },
      height: { type: 'integer', description: '高度，默认取设置值（704）。' },
      seconds: { type: 'number', description: '时长秒数，默认 5。帧数会自动对齐到 4n+1。' },
      fps: { type: 'integer', description: '帧率；省略时用预设原生帧率（5B 为 24，14B 为 16）。' },
      seed: { type: 'integer', description: '随机种子；固定它便于对比同一构图的多次抽卡。' },
      steps: { type: 'integer', description: '采样步数，默认 20。越高越慢。' },
      template: {
        type: 'string',
        description: '提示词库模板 id（先用 video_prompt 检索）。给了模板可省略 prompt，直接使用库里的成熟提示词。',
      },
      out: { type: 'string', description: '输出 mp4 路径；省略时写到设置里的 outputDir。' },
    },
    timeoutMs: 1800000,
    output: PLAIN_OUTPUT,
    async execute(args) {
      let prompt = String(args.prompt ?? '').trim()
      // 模板优先：库里的提示词经过组织，比即兴一句 cinematic 稳定得多
      let templateNote = ''
      if (args.template) {
        const tpl = promptById(String(args.template))
        if (!tpl) {
          const near = searchPrompts(String(args.template)).slice(0, 3)
          const hint = near.length
            ? `相近的有：${near.map((n) => n.template.id).join('、')}`
            : '用 video_prompt 先检索。'
          throw new Error(`提示词库没有模板 "${args.template}"。${hint}`)
        }
        prompt = prompt ? `${tpl.prompt} ${prompt}` : tpl.prompt
        templateNote = `模板：${tpl.id}（${tpl.summary}）`
      }
      if (!prompt) throw new Error('prompt 不能为空（也可以给 template）')

      const width = Number(args.width ?? cfg.defaults.width)
      const height = Number(args.height ?? cfg.defaults.height)
      const seconds = Number(args.seconds ?? cfg.defaults.seconds)
      const preset = cfg.stack.preset
      const spec = PRESETS[preset] ?? PRESETS['wan22-ti2v-5b']
      // 各预设的原生帧率不同：5B 是 24fps，14B 是 16fps
      const fps = Number(args.fps ?? spec.fps ?? cfg.defaults.fps)
      const frames = framesFor(seconds, fps)
      const seed = Number(args.seed ?? Math.floor(Math.random() * 2 ** 31))
      const steps = Number(args.steps ?? cfg.defaults.steps)
      const negative = String(args.negative ?? cfg.defaults.negative)

      const imagePath = args.image ? resolvePath(String(args.image)) : ''
      if (imagePath && !existsSync(imagePath)) throw new Error(`参考图不存在: ${imagePath}`)
      if (imagePath && !spec.supportsI2V) {
        throw new Error(`预设 ${preset} 不支持图生视频；改用 wan22-ti2v-5b，或去掉 image 参数。`)
      }

      const base = cfg.comfyui.url
      if (!base) throw new Error('comfyui.url 未配置；先跑 video_deploy 或填写 comfyui.url')

      // 先确认服务活着，避免把错误混进后面的 JSON 解析
      try {
        await comfy.systemStats(base)
      } catch (error) {
        throw new Error(`ComfyUI 无响应（${base}）：${error.message}。先跑 video_deploy，或用 video_status 查看服务。`)
      }

      let imageName
      if (imagePath) imageName = await comfy.uploadImage(base, imagePath)

      const graph = buildGraph(ROOT, imagePath ? 'i2v' : 't2v', {
        prompt,
        negative,
        width,
        height,
        frames,
        seed,
        fps,
        steps,
        cfg: cfg.defaults.cfg,
        image: imageName,
        prefix: `vf/${Date.now()}`,
        preset,
      })

      const started = Date.now()
      const promptId = await comfy.submit(base, graph)
      const entry = await comfy.waitFor(base, promptId, { timeoutMs: 1700000 })

      const outPath = args.out
        ? resolvePath(String(args.out))
        : join(resolve(process.cwd(), cfg.outputDir), `vf-${Date.now()}.mp4`)
      mkdirSync(dirname(outPath), { recursive: true })
      const saved = await comfy.saveArtifact(base, entry, outPath)
      const elapsed = Math.round((Date.now() - started) / 1000)

      return [
        `生成完成（${imagePath ? 'i2v' : 't2v'}）。`,
        templateNote,
        `文件：${saved.path}`,
        `规格：${width}×${height}，${frames} 帧 @${fps}fps ≈ ${(frames / fps).toFixed(2)}s`,
        `种子：${seed}　步数：${steps}　耗时：${elapsed}s`,
        imagePath ? `定妆图：${imagePath}` : '',
      ].filter(Boolean).join('\n')
    },
  })

  // ---------------------------------------------------------------- prompt
  ctx.tools.register({
    name: 'video_prompt',
    description:
      '从内置提示词库检索经过验证的视频提示词模板。库里的模板按 Wan 官方示例的写法组织（风格→主体动作→细节→背景→光线→运镜→质感），并标注运镜、光线与运动强度。用具体动作或场景词检索，例如「煎」「切开」「走路」「夜景」「微距」「猫」。生成视频前先查这个，比即兴写一句 cinematic 效果好得多。',
    parameters: {
      query: {
        type: 'string',
        required: true,
        description: '检索词：具体的动作、场景、主体或情绪，中英文均可。',
      },
      limit: { type: 'integer', description: '返回条数，默认 3，最大 5。' },
    },
    timeoutMs: 30000,
    output: PLAIN_OUTPUT,
    async execute(args) {
      const query = String(args.query ?? '').trim()
      if (!query) throw new Error('query 不能为空')
      const limit = Math.min(5, Math.max(1, Number(args.limit ?? 3)))
      const results = searchPrompts(query)
      const body = formatPrompts(results, limit)
      if (results.length === 0) return body
      const categories = [...new Set(results.map((r) => CATEGORIES[r.template.category]))].join('、')
      return `检索「${query}」命中 ${results.length} 条（涉及：${categories}）\n\n${body}`
    },
  })

  // ---------------------------------------------------------------- reference
  ctx.tools.register({
    name: 'video_reference',
    description:
      '从一段已生成的视频里抽一帧，作为后续 i2v 的定妆图。用于"先抽卡挑一条，再用它锁住人物做多镜头"。需要本机有 ffmpeg。',
    parameters: {
      video: { type: 'string', required: true, description: '本地视频路径（mp4 等）。' },
      at: { type: 'number', description: '抽取时间点（秒），默认 2.5。选人物正脸清晰的一刻。' },
      out: { type: 'string', description: '输出 png 路径；省略时与视频同目录，名字加 -ref。' },
    },
    timeoutMs: 120000,
    output: PLAIN_OUTPUT,
    async execute(args) {
      const video = resolvePath(String(args.video ?? ''))
      if (!existsSync(video)) throw new Error(`视频不存在: ${video}`)
      const at = Number(args.at ?? 2.5)
      const outPath = args.out
        ? resolvePath(String(args.out))
        : video.replace(/\.[^.]+$/, '') + '-ref.png'

      const ffmpeg = findFfmpeg()
      if (!ffmpeg) {
        throw new Error('本机没有 ffmpeg。装一个（Windows: winget install Gyan.FFmpeg）后重试，或直接提供一张现成的参考图给 video_generate 的 image 参数。')
      }
      mkdirSync(dirname(outPath), { recursive: true })
      const run = spawnSync(ffmpeg, ['-y', '-ss', String(at), '-i', video, '-frames:v', '1', outPath], { encoding: 'utf8' })
      if (run.status !== 0 || !existsSync(outPath)) {
        throw new Error(`抽帧失败: ${(run.stderr ?? '').slice(0, 300)}`)
      }
      return `定妆图已保存：${outPath}\n时间点：${at}s\n下一步把这张图传给 video_generate 的 image 参数即可锁住人物。`
    },
  })

  // ---------------------------------------------------------------- skill
  try {
    const content = stripFrontmatter(readFileSync(SKILL_URL, 'utf8'))
    ctx.skills.register({
      name: 'comfy-forge',
      description:
        '部署并驱动 GPU 视频生成栈（ComfyUI + Wan 2.2）：环境体检、自动安装、文生视频、图生视频锁人物、抽帧做定妆图。当用户要做 AI 视频、需要本地/内网 GPU 出片、或要把一条镜头描述变成 mp4 时使用。',
      whenToUse: '用户要生成视频、要部署视频模型、要用定妆图保持人物一致、或问视频生成环境的安装条件时。',
      content,
    })
  } catch (error) {
    console.warn('[comfy-forge] skill 未能加载:', error instanceof Error ? error.message : String(error))
  }
}

/** Strip YAML frontmatter so a SKILL.md body renders clean inside a tool card. */
function stripFrontmatter(markdown) {
  const match = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(markdown)
  return (match === null ? markdown : markdown.slice(match[0].length)).trim()
}

/**
 * Write generated shell text to a temp file and return its path.
 * @param {string} text
 */
async function writeTemp(text) {
  const { writeFileSync, mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(), 'vf-'))
  const file = join(dir, 'run.sh')
  writeFileSync(file, text, 'utf8')
  return file
}
