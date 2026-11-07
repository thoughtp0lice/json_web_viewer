'use client'

import { useState, useEffect } from 'react'
import styles from './CodeDiffViewer.module.css'

interface CodeDiffViewerProps {
  filePath: string
  sampleIndex: number
  record?: any
}

// Walk a JSON-like object collecting all field paths (e.g.
// "info.foo", "input_chat[0].content"). Mirrors the helper in
// JsonlViewer so this component can offer an override dropdown
// without depending on the parent's internal state.
function extractAllFieldPaths(obj: any, prefix: string = ''): string[] {
  const paths: string[] = []
  if (obj === null || obj === undefined) return paths
  if (typeof obj !== 'object') return paths
  if (Array.isArray(obj)) {
    if (obj.length > 0) {
      paths.push(...extractAllFieldPaths(obj[0], prefix + '[0]'))
    }
    return paths
  }
  for (const key of Object.keys(obj)) {
    if (key.startsWith('_')) continue
    const fullPath = prefix ? `${prefix}.${key}` : key
    paths.push(fullPath)
    paths.push(...extractAllFieldPaths(obj[key], fullPath))
  }
  return paths
}

interface DiffStats {
  format: string
  diff_content: string
  original_lines: number
  edited_lines: number
  removed_lines: number
  added_lines: number
  overlap_ratio: number
}


const API_BASE = 'http://localhost:8000'

export default function CodeDiffViewer({ filePath, sampleIndex, record }: CodeDiffViewerProps) {
  const [diffData, setDiffData] = useState<DiffStats | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [format, setFormat] = useState<'unidiff' | 'html'>('unidiff')
  const [ignoreWhitespace, setIgnoreWhitespace] = useState<boolean>(false)
  const [originalField, setOriginalField] = useState<string>('')
  const [editedField, setEditedField] = useState<string>('')

  const availableFields = record ? extractAllFieldPaths(record).sort() : []

  useEffect(() => {
    if (!filePath) return

    const controller = new AbortController()

    setLoading(true)
    setError(null)

    const params = new URLSearchParams({
      file_path: filePath,
      sample_index: sampleIndex.toString(),
      clean_code: 'true',
      format: format,
      ignore_whitespace: ignoreWhitespace ? 'true' : 'false',
    })
    if (originalField) params.set('original_field', originalField)
    if (editedField) params.set('edited_field', editedField)

    fetch(`${API_BASE}/api/code/diff?${params}`, {
      method: 'POST',
      signal: controller.signal,
    })
      .then(res => {
        if (!res.ok) {
          return res.json().then(data => {
            throw new Error(data.detail || `HTTP ${res.status}`)
          })
        }
        return res.json()
      })
      .then(data => {
        setDiffData(data)
        setLoading(false)
      })
      .catch(err => {
        if (err.name === 'AbortError') return
        setError(err.message)
        setLoading(false)
      })

    return () => controller.abort()
  }, [filePath, sampleIndex, format, ignoreWhitespace, originalField, editedField])

  return (
    <div className={styles.container}>
      <div className={styles.controls}>
        <div className={styles.controlGroup}>
          <label className={styles.label}>Format:</label>
          <button
            onClick={() => setFormat('unidiff')}
            className={`${styles.button} ${format === 'unidiff' ? styles.buttonActive : ''}`}
          >
            Unified Diff
          </button>
          <button
            onClick={() => setFormat('html')}
            className={`${styles.button} ${format === 'html' ? styles.buttonActive : ''}`}
          >
            HTML Diff
          </button>
          <button
            onClick={() => setIgnoreWhitespace(!ignoreWhitespace)}
            className={`${styles.button} ${ignoreWhitespace ? styles.buttonActive : ''}`}
            title="Treat lines that differ only in whitespace as equal (like git diff -w)"
          >
            {ignoreWhitespace ? '✓ Ignore Whitespace' : 'Ignore Whitespace'}
          </button>
        </div>

      </div>

      {availableFields.length > 0 && (
        <div className={styles.controls}>
          <div className={styles.controlGroup}>
            <label className={styles.label}>Original:</label>
            <select
              value={originalField}
              onChange={(e) => setOriginalField(e.target.value)}
              className={styles.button}
              style={{ maxWidth: 220 }}
              title="Override the source of the original code (default: extract from input_chat)"
            >
              <option value="">auto (input_chat)</option>
              {availableFields.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
            <label className={styles.label}>Edited:</label>
            <select
              value={editedField}
              onChange={(e) => setEditedField(e.target.value)}
              className={styles.button}
              style={{ maxWidth: 220 }}
              title="Override the source of the edited code (default: extract from output_message)"
            >
              <option value="">auto (output_message)</option>
              {availableFields.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
            {(originalField || editedField) && (
              <button
                onClick={() => { setOriginalField(''); setEditedField('') }}
                className={styles.button}
                title="Clear field overrides"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      {diffData && !loading && !error && (
        <div className={styles.stats}>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Original Lines:</span>
            <span className={styles.statValue}>{diffData.original_lines}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Edited Lines:</span>
            <span className={styles.statValue}>{diffData.edited_lines}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Removed:</span>
            <span className={styles.statValue} style={{ color: '#d73a49' }}>
              -{diffData.removed_lines}
            </span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Added:</span>
            <span className={styles.statValue} style={{ color: '#28a745' }}>
              +{diffData.added_lines}
            </span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Overlap Ratio:</span>
            <span className={styles.statValue}>
              {(diffData.overlap_ratio * 100).toFixed(1)}%
            </span>
          </div>
        </div>
      )}

      <div className={styles.diffContent}>
        {loading ? (
          <div className={styles.emptyState}>
            <p>Loading diff...</p>
          </div>
        ) : error ? (
          <div className={styles.errorState}>
            <p style={{ fontWeight: 'bold', marginBottom: '8px' }}>Cannot display diff</p>
            <p style={{ marginBottom: '16px' }}>{error}</p>
            <p className={styles.hint}>
              💡 Tip: pick fields above under <strong>Original</strong> and <strong>Edited</strong> to diff any two values from this record.
            </p>
          </div>
        ) : !diffData ? (
          <div className={styles.emptyState}>
            <p>Select a record to view code diff</p>
          </div>
        ) : format === 'html' ? (
          <iframe
            srcDoc={diffData.diff_content}
            className={styles.htmlDiffFrame}
            title="HTML Diff"
            sandbox="allow-same-origin"
          />
        ) : (
          <pre className={styles.unidiffPre}>
            {diffData.diff_content.split('\n').map((line, idx) => {
              let lineClass = styles.diffLine
              if (line.startsWith('---') || line.startsWith('+++')) {
                lineClass = `${styles.diffLine} ${styles.diffHeader}`
              } else if (line.startsWith('@@')) {
                lineClass = `${styles.diffLine} ${styles.diffHunk}`
              } else if (line.startsWith('-')) {
                lineClass = `${styles.diffLine} ${styles.diffRemoved}`
              } else if (line.startsWith('+')) {
                lineClass = `${styles.diffLine} ${styles.diffAdded}`
              }
              return (
                <div key={idx} className={lineClass}>
                  {line || ' '}
                </div>
              )
            })}
          </pre>
        )}
      </div>
    </div>
  )
}
