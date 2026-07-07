import { describe, expect, it } from 'vitest'
import { buildDrillPrompt, DEFAULT_TUTOR_PERSONA } from './persona'

describe('DEFAULT_TUTOR_PERSONA', () => {
  it('初学者専任・仕組みからの解説・誤答理由・専門用語補足・Markdown整形を指示する', () => {
    expect(DEFAULT_TUTOR_PERSONA).toContain('初学者専任')
    expect(DEFAULT_TUTOR_PERSONA).toContain('知識ゼロ')
    expect(DEFAULT_TUTOR_PERSONA).toContain('誤答')
    expect(DEFAULT_TUTOR_PERSONA).toContain('専門用語')
    expect(DEFAULT_TUTOR_PERSONA).toContain('Markdown')
  })
})

describe('buildDrillPrompt', () => {
  it('固定指示のフレーズを必ず含む', () => {
    const prompt = buildDrillPrompt('問1. 1+1は？ ア.1 イ.2 ウ.3')
    expect(prompt).toContain('この問題を知識ゼロでもわかりやすく説明して、間違いの選択肢の理由も添えて。')
  })

  it('渡された問題文をそのまま含む', () => {
    const problemText = '問1. 次のうち正しいものはどれか。\nア. A\nイ. B'
    const prompt = buildDrillPrompt(problemText)
    expect(prompt).toContain(problemText)
  })

  it('空文字でも固定指示を含む一貫した文字列を返す', () => {
    const prompt = buildDrillPrompt('')
    expect(prompt).toContain('この問題を知識ゼロでもわかりやすく説明して、間違いの選択肢の理由も添えて。')
    expect(typeof prompt).toBe('string')
  })

  it('空白のみの入力はトリムされる', () => {
    const prompt = buildDrillPrompt('   \n\t  ')
    expect(prompt).toContain('この問題を知識ゼロでもわかりやすく説明して、間違いの選択肢の理由も添えて。')
    expect(prompt.trim().endsWith('---')).toBe(true)
  })
})
