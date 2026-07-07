import { describe, expect, it } from 'vitest'
import { parseMaterialBundle } from './materialBundle'

function makeFullBundle(): Record<string, unknown> {
  return {
    app: 'study-planner',
    kind: 'material-bundle',
    version: 1,
    name: 'スタンドフォード式人生デザイン講座',
    pageCount: 150,
    chapters: [{ title: '第1章', startPage: 1, endPage: 10 }],
    pages: [
      { pageNumber: 1, text: 'OCR本文…', lowText: false, title: '見出し', tags: ['タグ1'] },
      { pageNumber: 2, text: '本文2' },
    ],
    images: { '12': 'YmFzZTY0ZGF0YQ==' },
  }
}

describe('parseMaterialBundle', () => {
  it('完全な形のバンドルをパースできる', () => {
    const parsed = parseMaterialBundle(makeFullBundle())
    expect(parsed.name).toBe('スタンドフォード式人生デザイン講座')
    expect(parsed.pageCount).toBe(150)
    expect(parsed.source).toBe('ocr-index')
    expect(parsed.chapters).toEqual([{ title: '第1章', startPage: 1, endPage: 10 }])
    expect(parsed.pages).toEqual([
      { pageNumber: 1, text: 'OCR本文…', lowText: false },
      { pageNumber: 2, text: '本文2', lowText: false },
    ])
    expect(parsed.images).toEqual([{ pageNumber: 12, jpegBase64: 'YmFzZTY0ZGF0YQ==' }])
  })

  it('最小構成（chapters/images/lowText/title/tagsなし）でも既定値でパースできる', () => {
    const minimal = {
      app: 'study-planner',
      kind: 'material-bundle',
      version: 1,
      name: '最小教材',
      pageCount: 1,
      pages: [{ pageNumber: 1, text: '' }],
    }
    const parsed = parseMaterialBundle(minimal)
    expect(parsed.chapters).toEqual([])
    expect(parsed.images).toEqual([])
    expect(parsed.pages).toEqual([{ pageNumber: 1, text: '', lowText: false }])
  })

  it('空文字のページ本文も許容する', () => {
    const bundle = makeFullBundle()
    bundle.pages = [{ pageNumber: 1, text: '' }]
    const parsed = parseMaterialBundle(bundle)
    expect(parsed.pages[0].text).toBe('')
  })

  it('appが不正なら拒否する', () => {
    const bundle = makeFullBundle()
    bundle.app = 'other-app'
    expect(() => parseMaterialBundle(bundle)).toThrow(/教材バンドル/)
  })

  it('kindが不正なら拒否する', () => {
    const bundle = makeFullBundle()
    bundle.kind = 'something-else'
    expect(() => parseMaterialBundle(bundle)).toThrow(/教材バンドル/)
  })

  it('nameが空文字なら拒否する', () => {
    const bundle = makeFullBundle()
    bundle.name = ''
    expect(() => parseMaterialBundle(bundle)).toThrow(/教材名/)
  })

  it('pagesが配列でなければ拒否する', () => {
    const bundle = makeFullBundle()
    bundle.pages = { notAnArray: true }
    expect(() => parseMaterialBundle(bundle)).toThrow(/ページ配列/)
  })

  it('pageNumberが数値でないページは拒否する', () => {
    const bundle = makeFullBundle()
    bundle.pages = [{ pageNumber: 'one', text: 'x' }]
    expect(() => parseMaterialBundle(bundle)).toThrow(/1件目のページ/)
  })

  it('imagesのマップを配列に変換する', () => {
    const bundle = makeFullBundle()
    bundle.images = { '1': 'aaa', '5': 'bbb' }
    const parsed = parseMaterialBundle(bundle)
    expect(parsed.images).toEqual([
      { pageNumber: 1, jpegBase64: 'aaa' },
      { pageNumber: 5, jpegBase64: 'bbb' },
    ])
  })

  it('未知のtop-levelフィールド(version等)があっても寛容にパースする', () => {
    const bundle = makeFullBundle()
    bundle.version = 999
    bundle.extraField = 'ignored'
    expect(() => parseMaterialBundle(bundle)).not.toThrow()
  })

  it('nullやプリミティブは拒否する', () => {
    expect(() => parseMaterialBundle(null)).toThrow(/教材バンドル/)
    expect(() => parseMaterialBundle('string')).toThrow(/教材バンドル/)
    expect(() => parseMaterialBundle(42)).toThrow(/教材バンドル/)
  })
})
