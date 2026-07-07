import { useEffect, useRef, useState } from 'react'
import type { Material, PageText } from '../../lib/types'
import { deleteMaterial, listMaterials, newId, saveMaterial } from '../../lib/db'
import { getActiveMaterialId, setActiveMaterialId } from '../../lib/settings'
import { extractPdf, type ExtractedPdf } from './pdfExtract'
import {
  fetchBundleFromDir,
  fetchLibrary,
  importBundle,
  isBridgeAvailable,
  type LibraryEntry,
} from './importMaterial'
import { parseMaterialBundle } from '../../lib/materialBundle'

type Progress = { done: number; total: number }

// この文字数未満なら「文字がほぼ取り出せない＝画像スキャンPDF」とみなす閾値。
const SCANNED_PDF_CHAR_THRESHOLD = 20

interface PendingScannedPdf {
  fileName: string
  extracted: ExtractedPdf
}

export default function MaterialsView() {
  const [materials, setMaterials] = useState<Material[]>([])
  const [activeId, setActiveId] = useState(() => getActiveMaterialId())
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState('')
  const [pendingScanned, setPendingScanned] = useState<PendingScannedPdf | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const refreshSeq = useRef(0)

  const [bridgeAvailable, setBridgeAvailable] = useState(false)
  const [library, setLibrary] = useState<LibraryEntry[]>([])
  const [libraryError, setLibraryError] = useState('')
  const [importBusyDir, setImportBusyDir] = useState('')
  const [bundleError, setBundleError] = useState('')
  const bundleFileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void refresh()
    void (async () => {
      const available = await isBridgeAvailable()
      setBridgeAvailable(available)
      if (available) {
        try {
          setLibrary(await fetchLibrary())
        } catch (e) {
          setLibraryError(e instanceof Error ? e.message : '本棚一覧の取得に失敗しました。')
        }
      }
    })()
  }, [])

  async function refresh() {
    const seq = ++refreshSeq.current
    const ms = await listMaterials()
    if (seq !== refreshSeq.current) return // 古い読み込みが新しい状態を上書きしない
    setMaterials(ms)
  }

  function activateIfFirst(materialId: string) {
    if (!getActiveMaterialId()) {
      setActiveMaterialId(materialId)
      setActiveId(materialId)
    }
  }

  async function saveExtractedPdf(fileName: string, extracted: ExtractedPdf) {
    const material: Material = {
      id: newId(),
      name: fileName.replace(/\.pdf$/i, ''),
      pageCount: extracted.pageCount,
      chapters: extracted.chapters,
      createdAt: Date.now(),
    }
    const pages: PageText[] = extracted.pageTexts.map((text, i) => ({
      materialId: material.id,
      pageNumber: i + 1,
      text,
    }))
    await saveMaterial(material, pages)
    activateIfFirst(material.id)
    await refresh()
  }

  async function handleFile(file: File) {
    setError('')
    setPendingScanned(null)
    setProgress({ done: 0, total: 1 })
    try {
      const extracted = await extractPdf(file, (done, total) => setProgress({ done, total }))
      if (extracted.extractedChars < SCANNED_PDF_CHAR_THRESHOLD) {
        // 画像スキャンPDF: 空のまま自動保存せず、OCR索引インポートへ誘導する。
        setPendingScanned({ fileName: file.name, extracted })
        return
      }
      await saveExtractedPdf(file.name, extracted)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDFの読み込みに失敗しました。')
    } finally {
      setProgress(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function handleSaveEmptyAnyway() {
    if (!pendingScanned) return
    try {
      await saveExtractedPdf(pendingScanned.fileName, pendingScanned.extracted)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDFの保存に失敗しました。')
    } finally {
      setPendingScanned(null)
    }
  }

  async function handleDelete(material: Material) {
    if (!window.confirm(`「${material.name}」を削除しますか？ 関連する計画も削除されます。`)) return
    await deleteMaterial(material.id)
    if (activeId === material.id) {
      setActiveMaterialId('')
      setActiveId('')
    }
    await refresh()
  }

  function handleActivate(id: string) {
    setActiveMaterialId(id)
    setActiveId(id)
  }

  async function handleBundleFile(file: File) {
    setBundleError('')
    try {
      const text = await file.text()
      const data: unknown = JSON.parse(text)
      const parsed = parseMaterialBundle(data)
      const material = await importBundle(parsed)
      activateIfFirst(material.id)
      await refresh()
    } catch (e) {
      setBundleError(e instanceof Error ? e.message : 'バンドルファイルの取り込みに失敗しました。')
    } finally {
      if (bundleFileRef.current) bundleFileRef.current.value = ''
    }
  }

  async function handleImportFromLibrary(entry: LibraryEntry) {
    setLibraryError('')
    setImportBusyDir(entry.dir)
    try {
      const parsed = await fetchBundleFromDir(entry.dir)
      const material = await importBundle(parsed, entry.dir)
      activateIfFirst(material.id)
      await refresh()
    } catch (e) {
      setLibraryError(e instanceof Error ? e.message : '本の取り込みに失敗しました。')
    } finally {
      setImportBusyDir('')
    }
  }

  return (
    <div>
      <section className="section">
        <h2>教材を追加</h2>
        <div className="card">
          <p className="note" style={{ marginTop: 0 }}>
            教材PDFを選ぶと、ページ数・目次・本文テキストをこの端末内で解析します。
            ファイルが外部にアップロードされることはありません。
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            aria-label="教材PDFを選択"
            disabled={progress !== null}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void handleFile(file)
            }}
          />
          {progress && (
            <p className="note" aria-live="polite">
              解析中… {progress.done} / {progress.total} ページ
            </p>
          )}
          {error && <p className="error-note">{error}</p>}

          {pendingScanned && (
            <div className="error-note" style={{ marginTop: 'var(--space-2)' }}>
              <p style={{ margin: 0 }}>
                このPDFは画像スキャンのため文字を取り出せません。
                AIに読ませるにはOCR索引を取り込んでください（下の「OCR索引をインポート」）。
              </p>
              <div style={{ marginTop: 'var(--space-2)', display: 'flex', gap: '0.5em' }}>
                <button type="button" className="btn btn-ghost" onClick={() => void handleSaveEmptyAnyway()}>
                  空のまま保存
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setPendingScanned(null)}>
                  キャンセル
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="section">
        <h2>OCR索引をインポート</h2>
        <div className="card">
          <p className="note" style={{ marginTop: 0 }}>
            画像スキャンPDFはOCR索引（教材バンドル）から取り込むと、本文検索やAIチャットに使えます。
          </p>

          <h3 style={{ fontSize: 'var(--text-base)', marginBottom: 'var(--space-1)' }}>バンドルファイル</h3>
          <input
            ref={bundleFileRef}
            type="file"
            accept="application/json,.json"
            aria-label="教材バンドルファイルを選択"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void handleBundleFile(file)
            }}
          />
          {bundleError && <p className="error-note">{bundleError}</p>}

          <h3
            style={{
              fontSize: 'var(--text-base)',
              marginTop: 'var(--space-3)',
              marginBottom: 'var(--space-1)',
            }}
          >
            ローカルフォルダ（ブリッジ）
          </h3>
          {bridgeAvailable ? (
            <>
              {library.length === 0 ? (
                <p className="note">本棚に取り込める本が見つかりません。</p>
              ) : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {library.map((entry) => (
                    <li
                      key={entry.dir}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5em',
                        padding: 'var(--space-1) 0',
                        borderBottom: '1px solid var(--rule)',
                      }}
                    >
                      <span>
                        {entry.name}
                        <span className="note" style={{ marginLeft: '0.5em' }}>
                          {entry.pageCount}p
                        </span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={importBusyDir !== ''}
                        onClick={() => void handleImportFromLibrary(entry)}
                      >
                        {importBusyDir === entry.dir ? '取込中…' : '取り込む'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {libraryError && <p className="error-note">{libraryError}</p>}
            </>
          ) : (
            <p className="note">
              ローカルCLIモード（<code>npm run local</code>）で開くと、本のフォルダから直接取り込めます。
              公開版ではバンドルファイルをご利用ください。
            </p>
          )}
        </div>
      </section>

      <section className="section">
        <h2>教材一覧</h2>
        {materials.length === 0 ? (
          <div className="empty-state">
            <p>まだ教材がありません。上のフォームからPDFを追加してください。</p>
          </div>
        ) : (
          <table className="ruled-table">
            <thead>
              <tr>
                <th>教材名</th>
                <th>ページ</th>
                <th>章</th>
                <th>追加日</th>
                <th aria-label="操作"></th>
              </tr>
            </thead>
            <tbody>
              {materials.map((m) => (
                <tr key={m.id}>
                  <td>
                    {m.name}
                    {m.source === 'ocr-index' && (
                      <span
                        style={{
                          marginLeft: '0.5em',
                          fontSize: 'var(--text-sm)',
                          background: 'var(--accent-cyan)',
                          padding: '0 0.4em',
                          borderRadius: '4px',
                        }}
                      >
                        OCR取込
                      </span>
                    )}
                    {activeId === m.id && (
                      <span
                        style={{
                          marginLeft: '0.5em',
                          fontSize: 'var(--text-sm)',
                          background: 'var(--marker)',
                          padding: '0 0.4em',
                          borderRadius: '4px',
                        }}
                      >
                        使用中
                      </span>
                    )}
                  </td>
                  <td>{m.pageCount}p</td>
                  <td>{m.chapters.length > 0 ? `${m.chapters.length}章` : '目次なし'}</td>
                  <td>{new Date(m.createdAt).toLocaleDateString('ja-JP')}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {activeId !== m.id && (
                      <button type="button" className="btn btn-ghost" onClick={() => handleActivate(m.id)}>
                        使う
                      </button>
                    )}
                    <button type="button" className="btn btn-danger" onClick={() => void handleDelete(m)}>
                      削除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
