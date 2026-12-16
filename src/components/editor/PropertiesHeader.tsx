import { useState } from "react";
import type { PropertyValue } from "../../types/contracts.ts";

export interface PropertyDisplayItem {
  key: string;
  value: string;
  kind: "boolean" | "number" | "string" | "list";
}

export interface PropertiesHeaderProps {
  properties: Record<string, PropertyValue>;
  tags: readonly string[];
  onSelectTag?: (tag: string) => void;
  defaultExpanded?: boolean;
  expanded?: boolean;
  hideToggle?: boolean;
}

export function mapPropertiesToDisplay(
  properties: Record<string, PropertyValue>,
): PropertyDisplayItem[] {
  return Object.entries(properties).map(([key, raw]) => {
    if (Array.isArray(raw)) {
      return { key, value: raw.join(", "), kind: "list" };
    }
    if (typeof raw === "boolean") {
      return { key, value: raw ? "true" : "false", kind: "boolean" };
    }
    if (typeof raw === "number") {
      return { key, value: String(raw), kind: "number" };
    }
    return { key, value: String(raw), kind: "string" };
  });
}

export function PropertiesHeader({
  properties,
  tags,
  onSelectTag,
  defaultExpanded = false,
  expanded: controlledExpanded,
  hideToggle = false,
}: PropertiesHeaderProps) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const expanded = controlledExpanded ?? internalExpanded;
  const items = mapPropertiesToDisplay(properties);

  if (items.length === 0 && tags.length === 0) {
    return null;
  }

  if (hideToggle && !expanded) {
    return null;
  }

  return (
    <section className="mm-props-header" data-testid="properties-header">
      {!hideToggle ? (
        <button
          type="button"
          className="mm-props-toggle"
          aria-expanded={expanded}
          onClick={() => setInternalExpanded((prev) => !prev)}
        >
          <span>{expanded ? "▾" : "▸"}</span>
          <span>
            Propiedades ({items.length}) · Etiquetas ({tags.length})
          </span>
        </button>
      ) : null}

      {expanded ? (
        <div className="mm-props-content">
          {items.length > 0 ? (
            <dl className="mm-props-grid">
              {items.map((item) => (
                <div key={item.key} style={{ display: "contents" }}>
                  <dt className="mm-props-key">{item.key}</dt>
                  <dd className="mm-props-value" data-prop-kind={item.kind}>
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          {tags.length > 0 ? (
            <div className="mm-props-tags" aria-label="Etiquetas de la nota">
              {tags.map((tag) => {
                const label = tag.startsWith("#") ? tag : `#${tag}`;
                const cleanTag = tag.startsWith("#") ? tag.slice(1) : tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    className="mm-tag-chip"
                    onClick={() => onSelectTag?.(cleanTag)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
