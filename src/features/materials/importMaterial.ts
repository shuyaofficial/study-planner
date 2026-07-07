import type { ParsedBundle } from '../../lib/materialBundle'
import { parseMaterialBundle } from '../../lib/materialBundle'
import { newId, saveImportedMaterial } from '../../lib/db'
import type { Material, PageImage, PageText } from '../../lib/types'

// OCR索引バンドルからDB保存用の教材/ページ/画像を組み立てる（純関数・副作用なし）。
export function buildMaterialFromBundle(
  parsed: ParsedBundle,
  sourceDir?: string,
): { material: Material; pages: PageText[]; images: PageImage[] } {
  const material: Material = {
    id: newId(),
    name: parsed.name,
    pageCount: parsed.pageCount,
    chapters: parsed.chapters,
    createdAt: Date.now(),
    source: 'ocr-index',
    ...(sourceDir ? { sourceDir } : {}),
  }
  const pages: PageText[] = parsed.pages.map((page) => ({
    materialId: material.id,
    pageNumber: page.pageNumber,
    text: page.text,
    lowText: page.lowText,
  }))
  const images: PageImage[] = parsed.images.map((image) => ({
    materialId: material.id,
    pageNumber: image.pageNumber,
    jpegBase64: image.jpegBase64,
  }))
  return { material, pages, images }
}

// バンドルをDBへ保存し、作成した教材を返す。
export async function importBundle(parsed: ParsedBundle, sourceDir?: string): Promise<Material> {
  const { material, pages, images } = buildMaterialFromBundle(parsed, sourceDir)
  await saveImportedMaterial(material, pages, images)
  return material
}

// ローカルCLIモード（npm run local）でのみ同一オリジンに立つブリッジ。
// 公開版（静的ホスティング）では /library 等が存在せず404になるため、その判定に使う。

export interface LibraryEntry {
  dir: string
  name: string
  pageCount: number
}

export async function isBridgeAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/library')
    return res.ok
  } catch {
    return false
  }
}

export async function fetchLibrary(): Promise<LibraryEntry[]> {
  const res = await fetch('/library')
  if (!res.ok) {
    throw new Error('ローカルブリッジから本棚一覧を取得できませんでした。')
  }
  return (await res.json()) as LibraryEntry[]
}

export async function fetchBundleFromDir(dir: string): Promise<ParsedBundle> {
  const res = await fetch(`/material?dir=${encodeURIComponent(dir)}`)
  if (!res.ok) {
    throw new Error('ローカルブリッジから教材バンドルを取得できませんでした。')
  }
  const data: unknown = await res.json()
  return parseMaterialBundle(data)
}
