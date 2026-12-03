"use client";

import { useEffect, useRef, useState } from "react";
import { Bold, Italic, List, ListOrdered, Underline } from "lucide-react";
import { Button } from "@/components/ui/button";

const ALLOWED_TAGS = new Set(["P", "DIV", "BR", "STRONG", "B", "EM", "I", "U", "UL", "OL", "LI"]);
const BLOCKED_TAGS = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "MATH"]);

export function sanitizeRichText(value) {
  const parsed = new DOMParser().parseFromString(String(value || ""), "text/html");
  const cleanNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || "");
    if (node.nodeType !== Node.ELEMENT_NODE || BLOCKED_TAGS.has(node.tagName)) return null;

    const children = [...node.childNodes].map(cleanNode).filter(Boolean);
    if (!ALLOWED_TAGS.has(node.tagName)) {
      const fragment = document.createDocumentFragment();
      children.forEach((child) => fragment.appendChild(child));
      return fragment;
    }

    const element = document.createElement(node.tagName.toLowerCase());
    children.forEach((child) => element.appendChild(child));
    return element;
  };

  const container = document.createElement("div");
  [...parsed.body.childNodes].map(cleanNode).filter(Boolean).forEach((node) => container.appendChild(node));
  return container.innerHTML;
}

const toolbarActions = [
  { label: "Bold", command: "bold", Icon: Bold },
  { label: "Italic", command: "italic", Icon: Italic },
  { label: "Underline", command: "underline", Icon: Underline },
  { label: "Bulleted list", command: "insertUnorderedList", Icon: List },
  { label: "Numbered list", command: "insertOrderedList", Icon: ListOrdered },
];

export function RichTextEditor({ id, label, value, onChange, className = "" }) {
  const editorRef = useRef(null);

  useEffect(() => {
    const editor = editorRef.current;
    const cleanValue = sanitizeRichText(value);
    if (editor && editor.innerHTML !== cleanValue) editor.innerHTML = cleanValue;
  }, [value]);

  const handleInput = () => {
    onChange(sanitizeRichText(editorRef.current?.innerHTML));
  };

  return (
    <div className={`overflow-hidden rounded-md border border-input bg-background ${className}`}>
      <div className="flex flex-wrap gap-1 border-b p-1" role="toolbar" aria-label="Text formatting">
        {toolbarActions.map(({ label, command, Icon }) => (
          <Button
            key={command}
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label={label}
            title={label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              editorRef.current?.focus();
              document.execCommand(command, false);
              handleInput();
            }}
          >
            <Icon />
          </Button>
        ))}
      </div>
      <div
        id={id}
        ref={editorRef}
        role="textbox"
        aria-label={label}
        aria-multiline="true"
        contentEditable
        suppressContentEditableWarning
        onInput={handleInput}
        data-placeholder="Write here..."
        className="min-h-40 px-3 py-2 text-sm outline-none empty:before:pointer-events-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)] [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
      />
    </div>
  );
}

export function RichTextContent({ value, fallback, className = "" }) {
  const content = value || fallback || "";
  const [html, setHtml] = useState("");

  useEffect(() => {
    setHtml(sanitizeRichText(content));
  }, [content]);

  if (!html) {
    return <p className={className}>{content}</p>;
  }

  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
