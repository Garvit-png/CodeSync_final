import React, { useEffect, useRef } from 'react';
import { File, CursorUpdate, Snippet } from '../types';
import MonacoEditor, { useMonaco } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';

interface EditorProps {
  activeFile: File | null;
  onUpdate: (content: string) => void;
  onCursorChange?: (update: Omit<CursorUpdate, 'userId' | 'userName' | 'userColor'>) => void;
  remoteCursors?: Record<string, CursorUpdate>;
  theme: 'light' | 'dark';
  currentUserId?: string;
  lineNumberToReveal?: number | null;
  snippets?: Snippet[];
}

export const MonacoEditorWrapper: React.FC<EditorProps> = ({ 
  activeFile, 
  onUpdate, 
  onCursorChange,
  remoteCursors = {},
  theme,
  currentUserId,
  lineNumberToReveal,
  snippets = []
}) => {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const decorationIdsRef = useRef<string[]>([]);
  const styleElementRef = useRef<HTMLStyleElement | null>(null);
  const monacoInstance = useMonaco();
  
  // Track if the update was triggered by the user typing to prevent circular updates
  const isLocalTyping = useRef(false);

  // Initialize CSS for cursor colors
  useEffect(() => {
    if (!styleElementRef.current) {
      const style = document.createElement('style');
      style.id = 'collaborative-cursors-style';
      document.head.appendChild(style);
      styleElementRef.current = style;
    }
    return () => {
      if (styleElementRef.current && styleElementRef.current.parentNode) {
        styleElementRef.current.parentNode.removeChild(styleElementRef.current);
        styleElementRef.current = null;
      }
    };
  }, []);

  // Sync content updates from other users while preserving cursor
  useEffect(() => {
    if (editorRef.current && activeFile) {
      const model = editorRef.current.getModel();
      if (model && model.getValue() !== activeFile.content) {
        // If the content difference is due to local typing, we let Monaco handle it naturally via onChange.
        // If it's remote, we must update carefully.
        if (!isLocalTyping.current) {
             const position = editorRef.current.getPosition();
             // Push edit operation without adding to undo stack to avoid messing up history
             model.setValue(activeFile.content); 
             if (position) editorRef.current.setPosition(position);
        }
      }
    }
    // Reset the flag
    isLocalTyping.current = false;
  }, [activeFile?.content]);

  // Register Snippets
  useEffect(() => {
    if (!monacoInstance || !snippets) return;

    const disposables: monaco.IDisposable[] = [];
    const languages = ['javascript', 'html', 'css'];

    languages.forEach(lang => {
        const langSnippets = snippets.filter(s => s.language === 'all' || s.language === lang);
        if (langSnippets.length === 0) return;

        const provider = monacoInstance.languages.registerCompletionItemProvider(lang, {
            provideCompletionItems: (model, position) => {
                const word = model.getWordUntilPosition(position);
                const range = {
                    startLineNumber: position.lineNumber,
                    endLineNumber: position.lineNumber,
                    startColumn: word.startColumn,
                    endColumn: word.endColumn,
                };

                const suggestions = langSnippets.map(s => ({
                    label: s.trigger,
                    kind: monacoInstance.languages.CompletionItemKind.Snippet,
                    documentation: s.description || s.name,
                    insertText: s.content,
                    insertTextRules: monacoInstance.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                    range: range,
                    detail: s.name
                }));

                return { suggestions };
            }
        });
        disposables.push(provider);
    });

    return () => {
        disposables.forEach(d => d.dispose());
    };
  }, [monacoInstance, snippets]);

  // Update Decorations (Cursors) when remoteCursors change
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !activeFile) return;

    const newDecorations: monaco.editor.IModelDeltaDecoration[] = [];
    let cssRules = '';
    
    // Remote Cursor Logic
    (Object.values(remoteCursors) as CursorUpdate[]).forEach((cursor) => {
      // Check if cursor belongs to the current file and is NOT the current user
      if (cursor.fileId !== activeFile.id || cursor.userId === currentUserId) return;

      const className = `cursor-${cursor.userId}`;
      
      cssRules += `
        .cursor-${cursor.userId} {
          border-left: 2px solid ${cursor.userColor} !important;
          position: relative;
        }
        .cursor-${cursor.userId}::after {
          content: "${cursor.userName}";
          position: absolute;
          top: -18px;
          left: -2px;
          background-color: ${cursor.userColor};
          color: white;
          font-family: 'Outfit', sans-serif;
          font-size: 10px;
          padding: 1px 4px;
          border-radius: 3px;
          white-space: nowrap;
          pointer-events: none;
          z-index: 10;
          opacity: 1;
        }
        .selection-${cursor.userId} {
          background-color: ${cursor.userColor}30 !important;
        }
      `;

      // Cursor Decoration
      newDecorations.push({
        range: new monaco.Range(
          cursor.position.lineNumber, 
          cursor.position.column, 
          cursor.position.lineNumber, 
          cursor.position.column
        ),
        options: {
          className: className,
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          zIndex: 100
        }
      });

      // Selection Decoration
      if (
        cursor.selection && 
        (cursor.selection.startLineNumber !== cursor.selection.endLineNumber || 
         cursor.selection.startColumn !== cursor.selection.endColumn)
      ) {
        newDecorations.push({
          range: new monaco.Range(
            cursor.selection.startLineNumber,
            cursor.selection.startColumn,
            cursor.selection.endLineNumber,
            cursor.selection.endColumn
          ),
          options: {
            className: `selection-${cursor.userId}`,
            stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
          }
        });
      }
    });

    if (styleElementRef.current) {
      styleElementRef.current.textContent = cssRules;
    }

    decorationIdsRef.current = editor.deltaDecorations(decorationIdsRef.current, newDecorations);

  }, [remoteCursors, activeFile, currentUserId, theme]);


  const handleEditorDidMount = (editor: monaco.editor.IStandaloneCodeEditor) => {
    editorRef.current = editor;

    editor.onDidChangeCursorPosition((e) => {
      if (!activeFile || !onCursorChange) return;
      const selection = editor.getSelection();
      onCursorChange({
        fileId: activeFile.id,
        position: { lineNumber: e.position.lineNumber, column: e.position.column },
        selection: selection ? {
          startLineNumber: selection.startLineNumber,
          startColumn: selection.startColumn,
          endLineNumber: selection.endLineNumber,
          endColumn: selection.endColumn
        } : {
          startLineNumber: e.position.lineNumber,
          startColumn: e.position.column,
          endLineNumber: e.position.lineNumber,
          endColumn: e.position.column
        }
      });
    });
  };

  const handleEditorChange = (value: string | undefined) => {
      isLocalTyping.current = true;
      onUpdate(value || '');
  };

  if (!activeFile) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-gray-500 bg-[#1e1e1e]">
        <svg className="w-16 h-16 mb-4 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
        <p className="text-sm opacity-50">Select a file to start coding</p>
      </div>
    );
  }

  const languageMap: Record<string, string> = {
    'javascript': 'javascript',
    'html': 'html',
    'css': 'css'
  };

  return (
    <div className="w-full h-full overflow-hidden relative">
       <MonacoEditor
        height="100%"
        width="100%"
        language={languageMap[activeFile.language] || 'javascript'}
        value={activeFile.content} // Controlled component for collaboration
        theme={(theme === 'dark' ? 'vs-dark' : 'light') as any}
        onChange={handleEditorChange}
        onMount={handleEditorDidMount}
        loading={<div className="text-white p-4">Loading Editor...</div>}
        options={{
          minimap: { enabled: true },
          fontSize: 14,
          fontFamily: "'JetBrains Mono', monospace",
          fontLigatures: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
          smoothScrolling: true,
          contextmenu: true,
          autoClosingBrackets: 'always',
          autoClosingQuotes: 'always',
          formatOnPaste: true,
          formatOnType: true,
          wordWrap: 'on',
          padding: { top: 16, bottom: 16 },
        }}
      />
    </div>
  );
};

export const Editor = MonacoEditorWrapper;