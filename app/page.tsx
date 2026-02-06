'use client'

import { useState } from 'react'
import FileBrowser from './components/FileBrowser'
import JsonlViewer from './components/JsonlViewer'
import styles from './page.module.css'

interface OpenViewer {
  id: string
  filePath: string
  label: string
}

function getInitialPath(): string {
  if (typeof window === 'undefined') return ''
  const params = new URLSearchParams(window.location.search)
  return params.get('path') || ''
}

export default function Home() {
  const [openViewers, setOpenViewers] = useState<OpenViewer[]>([])
  const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal')
  const [initialBrowserPath] = useState(getInitialPath)

  const handleBrowserPathChange = (path: string) => {
    const url = new URL(window.location.href)
    if (path) {
      url.searchParams.set('path', path)
    } else {
      url.searchParams.delete('path')
    }
    window.history.replaceState({}, '', url.toString())
  }

  const handleFileSelect = (filePath: string, openInNewViewer: boolean = false) => {
    // Extract a label from the file path (last 2-3 segments)
    const pathParts = filePath.split('/')
    const label = pathParts.slice(-3).join('/')

    // Check if file is already open
    const existingViewer = openViewers.find(viewer => viewer.filePath === filePath)
    if (existingViewer) {
      // Don't add duplicate
      return
    }

    // Create new viewer
    const newViewer: OpenViewer = {
      id: `viewer-${Date.now()}-${Math.random()}`,
      filePath,
      label
    }

    setOpenViewers([...openViewers, newViewer])
  }

  const handleCloseViewer = (viewerId: string) => {
    setOpenViewers(openViewers.filter(viewer => viewer.id !== viewerId))
  }

  return (
    <div className={styles.pageContainer}>
      <div className={styles.mainContent}>
        <FileBrowser
          onFileSelect={handleFileSelect}
          initialPath={initialBrowserPath}
          onPathChange={handleBrowserPathChange}
        />

        {/* Right side - Viewer area */}
        <div className={styles.viewerArea}>
          {/* Header with controls */}
          <div className={styles.viewerHeader}>
            <h2 className={styles.viewerTitle}>
              JSONL Viewer
            </h2>

            {openViewers.length > 1 && (
              <>
                <div className={styles.divider} />
                <span className={styles.layoutLabel}>Layout:</span>
                <button
                  onClick={() => setLayout('horizontal')}
                  className={`${styles.layoutButton} ${layout === 'horizontal' ? styles.layoutButtonActive : ''}`}
                >
                  Horizontal
                </button>
                <button
                  onClick={() => setLayout('vertical')}
                  className={`${styles.layoutButton} ${layout === 'vertical' ? styles.layoutButtonActive : ''}`}
                >
                  Vertical
                </button>
                <span className={styles.viewerCount}>
                  {openViewers.length} viewer{openViewers.length !== 1 ? 's' : ''} open
                </span>
              </>
            )}
          </div>

          {/* Viewer content area */}
          {openViewers.length === 0 ? (
            <div className={styles.emptyState}>
              <p>Select files from the left to view them. Each file will open in a new viewer.</p>
            </div>
          ) : (
            <div className={`${styles.viewersContainer} ${layout === 'horizontal' ? styles.viewersContainerHorizontal : styles.viewersContainerVertical}`}>
              {openViewers.map(viewer => (
                <div key={viewer.id} className={styles.viewer}>
                  {/* Individual Viewer Header with file path */}
                  <div className={styles.viewerHeaderBar}>
                    <span className={styles.viewerLabel} title={viewer.filePath}>
                      {viewer.label}
                    </span>
                    <button
                      onClick={() => handleCloseViewer(viewer.id)}
                      className={styles.closeButton}
                      title="Close viewer"
                    >
                      ×
                    </button>
                  </div>

                  {/* Viewer Content */}
                  <div className={styles.viewerContent}>
                    <JsonlViewer filePath={viewer.filePath} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
