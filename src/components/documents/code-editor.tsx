"use client";

import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import CodeMirror from "@uiw/react-codemirror";
import { useTheme } from "next-themes";
import { useMemo } from "react";

/** HTML / CSS source editor for document templates. */
export default function CodeEditor({
  value,
  onChange,
  language,
  height = "68dvh",
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  language: "html" | "css";
  height?: string;
  label: string;
}) {
  const { resolvedTheme } = useTheme();
  const extensions = useMemo(() => [language === "html" ? html() : css()], [language]);
  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      extensions={extensions}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      height={height}
      aria-label={label}
      basicSetup={{ foldGutter: true, highlightActiveLine: true, tabSize: 2 }}
      className="overflow-hidden rounded-sm border border-line text-[13px]"
    />
  );
}
