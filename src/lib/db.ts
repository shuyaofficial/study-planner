import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ChatMessage, ChatSession, Material, PageText, Plan } from './types'

interface StudyDB extends DBSchema {
  materials: { key: string; value: Material }
  pages: {
    key: [string, number]
    value: PageText
    indexes: { 'by-material': string }
  }
  plans: { key: string; value: Plan; indexes: { 'by-material': string } }
  sessions: { key: string; value: ChatSession }
  messages: { key: string; value: ChatMessage; indexes: { 'by-session': string } }
}

let dbPromise: Promise<IDBPDatabase<StudyDB>> | null = null

function getDb(): Promise<IDBPDatabase<StudyDB>> {
  if (!dbPromise) {
    dbPromise = openDB<StudyDB>('study-planner', 1, {
      upgrade(db) {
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
  const tx = db.transaction(['materials', 'pages', 'plans'], 'readwrite')
  await tx.objectStore('materials').delete(id)
  const pageKeys = await tx.objectStore('pages').index('by-material').getAllKeys(id)
  for (const key of pageKeys) {
    await tx.objectStore('pages').delete(key)
  }
  const planKeys = await tx.objectStore('plans').index('by-material').getAllKeys(id)
  for (const key of planKeys) {
    await tx.objectStore('plans').delete(key)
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

/* --- エクスポート / インポート --- */

export interface LogExport {
  app: 'study-planner'
  version: 1
  exportedAt: string
  sessions: ChatSession[]
  messages: ChatMessage[]
}

export async function exportLogs(): Promise<LogExport> {
  const db = await getDb()
  return {
    app: 'study-planner',
    version: 1,
    exportedAt: new Date().toISOString(),
    sessions: await db.getAll('sessions'),
    messages: await db.getAll('messages'),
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

export async function importLogs(data: unknown): Promise<number> {
  if (
    !isRecord(data) ||
    data.app !== 'study-planner' ||
    !Array.isArray(data.sessions) ||
    !Array.isArray(data.messages)
  ) {
    throw new Error('学習手帳のエクスポートファイルではありません。')
  }
  // 書き込みを始める前に全レコードを検証する（不正データでトランザクションを壊さない）
  const badSession = data.sessions.findIndex((s) => !isValidSession(s))
  if (badSession !== -1) {
    throw new Error(`インポートファイルの${badSession + 1}件目のセッションが壊れています。`)
  }
  const badMessage = data.messages.findIndex((m) => !isValidMessage(m))
  if (badMessage !== -1) {
    throw new Error(`インポートファイルの${badMessage + 1}件目のメッセージが壊れています。`)
  }
  const sessions = data.sessions as ChatSession[]
  const messages = data.messages as ChatMessage[]

  const db = await getDb()
  const tx = db.transaction(['sessions', 'messages'], 'readwrite')
  const sessionStore = tx.objectStore('sessions')
  const messageStore = tx.objectStore('messages')
  await Promise.all([
    ...sessions.map((s) => sessionStore.put(s)),
    ...messages.map((m) => messageStore.put(m)),
    tx.done,
  ])
  return sessions.length
}

export async function clearAllData(): Promise<void> {
  const db = await getDb()
  const stores = ['materials', 'pages', 'plans', 'sessions', 'messages'] as const
  const tx = db.transaction(stores, 'readwrite')
  for (const store of stores) {
    await tx.objectStore(store).clear()
  }
  await tx.done
}
