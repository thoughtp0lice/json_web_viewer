'use client'

import { useState, useEffect } from 'react'
import styles from './CodeDiffViewer.module.css'

interface CodeDiffViewerProps {
  filePath: string
  sampleIndex: number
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

export default function CodeDiffViewer({ filePath, sampleIndex }: CodeDiffViewerProps) {
  const [diffData, setDiffData] = useState<DiffStats | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [format, setFormat] = useState<'unidiff' | 'html'>('unidiff')

  useEffect(() => {
    if (!filePath) return

    setLoading(true)
    setError(null)

    const params = new URLSearchParams({
      file_path: filePath,
      sample_index: sampleIndex.toString(),
      clean_code: 'true',
      format: format
    })

    fetch(`${API_BASE}/api/code/diff?${params}`, {
      method: 'POST'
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
        setError(err.message)
        setLoading(false)
      })
  }, [filePath, sampleIndex, format])

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.emptyState}>
          <p>Loading diff...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className={styles.container}>
        <div className={styles.errorState}>
          <p style={{ fontWeight: 'bold', marginBottom: '8px' }}>Cannot display diff</p>
          <p style={{ marginBottom: '16px' }}>{error}</p>
          <p className={styles.hint}>
            💡 Tip: Diff view works best with <strong>add_*</strong> prompts (code edits).
            For <strong>init_*</strong> prompts (initial code generation), there's no original code to compare against.
          </p>
        </div>
      </div>
    )
  }

  if (!diffData) {
    return (
      <div className={styles.container}>
        <div className={styles.emptyState}>
          <p>Select a record to view code diff</p>
        </div>
      </div>
    )
  }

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
        </div>

      </div>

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

      <div className={styles.diffContent}>
        {format === 'html' ? (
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
