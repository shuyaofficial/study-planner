import type { PageText } from '../../lib/types'

export const DEFAULT_CHAR_LIMIT = 30000 // APIに送る教材抜粋の上限（コスト暴走防止）

export type ContextSelection =
  | { type: 'range'; startPage: number; endPage: number }
  | { type: 'auto'; query: string }

export interface BuiltContext {
  text: string
  pagesUsed: number[]
  truncated: boolean
}

/** ASCII単語 + 日本語バイグラムでクエリをトークン化する */
export function tokenize(query: string): string[] {
  const tokens = new Set<string>()
  for (const word of query.toLowerCase().match(/[a-z0-9][a-z0-9_-]+/g) ?? []) {
    tokens.add(word)
  }
  const cjk = query.match(/[぀-ヿ㐀-鿿豈-﫿]+/g) ?? []
  for (const run of cjk) {
    if (run.length === 1) {
      tokens.add(run)
      continue
    }
    for (let i = 0; i < run.length - 1; i++) {
      tokens.add(run.slice(i, i + 2))
    }
  }
  return [...tokens]
}

const MAX_HITS_PER_TOKEN = 100 // 頻出トークン1つが他トークンの評価を打ち切らないよう、トークン単位で上限を設ける

export function scorePage(text: string, tokens: string[]): number {
  if (tokens.length === 0) return 0
  let score = 0
  const lower = text.toLowerCase()
  for (const token of tokens) {
    let from = 0
    let hits = 0
    while (hits < MAX_HITS_PER_TOKEN) {
      const at = lower.indexOf(token, from)
      if (at === -1) break
      hits += 1
      from = at + token.length
    }
    score += hits
  }
  return score
}

function renderPages(pages: PageText[], charLimit: number): BuiltContext {
  const parts: string[] = []
  const pagesUsed: number[] = []
  let total = 0
  let truncated = false
  for (const page of pages) {
    const text = page.text.trim()
    if (!text) continue
    const block = `【p.${page.pageNumber}】\n${text}`
    const separator = parts.length > 0 ? 2 : 0 // '\n\n' の分
    if (total + separator + block.length > charLimit) {
      const remain = charLimit - total - separator
      if (remain > 200) {
        parts.push(block.slice(0, remain))
        pagesUsed.push(page.pageNumber)
      }
      truncated = true
      break
    }
    parts.push(block)
    pagesUsed.push(page.pageNumber)
    total += separator + block.length
  }
  return { text: parts.join('\n\n'), pagesUsed, truncated }
}

/**
 * チャットに添付する教材コンテキストを組み立てる。
 * - range: 指定ページ範囲を順に詰める（上限超過分は切り詰め）
 * - auto: クエリとの一致度が高いページから上限まで選び、ページ順に並べ直す
 */
export function buildContext(
  pages: PageText[],
  selection: ContextSelection,
  charLimit: number = DEFAULT_CHAR_LIMIT,
): BuiltContext {
  const sorted = [...pages].sort((a, b) => a.pageNumber - b.pageNumber)

  if (selection.type === 'range') {
    const inRange = sorted.filter(
      (p) => p.pageNumber >= selection.startPage && p.pageNumber <= selection.endPage,
    )
    return renderPages(inRange, charLimit)
  }

  const tokens = tokenize(selection.query)
  const scored = sorted
    .map((page) => ({ page, score: scorePage(page.text, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)

  const picked: PageText[] = []
  let total = 0
  for (const entry of scored) {
    const length = entry.page.text.length + 20
    if (total + length > charLimit) break
    picked.push(entry.page)
    total += length
  }
  picked.sort((a, b) => a.pageNumber - b.pageNumber)
  const result = renderPages(picked, charLimit)
  return { ...result, truncated: result.truncated || scored.length > picked.length }
}

export function wrapAsSystemContext(materialName: string, built: BuiltContext): string {
  const truncatedNote = built.truncated
    ? '\n（注: 長さ制限のため抜粋は一部です。範囲外の質問には推測であることを明示してください）'
    : ''
  return `# 教材抜粋: ${materialName}\n対象ページ: ${built.pagesUsed.join(', ')}${truncatedNote}\n\n${built.text}`
}
