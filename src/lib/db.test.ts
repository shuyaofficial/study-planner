import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addMessage,
  clearAllData,
  deleteDrillCourse,
  deleteMaterial,
  deleteSession,
  exportLogs,
  getBatch,
  getDrillCourse,
  getMessages,
  getPageImage,
  getPageImagesByMaterial,
  getPages,
  getProblemsByBatch,
  getProblemsByCourse,
  importLogs,
  listBatchesByCourse,
  listDrillCourses,
  listMaterials,
  listPlans,
  listSessions,
  newId,
  saveBatchWithProblems,
  saveDrillCourse,
  saveImportedMaterial,
  saveMaterial,
  savePlan,
  saveSession,
} from './db'
import type {
  ChatMessage,
  ChatSession,
  DrillBatch,
  DrillCourse,
  DrillProblem,
  Material,
  PageImage,
  PageText,
  Plan,
} from './types'

function makeMaterial(id: string, name = '教材'): Material {
  return { id, name, pageCount: 3, chapters: [], createdAt: Date.now() }
}

function makePages(materialId: string): PageText[] {
  return [1, 2, 3].map((n) => ({ materialId, pageNumber: n, text: `page ${n}` }))
}

function makeImages(materialId: string): PageImage[] {
  return [1, 2].map((n) => ({ materialId, pageNumber: n, jpegBase64: `img${n}` }))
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

function makeCourse(id: string, updatedAt = Date.now()): DrillCourse {
  return {
    id,
    name: '基本情報 午前',
    totalProblems: 700,
    rounds: 2,
    batchSize: 10,
    createdAt: updatedAt,
    updatedAt,
    goalDate: null,
    studyDaysPerWeek: 7,
    minutesPerProblem: null,
  }
}

function makeBatch(id: string, courseId: string, batchNumber = 1): DrillBatch {
  return {
    id,
    courseId,
    round: 1,
    batchNumber,
    startProblemIndex: (batchNumber - 1) * 10 + 1,
    startedAt: Date.now(),
    finishedAt: null,
    elapsedMs: 0,
    status: 'input',
  }
}

function makeProblem(id: string, batchId: string, courseId: string, indexInBatch: number): DrillProblem {
  return {
    id,
    batchId,
    courseId,
    indexInBatch,
    problemText: `問題 ${indexInBatch}`,
    aiExplanation: '',
    understood: false,
    correct: null,
    answeredAt: null,
  }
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

describe('OCR取り込み教材 + ページ画像', () => {
  it('saveImportedMaterialで教材・ページ・画像を一括保存できる', async () => {
    const material = makeMaterial('m1')
    await saveImportedMaterial(material, makePages('m1'), makeImages('m1'))

    expect(await listMaterials()).toHaveLength(1)
    expect(await getPages('m1')).toHaveLength(3)
    expect(await getPageImagesByMaterial('m1')).toHaveLength(2)
    expect((await getPageImage('m1', 1))?.jpegBase64).toBe('img1')
    expect(await getPageImage('m1', 3)).toBeUndefined()
  })

  it('教材削除でページ画像も消える（別教材の画像は無傷）', async () => {
    await saveImportedMaterial(makeMaterial('m1'), makePages('m1'), makeImages('m1'))
    await saveImportedMaterial(makeMaterial('m2'), makePages('m2'), makeImages('m2'))

    await deleteMaterial('m1')

    expect(await getPageImagesByMaterial('m1')).toHaveLength(0)
    expect(await getPageImage('m1', 1)).toBeUndefined()
    expect(await getPageImagesByMaterial('m2')).toHaveLength(2)
  })

  it('clearAllDataでページ画像も消える', async () => {
    await saveImportedMaterial(makeMaterial('m1'), makePages('m1'), makeImages('m1'))
    await clearAllData()
    expect(await getPageImagesByMaterial('m1')).toHaveLength(0)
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

describe('演習（drill）', () => {
  it('コース・バッチ・問題の保存と取得ができる', async () => {
    await saveDrillCourse(makeCourse('c1'))
    await saveBatchWithProblems(makeBatch('b1', 'c1'), [
      makeProblem('p1', 'b1', 'c1', 0),
      makeProblem('p2', 'b1', 'c1', 1),
    ])

    expect(await listDrillCourses()).toHaveLength(1)
    expect((await getDrillCourse('c1'))?.name).toBe('基本情報 午前')
    expect((await getBatch('b1'))?.courseId).toBe('c1')

    const byBatch = await getProblemsByBatch('b1')
    expect(byBatch.map((p) => p.indexInBatch)).toEqual([0, 1])
    expect(await getProblemsByCourse('c1')).toHaveLength(2)
  })

  it('コース一覧は updatedAt 降順、バッチ一覧は batchNumber 昇順', async () => {
    await saveDrillCourse(makeCourse('old', 1000))
    await saveDrillCourse(makeCourse('new', 2000))
    expect((await listDrillCourses()).map((c) => c.id)).toEqual(['new', 'old'])

    await saveBatchWithProblems(makeBatch('b2', 'new', 2), [])
    await saveBatchWithProblems(makeBatch('b1', 'new', 1), [])
    expect((await listBatchesByCourse('new')).map((b) => b.batchNumber)).toEqual([1, 2])
  })

  it('コース削除でバッチと問題もカスケード削除される', async () => {
    await saveDrillCourse(makeCourse('c1'))
    await saveBatchWithProblems(makeBatch('b1', 'c1'), [
      makeProblem('p1', 'b1', 'c1', 0),
      makeProblem('p2', 'b1', 'c1', 1),
    ])
    // 別コースは残す
    await saveDrillCourse(makeCourse('c2'))
    await saveBatchWithProblems(makeBatch('b2', 'c2'), [makeProblem('p3', 'b2', 'c2', 0)])

    await deleteDrillCourse('c1')

    expect(await getDrillCourse('c1')).toBeUndefined()
    expect(await listBatchesByCourse('c1')).toHaveLength(0)
    expect(await getProblemsByCourse('c1')).toHaveLength(0)
    // 別コースは無傷
    expect(await getDrillCourse('c2')).toBeDefined()
    expect(await getProblemsByCourse('c2')).toHaveLength(1)
  })
})

describe('export / import', () => {
  it('ラウンドトリップできる', async () => {
    await saveSession(makeSession('s1'))
    await addMessage({ id: 'msg1', sessionId: 's1', role: 'user', content: 'こんにちは', timestamp: 1 })

    const dump = await exportLogs()
    expect(dump.app).toBe('study-planner')
    expect(dump.version).toBe(2)
    expect(dump.sessions).toHaveLength(1)
    expect(dump.messages).toHaveLength(1)

    await clearAllData()
    expect(await listSessions()).toHaveLength(0)

    const count = await importLogs(dump)
    expect(count).toBe(1)
    expect(await listSessions()).toHaveLength(1)
    expect((await getMessages('s1'))[0].content).toBe('こんにちは')
  })

  it('演習ストアも含めてラウンドトリップできる', async () => {
    await saveSession(makeSession('s1'))
    await saveDrillCourse(makeCourse('c1'))
    await saveBatchWithProblems(makeBatch('b1', 'c1'), [
      makeProblem('p1', 'b1', 'c1', 0),
      makeProblem('p2', 'b1', 'c1', 1),
    ])

    const dump = await exportLogs()
    expect(dump.drillCourses).toHaveLength(1)
    expect(dump.drillBatches).toHaveLength(1)
    expect(dump.drillProblems).toHaveLength(2)

    await clearAllData()
    expect(await listDrillCourses()).toHaveLength(0)

    await importLogs(dump)
    expect(await listDrillCourses()).toHaveLength(1)
    expect((await getBatch('b1'))?.courseId).toBe('c1')
    expect(await getProblemsByBatch('b1')).toHaveLength(2)
  })

  it('演習配列のない v1 形式のエクスポートも問題なくインポートできる', async () => {
    const v1Dump = { app: 'study-planner', version: 1, sessions: [], messages: [] }
    await expect(importLogs(v1Dump)).resolves.toBe(0)
    expect(await listDrillCourses()).toHaveLength(0)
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
