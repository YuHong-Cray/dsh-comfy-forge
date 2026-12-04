/**
 * Thin SSH layer over `ssh2`.
 *
 * Only what deployment needs: password or key auth, one-shot exec with a
 * timeout, and SFTP upload for generated scripts. Every call opens and closes
 * its own connection so a long download cannot pin a shared session.
 */
import { readFileSync } from 'node:fs'
import { Client } from 'ssh2'

/**
 * @typedef {import('../index.js').ForgeConfig} ForgeConfig
 * @typedef {{ code: number, stdout: string, stderr: string }} ExecResult
 */

/**
 * Open one authenticated connection.
 * @param {ForgeConfig} cfg
 * @param {number} [timeoutMs]
 * @returns {Promise<Client>}
 */
export function connect(cfg, timeoutMs = 20000) {
  const { host, port, user, password, keyPath } = cfg.ssh
  if (!host) return Promise.reject(new Error('ssh.host 未配置'))

  const options = {
    host,
    port,
    username: user,
    readyTimeout: timeoutMs,
    keepaliveInterval: 10000,
  }
  if (keyPath) {
    try {
      options.privateKey = readFileSync(keyPath)
    } catch (error) {
      return Promise.reject(new Error(`读取私钥失败 ${keyPath}: ${error.message}`))
    }
    if (password) options.passphrase = password
  } else if (password) {
    options.password = password
  } else {
    return Promise.reject(new Error('ssh 缺少凭据：password 或 keyPath'))
  }

  return new Promise((resolve, reject) => {
    const client = new Client()
    client.once('ready', () => resolve(client))
    client.once('error', (error) => reject(new Error(`SSH 连接失败 ${host}:${port} — ${error.message}`)))
    client.connect(options)
  })
}

/**
 * Run one command and collect its output.
 * @param {Client} client
 * @param {string} command
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<ExecResult>}
 */
export function exec(client, command, options = {}) {
  const timeoutMs = options.timeoutMs ?? 120000
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error(`命令超时（${Math.round(timeoutMs / 1000)}s）: ${command.slice(0, 120)}`))
    }, timeoutMs)

    client.exec(command, (error, stream) => {
      if (error) {
        clearTimeout(timer)
        if (!settled) {
          settled = true
          reject(error)
        }
        return
      }
      let stdout = ''
      let stderr = ''
      stream.on('data', (chunk) => { stdout += chunk.toString('utf8') })
      stream.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
      stream.on('close', (code) => {
        clearTimeout(timer)
        if (settled) return
        settled = true
        resolve({ code: typeof code === 'number' ? code : -1, stdout, stderr })
      })
    })
  })
}

/**
 * Upload a local file to the remote host.
 * @param {Client} client
 * @param {string} localPath
 * @param {string} remotePath
 */
export function putFile(client, localPath, remotePath) {
  return new Promise((resolve, reject) => {
    client.sftp((error, sftp) => {
      if (error) return reject(error)
      sftp.fastPut(localPath, remotePath, (putError) => {
        sftp.end()
        if (putError) return reject(putError)
        resolve(remotePath)
      })
    })
  })
}

/**
 * Start a shell script detached from the SSH session.
 *
 * Uses a unique remote path: overwriting a script that bash is still reading
 * truncates it mid-run and the process dies with an EOF parse error.
 * @param {Client} client
 * @param {string} localPath
 * @param {string} logPath
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<{ scriptPath: string, logPath: string, pid: string }>}
 */
export async function startDetached(client, localPath, logPath, options = {}) {
  const stamp = Date.now()
  const remote = `/root/_vf_${stamp}.sh`
  await putFile(client, localPath, remote)
  await exec(client, `chmod +x ${remote}`, { timeoutMs: 20000 })
  const result = await exec(
    client,
    `setsid bash ${remote} > ${logPath} 2>&1 < /dev/null & echo STARTED_PID=$!`,
    { timeoutMs: options.timeoutMs ?? 30000 },
  )
  const pid = /STARTED_PID=(\d+)/.exec(result.stdout)?.[1] ?? ''
  return { scriptPath: remote, logPath, pid }
}

/**
 * Read the tail of a remote log without downloading it.
 * @param {Client} client
 * @param {string} logPath
 * @param {number} [lines]
 */
export async function tailLog(client, logPath, lines = 40) {
  const result = await exec(
    client,
    `test -f ${logPath} && tail -n ${lines} ${logPath} | tr -d "\\r" || echo "__NO_LOG__"`,
    { timeoutMs: 30000 },
  )
  return result.stdout
}
