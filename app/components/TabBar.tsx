'use client'

import styles from './TabBar.module.css'

interface Tab {
  id: string
  label: string
  filePath: string
}

interface TabBarProps {
  tabs: Tab[]
  activeTabId: string | null
  onTabClick: (tabId: string) => void
  onTabClose: (tabId: string, e?: React.MouseEvent) => void
}

export default function TabBar({ tabs, activeTabId, onTabClick, onTabClose }: TabBarProps) {
  if (tabs.length === 0) {
    return null
  }

  return (
    <div className={styles.tabBar}>
      {tabs.map(tab => (
        <div
          key={tab.id}
          className={`${styles.tab} ${tab.id === activeTabId ? styles.active : ''}`}
          onClick={() => onTabClick(tab.id)}
          title={tab.filePath}
        >
          <span className={styles.tabLabel}>{tab.label}</span>
          <button
            className={styles.closeButton}
            onClick={(e) => onTabClose(tab.id, e)}
            title="Close tab"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
