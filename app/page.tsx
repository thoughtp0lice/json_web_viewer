'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import FileBrowser from './components/FileBrowser'
import JsonlViewer from './components/JsonlViewer'
import styles from './page.module.css'

interface OpenViewer {
  id: string
  filePath: string
  label: string
  initialRecord: number
}

function makeLabel(filePath: string): string {
  return filePath.split('/').slice(-3).join('/')
}

function updateUrl(browserPath: string, viewers: OpenViewer[], recordMap: Record<string, number>) {
  const url = new URL(window.location.href)
  url.searchParams.delete('path')
  url.searchParams.delete('file')
  url.searchParams.delete('rec')
  if (browserPath) {
    url.searchParams.set('path', browserPath)
  }
  for (const viewer of viewers) {
    url.searchParams.append('file', viewer.filePath)
    url.searchParams.append('rec', String(recordMap[viewer.id] ?? viewer.initialRecord ?? 0))
  }
  window.history.replaceState({}, '', url.toString())
}

export default function Home() {
  const [openViewers, setOpenViewers] = useState<OpenViewer[]>([])
  const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal')
  const [initialBrowserPath, setInitialBrowserPath] = useState('')
  const browserPathRef = useRef('')
  const recordMapRef = useRef<Record<string, number>>({})
  const viewersRef = useRef<OpenViewer[]>([])
  const restoredRef = useRef(false)

  // Restore state from URL after hydration (client-only)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const path = params.get('path') || ''
    const files = params.getAll('file')
    const recs = params.getAll('rec')

    if (path) {
      browserPathRef.current = path
      setInitialBrowserPath(path)
    }

    if (files.length > 0) {
      const viewers: OpenViewer[] = files.map((filePath, i) => ({
        id: `viewer-init-${i}`,
        filePath,
        label: makeLabel(filePath),
        initialRecord: parseInt(recs[i] || '0', 10) || 0,
      }))
      for (const v of viewers) {
        recordMapRef.current[v.id] = v.initialRecord
      }
      viewersRef.current = viewers
      setOpenViewers(viewers)
    }

    restoredRef.current = true
  }, [])

  const syncUrl = useCallback((viewers: OpenViewer[]) => {
    if (!restoredRef.current) return
    updateUrl(browserPathRef.current, viewers, recordMapRef.current)
  }, [])

  const handleBrowserPathChange = (path: string) => {
    browserPathRef.current = path
    syncUrl(viewersRef.current)
  }

  const handleRecordChange = useCallback((viewerId: string, record: number) => {
    recordMapRef.current[viewerId] = record
    if (restoredRef.current) {
      updateUrl(browserPathRef.current, viewersRef.current, recordMapRef.current)
    }
  }, [])

  const setOpenViewersAndSync = (newViewers: OpenViewer[]) => {
    viewersRef.current = newViewers
    setOpenViewers(newViewers)
    syncUrl(newViewers)
  }

  const handleFileSelect = (filePath: string, openInNewViewer: boolean = false) => {
    const existingViewer = openViewers.find(viewer => viewer.filePath === filePath)
    if (existingViewer) {
      return
    }

    const newViewer: OpenViewer = {
      id: `viewer-${Date.now()}-${Math.random()}`,
      filePath,
      label: makeLabel(filePath),
      initialRecord: 0,
    }

    setOpenViewersAndSync([...openViewers, newViewer])
  }

  const handleCloseViewer = (viewerId: string) => {
    delete recordMapRef.current[viewerId]
    setOpenViewersAndSync(openViewers.filter(viewer => viewer.id !== viewerId))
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
                    <JsonlViewer
                      filePath={viewer.filePath}
                      initialRecord={viewer.initialRecord}
                      onRecordChange={(rec) => handleRecordChange(viewer.id, rec)}
                    />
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
