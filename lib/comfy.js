/**
 * ComfyUI HTTP client.
 *
 * Covers the four endpoints a generation needs — `/object_info` for capability
 * probes, `/upload/image` for reference frames, `/prompt` + `/history/{id}` for
 * the queue, and `/view` for the artifact — plus `/system_stats` for health.
 * Uses global fetch so the bundle carries no HTTP dependency.
 */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { basename, dirname, extname } from 'node:path'

/** Raised for any ComfyUI interaction that cannot complete. */
export class ComfyError extends Error {}

/**
 * @param {string} base
 * @param {string} path
 * @param {RequestInit} [init]
 * @param {number} [timeoutMs]
 */
async function request(base, path, init = {}, timeoutMs = 60000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${base.replace(/\/$/, '')}${path}`, { ...init, signal: controller.signal })
    const text = await response.text()
    if (!response.ok) {
      throw new ComfyError(`ComfyUI ${path} → HTTP ${response.status}: ${text.slice(0, 300)}`)
    }
    return text
  } catch (error) {
    if (error.name === 'AbortError') throw new ComfyError(`ComfyUI ${path} 超时（${timeoutMs}ms）`)
    throw error instanceof ComfyError ? error : new ComfyError(`ComfyUI ${path} 失败: ${error.message}`)
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Server health and queue state.
 * @param {string} base
 */
export async function systemStats(base) {
  const text = await request(base, '/system_stats', {}, 15000)
  return JSON.parse(text)
}

/**
 * Node definitions, used to confirm required node classes exist before a run.
 * @param {string} base
 */
export async function objectInfo(base) {
  const text = await request(base, '/object_info', {}, 60000)
  return JSON.parse(text)
}

/**
 * Upload a reference frame; returns the name a LoadImage node can reference.
 * @param {string} base
 * @param {string} filePath
 */
export async function uploadImage(base, filePath) {
  const buffer = readFileSync(filePath)
  const ext = extname(filePath).replace('.', '').toLowerCase() || 'png'
  const name = `vf_${Date.now()}${extname(filePath) || '.png'}`
  const form = new FormData()
  form.append('image', new Blob([buffer], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` }), name)
  form.append('overwrite', 'true')

  const text = await request(base, '/upload/image', { method: 'POST', body: form }, 120000)
  const info = JSON.parse(text)
  const subfolder = info.subfolder ?? ''
  const filename = info.name ?? name
  return subfolder ? `${subfolder}/${filename}` : filename
}

/**
 * Queue a workflow graph.
 * @param {string} base
 * @param {Record<string, unknown>} graph
 */
export async function submit(base, graph) {
  const text = await request(base, '/prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: graph, client_id: `vf-${Date.now()}` }),
  }, 60000)
  const body = JSON.parse(text)
  if (body.node_errors && Object.keys(body.node_errors).length > 0) {
    throw new ComfyError(`工作流校验失败: ${JSON.stringify(body.node_errors).slice(0, 500)}`)
  }
  if (!body.prompt_id) throw new ComfyError(`提交未返回 prompt_id: ${text.slice(0, 300)}`)
  return body.prompt_id
}

/**
 * Poll until the prompt leaves the queue.
 * @param {string} base
 * @param {string} promptId
 * @param {{ timeoutMs?: number, intervalMs?: number, onTick?: (elapsed: number) => void }} [options]
 */
export async function waitFor(base, promptId, options = {}) {
  const timeoutMs = options.timeoutMs ?? 1800000
  const intervalMs = options.intervalMs ?? 3000
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
    const text = await request(base, `/history/${promptId}`, {}, 30000)
    const history = JSON.parse(text)
    if (history[promptId]) {
      options.onTick?.(Date.now() - started)
      return history[promptId]
    }
    options.onTick?.(Date.now() - started)
  }
  throw new ComfyError(`生成超时（${Math.round(timeoutMs / 1000)}s）`)
}

/**
 * Save the first video/image artifact of a finished prompt to `dest`.
 * @param {string} base
 * @param {Record<string, any>} entry
 * @param {string} dest
 */
export async function saveArtifact(base, entry, dest) {
  const outputs = entry?.outputs ?? {}
  const wanted = ['.mp4', '.webm', '.gif', '.webp']
  for (const node of Object.values(outputs)) {
    for (const key of ['gifs', 'videos', 'images']) {
      for (const item of node?.[key] ?? []) {
        const filename = item?.filename ?? ''
        const ext = extname(filename).toLowerCase()
        if (!wanted.includes(ext)) continue
        const query = new URLSearchParams({
          filename,
          subfolder: item.subfolder ?? '',
          type: item.type ?? 'output',
        })
        const response = await fetch(`${base.replace(/\/$/, '')}/view?${query}`)
        if (!response.ok) continue
        const bytes = Buffer.from(await response.arrayBuffer())
        mkdirSync(dirname(dest), { recursive: true })
        writeFileSync(dest, bytes)
        return { path: dest, source: filename, bytes: bytes.length }
      }
    }
  }
  throw new ComfyError(`历史记录里没有视频产物: ${basename(dest)} ← ${JSON.stringify(outputs).slice(0, 300)}`)
}
