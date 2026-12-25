import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { syntaxHighlighting } from "@codemirror/language";
import { unifiedMergeView } from "@codemirror/merge";
import { EditorState, type Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";
import { basicSetup, EditorView } from "codemirror";
import { useEffect, useRef } from "react";

function languageOf(path: string): Extension {
  const extension = path.slice(path.lastIndexOf(".") + 1);
  if (extension === "html" || extension === "svg") return html();
  if (extension === "css") return css();
  if (extension === "json") return json();
  if (/^[cm]?[jt]sx?$/.test(extension))
    return javascript({
      jsx: extension.endsWith("x"),
      typescript: extension.includes("ts"),
    });
  return [];
}

/**
 * One file's code. Its text belongs to the editor while it is mounted: give it
 * a `key` to show another file, or another version of it.
 */
export function CodeEditor({
  path,
  text,
  label,
  readOnly,
  against,
  onChange,
  onSave,
}: {
  path: string;
  text: string;
  label: string;
  readOnly: boolean;
  /** Shows what changed since this earlier content. */
  against: string | undefined;
  onChange: (text: string) => void;
  onSave: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({ onChange, onSave });
  latest.current = { onChange, onSave };
  const start = useRef(text);
  start.current = text;
  useEffect(() => {
    if (host.current === null) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: start.current,
        extensions: [
          keymap.of([
            {
              key: "Mod-s",
              preventDefault: true,
              run: () => {
                latest.current.onSave();
                return true;
              },
            },
          ]),
          basicSetup,
          languageOf(path),
          syntaxHighlighting(classHighlighter),
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
          EditorView.contentAttributes.of({ "aria-label": label }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged)
              latest.current.onChange(update.state.doc.toString());
          }),
          against === undefined
            ? []
            : unifiedMergeView({ original: against, mergeControls: false }),
        ],
      }),
    });
    return () => view.destroy();
  }, [path, label, readOnly, against]);
  return <div ref={host} className="m-cded" />;
}
