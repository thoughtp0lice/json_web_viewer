"use client";

import { useState, useEffect, useRef, useId } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import styles from "./JsonlViewer.module.css";
import "highlight.js/styles/github.css";
import CodeDiffViewer from "./CodeDiffViewer";
import JsonlCommentor from "./JsonlCommentor";

interface JsonlViewerProps {
  filePath: string | null;
  initialRecord?: number;
  onRecordChange?: (record: number) => void;
}

const API_BASE = "http://localhost:8000";

// === Lock-step coordination ===
// Module-level store shared across all JsonlViewer instances. When the
// user enables lock step and picks a field, navigating in one viewer
// broadcasts the field's value; every other viewer jumps to the first
// record where that same field matches.
type LockStepTarget = { value: any; key: number; sourceViewerId: string };
type LockStepStore = {
  enabled: boolean;
  field: string;
  target: LockStepTarget | null;
  viewers: Map<string, { fields: string[] }>;
};

const lockStepStore: LockStepStore = {
  enabled: false,
  field: "",
  target: null,
  viewers: new Map(),
};

const lockStepListeners = new Set<() => void>();

function notifyLockStep() {
  lockStepListeners.forEach((l) => l());
}

function setLockStepEnabled(enabled: boolean) {
  lockStepStore.enabled = enabled;
  notifyLockStep();
}

function setLockStepField(field: string) {
  lockStepStore.field = field;
  notifyLockStep();
}

function broadcastLockStep(sourceId: string, value: any) {
  const prevKey = lockStepStore.target?.key ?? 0;
  lockStepStore.target = { value, key: prevKey + 1, sourceViewerId: sourceId };
  notifyLockStep();
}

function registerLockStepViewer(id: string) {
  if (!lockStepStore.viewers.has(id)) {
    lockStepStore.viewers.set(id, { fields: [] });
    notifyLockStep();
  }
}

function updateLockStepViewerFields(id: string, fields: string[]) {
  const entry = lockStepStore.viewers.get(id);
  if (entry) {
    entry.fields = fields;
    notifyLockStep();
  }
}

function unregisterLockStepViewer(id: string) {
  if (lockStepStore.viewers.delete(id)) {
    notifyLockStep();
  }
}

function useLockStepStore() {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const handler = () => setVersion((v) => v + 1);
    lockStepListeners.add(handler);
    return () => {
      lockStepListeners.delete(handler);
    };
  }, []);
  return lockStepStore;
}

function formatValue(value: any): string {
  if (value === null || value === undefined) {
    return "null";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }
  return JSON.stringify(value, null, 2);
}

function isExpandable(value: any): boolean {
  return typeof value === "object" && value !== null;
}

interface FieldDisplayProps {
  fieldKey: string;
  value: any;
  level?: number;
  renderMarkdown: boolean;
  // Dotted path of this field within the record, built as the tree is walked so
  // that a nested field can be recognised by the same path the filter uses.
  path?: string;
  // Paths the server asked to be rendered as markdown; see `_markdown_fields`.
  markdownFields?: Set<string>;
  // Ranges the server asked to be coloured, per path; see `_highlights`.
  highlightRules?: HighlightRules;
}

// One coloured stretch of a field's text: characters [start, end) are drawn
// in `color`, with `label` as the hover title. Sent by the server per record
// as `_highlights`, a map from field path to its ranges, sorted and not
// overlapping.
type HighlightRange = { start: number; end: number; label: string; color: string };
type HighlightRules = Record<string, HighlightRange[]>;

function HighlightedText({ text, ranges }: { text: string; ranges: HighlightRange[] }) {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((range, idx) => {
    parts.push(text.slice(cursor, range.start));
    parts.push(
      <span
        key={idx}
        className={styles.highlightedTerm}
        style={{ color: range.color }}
        title={range.label}
      >
        {text.slice(range.start, range.end)}
      </span>,
    );
    cursor = range.end;
  });
  parts.push(text.slice(cursor));
  return <div className={styles.highlightedText}>{parts}</div>;
}

function CopyButton({ getText }: { getText: () => string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={styles.copyButton}
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(getText()).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        });
      }}
      title="Copy field content to clipboard"
    >
      {copied ? "✓ Copied" : "Copy"}
    </button>
  );
}

function isMarkdown(text: string): boolean {
  // Check if text contains markdown-like patterns
  const markdownPatterns = [
    /```[\s\S]*?```/, // Code blocks
    /^#{1,6}\s/m, // Headers
    /\*\*.*?\*\*/, // Bold
    /\*.*?\*/, // Italic
    /\[.*?\]\(.*?\)/, // Links
    /^\s*[-*+]\s/m, // Lists
    /^\s*\d+\.\s/m, // Numbered lists
  ];

  return markdownPatterns.some((pattern) => pattern.test(text));
}

function FieldDisplay({
  fieldKey,
  value,
  level = 0,
  renderMarkdown,
  path,
  markdownFields,
  highlightRules,
}: FieldDisplayProps) {
  const [expanded, setExpanded] = useState(false);

  const indent = level * 20;
  const fieldPath = path ?? fieldKey;

  if (Array.isArray(value)) {
    return (
      <div className={styles.field} style={{ marginLeft: `${indent}px` }}>
        <div
          className={styles.fieldHeader}
          onClick={() => setExpanded(!expanded)}
        >
          <span className={styles.expandIcon}>{expanded ? "▼" : "▶"}</span>
          <span className={styles.fieldKey}>{fieldKey}</span>
          <span className={styles.fieldType}>Array ({value.length} items)</span>
          <CopyButton getText={() => formatValue(value)} />
        </div>
        {expanded && (
          <div className={styles.fieldValue}>
            {value.map((item, idx) => (
              <FieldDisplay
                key={idx}
                fieldKey={`[${idx}]`}
                value={item}
                level={level + 1}
                renderMarkdown={renderMarkdown}
                path={`${fieldPath}[${idx}]`}
                markdownFields={markdownFields}
                highlightRules={highlightRules}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (typeof value === "object" && value !== null) {
    const keys = Object.keys(value);
    return (
      <div className={styles.field} style={{ marginLeft: `${indent}px` }}>
        <div
          className={styles.fieldHeader}
          onClick={() => setExpanded(!expanded)}
        >
          <span className={styles.expandIcon}>{expanded ? "▼" : "▶"}</span>
          <span className={styles.fieldKey}>{fieldKey}</span>
          <span className={styles.fieldType}>
            Object ({keys.length} fields)
          </span>
          <CopyButton getText={() => formatValue(value)} />
        </div>
        {expanded && (
          <div className={styles.fieldValue}>
            {keys.map((key) => (
              <FieldDisplay
                key={key}
                fieldKey={key}
                value={value[key]}
                level={level + 1}
                renderMarkdown={renderMarkdown}
                path={`${fieldPath}.${key}`}
                markdownFields={markdownFields}
                highlightRules={highlightRules}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Primitive value
  const valueStr = formatValue(value);
  const taggedAsMarkdown = markdownFields?.has(fieldPath) ?? false;
  const isMarkdownContent =
    typeof value === "string" && (taggedAsMarkdown || isMarkdown(value));
  const shouldRenderAsMarkdown = renderMarkdown && isMarkdownContent;
  const highlightRanges =
    typeof value === "string" ? highlightRules?.[fieldPath] : undefined;

  return (
    <div className={styles.field} style={{ marginLeft: `${indent}px` }}>
      <div className={styles.fieldHeader}>
        <span className={styles.fieldKey}>{fieldKey}</span>
        <span className={styles.fieldType}>
          {isMarkdownContent ? "markdown" : typeof value}
        </span>
        <CopyButton getText={() => valueStr} />
      </div>
      <div className={styles.fieldValue}>
        {highlightRanges ? (
          <HighlightedText text={valueStr} ranges={highlightRanges} />
        ) : shouldRenderAsMarkdown ? (
          <div className={styles.markdownContainer}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeHighlight]}
            >
              {valueStr}
            </ReactMarkdown>
          </div>
        ) : typeof value === "string" && value.includes("\n") ? (
          <pre className={styles.codeBlock}>{valueStr}</pre>
        ) : (
          <span className={styles.primitiveValue}>{valueStr}</span>
        )}
      </div>
    </div>
  );
}

// Helper function to extract all field paths from a nested object
function extractAllFieldPaths(obj: any, prefix: string = ""): string[] {
  const paths: string[] = [];

  if (obj === null || obj === undefined) {
    return paths;
  }

  if (typeof obj === "object") {
    if (Array.isArray(obj)) {
      // For arrays, we can sample the first item to get structure
      if (obj.length > 0) {
        const arrayPaths = extractAllFieldPaths(obj[0], prefix + "[0]");
        paths.push(...arrayPaths);
      }
    } else {
      // For objects, recurse into each property
      Object.keys(obj).forEach((key) => {
        if (key.startsWith("_")) return; // Skip internal fields

        const fullPath = prefix ? `${prefix}.${key}` : key;
        paths.push(fullPath);

        // Recurse into nested objects
        const nestedPaths = extractAllFieldPaths(obj[key], fullPath);
        paths.push(...nestedPaths);
      });
    }
  }

  return paths;
}

// Helper function to get value at a path like "info.perplexity" or "input_chat[0].role"
function getValueAtPath(obj: any, path: string): any {
  const parts = path.split(/\.|\[|\]/).filter((p) => p !== "");
  let current = obj;

  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }

  return current;
}

// Which fields a reader chose to display, remembered per file so that a reload
// does not undo the toggling. Kept in localStorage rather than on the server:
// it is a property of how someone is reading, not of the data.
const FIELD_SELECTION_KEY = "throwgen-viewer:selected-fields";
// The top-level fields the file had when it was last opened. A field missing
// from this list is new, e.g. one the server has started sending, and is
// selected on top of the remembered choice so that it is not silently hidden.
const SEEN_FIELDS_KEY = "throwgen-viewer:seen-fields";

function storedFieldsKey(storeKey: string, filePath: string): string {
  return `${storeKey}:${filePath}`;
}

function loadStoredFields(storeKey: string, filePath: string | null): string[] | null {
  if (!filePath || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storedFieldsKey(storeKey, filePath));
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    // An empty selection is a real choice, so it is restored rather than being
    // treated as "nothing stored" and overwritten by the defaults.
    return Array.isArray(parsed)
      ? parsed.filter((f): f is string => typeof f === "string")
      : null;
  } catch {
    // A quota error, a disabled store, or a value someone else wrote: fall
    // back to the defaults rather than failing to show the record at all.
    return null;
  }
}

function saveStoredFields(
  storeKey: string,
  filePath: string | null,
  fields: string[],
): void {
  if (!filePath || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storedFieldsKey(storeKey, filePath),
      JSON.stringify(fields),
    );
  } catch {
    // Not worth interrupting the reader over; the selection just will not
    // survive this reload.
  }
}

export default function JsonlViewer({ filePath, initialRecord, onRecordChange }: JsonlViewerProps) {
  const [records, setRecords] = useState<any[]>([]);
  // The file `records` were loaded from. They are not cleared while the next
  // file is being fetched, so without this the fields would briefly be read off
  // the previous file's records — and the selection initialised from them.
  const [recordsPath, setRecordsPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<number>(0);
  const [availableFields, setAvailableFields] = useState<string[]>([]);
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [renderMarkdown, setRenderMarkdown] = useState(true);
  const [showDiffView, setShowDiffView] = useState(false);
  const [recordInputValue, setRecordInputValue] = useState("1");
  // The file the field selection belongs to, so opening another one starts from
  // its own top-level fields instead of carrying the previous file's choice over.
  const selectionFileRef = useRef<string | null>(null);
  const [filterField, setFilterField] = useState<string>("");
  const [filterValue, setFilterValue] = useState<string>("");
  const [activeFilterField, setActiveFilterField] = useState<string>("");
  const [activeFilterValue, setActiveFilterValue] = useState<string>("");

  // Lock-step coordination
  const viewerId = useId();
  const lockStep = useLockStepStore();
  const fromUserNavRef = useRef(false);
  const fromLockStepRef = useRef(false);
  const lastTargetKeyRef = useRef<number>(0);

  // Use this for any user-initiated jump so we know to broadcast.
  // setSelectedRecord called without this wrapper (file load, incoming
  // lock-step target) will not trigger a broadcast.
  const userNavigate = (n: number) => {
    fromUserNavRef.current = true;
    setSelectedRecord(n);
  };

  useEffect(() => {
    if (!filePath) {
      setRecords([]);
      setRecordsPath(null);
      return;
    }

    setLoading(true);
    setError(null);

    const params = new URLSearchParams({ file_path: filePath });
    fetch(`${API_BASE}/api/file/content?${params}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        setRecords(data);
        setRecordsPath(filePath);
        // Restore record position from URL, clamped to valid range
        const startRecord = initialRecord && initialRecord < data.length ? initialRecord : 0;
        setSelectedRecord(startRecord);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [filePath]);

  // Keep the record input in sync with the selected record, notify
  // parent, and broadcast the lock-step value when this change came
  // from a user-initiated navigation.
  useEffect(() => {
    setRecordInputValue(String(selectedRecord + 1));
    onRecordChange?.(selectedRecord);

    if (records.length === 0 || selectedRecord < 0 || selectedRecord >= records.length) return;

    if (fromLockStepRef.current) {
      fromLockStepRef.current = false;
      return;
    }
    if (!fromUserNavRef.current) return;
    fromUserNavRef.current = false;

    if (lockStepStore.enabled && lockStepStore.field) {
      const value = getValueAtPath(records[selectedRecord], lockStepStore.field);
      broadcastLockStep(viewerId, value);
    }
  }, [selectedRecord]);

  // Update available fields whenever the selected record changes.
  //
  // Which fields are shown is the reader's choice, so it survives stepping
  // through records and reloading, and is only chosen for them when a file is
  // opened for the first time.
  // The offered list still follows the current record, since records of one
  // file need not carry the same fields; a selected field that this record does
  // not have is simply not rendered.
  useEffect(() => {
    if (recordsPath !== filePath) return;
    if (records.length > 0 && selectedRecord >= 0 && selectedRecord < records.length) {
      const currentRecord = records[selectedRecord];
      const paths = extractAllFieldPaths(currentRecord);
      const fields = paths.sort();
      setAvailableFields(fields);

      if (selectionFileRef.current !== filePath) {
        selectionFileRef.current = filePath;
        // Every record's top-level fields, not just this one's: a field only
        // some records carry is still offered and ticked by default.
        const topLevel = Array.from(
          new Set(
            records.flatMap((record) =>
              record && typeof record === "object"
                ? Object.keys(record).filter((key) => !key.startsWith("_"))
                : [],
            ),
          ),
        ).sort();
        const stored = loadStoredFields(FIELD_SELECTION_KEY, filePath);
        // A selection saved before seen fields were recorded counts its own
        // fields as seen, so its unticked fields are offered once more.
        const seen = loadStoredFields(SEEN_FIELDS_KEY, filePath) ?? stored ?? [];
        setSelectedFields(
          stored === null
            ? topLevel
            : [...stored, ...topLevel.filter((f) => !stored.includes(f) && !seen.includes(f))],
        );
        saveStoredFields(
          SEEN_FIELDS_KEY,
          filePath,
          Array.from(new Set([...seen, ...topLevel])),
        );
      }
    }
  }, [selectedRecord, records, filePath, recordsPath]);

  // Remember the selection, but only once it belongs to the file on screen, so
  // that switching files cannot write the outgoing file's choice onto the
  // incoming one's key.
  useEffect(() => {
    if (selectionFileRef.current !== filePath) return;
    saveStoredFields(FIELD_SELECTION_KEY, filePath, selectedFields);
  }, [selectedFields, filePath]);

  // Register/unregister this viewer in the shared lock-step store
  useEffect(() => {
    registerLockStepViewer(viewerId);
    return () => unregisterLockStepViewer(viewerId);
  }, [viewerId]);

  // Publish this viewer's available fields so the lock-step field
  // selector can offer the union across all open viewers.
  useEffect(() => {
    updateLockStepViewerFields(viewerId, availableFields);
  }, [viewerId, availableFields]);

  // React to incoming lock-step broadcasts: jump to the first record
  // whose value at the configured field matches the broadcast value.
  useEffect(() => {
    const target = lockStep.target;
    if (!target) return;
    if (target.key === lastTargetKeyRef.current) return;
    if (target.sourceViewerId === viewerId) {
      lastTargetKeyRef.current = target.key;
      return;
    }
    if (!lockStep.enabled || !lockStep.field) return;
    if (records.length === 0) return;

    lastTargetKeyRef.current = target.key;
    const targetStr = formatValue(target.value);
    const matchIdx = records.findIndex(
      (rec) => formatValue(getValueAtPath(rec, lockStep.field)) === targetStr,
    );
    if (matchIdx >= 0 && matchIdx !== selectedRecord) {
      fromLockStepRef.current = true;
      setSelectedRecord(matchIdx);
    }
  }, [lockStep.target?.key, records.length, lockStep.enabled, lockStep.field, viewerId]);

  // Compute filtered record indices based on field/value filter
  const filteredIndices = (() => {
    let indices = records.map((_, i) => i);
    if (activeFilterField && activeFilterValue !== "") {
      indices = indices.filter((i) => {
        const val = getValueAtPath(records[i], activeFilterField);
        const valStr = formatValue(val);
        return valStr === activeFilterValue;
      });
    }
    return indices;
  })();

  const currentFilterPos = filteredIndices.indexOf(selectedRecord);

  const applyFilter = () => {
    setActiveFilterField(filterField);
    setActiveFilterValue(filterValue);
    if (filterField && filterValue !== "") {
      const firstMatch = records.findIndex((record) => {
        const val = getValueAtPath(record, filterField);
        const valStr = formatValue(val);
        return valStr === filterValue;
      });
      if (firstMatch >= 0) userNavigate(firstMatch);
    }
  };

  const clearFilter = () => {
    setFilterField("");
    setFilterValue("");
    setActiveFilterField("");
    setActiveFilterValue("");
  };

  const goToFilteredPrev = () => {
    if (currentFilterPos > 0) userNavigate(filteredIndices[currentFilterPos - 1]);
  };

  const goToFilteredNext = () => {
    if (currentFilterPos < filteredIndices.length - 1) userNavigate(filteredIndices[currentFilterPos + 1]);
  };

  if (!filePath) {
    return (
      <div className={styles.container}>
        <div className={styles.emptyState}>
          <p>Select a file from the left to view its contents</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.emptyState}>
          <p>Loading...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.container}>
        <div className={styles.errorState}>
          <p>Error loading file: {error}</p>
        </div>
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <div className={styles.container}>
        <div className={styles.emptyState}>
          <p>No records found in file</p>
        </div>
      </div>
    );
  }

  const currentRecord = records[selectedRecord];

  // Paths the server asked to be rendered as markdown, rather than left to the
  // viewer's guess about what the text looks like.
  const markdownFields = new Set<string>(
    Array.isArray(currentRecord?._markdown_fields)
      ? currentRecord._markdown_fields
      : [],
  );
  const highlightRules: HighlightRules =
    currentRecord?._highlights && typeof currentRecord._highlights === "object"
      ? currentRecord._highlights
      : {};

  const toggleField = (field: string) => {
    setSelectedFields((prev) => {
      if (prev.includes(field)) {
        return prev.filter((f) => f !== field);
      } else {
        return [...prev, field];
      }
    });
  };

  const toggleAllFields = () => {
    if (selectedFields.length === availableFields.length) {
      setSelectedFields([]);
    } else {
      setSelectedFields(availableFields);
    }
  };

  // Union of available field paths across all open viewers
  const allLockStepFields = (() => {
    const set = new Set<string>();
    lockStep.viewers.forEach((v) => v.fields.forEach((f) => set.add(f)));
    return Array.from(set).sort();
  })();

  return (
    <div className={styles.container}>
      <div className={styles.recordSelector}>
        <button
          disabled={selectedRecord === 0}
          onClick={() => userNavigate(selectedRecord - 1)}
          className={styles.navButton}
        >
          ← Previous
        </button>
        <span className={styles.recordInfo}>
          Record{" "}
          <input
            type="text"
            className={styles.recordInput}
            value={recordInputValue}
            onChange={(e) => setRecordInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const num = parseInt(recordInputValue, 10);
                if (!isNaN(num) && num >= 1 && num <= records.length) {
                  userNavigate(num - 1);
                } else {
                  setRecordInputValue(String(selectedRecord + 1));
                }
              }
            }}
            onBlur={() => {
              const num = parseInt(recordInputValue, 10);
              if (!isNaN(num) && num >= 1 && num <= records.length) {
                userNavigate(num - 1);
              } else {
                setRecordInputValue(String(selectedRecord + 1));
              }
            }}
          />{" "}
          of {records.length}
        </span>
        <button
          disabled={selectedRecord === records.length - 1}
          onClick={() => userNavigate(selectedRecord + 1)}
          className={styles.navButton}
        >
          Next →
        </button>
        <button
          onClick={() => setShowDiffView(!showDiffView)}
          className={`${styles.navButton} ${showDiffView ? styles.activeViewButton : ""}`}
          title={showDiffView ? "Show field view" : "Show code diff"}
        >
          {showDiffView ? "📋 Fields" : "🔀 Diff"}
        </button>
        <button
          onClick={() => setRenderMarkdown(!renderMarkdown)}
          className={`${styles.navButton} ${styles.mdButton}`}
          title={renderMarkdown ? "Show raw text" : "Render markdown"}
        >
          {renderMarkdown ? "📝 MD" : "📄 Raw"}
        </button>
      </div>

      <div className={styles.filterBar}>
        <select
          value={filterField}
          onChange={(e) => setFilterField(e.target.value)}
          className={styles.filterSelect}
        >
          <option value="">-- Filter by field --</option>
          {availableFields.map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </select>
        <input
          type="text"
          value={filterValue}
          onChange={(e) => setFilterValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") applyFilter(); }}
          placeholder="Value (exact match)"
          className={styles.filterInput}
        />
        <button onClick={applyFilter} className={styles.navButton}>Filter</button>
        {activeFilterField && (
          <>
            <button onClick={clearFilter} className={styles.navButton}>Clear</button>
            <button onClick={goToFilteredPrev} disabled={currentFilterPos <= 0} className={styles.navButton}>
              ← Prev Match
            </button>
            <span className={styles.recordInfo}>
              {currentFilterPos >= 0 ? currentFilterPos + 1 : "?"} / {filteredIndices.length} matches
            </span>
            <button onClick={goToFilteredNext} disabled={currentFilterPos >= filteredIndices.length - 1} className={styles.navButton}>
              Next Match →
            </button>
          </>
        )}
      </div>

      {lockStep.viewers.size >= 2 && (
        <div className={styles.filterBar}>
          <span className={styles.recordInfo}>🔗 Lock Step:</span>
          <label
            className={styles.recordInfo}
            style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}
          >
            <input
              type="checkbox"
              checked={lockStep.enabled}
              onChange={(e) => setLockStepEnabled(e.target.checked)}
            />
            Enabled
          </label>
          <select
            value={lockStep.field}
            onChange={(e) => setLockStepField(e.target.value)}
            disabled={!lockStep.enabled}
            className={styles.filterSelect}
          >
            <option value="">-- Sync field --</option>
            {allLockStepFields.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          <button
            className={styles.navButton}
            onClick={() => {
              if (!lockStep.field || records.length === 0) return;
              const value = getValueAtPath(records[selectedRecord], lockStep.field);
              broadcastLockStep(viewerId, value);
            }}
            disabled={!lockStep.enabled || !lockStep.field || records.length === 0}
            title="Sync other viewers from this viewer's current record"
          >
            Sync from this
          </button>
          {lockStep.enabled && lockStep.field && (
            <span className={styles.recordInfo} style={{ fontFamily: "Monaco, 'Courier New', monospace" }}>
              {(() => {
                const v = formatValue(getValueAtPath(records[selectedRecord], lockStep.field));
                const trimmed = v.length > 40 ? v.slice(0, 40) + "…" : v;
                return `current: ${trimmed}`;
              })()}
            </span>
          )}
        </div>
      )}

      <div className={styles.content}>
        <div className={styles.filePath}>
          <strong>File:</strong> {filePath}
        </div>

        {showDiffView ? (
          <CodeDiffViewer filePath={filePath} sampleIndex={selectedRecord} record={currentRecord} />
        ) : (
          <>
            <div className={styles.fieldSelector}>
              <div className={styles.fieldSelectorHeader}>
                <h3>
                  Select Fields to Display ({selectedFields.length} selected)
                </h3>
                <div className={styles.headerButtons}>
                  <button
                    onClick={toggleAllFields}
                    className={styles.toggleAllButton}
                  >
                    {selectedFields.length === availableFields.length
                      ? "Deselect All"
                      : "Select All"}
                  </button>
                </div>
              </div>
              <div className={styles.fieldCheckboxes}>
                {availableFields.map((field) => {
                  const depth =
                    (field.match(/\./g) || []).length +
                    (field.match(/\[/g) || []).length;
                  const isNested = depth > 0;
                  return (
                    <label
                      key={field}
                      className={`${styles.fieldCheckbox} ${isNested ? styles.nestedField : ""}`}
                      style={{ marginLeft: `${depth * 12}px` }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedFields.includes(field)}
                        onChange={() => toggleField(field)}
                      />
                      <span className={styles.fieldName}>{field}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className={styles.fieldsContainer}>
              {selectedFields.length === 0 ? (
                <div className={styles.emptyState}>
                  <p>No fields selected. Please select fields above to view.</p>
                </div>
              ) : (
                selectedFields.map((path) => {
                  const value = getValueAtPath(currentRecord, path);
                  return (
                    value !== undefined && (
                      <FieldDisplay
                        key={path}
                        fieldKey={path}
                        value={value}
                        renderMarkdown={renderMarkdown}
                        path={path}
                        markdownFields={markdownFields}
                        highlightRules={highlightRules}
                      />
                    )
                  );
                })
              )}
            </div>

            <div className={styles.rawJson}>
              <details>
                <summary>View Raw JSON</summary>
                <pre>{JSON.stringify(currentRecord, null, 2)}</pre>
              </details>
            </div>
          </>
        )}

      </div>
      <JsonlCommentor
        filePath={filePath}
        recordIndex={
          // The record's position in the unfiltered file, which is what
          // annotations are keyed by. It differs from its position in this list
          // whenever the server prefilters, so it cannot be inferred from here.
          typeof currentRecord?._record_index === "number"
            ? currentRecord._record_index
            : selectedRecord
        }
      />
    </div>
  );
}
