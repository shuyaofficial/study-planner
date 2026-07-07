import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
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

interface StudyDB extends DBSchema {
  materials: { key: string; value: Material }
  pages: {
    key: [string, number]
    value: PageText
    indexes: { 'by-material': string }
  }
  pageImages: {
    key: [string, number]
    value: PageImage
    indexes: { 'by-material': string }
  }
  plans: { key: string; value: Plan; indexes: { 'by-material': string } }
  sessions: { key: string; value: ChatSession }
  messages: { key: string; value: ChatMessage; indexes: { 'by-session': string } }
  drillCourses: { key: string; value: DrillCourse }
  drillBatches: { key: string; value: DrillBatch; indexes: { 'by-course': string } }
  drillProblems: {
    key: string
    value: DrillProblem
    indexes: { 'by-batch': string; 'by-course': string }
  }
}

let dbPromise: Promise<IDBPDatabase<StudyDB>> | null = null

function getDb(): Promise<IDBPDatabase<StudyDB>> {
  if (!dbPromise) {
    dbPromise = openDB<StudyDB>('study-planner', 3, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('materials', { keyPath: 'id' })
          const pages = db.createObjectStore('pages', {
            keyPath: ['materialId', 'pageNumber'],
          })
          pages.createIndex('by-material', 'materialId')
          const plans = db.createObjectStore('plans', { keyPath: 'id' })
          plans.createIndex('by-material', 'materialId')
          db.createObjectStore('sessions', { keyPath: 'id' })
          const messages = db.createObjectStore('messages', { keyPath: 'id' })
          messages.createIndex('by-session', 'sessionId')
        }
        if (oldVersion < 2) {
          db.createObjectStore('drillCourses', { keyPath: 'id' })
          const batches = db.createObjectStore('drillBatches', { keyPath: 'id' })
          batches.createIndex('by-course', 'courseId')
          const problems = db.createObjectStore('drillProblems', { keyPath: 'id' })
          problems.createIndex('by-batch', 'batchId')
          problems.createIndex('by-course', 'courseId')
        }
        if (oldVersion < 3) {
          const pageImages = db.createObjectStore('pageImages', {
            keyPath: ['materialId', 'pageNumber'],
          })
          pageImages.createIndex('by-material', 'materialId')
        }
      },
    })
  }
  return dbPromise
}

export function newId(): string {
  return crypto.randomUUID()
}

/* --- 教材 --- */

export async function saveMaterial(material: Material, pages: PageText[]): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['materials', 'pages'], 'readwrite')
  const pageStore = tx.objectStore('pages')
  await Promise.all([
    tx.objectStore('materials').put(material),
    ...pages.map((page) => pageStore.put(page)),
    tx.done,
  ])
}

export async function saveImportedMaterial(
  material: Material,
  pages: PageText[],
  images: PageImage[],
): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['materials', 'pages', 'pageImages'], 'readwrite')
  const pageStore = tx.objectStore('pages')
  const imageStore = tx.objectStore('pageImages')
  await Promise.all([
    tx.objectStore('materials').put(material),
    ...pages.map((page) => pageStore.put(page)),
    ...images.map((image) => imageStore.put(image)),
    tx.done,
  ])
}

export async function listMaterials(): Promise<Material[]> {
  const db = await getDb()
  const all = await db.getAll('materials')
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

export async function getMaterial(id: string): Promise<Material | undefined> {
  const db = await getDb()
  return db.get('materials', id)
}

export async function deleteMaterial(id: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['materials', 'pages', 'plans', 'pageImages'], 'readwrite')
  await tx.objectStore('materials').delete(id)
  const pageKeys = await tx.objectStore('pages').index('by-material').getAllKeys(id)
  for (const key of pageKeys) {
    await tx.objectStore('pages').delete(key)
  }
  const planKeys = await tx.objectStore('plans').index('by-material').getAllKeys(id)
  for (const key of planKeys) {
    await tx.objectStore('plans').delete(key)
  }
  const imageKeys = await tx.objectStore('pageImages').index('by-material').getAllKeys(id)
  for (const key of imageKeys) {
    await tx.objectStore('pageImages').delete(key)
  }
  await tx.done
}

export async function getPages(
  materialId: string,
  startPage?: number,
  endPage?: number,
): Promise<PageText[]> {
  const db = await getDb()
  if (startPage !== undefined && endPage !== undefined) {
    const range = IDBKeyRange.bound([materialId, startPage], [materialId, endPage])
    return db.getAll('pages', range)
  }
  return db.getAllFromIndex('pages', 'by-material', materialId)
}

export async function getPageImage(
  materialId: string,
  pageNumber: number,
): Promise<PageImage | undefined> {
  const db = await getDb()
  return db.get('pageImages', [materialId, pageNumber])
}

export async function getPageImagesByMaterial(materialId: string): Promise<PageImage[]> {
  const db = await getDb()
  return db.getAllFromIndex('pageImages', 'by-material', materialId)
}

/* --- 計画 --- */

export async function savePlan(plan: Plan): Promise<void> {
  const db = await getDb()
  await db.put('plans', plan)
}

export async function listPlans(): Promise<Plan[]> {
  const db = await getDb()
  const all = await db.getAll('plans')
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

export async function deletePlan(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('plans', id)
}

/* --- チャットログ --- */

export async function saveSession(session: ChatSession): Promise<void> {
  const db = await getDb()
  await db.put('sessions', session)
}

export async function listSessions(): Promise<ChatSession[]> {
  const db = await getDb()
  const all = await db.getAll('sessions')
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function deleteSession(id: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['sessions', 'messages'], 'readwrite')
  await tx.objectStore('sessions').delete(id)
  const keys = await tx.objectStore('messages').index('by-session').getAllKeys(id)
  for (const key of keys) {
    await tx.objectStore('messages').delete(key)
  }
  await tx.done
}

export async function addMessage(message: ChatMessage): Promise<void> {
  const db = await getDb()
  await db.put('messages', message)
}

export async function getMessages(sessionId: string): Promise<ChatMessage[]> {
  const db = await getDb()
  const all = await db.getAllFromIndex('messages', 'by-session', sessionId)
  return all.sort((a, b) => a.timestamp - b.timestamp)
}

export async function getAllMessages(): Promise<ChatMessage[]> {
  const db = await getDb()
  const all = await db.getAll('messages')
  return all.sort((a, b) => a.timestamp - b.timestamp)
}

/* --- 演習 --- */

export async function saveDrillCourse(course: DrillCourse): Promise<void> {
  const db = await getDb()
  await db.put('drillCourses', course)
}

export async function listDrillCourses(): Promise<DrillCourse[]> {
  const db = await getDb()
  const all = await db.getAll('drillCourses')
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getDrillCourse(id: string): Promise<DrillCourse | undefined> {
  const db = await getDb()
  return db.get('drillCourses', id)
}

export async function deleteDrillCourse(id: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['drillCourses', 'drillBatches', 'drillProblems'], 'readwrite')
  await tx.objectStore('drillCourses').delete(id)
  const batchKeys = await tx.objectStore('drillBatches').index('by-course').getAllKeys(id)
  for (const key of batchKeys) {
    await tx.objectStore('drillBatches').delete(key)
  }
  const problemKeys = await tx.objectStore('drillProblems').index('by-course').getAllKeys(id)
  for (const key of problemKeys) {
    await tx.objectStore('drillProblems').delete(key)
  }
  await tx.done
}

export async function saveDrillBatch(batch: DrillBatch): Promise<void> {
  const db = await getDb()
  await db.put('drillBatches', batch)
}

export async function listBatchesByCourse(courseId: string): Promise<DrillBatch[]> {
  const db = await getDb()
  const all = await db.getAllFromIndex('drillBatches', 'by-course', courseId)
  return all.sort((a, b) => a.batchNumber - b.batchNumber)
}

export async function getBatch(id: string): Promise<DrillBatch | undefined> {
  const db = await getDb()
  return db.get('drillBatches', id)
}

export async function saveDrillProblem(problem: DrillProblem): Promise<void> {
  const db = await getDb()
  await db.put('drillProblems', problem)
}

export async function getProblemsByBatch(batchId: string): Promise<DrillProblem[]> {
  const db = await getDb()
  const all = await db.getAllFromIndex('drillProblems', 'by-batch', batchId)
  return all.sort((a, b) => a.indexInBatch - b.indexInBatch)
}

export async function getProblemsByCourse(courseId: string): Promise<DrillProblem[]> {
  const db = await getDb()
  return db.getAllFromIndex('drillProblems', 'by-course', courseId)
}

export async function saveBatchWithProblems(
  batch: DrillBatch,
  problems: DrillProblem[],
): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['drillBatches', 'drillProblems'], 'readwrite')
  const problemStore = tx.objectStore('drillProblems')
  await Promise.all([
    tx.objectStore('drillBatches').put(batch),
    ...problems.map((problem) => problemStore.put(problem)),
    tx.done,
  ])
}

/* --- エクスポート / インポート --- */

export interface LogExport {
  app: 'study-planner'
  version: 2
  exportedAt: string
  sessions: ChatSession[]
  messages: ChatMessage[]
  drillCourses?: DrillCourse[]
  drillBatches?: DrillBatch[]
  drillProblems?: DrillProblem[]
}

export async function exportLogs(): Promise<LogExport> {
  const db = await getDb()
  return {
    app: 'study-planner',
    version: 2,
    exportedAt: new Date().toISOString(),
    sessions: await db.getAll('sessions'),
    messages: await db.getAll('messages'),
    drillCourses: await db.getAll('drillCourses'),
    drillBatches: await db.getAll('drillBatches'),
    drillProblems: await db.getAll('drillProblems'),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isValidSession(value: unknown): value is ChatSession {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    (value.materialId === null || typeof value.materialId === 'string') &&
    typeof value.title === 'string' &&
    typeof value.model === 'string' &&
    (value.kind === 'chat' || value.kind === 'analysis') &&
    typeof value.createdAt === 'number' &&
    typeof value.updatedAt === 'number'
  )
}

function isValidMessage(value: unknown): value is ChatMessage {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.sessionId === 'string' &&
    (value.role === 'user' || value.role === 'assistant') &&
    typeof value.content === 'string' &&
    typeof value.timestamp === 'number'
  )
}

function isValidDrillCourse(value: unknown): value is DrillCourse {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.name === 'string' &&
    typeof value.totalProblems === 'number' &&
    typeof value.rounds === 'number' &&
    typeof value.batchSize === 'number' &&
    typeof value.createdAt === 'number' &&
    typeof value.updatedAt === 'number' &&
    (value.goalDate === null || typeof value.goalDate === 'string') &&
    typeof value.studyDaysPerWeek === 'number' &&
    (value.minutesPerProblem === null || typeof value.minutesPerProblem === 'number')
  )
}

function isValidDrillBatch(value: unknown): value is DrillBatch {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.courseId === 'string' &&
    typeof value.round === 'number' &&
    typeof value.batchNumber === 'number' &&
    typeof value.startProblemIndex === 'number' &&
    typeof value.startedAt === 'number' &&
    (value.finishedAt === null || typeof value.finishedAt === 'number') &&
    typeof value.elapsedMs === 'number' &&
    (value.status === 'input' || value.status === 'testing' || value.status === 'done')
  )
}

function isValidDrillProblem(value: unknown): value is DrillProblem {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.batchId === 'string' &&
    typeof value.courseId === 'string' &&
    typeof value.indexInBatch === 'number' &&
    typeof value.problemText === 'string' &&
    typeof value.aiExplanation === 'string' &&
    typeof value.understood === 'boolean' &&
    (value.correct === null || typeof value.correct === 'boolean') &&
    (value.answeredAt === null || typeof value.answeredAt === 'number')
  )
}

export async function importLogs(data: unknown): Promise<number> {
  if (
    !isRecord(data) ||
    data.app !== 'study-planner' ||
    !Array.isArray(data.sessions) ||
    !Array.isArray(data.messages)
  ) {
    throw new Error('学習手帳のエクスポートファイルではありません。')
  }
  // 演習ストアは任意（v1 エクスポートには存在しない）。
  const drillCoursesRaw = Array.isArray(data.drillCourses) ? data.drillCourses : []
  const drillBatchesRaw = Array.isArray(data.drillBatches) ? data.drillBatches : []
  const drillProblemsRaw = Array.isArray(data.drillProblems) ? data.drillProblems : []

  // 書き込みを始める前に全レコードを検証する（不正データでトランザクションを壊さない）
  const badSession = data.sessions.findIndex((s) => !isValidSession(s))
  if (badSession !== -1) {
    throw new Error(`インポートファイルの${badSession + 1}件目のセッションが壊れています。`)
  }
  const badMessage = data.messages.findIndex((m) => !isValidMessage(m))
  if (badMessage !== -1) {
    throw new Error(`インポートファイルの${badMessage + 1}件目のメッセージが壊れています。`)
  }
  const badCourse = drillCoursesRaw.findIndex((c) => !isValidDrillCourse(c))
  if (badCourse !== -1) {
    throw new Error(`インポートファイルの${badCourse + 1}件目の演習コースが壊れています。`)
  }
  const badBatch = drillBatchesRaw.findIndex((b) => !isValidDrillBatch(b))
  if (badBatch !== -1) {
    throw new Error(`インポートファイルの${badBatch + 1}件目の演習バッチが壊れています。`)
  }
  const badProblem = drillProblemsRaw.findIndex((p) => !isValidDrillProblem(p))
  if (badProblem !== -1) {
    throw new Error(`インポートファイルの${badProblem + 1}件目の演習問題が壊れています。`)
  }
  const sessions = data.sessions as ChatSession[]
  const messages = data.messages as ChatMessage[]
  const drillCourses = drillCoursesRaw as DrillCourse[]
  const drillBatches = drillBatchesRaw as DrillBatch[]
  const drillProblems = drillProblemsRaw as DrillProblem[]

  const db = await getDb()
  const tx = db.transaction(
    ['sessions', 'messages', 'drillCourses', 'drillBatches', 'drillProblems'],
    'readwrite',
  )
  const sessionStore = tx.objectStore('sessions')
  const messageStore = tx.objectStore('messages')
  const courseStore = tx.objectStore('drillCourses')
  const batchStore = tx.objectStore('drillBatches')
  const problemStore = tx.objectStore('drillProblems')
  await Promise.all([
    ...sessions.map((s) => sessionStore.put(s)),
    ...messages.map((m) => messageStore.put(m)),
    ...drillCourses.map((c) => courseStore.put(c)),
    ...drillBatches.map((b) => batchStore.put(b)),
    ...drillProblems.map((p) => problemStore.put(p)),
    tx.done,
  ])
  return sessions.length
}

export async function clearAllData(): Promise<void> {
  const db = await getDb()
  const stores = [
    'materials',
    'pages',
    'pageImages',
    'plans',
    'sessions',
    'messages',
    'drillCourses',
    'drillBatches',
    'drillProblems',
  ] as const
  const tx = db.transaction(stores, 'readwrite')
  for (const store of stores) {
    await tx.objectStore(store).clear()
  }
  await tx.done
}
