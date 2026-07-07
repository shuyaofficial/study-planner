import type { Chapter } from './types'

// スキャンPDFのOCR索引から作られる教材バンドルJSON（ブリッジ実装と合意済みの形式）。
// 詳細: docs参照。ここではパース専用（React/idb非依存）。

export interface MaterialBundlePage {
  pageNumber: number
  text: string
  lowText?: boolean
  title?: string
  tags?: string[]
}

export interface MaterialBundle {
  app: 'study-planner'
  kind: 'material-bundle'
  version: number
  name: string
  pageCount: number
  chapters?: Chapter[]
  pages: MaterialBundlePage[]
  images?: Record<string, string>
}

export interface ParsedBundlePage {
  pageNumber: number
  text: string
  lowText: boolean
}

export interface ParsedBundleImage {
  pageNumber: number
  jpegBase64: string
}

export interface ParsedBundle {
  name: string
  pageCount: number
  chapters: Chapter[]
  source: 'ocr-index'
  pages: ParsedBundlePage[]
  images: ParsedBundleImage[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isValidChapter(value: unknown): value is Chapter {
  if (!isRecord(value)) return false
  return (
    typeof value.title === 'string' &&
    typeof value.startPage === 'number' &&
    typeof value.endPage === 'number'
  )
}

function isValidBundlePage(value: unknown): value is MaterialBundlePage {
  if (!isRecord(value)) return false
  if (typeof value.pageNumber !== 'number' || typeof value.text !== 'string') return false
  if (value.lowText !== undefined && typeof value.lowText !== 'boolean') return false
  if (value.title !== undefined && typeof value.title !== 'string') return false
  if (value.tags !== undefined) {
    if (!Array.isArray(value.tags) || !value.tags.every((tag) => typeof tag === 'string')) {
      return false
    }
  }
  return true
}

export function parseMaterialBundle(data: unknown): ParsedBundle {
  if (!isRecord(data) || data.app !== 'study-planner' || data.kind !== 'material-bundle') {
    throw new Error('学習手帳の教材バンドル(JSON)ではありません。')
  }
  if (typeof data.name !== 'string' || data.name.length === 0) {
    throw new Error('教材バンドルの教材名(name)が不正です。')
  }
  if (typeof data.pageCount !== 'number') {
    throw new Error('教材バンドルの総ページ数(pageCount)が不正です。')
  }
  if (!Array.isArray(data.pages)) {
    throw new Error('教材バンドルのページ配列(pages)が不正です。')
  }

  const badPageIndex = data.pages.findIndex((page) => !isValidBundlePage(page))
  if (badPageIndex !== -1) {
    throw new Error(`教材バンドルの${badPageIndex + 1}件目のページが不正です。`)
  }
  const bundlePages = data.pages as MaterialBundlePage[]

  let chapters: Chapter[] = []
  if (data.chapters !== undefined) {
    if (!Array.isArray(data.chapters) || !data.chapters.every(isValidChapter)) {
      throw new Error('教材バンドルの章構成(chapters)が不正です。')
    }
    chapters = data.chapters as Chapter[]
  }

  let images: ParsedBundleImage[] = []
  if (data.images !== undefined) {
    if (!isRecord(data.images)) {
      throw new Error('教材バンドルの画像(images)が不正です。')
    }
    const entries = Object.entries(data.images)
    const badImageIndex = entries.findIndex(([, value]) => typeof value !== 'string')
    if (badImageIndex !== -1) {
      throw new Error('教材バンドルの画像(images)が不正です。')
    }
    images = entries.map(([pageNumber, jpegBase64]) => ({
      pageNumber: Number(pageNumber),
      jpegBase64: jpegBase64 as string,
    }))
  }

  const pages: ParsedBundlePage[] = bundlePages.map((page) => ({
    pageNumber: page.pageNumber,
    text: page.text,
    lowText: page.lowText ?? false,
  }))

  return {
    name: data.name,
    pageCount: data.pageCount,
    chapters,
    source: 'ocr-index',
    pages,
    images,
  }
}
