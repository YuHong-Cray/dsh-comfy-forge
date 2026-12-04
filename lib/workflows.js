/**
 * Workflow templates and placeholder substitution.
 *
 * Templates are ComfyUI "API format" graphs (node id → class_type + inputs) with
 * `{{TOKEN}}` markers instead of literal values, so one file serves every size,
 * seed, and prompt without node-id surgery.
 *
 * The preset decides which graph loads: TI2V-5B has one UNET and one sampler,
 * T2V-A14B has two noise experts and two chained KSamplerAdvanced nodes that
 * hand over at the step boundary.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { PRESETS } from './config.js'

/** Tokens that must come back as numbers; ComfyUI rejects strings there. */
const NUMERIC = new Set([
  '{{WIDTH}}', '{{HEIGHT}}', '{{FRAMES}}', '{{SEED}}', '{{FPS}}', '{{STEPS}}', '{{BOUNDARY}}',
])

/**
 * @param {string} token
 * @param {string} value
 */
function coerce(token, value) {
  if (NUMERIC.has(token) && /^-?\d+$/.test(value.trim())) return Number(value)
  if (token === '{{CFG}}' && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value)
  return value
}

/**
 * Deep-replace placeholders in a graph.
 * @param {unknown} node
 * @param {Record<string, string>} mapping
 * @returns {unknown}
 */
function substitute(node, mapping) {
  if (typeof node === 'string') {
    const token = node.trim()
    if (token in mapping) return coerce(token, mapping[token])
    let out = node
    for (const [key, value] of Object.entries(mapping)) out = out.split(key).join(value)
    return out
  }
  if (Array.isArray(node)) return node.map((item) => substitute(item, mapping))
  if (node && typeof node === 'object') {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, substitute(v, mapping)]))
  }
  return node
}

/**
 * Resolve the template file for a preset and mode.
 * @param {string} preset
 * @param {'t2v'|'i2v'} kind
 * @returns {string}
 */
export function workflowFile(preset, kind) {
  const spec = PRESETS[preset] ?? PRESETS['wan22-ti2v-5b']
  const name = kind === 'i2v' ? spec.workflowI2V : spec.workflowT2V
  if (!name) {
    throw new Error(`预设 ${preset} 不支持 ${kind === 'i2v' ? '图生视频' : '文生视频'}`)
  }
  return name
}

/**
 * Load a template and fill it.
 * @param {string} root bundle directory
 * @param {'t2v'|'i2v'} kind
 * @param {{ prompt: string, negative: string, width: number, height: number, frames: number, seed: number, fps: number, steps: number, cfg: number, image?: string, prefix?: string, preset?: string }} params
 */
export function buildGraph(root, kind, params) {
  const preset = params.preset ?? 'wan22-ti2v-5b'
  const file = join(root, 'workflows', workflowFile(preset, kind))
  const template = JSON.parse(readFileSync(file, 'utf8'))

  const steps = params.steps
  // 14B 双专家在步数中点交接；5B 单专家不会用到这个值
  const boundary = Math.max(1, Math.round(steps / 2))

  const mapping = {
    '{{PROMPT}}': params.prompt,
    '{{NEGATIVE}}': params.negative ?? '',
    '{{WIDTH}}': String(params.width),
    '{{HEIGHT}}': String(params.height),
    '{{FRAMES}}': String(params.frames),
    '{{SEED}}': String(params.seed),
    '{{FPS}}': String(params.fps),
    '{{STEPS}}': String(steps),
    '{{CFG}}': String(params.cfg),
    '{{BOUNDARY}}': String(boundary),
    '{{IMAGE}}': params.image ?? '',
    '{{PREFIX}}': params.prefix ?? `vf/${Date.now()}`,
  }
  return substitute(template, mapping)
}
