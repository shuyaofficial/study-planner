import { describe, expect, it } from 'vitest'
import type { PageText } from '../../lib/types'
import { buildContext, scorePage, tokenize, wrapAsSystemContext } from './contextBuilder'

function pagesOf(...texts: string[]): PageText[] {
  return texts.map((text, i) => ({ materialId: 'm1', pageNumber: i + 1, text }))
}

describe('tokenize', () => {
  it('ASCII単語を抽出する', () => {
    expect(tokenize('What is OSPF routing?')).toEqual(
      expect.arrayContaining(['what', 'is', 'ospf', 'routing']),
    )
  })

  it('日本語はバイグラムに分割する', () => {
    const tokens = tokenize('経路制御')
    expect(tokens).toEqual(expect.arrayContaining(['経路', '路制', '制御']))
  })

  it('混在クエリで両方を返す', () => {
    const tokens = tokenize('BGPの経路')
    expect(tokens).toContain('bgp')
    expect(tokens).toContain('経路')
  })
})

describe('scorePage', () => {
  it('一致回数を数える', () => {
    expect(scorePage('OSPF is a routing protocol. OSPF uses LSA.', ['ospf'])).toBe(2)
    expect(scorePage('nothing here', ['ospf'])).toBe(0)
  })
})

describe('buildContext (range)', () => {
  it('指定範囲のページをページ番号付きで結合する', () => {
    const pages = pagesOf('一ページ目', '二ページ目', '三ページ目')
    const built = buildContext(pages, { type: 'range', startPage: 2, endPage: 3 })
    expect(built.text).toContain('【p.2】')
    expect(built.text).toContain('【p.3】')
    expect(built.text).not.toContain('【p.1】')
    expect(built.pagesUsed).toEqual([2, 3])
    expect(built.truncated).toBe(false)
  })

  it('文字数上限を超えたら切り詰めてフラグを立てる', () => {
    const long = 'あ'.repeat(1000)
    const pages = pagesOf(long, long, long)
    const built = buildContext(pages, { type: 'range', startPage: 1, endPage: 3 }, 1500)
    expect(built.truncated).toBe(true)
    expect(built.text.length).toBeLessThanOrEqual(1500)
  })

  it('空ページは飛ばす', () => {
    const pages = pagesOf('内容あり', '', '  ')
    const built = buildContext(pages, { type: 'range', startPage: 1, endPage: 3 })
    expect(built.pagesUsed).toEqual([1])
  })
})

describe('buildContext (auto)', () => {
  it('クエリに関連するページだけを選び、ページ順に並べる', () => {
    const pages = pagesOf(
      'OSPFの基礎。リンクステート型の経路制御。OSPF OSPF',
      '休憩のページ。コーヒーの淹れ方。',
      'OSPFのLSAタイプ一覧。',
    )
    const built = buildContext(pages, { type: 'auto', query: 'OSPFについて教えて' })
    expect(built.pagesUsed).toEqual([1, 3])
  })

  it('一致ゼロなら空コンテキスト', () => {
    const pages = pagesOf('猫の飼い方', '犬の飼い方')
    const built = buildContext(pages, { type: 'auto', query: 'quantum entanglement' })
    expect(built.text).toBe('')
    expect(built.pagesUsed).toEqual([])
  })
})

describe('wrapAsSystemContext', () => {
  it('教材名と対象ページを含む', () => {
    const built = { text: '本文', pagesUsed: [1, 2], truncated: false }
    const wrapped = wrapAsSystemContext('ネットワーク教本', built)
    expect(wrapped).toContain('ネットワーク教本')
    expect(wrapped).toContain('1, 2')
    expect(wrapped).not.toContain('長さ制限')
  })

  it('切り詰め時は注記を付ける', () => {
    const built = { text: '本文', pagesUsed: [1], truncated: true }
    expect(wrapAsSystemContext('教材', built)).toContain('長さ制限')
  })
})
