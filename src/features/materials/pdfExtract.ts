import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Chapter } from '../../lib/types'

export interface ExtractedPdf {
  pageCount: number
  chapters: Chapter[]
  pageTexts: string[] // index 0 = 1ページ目
  // 全ページの本文（trim後）の合計文字数。スキャン画像PDF（文字抽出ゼロ）の検知に使う。
  extractedChars: number
}

// pdfjs-dist は重い（~400KB）ため、PDF追加時に初めて読み込む
type PdfJsModule = typeof import('pdfjs-dist')
let pdfjsPromise: Promise<PdfJsModule> | null = null

function loadPdfjs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      return pdfjs
    })
  }
  return pdfjsPromise
}

async function resolveOutline(pdf: PDFDocumentProxy, pageCount: number): Promise<Chapter[]> {
  try {
    const outline = await pdf.getOutline()
    if (!outline || outline.length === 0) return []

    const starts: Array<{ title: string; startPage: number }> = []
    for (const item of outline) {
      try {
        let dest = item.dest
        if (typeof dest === 'string') {
          dest = await pdf.getDestination(dest)
        }
        if (!Array.isArray(dest) || dest.length === 0) continue
        const pageIndex = await pdf.getPageIndex(dest[0] as Parameters<typeof pdf.getPageIndex>[0])
        starts.push({ title: item.title || `第${starts.length + 1}章`, startPage: pageIndex + 1 })
      } catch {
        // 解決できない目次項目は飛ばす（PDFによりdest形式が壊れていることがある）
      }
    }

    starts.sort((a, b) => a.startPage - b.startPage)
    return starts.map((entry, i) => ({
      title: entry.title,
      startPage: entry.startPage,
      endPage: i + 1 < starts.length ? Math.max(entry.startPage, starts[i + 1].startPage - 1) : pageCount,
    }))
  } catch {
    return []
  }
}

export async function extractPdf(
  file: File,
  onProgress?: (done: number, total: number) => void,
): Promise<ExtractedPdf> {
  const pdfjs = await loadPdfjs()
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await pdfjs.getDocument({ data }).promise
  try {
    const pageCount = pdf.numPages
    const pageTexts: string[] = []
    for (let i = 1; i <= pageCount; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
      pageTexts.push(text)
      page.cleanup()
      onProgress?.(i, pageCount)
    }
    const chapters = await resolveOutline(pdf, pageCount)
    const extractedChars = pageTexts.reduce((sum, text) => sum + text.trim().length, 0)
    return { pageCount, chapters, pageTexts, extractedChars }
  } finally {
    await pdf.loadingTask.destroy()
  }
}
