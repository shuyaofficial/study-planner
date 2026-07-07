// 学習手帳 ローカルモード サーバー
//
// 目的: Anthropic APIキーの従量課金ではなく、手元の Claude サブスクリプション
// （claude CLI のログイン認証）でAIチャットを動かす。
//
//   npm run local  →  http://127.0.0.1:8788/study-planner/ を開く
//                     →  設定タブで「ローカルCLI」を選ぶ
//
// 仕組み:
//   - ビルド済み dist/ を静的配信（アプリ本体と /chat が同一オリジンになり、CSPもそのまま通る）
//   - POST /chat が claude CLI をヘッドレス起動（-p --output-format stream-json）し、
//     テキスト差分を NDJSON でストリーミングで返す
//   - 127.0.0.1 バインドのみ。外部からはアクセス不可。APIキーは一切不要。
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT || 8788)
const BASE = '/study-planner'
const DIST = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist')
const CLI_TIMEOUT_MS = 5 * 60 * 1000

// 教材（OCR済みスキャンPDF）読み取り用ルート。これ以外の場所には出られない（パストラバーサル対策）。
const LIBRARY_ROOT = resolve(process.env.STUDY_LIBRARY_ROOT || join(homedir(), 'Documents', '本'))
const LIBRARY_SCAN_MAX_DEPTH = 3

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.pdf': 'application/pdf',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

const CLI_MODELS = new Set(['sonnet', 'opus', 'haiku'])

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'content-type': type })
  res.end(body)
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8')
}

// dir が LIBRARY_ROOT の内側に実在するかを検証し、正規化済みの絶対パスを返す。
// 範囲外・存在しない場合は null（呼び出し側は 403/404 を返す）。
function resolveLibraryDir(dir) {
  if (typeof dir !== 'string' || !dir) return null
  const normalized = normalize(dir)
  if (!existsSync(normalized)) return null
  let real
  try {
    real = realpathSync(normalized)
  } catch {
    return null
  }
  if (real !== LIBRARY_ROOT && !real.startsWith(LIBRARY_ROOT + sep)) return null
  return real
}

// 先頭の frontmatter（---\n...\n---\n）を取り除いて本文だけを返す。
function stripFrontmatter(raw) {
  const match = raw.match(/^---\n[\s\S]*?\n---\n?/)
  return match ? raw.slice(match[0].length).replace(/^\n/, '') : raw
}

function pageImagePath(bookDir, page) {
  const padded = String(page).padStart(3, '0')
  return join(bookDir, '_index', 'pages', `p${padded}.jpg`)
}

function handleMaterial(req, res, query) {
  const dir = resolveLibraryDir(query.get('dir'))
  if (!query.get('dir')) return sendJson(res, 400, { error: 'dir is required' })
  if (!dir) return sendJson(res, 403, { error: 'dir is outside the library root' })

  const manifestPath = join(dir, '_index', 'manifest.json')
  if (!existsSync(manifestPath)) return sendJson(res, 404, { error: 'manifest.json not found' })

  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const records = Array.isArray(manifest.records) ? manifest.records : []
    const pages = records.map((rec) => {
      const textPath = join(dir, '_index', rec.text_file ?? `text/p${String(rec.page).padStart(3, '0')}.md`)
      let body = ''
      if (existsSync(textPath)) {
        body = stripFrontmatter(readFileSync(textPath, 'utf8'))
      }
      return {
        pageNumber: rec.page,
        text: body,
        lowText: rec.low_text === true,
        title: rec.title,
        tags: rec.tags,
      }
    })
    const name = typeof manifest.pdf === 'string' ? manifest.pdf.replace(/\.pdf$/i, '') : dir.split(sep).pop()
    const bundle = {
      app: 'study-planner',
      kind: 'material-bundle',
      version: 1,
      name,
      pageCount: manifest.pages,
      chapters: [],
      pages,
    }
    return sendJson(res, 200, bundle)
  } catch {
    return sendJson(res, 500, { error: 'failed to read material' })
  }
}

function handlePageImage(req, res, query) {
  const dir = resolveLibraryDir(query.get('dir'))
  if (!query.get('dir')) return sendJson(res, 400, { error: 'dir is required' })
  if (!dir) return sendJson(res, 403, { error: 'dir is outside the library root' })

  const page = Number(query.get('page'))
  if (!Number.isInteger(page) || page < 1) return sendJson(res, 400, { error: 'page must be a positive integer' })

  const imagePath = pageImagePath(dir, page)
  if (!existsSync(imagePath)) return sendJson(res, 404, { error: 'page image not found' })

  res.writeHead(200, { 'content-type': 'image/jpeg' })
  createReadStream(imagePath).pipe(res)
}

// LIBRARY_ROOT 配下を数階層だけ走査し、_index/manifest.json を持つフォルダを教材として列挙する。
function scanLibrary(rootDir, depthRemaining) {
  const found = []
  if (depthRemaining < 0) return found
  let entries
  try {
    entries = readdirSync(rootDir, { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '__pycache__') continue
    const childDir = join(rootDir, entry.name)
    const manifestPath = join(childDir, '_index', 'manifest.json')
    if (existsSync(manifestPath)) {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        found.push({ dir: childDir, name: entry.name, pageCount: manifest.pages })
      } catch {
        // 壊れた manifest はスキップ
      }
      continue // 教材フォルダの内側（_index など）はさらに掘らない
    }
    if (depthRemaining > 0) {
      found.push(...scanLibrary(childDir, depthRemaining - 1))
    }
  }
  return found
}

function handleLibrary(req, res) {
  try {
    const items = existsSync(LIBRARY_ROOT) ? scanLibrary(LIBRARY_ROOT, LIBRARY_SCAN_MAX_DEPTH) : []
    return sendJson(res, 200, items)
  } catch {
    return sendJson(res, 500, { error: 'failed to scan library' })
  }
}

function readBody(req, limitBytes = 2 * 1024 * 1024) {
  return new Promise((resolvePromise, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limitBytes) {
        reject(new Error('request too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function handleChat(req, res) {
  return readBody(req).then((raw) => {
    let payload
    try {
      payload = JSON.parse(raw)
    } catch {
      return send(res, 400, JSON.stringify({ t: 'error', message: 'invalid JSON' }), 'application/json')
    }
    const prompt = typeof payload.prompt === 'string' ? payload.prompt : ''
    const system = typeof payload.system === 'string' ? payload.system : ''
    const model = CLI_MODELS.has(payload.model) ? payload.model : 'sonnet'
    if (!prompt.trim()) {
      return send(res, 400, JSON.stringify({ t: 'error', message: 'empty prompt' }), 'application/json')
    }

    res.writeHead(200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-cache',
    })
    const emit = (obj) => res.write(`${JSON.stringify(obj)}\n`)

    // claude -p は既定で「ツール付きエージェント」として動く。学習チャットは素の回答だけが
    // 欲しいので、次の4点でプレーンなLLMとして即答させる:
    //   1) --system-prompt で既定のエージェント用プロンプトを「置換」する。
    //      （--append-system-prompt だと Claude Code のエージェント枠組みが残り、
    //        「まずデータを探します」とツールを呼びに行って --max-turns で打ち切られ error_max_turns になる）
    //   2) --disallowedTools で内蔵ツールを全拒否（ファイル/コマンド実行をさせない）。
    //   3) --strict-mcp-config で --mcp-config 未指定＝ユーザーのMCPサーバー（Obsidian/メール等）を
    //      一切読み込ませない（学習チャットが手元の別データに触れないようにする・プライバシー）。
    //   4) 万一ツールを試みても行き止まりで復帰できるよう max-turns に少し余裕を持たせる。
    const DEFAULT_SYSTEM =
      'あなたは学習サポートAIです。ユーザーの学習を、初学者にもわかりやすく簡潔に手伝ってください。出力はMarkdownで整形します。'
    const NO_TOOLS = [
      'Bash', 'Read', 'Edit', 'Write', 'MultiEdit', 'Glob', 'Grep', 'LS',
      'Task', 'WebFetch', 'WebSearch', 'NotebookEdit', 'TodoWrite',
    ]
    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--include-partial-messages',
      '--verbose',
      '--model', model,
      '--max-turns', '6',
      '--strict-mcp-config',
      '--system-prompt', system || DEFAULT_SYSTEM,
      // variadic フラグ（後続の argv を全て取り込む）は最後に置く。プロンプトは stdin 経由なので競合しない。
      '--disallowedTools', ...NO_TOOLS,
    ]

    const child = spawn('claude', args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const timer = setTimeout(() => child.kill('SIGKILL'), CLI_TIMEOUT_MS)
    let sawDelta = false
    let sawResult = false
    let stderrTail = ''
    let lineBuffer = ''

    req.on('close', () => child.kill('SIGKILL')) // ブラウザ側の中断でCLIも止める

    child.stdin.write(prompt)
    child.stdin.end()

    child.stdout.on('data', (chunk) => {
      lineBuffer += chunk.toString('utf8')
      const lines = lineBuffer.split('\n')
      lineBuffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.trim()) continue
        let event
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        if (event.type === 'stream_event') {
          const delta = event.event?.delta
          if (event.event?.type === 'content_block_delta' && delta?.type === 'text_delta' && delta.text) {
            sawDelta = true
            emit({ t: 'delta', text: delta.text })
          }
        } else if (event.type === 'result') {
          sawResult = true
          if (event.subtype === 'success') {
            // 部分イベントが一切来ないCLIバージョンへのフォールバック
            if (!sawDelta && typeof event.result === 'string' && event.result) {
              emit({ t: 'delta', text: event.result })
            }
            emit({ t: 'done' })
          } else {
            emit({ t: 'error', message: `claude CLI がエラーを返しました（${event.subtype ?? 'unknown'}）` })
          }
        }
      }
    })

    child.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-500)
    })

    child.on('error', () => {
      emit({ t: 'error', message: 'claude CLI を起動できませんでした。claude コマンドがインストールされているか確認してください。' })
      clearTimeout(timer)
      res.end()
    })

    child.on('close', (code) => {
      clearTimeout(timer)
      if (!sawResult) {
        emit({
          t: 'error',
          message: `claude CLI が応答せず終了しました（exit ${code}）。${stderrTail ? ` 詳細: ${stderrTail.trim()}` : ''}`,
        })
      }
      res.end()
    })
  })
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${HOST}:${PORT}`)
  let pathname = decodeURIComponent(url.pathname)
  if (pathname === '/' || pathname === BASE || pathname === `${BASE}/`) {
    pathname = `${BASE}/index.html`
  }
  if (!pathname.startsWith(`${BASE}/`)) {
    res.writeHead(302, { location: `${BASE}/` })
    return res.end()
  }
  const relative = pathname.slice(BASE.length + 1)
  const filePath = normalize(join(DIST, relative))
  if (!filePath.startsWith(DIST + sep) && filePath !== DIST) {
    return send(res, 403, 'forbidden')
  }
  let target = filePath
  if (!existsSync(target) || statSync(target).isDirectory()) {
    // SPA: 不明パスは index.html にフォールバック
    target = join(DIST, 'index.html')
    if (!existsSync(target)) {
      return send(res, 404, 'dist/ がありません。先に npm run build を実行してください。')
    }
  }
  res.writeHead(200, { 'content-type': MIME[extname(target)] ?? 'application/octet-stream' })
  createReadStream(target).pipe(res)
}

createServer((req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/chat') {
      handleChat(req, res).catch(() => send(res, 500, 'chat error'))
      return
    }
    if (req.url === '/health') {
      return send(res, 200, JSON.stringify({ ok: true, mode: 'local-cli' }), 'application/json')
    }
    if (req.method !== 'GET') return send(res, 405, 'method not allowed')

    const url = new URL(req.url, `http://${HOST}:${PORT}`)
    if (url.pathname === '/material') return handleMaterial(req, res, url.searchParams)
    if (url.pathname === '/page-image') return handlePageImage(req, res, url.searchParams)
    if (url.pathname === '/library') return handleLibrary(req, res)

    serveStatic(req, res)
  } catch {
    send(res, 500, 'server error')
  }
}).listen(PORT, HOST, () => {
  console.log('')
  console.log('  学習手帳 ローカルモード（Claudeサブスクで動作・APIキー不要）')
  console.log(`  → http://${HOST}:${PORT}${BASE}/ を開き、設定タブで「ローカルCLI」を選択`)
  console.log('')
})
