import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useT } from '../../i18n'
import { type HelpMode } from '../../lib/helpMode'
import { api } from '../../lib/api'
import { useWrite, writeOrNull } from '../../lib/write'
import { live } from '../../lib/query'
import { useDeferredRemoval } from '../../lib/useDeferredRemoval'
import { isGuest } from '../../lib/device'
import { TODO_TEMPLATES_KEY } from '../../lib/queryKeys'
import { type TemplatesData, type TodoTemplate, expandSectioned, TODO_TEMPLATE_TITLE_MAX } from '../../lib/todos'
import { EditField } from '../EditField'
import { ListRow } from '../ListRow'
import { RowActions } from '../RowActions'
import { EmptyState } from '../EmptyState'
import { loadStateOf } from '../Fallback'
import { OperatorSection } from './OperatorSection'

// Réglages ▸ Maison ▸ Tâches de la maison ▸ À compléter. Reusable check-off checklists
// ("Avant de partir", "Chez grand-papa"): a title + an ordered list of items. An item
// is a plain label OR a reference to ANOTHER list (compose lists from lists).
// Instantiating a composed list flattens to one todo list grouped BY SECTION — each
// included list becomes a section (see src/lib/todos.ts expandSectioned).
//
// This section is a SHORT ROW PER LIST, not the editors themselves: name + how many
// items it lands, with the ✏ that opens the one editor as a scene (/liste-modele/:id).
// It used to render every list's full editor open at once — name field, every item
// with its ↑↓/✏/🗑, two adders and a preview button, stacked — so four lists made a
// wall of fields you scrolled past to reach the one you came for, and nothing on the
// panel told you at a glance what lists you even had. Deletes stay here (a row's 🗑,
// behind the app-wide undo); everything that EDITS a list lives on its scene.
export function TodoTemplatesSection({ help }: { help?: HelpMode }) {
  const t = useT()
  const nav = useNavigate()
  const write = useWrite()
  const ro = isGuest()
  const templatesQ = useQuery({
    queryKey: TODO_TEMPLATES_KEY,
    queryFn: () => api<TemplatesData>('todo-templates'),
    ...live,
    enabled: !ro,
  })
  // A row whose delete is still held behind the undo toast is hidden here
  // (useDeferredRemoval) — the list is live-polled, and a held row must not come
  // back on the next frame.
  const removal = useDeferredRemoval(TODO_TEMPLATES_KEY)
  const templates = removal.visible(templatesQ.data?.templates ?? [])
  const wait = loadStateOf(templatesQ, { shape: 'row', count: 3 })

  const [newName, setNewName] = useState('')

  const open = (tpl: TodoTemplate) => nav(`/liste-modele/${tpl.id}`)
  // Warm the editor scene's chunk while its rows are on screen (Board's warmCalendars
  // precedent): the ✏ then opens on the tap instead of paying the lazy import there. On
  // CI's cold Vite that first import outran the spec's 15 s budget (2026-09-25); for a
  // person it is the difference between a scene and a pause.
  useEffect(() => {
    void import('../../pages/TodoTemplatePage')
  }, [])

  // A brand-new list is empty by definition, so creating one and staying here would
  // leave you looking at a row with nothing in it: the create hands straight over to
  // the editor scene. Offline the server id isn't known yet (the write is queued), so
  // the row simply appears in the list and waits for its ✏.
  async function addTemplate() {
    const name = newName.trim()
    if (!name) return
    setNewName('')
    const res = await writeOrNull(write<{ id?: string }>('todo-templates', {
      method: 'POST',
      body: { title: name, items: [] },
      affectedKeys: [TODO_TEMPLATES_KEY],
    }))
    const id = res && !res.queued ? res.data?.id : undefined
    if (id) nav(`/liste-modele/${id}`)
  }

  // Delete HELD behind the undo toast, the row hidden meanwhile (useDeferredRemoval
  // filters it out of every frame the poll brings, so the hold never fights the
  // refetch — that was the reason this used to DELETE at once and re-CREATE on
  // « Annuler », which minted a NEW id and left every other list that referenced this
  // one with a dangling ref). Now « Annuler » un-hides the same row; nothing was
  // written. The commit returns the write and lets it reject (a refused delete brings
  // the row back and says so; a 404 reads as already gone).
  function removeTemplate(tpl: TodoTemplate) {
    removal.remove([tpl.id], t.todos.removed(tpl.title), () =>
      write('todo-templates', { method: 'DELETE', body: { id: tpl.id }, affectedKeys: [TODO_TEMPLATES_KEY] }),
    )
  }

  if (ro) return null

  return (
    <OperatorSection title={t.todos.templatesTitle} help={help} helpKey="todoTemplates">
      {wait ? (
        wait
      ) : templates.length === 0 ? (
        <EmptyState guide={{ card: 'todos' }}>{t.todos.noTemplates}</EmptyState>
      ) : (
        <ul className="operator__list todo-tpl-rows">
          {templates.map((tpl) => (
            <li key={tpl.id}>
              <ListRow
                // The real instantiated size (flattened + sectioned), so the count
                // on the row is what you actually get when you add the list.
                title={
                  <button type="button" className="todo-tpl-row__name" onClick={() => open(tpl)}>
                    {tpl.title}
                  </button>
                }
                subtitle={t.todos.templateItemsCount(expandSectioned(templates, tpl.id).length)}
                actions={
                  <RowActions
                    onEdit={() => open(tpl)}
                    onDelete={() => removeTemplate(tpl)}
                    editLabel={`${t.common.edit} — ${tpl.title}`}
                    deleteLabel={`${t.common.delete} — ${tpl.title}`}
                  />
                }
              />
            </li>
          ))}
        </ul>
      )}

      <div className="todo-tpl__new">
        <EditField
          value={newName}
          onChange={setNewName}
          onSubmit={() => void addTemplate()}
          submitLabel={t.todos.addTemplate}
          submitLeadingIcon="plus-bold"
          placeholder={t.todos.templateNamePlaceholder}
          ariaLabel={t.todos.templateName}
          limit={TODO_TEMPLATE_TITLE_MAX}
        />
      </div>
    </OperatorSection>
  )
}
