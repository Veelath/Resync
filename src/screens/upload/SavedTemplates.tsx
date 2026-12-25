import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { deleteSavedTemplate, fetchSavedTemplateFile, listSavedTemplates, saveTemplateToAccount, updateSavedTemplate, type SavedTemplateChapter, type SavedTemplateRecord } from '../../services/api';
import { savedFile, type SavedTemplate } from '../../lib/savedTemplate';
import { TemplateViewer } from './TemplateViewer';

export const templateMeta = (template: Pick<SavedTemplateRecord, 'department' | 'institution'>) => [template.department, template.institution].filter(Boolean).join(' · ');
export const templateDate = (iso: string) => { const date = new Date(iso); return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { dateStyle: 'medium' }); };
const sectionCount = (chapters: SavedTemplateChapter[]) => chapters.reduce((total, chapter) => total + chapter.sections.length, 0);
const kb = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The signed-in student's saved templates, kept on the account. Every file is fetched from the server when it is needed, never from a local copy. */
export function useSavedTemplates(signedIn: boolean) {
  const [items, setItems] = useState<SavedTemplateRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const files = useRef(new Map<string, File>());
  const reload = useCallback(async () => {
    if (!signedIn) { setItems([]); setError(null); return; }
    setLoading(true);
    try { setItems(await listSavedTemplates()); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'We could not load your saved templates.'); }
    finally { setLoading(false); }
  }, [signedIn]);
  useEffect(() => { void reload(); }, [reload]);
  const fileOf = useCallback(async (template: SavedTemplateRecord): Promise<File> => {
    const known = files.current.get(template.id);
    if (known) return known;
    const file = await fetchSavedTemplateFile(template.id, template.file_name);
    files.current.set(template.id, file);
    return file;
  }, []);
  const save = useCallback(async (input: { file: File; name: string; department?: string; institution?: string; chapters: SavedTemplateChapter[] }) => {
    const created = await saveTemplateToAccount(input);
    files.current.set(created.id, input.file);   // the very file that was uploaded
    setItems(list => [created, ...list]);
    return created;
  }, []);
  const rename = useCallback(async (id: string, changes: { name?: string; department?: string; institution?: string }) => {
    const updated = await updateSavedTemplate(id, changes);
    setItems(list => list.map(item => item.id === id ? updated : item));
    return updated;
  }, []);
  const remove = useCallback(async (id: string) => {
    await deleteSavedTemplate(id);
    files.current.delete(id);
    setItems(list => list.filter(item => item.id !== id));
  }, []);
  return { items, loading, error, reload, fileOf, save, rename, remove };
}
export type SavedTemplatesState = ReturnType<typeof useSavedTemplates>;

type Viewing = { name: string; detail: string; file: File | null; loading: boolean; problem: string | null };

/** The "Your saved templates" gallery: choose, preview the exact uploaded file, rename and delete. Also the form that saves the template being edited under a name. */
export function SavedTemplates({ state, signedIn, activeId, onUse, current, saveOpen, onSaveOpenChange, legacy, onLegacyDone, onLegacyUse, notify }: {
  state: SavedTemplatesState; signedIn: boolean; activeId: string | null;
  onUse: (template: SavedTemplateRecord, file: File) => void;
  current: { file: File | null; chapters: { title: string; sections: string[] }[] };
  saveOpen: boolean; onSaveOpenChange: (open: boolean) => void;
  /** A template an earlier version kept only in this browser. */
  legacy: SavedTemplate | null; onLegacyDone: () => void; onLegacyUse: () => void;
  notify: (message: string, kind?: 'ok' | 'error') => void;
}) {
  const { items, loading, error } = state;
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: '', department: '', institution: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [formName, setFormName] = useState({ name: '', department: '', institution: '' });
  const [formProblem, setFormProblem] = useState<string | null>(null);
  const [legacyName, setLegacyName] = useState('');
  const [find, setFind] = useState('');
  const fileTitle = current.file ? current.file.name.replace(/\.[^.]+$/, '') : '';
  useEffect(() => { if (saveOpen && fileTitle) setFormName(form => form.name ? form : { ...form, name: fileTitle }); }, [saveOpen, fileTitle]);
  const nameBox = useRef<HTMLInputElement>(null);
  useEffect(() => { if (saveOpen) nameBox.current?.focus(); }, [saveOpen]);

  const problemOf = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong. Please try again.';

  async function preview(template: SavedTemplateRecord) {
    const detail = [templateMeta(template), `Saved ${templateDate(template.created_at)}`].filter(Boolean).join(' · ');
    setViewing({ name: template.name, detail, file: null, loading: true, problem: null });
    try { setViewing({ name: template.name, detail, file: await state.fileOf(template), loading: false, problem: null }); }
    catch (e) { setViewing({ name: template.name, detail, file: null, loading: false, problem: problemOf(e) }); }
  }
  async function use(template: SavedTemplateRecord) {
    setBusy(template.id);
    try { onUse(template, await state.fileOf(template)); }
    catch (e) { notify(problemOf(e), 'error'); }
    finally { setBusy(null); }
  }
  async function submitRename(template: SavedTemplateRecord) {
    setBusy(template.id);
    try {
      await state.rename(template.id, { name: draft.name });
      setRenaming(null); notify('Template updated.');
    } catch (e) { notify(problemOf(e), 'error'); }
    finally { setBusy(null); }
  }
  async function remove(template: SavedTemplateRecord) {
    if (!window.confirm(`Delete "${template.name}"? Scan reports that used it keep their results. This cannot be undone.`)) return;
    setBusy(template.id);
    try { await state.remove(template.id); notify('Template deleted.'); }
    catch (e) { notify(problemOf(e), 'error'); }
    finally { setBusy(null); }
  }
  async function submitSave(event: React.FormEvent) {
    event.preventDefault();
    setFormProblem(null);
    if (!current.file) { setFormProblem('Attach your school template first, then save it.'); return; }
    if (!formName.name.trim()) { setFormProblem('Give the template a name.'); return; }
    setBusy('new');
    try {
      await state.save({ file: current.file, name: formName.name, chapters: current.chapters });
      setFormName({ name: '', department: '', institution: '' }); onSaveOpenChange(false); notify('Template saved to your account.');
    } catch (e) { setFormProblem(problemOf(e)); }
    finally { setBusy(null); }
  }
  async function importLegacy() {
    const file = savedFile(legacy);
    if (!legacy || !file) return;
    setBusy('legacy');
    try {
      await state.save({ file, name: legacyName.trim() || file.name.replace(/\.[^.]+$/, ''), chapters: legacy.chapters });
      onLegacyDone(); notify('Template moved to your account.');
    } catch (e) { notify(problemOf(e), 'error'); }
    finally { setBusy(null); }
  }

  const needle = find.trim().toLowerCase();
  const shown = needle ? items.filter(item => [item.name, item.file_name, item.department, item.institution].some(text => (text ?? '').toLowerCase().includes(needle))) : items;
  const legacyFile = savedFile(legacy);
  return <section aria-label="Your saved templates" className="uf-card uf-tpl" style={{ padding: 22 }}>
    <div className="uf-eb is-muted">Your saved templates</div>
    {!signedIn && <p className="uf-tpl-note">Sign in to keep several templates on your account.</p>}
    {signedIn && saveOpen && <form className="uf-tpl-form" onSubmit={submitSave} aria-label="Save this template">
      <b>Save this template</b>
      <label>Name <span aria-hidden="true">*</span>
        <input ref={nameBox} required value={formName.name} onChange={e => setFormName({ ...formName, name: e.target.value })} maxLength={120} placeholder="e.g. CCS thesis format 2026" /></label>
      {!current.file && <p className="uf-tpl-note">Attach your school's template file on the left first.</p>}
      {formProblem && <p role="alert" className="uf-tpl-error">{formProblem}</p>}
      <div className="uf-tpl-row">
        <button type="submit" className="uf-btn is-sm" disabled={busy === 'new' || !current.file}>{busy === 'new' ? 'Saving…' : 'Save template'}</button>
        <button type="button" className="uf-btn is-ghost is-sm" onClick={() => { onSaveOpenChange(false); setFormProblem(null); }}>Cancel</button>
      </div>
      <p className="uf-tpl-note">Saved under this name, next to your other templates. Nothing is replaced.</p>
    </form>}
    {signedIn && loading && !items.length && <p role="status" className="uf-tpl-note">Loading your templates…</p>}
    {signedIn && error && <div role="alert" className="uf-tpl-error">{error} <button type="button" className="uf-link" onClick={() => void state.reload()}>Try again</button></div>}
    {signedIn && !loading && !error && !items.length && !legacy && <p className="uf-tpl-note">No saved templates yet. Attach your school's template, then choose Save template to keep it here.</p>}
    {items.length > 1 && <input type="search" className="uf-tpl-search" value={find} onChange={e => setFind(e.target.value)} placeholder="Search saved templates" aria-label="Search saved templates" />}
    {find.trim() && !shown.length && <p className="uf-tpl-note">No saved template matches "{find.trim()}".</p>}
    <ul className="uf-tpl-list" aria-label="Saved templates">
      {shown.map(template => {
        const editing = renaming === template.id;
        const meta = templateMeta(template);
        return <li key={template.id} className={`uf-tpl-item ${activeId === template.id ? 'is-active' : ''}`} data-testid="saved-template">
          {editing ? <form className="uf-tpl-form" onSubmit={e => { e.preventDefault(); void submitRename(template); }}>
            <label>Name<input autoFocus required value={draft.name} maxLength={120} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
            <div className="uf-tpl-row">
              <button type="submit" className="uf-btn is-sm" disabled={busy === template.id}>Save</button>
              <button type="button" className="uf-btn is-ghost is-sm" onClick={() => setRenaming(null)}>Cancel</button>
            </div>
          </form> : <>
            <div className="uf-tpl-head">
              <b className="uf-tpl-name">{template.name}</b>
              {activeId === template.id && <span className="uf-pill">In use</span>}
            </div>
            {meta && <div className="uf-tpl-meta">{meta}</div>}
            <div className="uf-tpl-meta">{template.file_name} · {kb(template.file_size)} · saved {templateDate(template.created_at)} · {template.chapters.length} {template.chapters.length === 1 ? 'chapter' : 'chapters'}, {sectionCount(template.chapters)} sections</div>
            <div className="uf-tpl-actions">
              <button type="button" className="uf-btn is-sm" disabled={busy === template.id} onClick={() => void use(template)} aria-label={`Use ${template.name}`}>{activeId === template.id ? 'Using this' : 'Use'}</button>
              <button type="button" className="uf-btn is-ghost is-sm" onClick={() => void preview(template)} aria-label={`Preview ${template.name}`}>Preview</button>
              <details className="uf-tpl-more">
                <summary className="uf-btn is-ghost is-sm" aria-label={`More actions for ${template.name}`}>⋯</summary>
                <div className="uf-tpl-menu">
              <button type="button" className="uf-btn is-ghost is-sm uf-tpl-menu-item" onClick={e => { e.currentTarget.closest('details')?.removeAttribute('open'); setRenaming(template.id); setDraft({ name: template.name, department: template.department ?? '', institution: template.institution ?? '' }); }} aria-label={`Rename ${template.name}`}>Rename</button>
              <button type="button" className="uf-btn is-ghost is-danger is-sm uf-tpl-menu-item" disabled={busy === template.id} onClick={e => { e.currentTarget.closest('details')?.removeAttribute('open'); void remove(template); }} aria-label={`Delete ${template.name}`}>Delete</button>
                </div>
              </details>
            </div>
          </>}
        </li>;
      })}
    </ul>
    {signedIn && legacy && <div className="uf-tpl-item is-legacy" data-testid="legacy-template">
      <b className="uf-tpl-name">Saved in this browser only</b>
      <div className="uf-tpl-meta">{legacyFile?.name ?? 'Headings only'} · an older version kept it on this device. Move it to your account so it follows you to other devices.</div>
      {legacyFile && <label className="uf-tpl-legacy-name">Name<input value={legacyName} maxLength={120} onChange={e => setLegacyName(e.target.value)} placeholder={legacyFile.name.replace(/\.[^.]+$/, '')} /></label>}
      <div className="uf-tpl-actions">
        {legacyFile ? <button type="button" className="uf-btn is-sm" disabled={busy === 'legacy'} onClick={() => void importLegacy()}>Move to my account</button>
          : <button type="button" className="uf-btn is-sm" onClick={onLegacyUse}>Use its headings</button>}
        {legacyFile && <button type="button" className="uf-btn is-ghost is-sm" onClick={() => setViewing({ name: 'Saved in this browser', detail: legacyFile.name, file: legacyFile, loading: false, problem: null })}>Preview</button>}
      </div>
    </div>}
    {viewing && <TemplateViewer name={viewing.name} detail={viewing.detail} file={viewing.file} loading={viewing.loading} problem={viewing.problem} onClose={() => setViewing(null)} />}
  </section>;
}
