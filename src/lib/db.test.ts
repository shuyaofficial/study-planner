import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addMessage,
  clearAllData,
  deleteMaterial,
  deleteSession,
  exportLogs,
  getMessages,
  getPages,
  importLogs,
  listMaterials,
  listPlans,
  listSessions,
  newId,
  saveMaterial,
  savePlan,
  saveSession,
} from './db'
import type { ChatMessage, ChatSession, Material, PageText, Plan } from './types'

function makeMaterial(id: string, name = '教材'): Material {
  return { id, name, pageCount: 3, chapters: [], createdAt: Date.now() }
}

function makePages(materialId: string): PageText[] {
  return [1, 2, 3].map((n) => ({ materialId, pageNumber: n, text: `page ${n}` }))
}

function makePlan(id: string, materialId: string): Plan {
  return {
    id,
    materialId,
    startDate: '2026-07-01',
    totalDays: 10,
    rounds: 1,
    minutesPerDay: 60,
    studyDaysPerWeek: 7,
    items: [],
    createdAt: Date.now(),
  }
}

function makeSession(id: string): ChatSession {
  const now = Date.now()
  return { id, materialId: null, title: 'テスト', model: 'claude-sonnet-5', kind: 'chat', createdAt: now, updatedAt: now }
}

beforeEach(async () => {
  await clearAllData()
})

describe('materials + pages', () => {
  it('保存・一覧・ページ範囲取得ができる', async () => {
    const material = makeMaterial('m1')
    await saveMaterial(material, makePages('m1'))
    expect(await listMaterials()).toHaveLength(1)

    const range = await getPages('m1', 2, 3)
    expect(range.map((p) => p.pageNumber)).toEqual([2, 3])

    const all = await getPages('m1')
    expect(all).toHaveLength(3)
  })

  it('教材削除でページと計画も消える', async () => {
    await saveMaterial(makeMaterial('m1'), makePages('m1'))
    await savePlan(makePlan('p1', 'm1'))
    await deleteMaterial('m1')
    expect(await listMaterials()).toHaveLength(0)
    expect(await getPages('m1')).toHaveLength(0)
    expect(await listPlans()).toHaveLength(0)
  })
})

describe('sessions + messages', () => {
  it('メッセージがタイムスタンプ順に取得できる', async () => {
    await saveSession(makeSession('s1'))
    const messages: ChatMessage[] = [
      { id: newId(), sessionId: 's1', role: 'assistant', content: '答え', timestamp: 2000 },
      { id: newId(), sessionId: 's1', role: 'user', content: '質問', timestamp: 1000 },
    ]
    for (const m of messages) await addMessage(m)

    const got = await getMessages('s1')
    expect(got.map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('セッション削除でメッセージも消える', async () => {
    await saveSession(makeSession('s1'))
    await addMessage({ id: newId(), sessionId: 's1', role: 'user', content: 'q', timestamp: 1 })
    await deleteSession('s1')
    expect(await listSessions()).toHaveLength(0)
    expect(await getMessages('s1')).toHaveLength(0)
  })
})

describe('export / import', () => {
  it('ラウンドトリップできる', async () => {
    await saveSession(makeSession('s1'))
    await addMessage({ id: 'msg1', sessionId: 's1', role: 'user', content: 'こんにちは', timestamp: 1 })

    const dump = await exportLogs()
    expect(dump.app).toBe('study-planner')
    expect(dump.sessions).toHaveLength(1)
    expect(dump.messages).toHaveLength(1)

    await clearAllData()
    expect(await listSessions()).toHaveLength(0)

    const count = await importLogs(dump)
    expect(count).toBe(1)
    expect(await listSessions()).toHaveLength(1)
    expect((await getMessages('s1'))[0].content).toBe('こんにちは')
  })

  it('不正なデータは拒否する', async () => {
    const bogus = { app: 'other', version: 1, exportedAt: '', sessions: [], messages: [] }
    await expect(importLogs(bogus)).rejects.toThrow(/エクスポートファイル/)
  })

  it('壊れたセッションレコードは書き込み前に拒否する', async () => {
    const dump = {
      app: 'study-planner',
      version: 1,
      exportedAt: '',
      sessions: [{ id: '' }],
      messages: [],
    }
    await expect(importLogs(dump)).rejects.toThrow(/1件目のセッション/)
    expect(await listSessions()).toHaveLength(0)
  })

  it('壊れたメッセージレコードは書き込み前に拒否する', async () => {
    const dump = {
      app: 'study-planner',
      version: 1,
      exportedAt: '',
      sessions: [makeSession('s1')],
      messages: [{ id: 'm1', sessionId: 's1', role: 'robot', content: 1, timestamp: 'x' }],
    }
    await expect(importLogs(dump)).rejects.toThrow(/1件目のメッセージ/)
    expect(await listSessions()).toHaveLength(0)
  })
})
