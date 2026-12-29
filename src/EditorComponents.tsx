import { useEffect, useState, type MouseEvent } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Node, mergeAttributes, type JSONContent } from '@tiptap/core';
import type { Chapter, ChronicleEntity } from './model';

const ChronicleReference = Node.create({
  name: 'chronicleReference',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ entityId: { default: null }, label: { default: 'referência' } }),
  parseHTML: () => [{ tag: 'span[data-chronicle-reference]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, {
    'data-chronicle-reference': '',
    'data-entity-id': HTMLAttributes.entityId,
    class: 'chronicle-reference',
  }), HTMLAttributes.label],
});

export function RichEditor({ chapter, entities, onChange, onOpenEntity }: {
  chapter: Chapter;
  entities: ChronicleEntity[];
  onChange: (body: JSONContent) => void;
  onOpenEntity: (id: string) => void;
}) {
  const [referenceId, setReferenceId] = useState('');
  const editor = useEditor({
    extensions: [StarterKit, ChronicleReference],
    content: chapter.body,
    immediatelyRender: false,
    onUpdate: ({ editor: current }) => onChange(current.getJSON()),
    editorProps: { attributes: { class: 'chapter-editor-body', 'aria-label': `Texto do capítulo ${chapter.title}` } },
  }, [chapter.id]);

  const insertReference = () => {
    const target = entities.find((entity) => entity.id === referenceId);
    if (!target || !editor) return;
    editor.chain().focus().insertContent({ type: 'chronicleReference', attrs: { entityId: target.id, label: target.title } }).run();
    setReferenceId('');
  };

  const handleReferenceClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-entity-id]');
    if (target?.dataset.entityId) onOpenEntity(target.dataset.entityId);
  };

  if (!editor) return <div className="editor-loading">A abrir a pena…</div>;
  return <div className="rich-editor" onClick={handleReferenceClick}>
    <div className="editor-toolbar" role="toolbar" aria-label="Formatação do capítulo">
      <button type="button" className={editor.isActive('bold') ? 'active' : ''} onClick={() => editor.chain().focus().toggleBold().run()} aria-label="Negrito"><strong>B</strong></button>
      <button type="button" className={editor.isActive('italic') ? 'active' : ''} onClick={() => editor.chain().focus().toggleItalic().run()} aria-label="Itálico"><em>I</em></button>
      <span className="toolbar-divider" />
      <button type="button" className={editor.isActive('heading', { level: 2 }) ? 'active' : ''} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} aria-label="Título de secção">H2</button>
      <button type="button" className={editor.isActive('heading', { level: 3 }) ? 'active' : ''} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} aria-label="Subtítulo">H3</button>
      <button type="button" className={editor.isActive('bulletList') ? 'active' : ''} onClick={() => editor.chain().focus().toggleBulletList().run()} aria-label="Lista">• list</button>
      <span className="toolbar-spacer" />
      <div className="reference-insert">
        <select aria-label="Escolher referência" value={referenceId} onChange={(event) => setReferenceId(event.target.value)}>
          <option value="">Referenciar…</option>
          {entities.map((entity) => <option value={entity.id} key={entity.id}>{entity.title}</option>)}
        </select>
        <button type="button" onClick={insertReference} disabled={!referenceId} aria-label="Inserir referência">↗</button>
      </div>
    </div>
    <EditorContent editor={editor} />
  </div>;
}

export function ReadOnlyChapter({ chapter }: { chapter: Chapter }) {
  const editor = useEditor({ extensions: [StarterKit, ChronicleReference], content: chapter.body, editable: false, immediatelyRender: false }, [chapter.id]);
  useEffect(() => {
    if (editor) editor.commands.setContent(chapter.body);
  }, [chapter.body, editor]);
  return <EditorContent editor={editor} />;
}
