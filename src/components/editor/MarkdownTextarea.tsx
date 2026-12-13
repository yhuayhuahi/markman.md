import { useRef, type KeyboardEvent } from "react";

export interface MarkdownTextareaProps {
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function MarkdownTextarea({
  value,
  onChange,
  disabled = false,
  placeholder = "Escribe tu nota en Markdown puro...",
}: MarkdownTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    event.preventDefault();
    const target = event.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const nextValue = `${value.slice(0, start)}  ${value.slice(end)}`;
    onChange(nextValue);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.selectionStart = start + 2;
        textareaRef.current.selectionEnd = start + 2;
      }
    });
  };

  return (
    <textarea
      ref={textareaRef}
      className="mm-textarea"
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      spellCheck={false}
      aria-label="Editor Markdown"
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={handleKeyDown}
    />
  );
}
