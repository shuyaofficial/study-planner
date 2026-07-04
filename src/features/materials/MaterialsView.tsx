import { useEffect, useRef, useState } from 'react'
import type { Material, PageText } from '../../lib/types'
import { deleteMaterial, listMaterials, newId, saveMaterial } from '../../lib/db'
import { getActiveMaterialId, setActiveMaterialId } from '../../lib/settings'
import { extractPdf } from './pdfExtract'

type Progress = { done: number; total: number }

export default function MaterialsView() {
  const [materials, setMaterials] = useState<Material[]>([])
  const [activeId, setActiveId] = useState(() => getActiveMaterialId())
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const refreshSeq = useRef(0)

  useEffect(() => {
    void refresh()
  }, [])

  async function refresh() {
    const seq = ++refreshSeq.current
    const ms = await listMaterials()
    if (seq !== refreshSeq.current) return // 古い読み込みが新しい状態を上書きしない
    setMaterials(ms)
  }

  async function handleFile(file: File) {
    setError('')
    setProgress({ done: 0, total: 1 })
    try {
      const extracted = await extractPdf(file, (done, total) => setProgress({ done, total }))
      const material: Material = {
        id: newId(),
        name: file.name.replace(/\.pdf$/i, ''),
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
      if (!getActiveMaterialId()) {
        setActiveMaterialId(material.id)
        setActiveId(material.id)
      }
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDFの読み込みに失敗しました。')
    } finally {
      setProgress(null)
      if (fileRef.current) fileRef.current.value = ''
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
