"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import styles from "./JsonlCommentor.module.css";

const API_BASE = "http://localhost:8000";

// ---------------------------------------------------------------------------
// Types matching backend models
// ---------------------------------------------------------------------------

interface FieldSpec {
  name: string;
  label: string;
  field_type: "text" | "number" | "radio" | "tag" | "tags";
  required: boolean;
  placeholder?: string | null;
  options?: string[] | null;
  dynamic_options_url?: string | null;
  min_value?: number | null;
  max_value?: number | null;
  default_value?: any;
  read_only?: boolean;
}

interface CommentorSpec {
  commentor_id: string;
  title: string;
  description: string;
  fields: FieldSpec[];
  allow_multiple_entries: boolean;
  entry_label: string;
  file_path_patterns: string[];
}

interface CommentEntry {
  values: Record<string, any>;
}

interface CommentsResponse {
  record_index: number;
  entries: CommentEntry[];
  created_at?: string | null;
  updated_at?: string | null;
}

// ---------------------------------------------------------------------------
// Sub-components for each field type
// ---------------------------------------------------------------------------

function TextField({
  field,
  value,
  onChange,
}: {
  field: FieldSpec;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <textarea
      className={styles.textInput}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={field.placeholder ?? ""}
    />
  );
}

function NumberField({
  field,
  value,
  onChange,
}: {
  field: FieldSpec;
  value: number | "";
  onChange: (v: number | "") => void;
}) {
  return (
    <input
      type="number"
      className={styles.numberInput}
      value={value}
      min={field.min_value ?? undefined}
      max={field.max_value ?? undefined}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === "") {
          onChange("");
        } else {
          onChange(Number(raw));
        }
      }}
    />
  );
}

function RadioField({
  field,
  value,
  onChange,
}: {
  field: FieldSpec;
  value: string;
  onChange: (v: string) => void;
}) {
  const options = field.options ?? [];
  const locked = field.read_only === true;
  return (
    <div className={styles.radioGroup}>
      {options.map((opt) => (
        <label
          key={opt}
          className={`${styles.radioOption} ${locked ? styles.radioOptionLocked : ""}`}
          title={locked ? "Fixed for this pass; only the categories can be changed" : undefined}
        >
          <input
            type="radio"
            name={field.name}
            checked={value === opt}
            disabled={locked}
            onChange={() => {
              if (!locked) onChange(opt);
            }}
          />
          <span
            className={`${styles.radioLabel} ${value === opt ? styles.radioLabelSelected : ""}`}
          >
            {opt}
          </span>
        </label>
      ))}
      {locked && (
        <span className={styles.lockedHint}>
          fixed — only the categories can be changed
        </span>
      )}
    </div>
  );
}

function TagField({
  field,
  value,
  onChange,
  dynamicTags,
}: {
  field: FieldSpec;
  value: string;
  onChange: (v: string) => void;
  dynamicTags: string[];
}) {
  const suggestions = dynamicTags.length > 0 ? dynamicTags : (field.options ?? []);

  return (
    <div className={styles.tagField}>
      <div className={styles.tagInputRow}>
        <input
          type="text"
          className={styles.tagInput}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder ?? "Type or select a tag..."}
          list={`datalist-${field.name}`}
        />
        <datalist id={`datalist-${field.name}`}>
          {suggestions.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>
      <div className={styles.tagSuggestions}>
        {suggestions.map((tag) => (
          <button
            key={tag}
            type="button"
            className={`${styles.tagSuggestion} ${value === tag ? styles.tagSuggestionSelected : ""}`}
            onClick={() => onChange(tag)}
          >
            {tag}
          </button>
        ))}
      </div>
    </div>
  );
}

// A tag field holding several values at once. Anything typed in is accepted,
// not just what is suggested, so a category the taxonomy does not have yet can
// be introduced while annotating; it is suggested from then on, because the
// suggestions are collected from what has already been saved.
function TagsField({
  field,
  value,
  onChange,
  dynamicTags,
}: {
  field: FieldSpec;
  value: string[];
  onChange: (v: string[]) => void;
  dynamicTags: string[];
}) {
  const [draft, setDraft] = useState("");
  const suggestions = dynamicTags.length > 0 ? dynamicTags : (field.options ?? []);

  const add = (tag: string) => {
    const clean = tag.trim();
    if (clean && !value.includes(clean)) onChange([...value, clean]);
    setDraft("");
  };

  const remove = (tag: string) => onChange(value.filter((t) => t !== tag));

  const toggle = (tag: string) =>
    value.includes(tag) ? remove(tag) : onChange([...value, tag]);

  return (
    <div className={styles.tagField}>
      {value.length > 0 && (
        <div className={styles.chipRow}>
          {value.map((tag) => (
            <span key={tag} className={styles.chip}>
              {tag}
              <button
                type="button"
                className={styles.chipRemove}
                onClick={() => remove(tag)}
                title={`Remove ${tag}`}
              >
                {"\u00D7"}
              </button>
            </span>
          ))}
        </div>
      )}
      <div className={styles.tagInputRow}>
        <input
          type="text"
          className={styles.tagInput}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              // Enter would submit, and a comma reads as a separator here.
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && draft === "" && value.length > 0) {
              remove(value[value.length - 1]);
            }
          }}
          onBlur={() => add(draft)}
          placeholder={field.placeholder ?? "Type a value and press Enter..."}
          list={`datalist-${field.name}`}
        />
        <datalist id={`datalist-${field.name}`}>
          {suggestions.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <button
          type="button"
          className={styles.addTagButton}
          onClick={() => add(draft)}
          disabled={draft.trim() === ""}
        >
          Add
        </button>
      </div>
      <div className={styles.tagSuggestions}>
        {suggestions.map((tag) => (
          <button
            key={tag}
            type="button"
            className={`${styles.tagSuggestion} ${value.includes(tag) ? styles.tagSuggestionSelected : ""}`}
            onClick={() => toggle(tag)}
          >
            {tag}
          </button>
        ))}
      </div>
    </div>
  );
}

// A stored value may be a single tag or a list of them: the field used to hold
// one category and now holds several, and both shapes are in the store.
function asTagList(value: any): string[] {
  if (Array.isArray(value)) return value.filter((v) => String(v).trim() !== "");
  if (typeof value === "string" && value.trim() !== "") return [value.trim()];
  return [];
}

// ---------------------------------------------------------------------------
// Entry card
// ---------------------------------------------------------------------------

function EntryCard({
  spec,
  entry,
  index,
  entryLabel,
  canRemove,
  onUpdate,
  onRemove,
  dynamicTags,
}: {
  spec: CommentorSpec;
  entry: CommentEntry;
  index: number;
  entryLabel: string;
  canRemove: boolean;
  onUpdate: (values: Record<string, any>) => void;
  onRemove: () => void;
  dynamicTags: Record<string, string[]>;
}) {
  const updateField = (name: string, value: any) => {
    onUpdate({ ...entry.values, [name]: value });
  };

  return (
    <div className={styles.entryCard}>
      <div className={styles.entryHeader}>
        <span className={styles.entryLabel}>
          {entryLabel} #{index + 1}
        </span>
        {canRemove && (
          <button
            type="button"
            className={styles.removeButton}
            onClick={onRemove}
          >
            Remove
          </button>
        )}
      </div>
      <div className={styles.entryFields}>
        {spec.fields.map((field) => (
          <div key={field.name} className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>
              {field.label}
              {field.required && <span className={styles.required}>*</span>}
            </label>
            {field.field_type === "text" && (
              <TextField
                field={field}
                value={entry.values[field.name] ?? ""}
                onChange={(v) => updateField(field.name, v)}
              />
            )}
            {field.field_type === "number" && (
              <NumberField
                field={field}
                value={entry.values[field.name] ?? ""}
                onChange={(v) => updateField(field.name, v)}
              />
            )}
            {field.field_type === "radio" && (
              <RadioField
                field={field}
                value={entry.values[field.name] ?? ""}
                onChange={(v) => updateField(field.name, v)}
              />
            )}
            {field.field_type === "tag" && (
              <TagField
                field={field}
                value={entry.values[field.name] ?? ""}
                onChange={(v) => updateField(field.name, v)}
                dynamicTags={dynamicTags[field.name] ?? []}
              />
            )}
            {field.field_type === "tags" && (
              <TagsField
                field={field}
                value={asTagList(entry.values[field.name])}
                onChange={(v) => updateField(field.name, v)}
                dynamicTags={dynamicTags[field.name] ?? []}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface JsonlCommentorProps {
  filePath: string | null;
  recordIndex: number;
}

export default function JsonlCommentor({
  filePath,
  recordIndex,
}: JsonlCommentorProps) {
  const [spec, setSpec] = useState<CommentorSpec | null>(null);
  const [entries, setEntries] = useState<CommentEntry[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState(false);
  const [dynamicTags, setDynamicTags] = useState<Record<string, string[]>>({});
  const [collapsed, setCollapsed] = useState(false);

  // Track what we last loaded so we can detect prop changes
  const loadedRef = useRef<{ filePath: string | null; recordIndex: number }>({
    filePath: null,
    recordIndex: -1,
  });

  // Fetch spec when filePath changes
  useEffect(() => {
    if (!filePath) {
      setSpec(null);
      return;
    }

    const params = new URLSearchParams({ file_path: filePath });
    fetch(`${API_BASE}/api/commentor/spec?${params}`)
      .then((res) => {
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: CommentorSpec | null) => {
        setSpec(data);
      })
      .catch(() => {
        setSpec(null);
      });
  }, [filePath]);

  // Fetch dynamic tags when spec loads
  useEffect(() => {
    if (!spec) {
      setDynamicTags({});
      return;
    }

    const tagFields = spec.fields.filter(
      (f) => (f.field_type === "tag" || f.field_type === "tags") && f.dynamic_options_url
    );

    tagFields.forEach((field) => {
      fetch(`${API_BASE}${field.dynamic_options_url}`)
        .then((res) => {
          if (!res.ok) return [];
          return res.json();
        })
        .then((tags: string[]) => {
          setDynamicTags((prev) => ({ ...prev, [field.name]: tags }));
        })
        .catch(() => {});
    });
  }, [spec]);

  // Fetch existing comments when filePath/recordIndex/spec changes
  useEffect(() => {
    if (!filePath || !spec) {
      setEntries([]);
      setDirty(false);
      return;
    }

    // Avoid re-fetching for the same params
    if (
      loadedRef.current.filePath === filePath &&
      loadedRef.current.recordIndex === recordIndex
    ) {
      return;
    }

    const params = new URLSearchParams({
      file_path: filePath,
      record_index: String(recordIndex),
      commentor_id: spec.commentor_id,
    });

    fetch(`${API_BASE}/api/commentor/comments?${params}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: CommentsResponse) => {
        setEntries(data.entries);
        setDirty(false);
        setSavedMessage(false);
        loadedRef.current = { filePath, recordIndex };
      })
      .catch(() => {
        setEntries([]);
        setDirty(false);
      });
  }, [filePath, recordIndex, spec]);

  const makeEmptyEntry = useCallback((): CommentEntry => {
    const values: Record<string, any> = {};
    if (spec) {
      for (const field of spec.fields) {
        if (field.default_value !== null && field.default_value !== undefined) {
          values[field.name] = field.default_value;
        } else {
          values[field.name] = field.field_type === "tags" ? [] : "";
        }
      }
    }
    return { values };
  }, [spec]);

  const addEntry = () => {
    setEntries((prev) => [...prev, makeEmptyEntry()]);
    setDirty(true);
  };

  const removeEntry = (index: number) => {
    setEntries((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  };

  const updateEntry = (index: number, values: Record<string, any>) => {
    setEntries((prev) =>
      prev.map((e, i) => (i === index ? { values } : e))
    );
    setDirty(true);
    setSavedMessage(false);
  };

  const save = async () => {
    if (!filePath || !spec) return;

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/commentor/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_path: filePath,
          record_index: recordIndex,
          commentor_id: spec.commentor_id,
          entries,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: CommentsResponse = await res.json();
      setEntries(data.entries);
      setDirty(false);
      setSavedMessage(true);
      loadedRef.current = { filePath, recordIndex };

      // Refresh dynamic tags after save (new tags may have been created)
      const tagFields = spec.fields.filter(
        (f) => (f.field_type === "tag" || f.field_type === "tags") && f.dynamic_options_url
      );
      tagFields.forEach((field) => {
        fetch(`${API_BASE}${field.dynamic_options_url}`)
          .then((res) => (res.ok ? res.json() : []))
          .then((tags: string[]) => {
            setDynamicTags((prev) => ({ ...prev, [field.name]: tags }));
          })
          .catch(() => {});
      });
    } catch (err) {
      console.error("Failed to save comments:", err);
    } finally {
      setSaving(false);
    }
  };

  // Don't render if no spec matches this file
  if (!spec) return null;

  return (
    <div className={styles.commentorContainer}>
      <div className={styles.commentorHeader}>
        <button
          type="button"
          className={styles.collapseButton}
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? "Expand" : "Minimize"}
        >
          {collapsed ? "\u25B2" : "\u25BC"}
        </button>
        <h3 className={styles.commentorTitle}>{spec.title}</h3>
        {dirty && <span className={styles.dirtyIndicator}>Unsaved</span>}
        {collapsed && entries.length > 0 && (
          <span className={styles.entryCount}>
            {entries.length} {spec.entry_label.toLowerCase()}
            {entries.length !== 1 ? "s" : ""}
          </span>
        )}
      </div>

      {!collapsed && (
        <>
          <p className={styles.commentorDescription}>{spec.description}</p>

          <div className={styles.entriesList}>
            {entries.length === 0 ? (
              <div className={styles.emptyEntries}>
                No {spec.entry_label.toLowerCase()}s yet. Click &quot;Add{" "}
                {spec.entry_label}&quot; to start annotating.
              </div>
            ) : (
              entries.map((entry, idx) => (
                <EntryCard
                  key={idx}
                  spec={spec}
                  entry={entry}
                  index={idx}
                  entryLabel={spec.entry_label}
                  canRemove={true}
                  onUpdate={(values) => updateEntry(idx, values)}
                  onRemove={() => removeEntry(idx)}
                  dynamicTags={dynamicTags}
                />
              ))
            )}
          </div>

          <div className={styles.actions}>
            {spec.allow_multiple_entries && (
              <button
                type="button"
                className={styles.addButton}
                onClick={addEntry}
              >
                + Add {spec.entry_label}
              </button>
            )}
            {!spec.allow_multiple_entries && entries.length === 0 && (
              <button
                type="button"
                className={styles.addButton}
                onClick={addEntry}
              >
                + Add {spec.entry_label}
              </button>
            )}
            <button
              type="button"
              className={styles.saveButton}
              onClick={save}
              disabled={saving || !dirty}
            >
              {saving ? "Saving..." : "Save"}
            </button>
            {savedMessage && !dirty && (
              <span className={styles.savedMessage}>Saved</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
