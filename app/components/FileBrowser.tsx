'use client'

import { useState, useEffect } from 'react'
import styles from './FileBrowser.module.css'

interface DirectoryEntry {
  name: string
  path: string
  is_directory: boolean
  is_jsonl: boolean
}

interface DirectoryListing {
  current_path: string
  parent_path: string | null
  directories: DirectoryEntry[]
  files: DirectoryEntry[]
}

interface FileBrowserProps {
  onFileSelect: (filePath: string) => void
  initialPath?: string
  onPathChange?: (path: string) => void
}

const API_BASE = 'http://localhost:8000'

export default function FileBrowser({ onFileSelect, initialPath, onPathChange }: FileBrowserProps) {
  const [currentPath, setCurrentPath] = useState<string>(initialPath ?? '')
  const [listing, setListing] = useState<DirectoryListing | null>(null)
  const [loading, setLoading] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(false)

  // Direct path input
  const [directPath, setDirectPath] = useState<string>('')
  const [directPathError, setDirectPathError] = useState<string | null>(null)

  // Filter
  const [filter, setFilter] = useState<string>('')

  // Fetch directory contents when path changes
  useEffect(() => {
    fetchDirectory(currentPath)
    onPathChange?.(currentPath)
  }, [currentPath])

  const fetchDirectory = async (path: string) => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (path) {
        params.append('path', path)
      }
      const res = await fetch(`${API_BASE}/api/directory?${params}`)
      if (!res.ok) {
        throw new Error('Failed to fetch directory')
      }
      const data = await res.json()
      setListing(data)
    } catch (err) {
      console.error('Failed to load directory:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleDirectoryClick = (entry: DirectoryEntry) => {
    setCurrentPath(entry.path)
  }

  const handleFileClick = (entry: DirectoryEntry) => {
    // Convert relative path to absolute path
    onFileSelect(entry.path)
  }

  const handleGoUp = () => {
    if (listing?.parent_path !== null) {
      setCurrentPath(listing.parent_path || '')
    }
  }

  const handleGoToRoot = () => {
    setCurrentPath('')
  }

  // Handle direct path submission
  const handleDirectPathSubmit = () => {
    const trimmedPath = directPath.trim()
    if (!trimmedPath) {
      setDirectPathError('Please enter a file path')
      return
    }

    if (!trimmedPath.endsWith('.jsonl')) {
      setDirectPathError('Only .jsonl files are supported')
      return
    }

    // Clear error and call onFileSelect
    setDirectPathError(null)
    onFileSelect(trimmedPath)
    setDirectPath('')
  }

  // Handle Enter key in direct path input
  const handleDirectPathKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleDirectPathSubmit()
    }
  }

  if (!listing && !loading) {
    return <div className={styles.container}>Loading...</div>
  }

  return (
    <div className={`${styles.container} ${isCollapsed ? styles.collapsed : ''}`}>
      <div className={styles.header}>
        <h2>File Browser</h2>
        <button
          className={styles.collapseButton}
          onClick={() => setIsCollapsed(!isCollapsed)}
          title={isCollapsed ? 'Expand' : 'Collapse'}
        >
          {isCollapsed ? '→' : '←'}
        </button>
      </div>

      {!isCollapsed && (
        <div className={styles.content}>
          {/* Direct Path Input Section */}
          <div className={styles.directPathSection}>
            <label className={styles.directPathLabel}>Direct Path</label>
            <input
              type="text"
              className={styles.directPathInput}
              placeholder="Paste full .jsonl path..."
              value={directPath}
              onChange={e => setDirectPath(e.target.value)}
              onKeyPress={handleDirectPathKeyPress}
            />
            <button
              className={styles.directPathButton}
              onClick={handleDirectPathSubmit}
            >
              Load
            </button>
            {directPathError && (
              <span className={styles.directPathError}>{directPathError}</span>
            )}
          </div>

          {/* Breadcrumb Navigation */}
          <div className={styles.breadcrumbSection}>
            <button
              className={styles.breadcrumbButton}
              onClick={handleGoToRoot}
              disabled={currentPath === ''}
            >
              🏠 Root
            </button>
            {listing?.parent_path !== null && (
              <button
                className={styles.breadcrumbButton}
                onClick={handleGoUp}
              >
                ⬆️ Up
              </button>
            )}
            {currentPath && (
              <div className={styles.currentPath}>
                📁 {currentPath}
              </div>
            )}
          </div>

          {/* Directory and File List */}
          <div className={styles.browserSection}>
            <div className={styles.browserHeader}>
              <h3>Contents</h3>
              <span className={styles.itemCount}>
                {loading ? 'Loading...' : (() => {
                  const totalDirs = listing?.directories.length || 0;
                  const totalFiles = listing?.files.length || 0;
                  const total = totalDirs + totalFiles;

                  if (!filter) return `${total} items`;

                  const filteredDirs = listing?.directories.filter(dir =>
                    dir.name.toLowerCase().includes(filter.toLowerCase())
                  ).length || 0;
                  const filteredFiles = listing?.files.filter(file =>
                    file.name.toLowerCase().includes(filter.toLowerCase())
                  ).length || 0;
                  const filtered = filteredDirs + filteredFiles;

                  return `${filtered} / ${total} items`;
                })()}
              </span>
            </div>

            {/* Filter input */}
            <div className={styles.filterSection}>
              <input
                type="text"
                className={styles.filterInput}
                placeholder="Filter by name..."
                value={filter}
                onChange={e => setFilter(e.target.value)}
              />
              {filter && (
                <button
                  className={styles.clearFilterButton}
                  onClick={() => setFilter('')}
                  title="Clear filter"
                >
                  ✕
                </button>
              )}
            </div>

            <div className={styles.browserList}>
              {/* Directories */}
              {listing?.directories
                .filter(dir => dir.name.toLowerCase().includes(filter.toLowerCase()))
                .map((dir, idx) => (
                  <div
                    key={`dir-${idx}`}
                    className={styles.browserItem}
                    onClick={() => handleDirectoryClick(dir)}
                    title="Click to open directory"
                  >
                    <div className={styles.itemIcon}>📁</div>
                    <div className={styles.itemName}>{dir.name}</div>
                  </div>
                ))}

              {/* Files */}
              {listing?.files
                .filter(file => file.name.toLowerCase().includes(filter.toLowerCase()))
                .map((file, idx) => (
                  <div
                    key={`file-${idx}`}
                    className={styles.browserItem}
                    onClick={() => handleFileClick(file)}
                    title="Click to open file"
                  >
                    <div className={styles.itemIcon}>📄</div>
                    <div className={styles.itemName}>{file.name}</div>
                  </div>
                ))}

              {/* Empty state */}
              {!loading && listing?.directories.filter(dir => dir.name.toLowerCase().includes(filter.toLowerCase())).length === 0 && listing?.files.filter(file => file.name.toLowerCase().includes(filter.toLowerCase())).length === 0 && (
                <div className={styles.emptyState}>
                  {filter ? `No items matching "${filter}"` : 'No .jsonl files or subdirectories found'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
