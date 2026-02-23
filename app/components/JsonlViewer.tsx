"use client";

import { useState, useEffect } from "react";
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
}: FieldDisplayProps) {
  const [expanded, setExpanded] = useState(false);

  const indent = level * 20;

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
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Primitive value
  const valueStr = formatValue(value);
  const isMarkdownContent = typeof value === "string" && isMarkdown(value);
  const shouldRenderAsMarkdown = renderMarkdown && isMarkdownContent;

  return (
    <div className={styles.field} style={{ marginLeft: `${indent}px` }}>
      <div className={styles.fieldHeader}>
        <span className={styles.fieldKey}>{fieldKey}</span>
        <span className={styles.fieldType}>
          {isMarkdownContent ? "markdown" : typeof value}
        </span>
      </div>
      <div className={styles.fieldValue}>
        {shouldRenderAsMarkdown ? (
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

/**
 * Check if a record is eligible for diff view:
 * - has output_message field
 * - has input_chat array
 * - the last input_chat entry contains a code block (triple backticks)
 */
function isDiffEligible(record: any): boolean {
  if (!record || typeof record !== "object") return false;
  if (!("output_message" in record)) return false;
  if (!Array.isArray(record.input_chat) || record.input_chat.length === 0) return false;
  const lastChat = record.input_chat[record.input_chat.length - 1];
  const content = lastChat?.content ?? "";
  return typeof content === "string" && /```/.test(content);
}

export default function JsonlViewer({ filePath, initialRecord, onRecordChange }: JsonlViewerProps) {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<number>(0);
  const [availableFields, setAvailableFields] = useState<string[]>([]);
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [renderMarkdown, setRenderMarkdown] = useState(true);
  const [showDiffView, setShowDiffView] = useState(false);
  const [recordInputValue, setRecordInputValue] = useState("1");
  const [filterField, setFilterField] = useState<string>("");
  const [filterValue, setFilterValue] = useState<string>("");
  const [activeFilterField, setActiveFilterField] = useState<string>("");
  const [activeFilterValue, setActiveFilterValue] = useState<string>("");

  useEffect(() => {
    if (!filePath) {
      setRecords([]);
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

  // Keep the record input in sync with the selected record, and notify parent
  useEffect(() => {
    setRecordInputValue(String(selectedRecord + 1));
    onRecordChange?.(selectedRecord);
  }, [selectedRecord]);

  // Update available fields whenever the selected record changes
  useEffect(() => {
    if (records.length > 0 && selectedRecord >= 0 && selectedRecord < records.length) {
      const currentRecord = records[selectedRecord];
      const paths = extractAllFieldPaths(currentRecord);
      const fields = paths.sort();
      setAvailableFields(fields);

      // Auto-select top-level fields for the current record
      const topLevel = fields.filter(
        (f) => !f.includes(".") && !f.includes("["),
      );
      setSelectedFields(topLevel);
    }
  }, [selectedRecord, records]);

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
      if (firstMatch >= 0) setSelectedRecord(firstMatch);
    }
  };

  const clearFilter = () => {
    setFilterField("");
    setFilterValue("");
    setActiveFilterField("");
    setActiveFilterValue("");
  };

  const goToFilteredPrev = () => {
    if (currentFilterPos > 0) setSelectedRecord(filteredIndices[currentFilterPos - 1]);
  };

  const goToFilteredNext = () => {
    if (currentFilterPos < filteredIndices.length - 1) setSelectedRecord(filteredIndices[currentFilterPos + 1]);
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

  return (
    <div className={styles.container}>
      <div className={styles.recordSelector}>
        <button
          disabled={selectedRecord === 0}
          onClick={() => setSelectedRecord(selectedRecord - 1)}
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
                  setSelectedRecord(num - 1);
                } else {
                  setRecordInputValue(String(selectedRecord + 1));
                }
              }
            }}
            onBlur={() => {
              const num = parseInt(recordInputValue, 10);
              if (!isNaN(num) && num >= 1 && num <= records.length) {
                setSelectedRecord(num - 1);
              } else {
                setRecordInputValue(String(selectedRecord + 1));
              }
            }}
          />{" "}
          of {records.length}
        </span>
        <button
          disabled={selectedRecord === records.length - 1}
          onClick={() => setSelectedRecord(selectedRecord + 1)}
          className={styles.navButton}
        >
          Next →
        </button>
        {isDiffEligible(currentRecord) && (
          <button
            onClick={() => setShowDiffView(!showDiffView)}
            className={`${styles.navButton} ${showDiffView ? styles.activeViewButton : ""}`}
            title={showDiffView ? "Show field view" : "Show code diff"}
          >
            {showDiffView ? "📋 Fields" : "🔀 Diff"}
          </button>
        )}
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

      <div className={styles.content}>
        <div className={styles.filePath}>
          <strong>File:</strong> {filePath}
        </div>

        {showDiffView ? (
          <CodeDiffViewer filePath={filePath} sampleIndex={selectedRecord} />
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
      <JsonlCommentor filePath={filePath} recordIndex={selectedRecord} />
    </div>
  );
}
