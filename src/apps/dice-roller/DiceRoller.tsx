import { useEffect, useRef, useState } from "react";
import { AppHeader } from "../../shared/components/AppHeader";
import { ListIcon, SlidersIcon } from "../../shared/components/icons";
import { QuietActionButton } from "../../shared/components/QuietActionButton";
import {
  exampleState,
  loadState,
  newId,
  parseState,
  saveState,
  type DiceRollerState,
  type RollCategory,
  type RollDefinition,
} from "./model";
import { LogModal, SettingsModal, StructureEditor, type LogEntry } from "./panels";
import { rollOnce, type RollOutcome } from "./rollEngine";
import { RollEditor } from "./RollEditor";
import { RollLine } from "./RollLine";
import "./diceRoller.css";

/** Where the roll editor is writing: an existing roll, or a new one. */
interface EditorTarget {
  categoryId: string;
  groupId: string;
  roll: RollDefinition | null;
}

/** Which category or group the structure editor is editing. */
type StructureTarget =
  | { kind: "category"; categoryId: string }
  | { kind: "group"; categoryId: string; groupId: string };

/** Moves an item within a list, returning a new list. */
function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/**
 * Dice roller: configured roll lines in accordion groups inside
 * categories. The screen is deliberately spare — header, one quiet
 * tab row, then groups and lines. Play mode rolls; edit mode (the
 * top-right toggle) edits and cannot roll, at the same geometry:
 * structure actions live in modals, settings behind Display & data.
 */
export function DiceRoller() {
  const [state, setState] = useState<DiceRollerState>(loadState);
  const [editMode, setEditMode] = useState(false);
  const [results, setResults] = useState<Record<string, RollOutcome>>({});
  const [log, setLog] = useState<LogEntry[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [structure, setStructure] = useState<StructureTarget | null>(null);
  const [selectedCategory, setSelectedCategory] = useState(0);
  const [wideScreen, setWideScreen] = useState(
    () => window.matchMedia("(min-width: 900px)").matches,
  );
  const categoriesRef = useRef<HTMLDivElement>(null);

  useEffect(() => saveState(state), [state]);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 900px)");
    const onChange = () => setWideScreen(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const { categories, settings, collapsedGroupIds } = state;
  const columnsLayout = wideScreen && categories.length <= 3;
  const dropdownLayout = wideScreen && categories.length > 3;
  const currentIndex = Math.min(selectedCategory, Math.max(0, categories.length - 1));
  const visibleCategories = dropdownLayout
    ? [categories[currentIndex]].filter(Boolean)
    : categories;

  /** Replaces the category list, keeping settings and collapsed state. */
  function updateCategories(next: RollCategory[]) {
    setState((current) => ({ ...current, categories: next }));
  }

  /** Applies a change to one category by id. */
  function updateCategory(id: string, change: (c: RollCategory) => RollCategory) {
    updateCategories(categories.map((c) => (c.id === id ? change(c) : c)));
  }

  /** Rolls a line and records it in the session log. */
  function handleRoll(roll: RollDefinition) {
    const outcome = rollOnce(roll);
    setResults((current) => ({ ...current, [roll.id]: outcome }));
    setLog((current) => [
      {
        id: newId(),
        time: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
        rollName: roll.name,
        outcome,
      },
      ...current,
    ]);
  }

  /** Applies a change to the group the roll editor is writing into. */
  function updateEditorGroup(
    change: (rolls: RollDefinition[]) => RollDefinition[],
  ) {
    if (!editor) return;
    updateCategory(editor.categoryId, (category) => ({
      ...category,
      groups: category.groups.map((group) =>
        group.id === editor.groupId ? { ...group, rolls: change(group.rolls) } : group,
      ),
    }));
  }

  /** Saves the editor's roll into its group (insert or replace). */
  function handleEditorSave(roll: RollDefinition) {
    updateEditorGroup((rolls) =>
      rolls.some((r) => r.id === roll.id)
        ? rolls.map((r) => (r.id === roll.id ? roll : r))
        : [...rolls, roll],
    );
    setEditor(null);
  }

  /** Downloads the current setup as a JSON file. */
  function exportState() {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dice-roller.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Imports a JSON setup, rejecting invalid data without touching state. */
  async function importState(file: File) {
    try {
      const parsed = parseState(JSON.parse(await file.text()));
      if (!parsed) {
        window.alert("That file is not a valid Dice roller setup. Nothing changed.");
        return;
      }
      setState(parsed);
      setResults({});
      setSelectedCategory(0);
    } catch {
      window.alert("That file could not be read. Nothing changed.");
    }
  }

  /** Scrolls the mobile category pager to a category, tabs in sync. */
  function goToCategory(index: number) {
    setSelectedCategory(index);
    const pager = categoriesRef.current;
    if (!pager || wideScreen) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pager.scrollTo({
      left: index * pager.clientWidth,
      behavior: reduced ? "auto" : "smooth",
    });
  }

  /** Adds a category at the end and selects it. */
  function addCategory() {
    const category: RollCategory = { id: newId(), name: "New category", groups: [] };
    updateCategories([...categories, category]);
    setStructure(null);
    // Let the new page render before scrolling the pager to it.
    requestAnimationFrame(() => goToCategory(categories.length));
  }

  const structureCategory =
    structure && categories.find((c) => c.id === structure.categoryId);
  const structureGroup =
    structure?.kind === "group" && structureCategory
      ? structureCategory.groups.find((g) => g.id === structure.groupId)
      : undefined;

  return (
    <div className={`dr-app dr-density-${settings.density}${editMode ? " dr-editing" : ""}`}>
      <AppHeader
        appName="Dice roller"
        actions={
          <button
            type="button"
            className={`dr-edit-toggle${editMode ? " dr-edit-toggle-on" : ""}`}
            aria-pressed={editMode}
            onClick={() => setEditMode((on) => !on)}
          >
            {editMode ? "Done" : "Edit"}
          </button>
        }
      />

      <main className="dr-main">
        <div className="dr-top-row">
          {!wideScreen && categories.length > 1 ? (
            <nav className="dr-category-tabs" aria-label="Categories">
              {categories.map((category, index) => (
                <button
                  key={category.id}
                  type="button"
                  aria-current={index === currentIndex}
                  className={index === currentIndex ? "dr-tab-on" : ""}
                  onClick={() => goToCategory(index)}
                >
                  {category.name}
                </button>
              ))}
            </nav>
          ) : dropdownLayout ? (
            <label className="dr-category-dropdown">
              <span className="dr-visually-hidden">Category</span>
              <select
                value={currentIndex}
                onChange={(event) => setSelectedCategory(Number(event.target.value))}
              >
                {categories.map((category, index) => (
                  <option key={category.id} value={index}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="dr-top-spacer" />
          )}
          {editMode && !columnsLayout && categories[currentIndex] && (
            <QuietActionButton
              icon={<SlidersIcon />}
              onClick={() =>
                setStructure({ kind: "category", categoryId: categories[currentIndex].id })
              }
            >
              Category
            </QuietActionButton>
          )}
          {!editMode && (
            <QuietActionButton icon={<ListIcon />} onClick={() => setLogOpen(true)}>
              Log{log.length > 0 ? ` (${log.length})` : ""}
            </QuietActionButton>
          )}
          <QuietActionButton icon={<SlidersIcon />} onClick={() => setSettingsOpen(true)}>
            Display
          </QuietActionButton>
        </div>

        <div
          ref={categoriesRef}
          className={
            columnsLayout
              ? "dr-categories dr-categories-columns"
              : dropdownLayout
                ? "dr-categories dr-categories-single"
                : "dr-categories dr-categories-pager"
          }
          onScroll={(event) => {
            if (wideScreen) return;
            const pager = event.currentTarget;
            if (pager.clientWidth === 0) return;
            const index = Math.round(pager.scrollLeft / pager.clientWidth);
            if (index !== selectedCategory) setSelectedCategory(index);
          }}
        >
          {visibleCategories.map((category) => (
            <section key={category.id} className="dr-category" aria-label={category.name}>
              {columnsLayout &&
                (editMode ? (
                  <button
                    type="button"
                    className="dr-category-name dr-category-name-edit"
                    onClick={() => setStructure({ kind: "category", categoryId: category.id })}
                  >
                    {category.name}
                  </button>
                ) : (
                  <h2 className="dr-category-name">{category.name}</h2>
                ))}

              {category.groups.length === 0 && (
                <p className="dr-muted dr-empty">
                  {editMode ? "No groups yet." : "No rolls yet — tap Edit to add some."}
                </p>
              )}

              {category.groups.map((group) => {
                const collapsed = collapsedGroupIds.includes(group.id);
                return (
                  <div key={group.id} className="dr-group">
                    <div className="dr-group-header">
                      <button
                        type="button"
                        className="dr-group-chevron"
                        aria-expanded={!collapsed}
                        aria-label={`${collapsed ? "Expand" : "Collapse"} group ${group.name}`}
                        onClick={() =>
                          setState((s) => ({
                            ...s,
                            collapsedGroupIds: collapsed
                              ? s.collapsedGroupIds.filter((id) => id !== group.id)
                              : [...s.collapsedGroupIds, group.id],
                          }))
                        }
                      >
                        <span aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
                      </button>
                      {editMode ? (
                        <button
                          type="button"
                          className="dr-group-name dr-group-name-edit"
                          onClick={() =>
                            setStructure({
                              kind: "group",
                              categoryId: category.id,
                              groupId: group.id,
                            })
                          }
                        >
                          {group.name}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="dr-group-name"
                          aria-expanded={!collapsed}
                          onClick={() =>
                            setState((s) => ({
                              ...s,
                              collapsedGroupIds: collapsed
                                ? s.collapsedGroupIds.filter((id) => id !== group.id)
                                : [...s.collapsedGroupIds, group.id],
                            }))
                          }
                        >
                          {group.name}
                        </button>
                      )}
                    </div>

                    {!collapsed && (
                      <div className="dr-group-rolls">
                        {group.rolls.map((roll) => (
                          <RollLine
                            key={roll.id}
                            roll={roll}
                            outcome={results[roll.id]}
                            editMode={editMode}
                            resultSide={settings.resultSide}
                            onRoll={() => handleRoll(roll)}
                            onEdit={() =>
                              setEditor({ categoryId: category.id, groupId: group.id, roll })
                            }
                          />
                        ))}
                        {editMode && (
                          <button
                            type="button"
                            className="dr-add-button"
                            onClick={() =>
                              setEditor({ categoryId: category.id, groupId: group.id, roll: null })
                            }
                          >
                            + Roll
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {editMode && (
                <button
                  type="button"
                  className="dr-add-button"
                  onClick={() =>
                    updateCategory(category.id, (c) => ({
                      ...c,
                      groups: [...c.groups, { id: newId(), name: "New group", rolls: [] }],
                    }))
                  }
                >
                  + Group
                </button>
              )}
            </section>
          ))}
        </div>

        {editMode && (
          <button type="button" className="dr-add-button dr-add-category" onClick={addCategory}>
            + Category
          </button>
        )}
      </main>

      {logOpen && (
        <LogModal log={log} onClear={() => setLog([])} onClose={() => setLogOpen(false)} />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          editMode={editMode}
          onSettingsChange={(next) => setState((s) => ({ ...s, settings: next }))}
          onExport={exportState}
          onImport={(file) => void importState(file)}
          onReset={() => {
            if (window.confirm("Reset to the example rolls? Your setup will be replaced.")) {
              setState(exampleState());
              setResults({});
              setSelectedCategory(0);
              setSettingsOpen(false);
            }
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {structure && structureCategory && (structure.kind === "category" || structureGroup) && (
        <StructureEditor
          kind={structure.kind}
          initialName={
            structure.kind === "category" ? structureCategory.name : structureGroup!.name
          }
          onSave={(name) => {
            if (structure.kind === "category") {
              updateCategory(structure.categoryId, (c) => ({ ...c, name }));
            } else {
              updateCategory(structure.categoryId, (c) => ({
                ...c,
                groups: c.groups.map((g) =>
                  g.id === structure.groupId ? { ...g, name } : g,
                ),
              }));
            }
            setStructure(null);
          }}
          onMove={(direction) => {
            if (structure.kind === "category") {
              const index = categories.findIndex((c) => c.id === structure.categoryId);
              updateCategories(moveItem(categories, index, direction));
              const nextIndex = Math.min(
                Math.max(index + direction, 0),
                categories.length - 1,
              );
              requestAnimationFrame(() => goToCategory(nextIndex));
            } else {
              updateCategory(structure.categoryId, (c) => ({
                ...c,
                groups: moveItem(
                  c.groups,
                  c.groups.findIndex((g) => g.id === structure.groupId),
                  direction,
                ),
              }));
            }
            setStructure(null);
          }}
          onDelete={() => {
            if (structure.kind === "category") {
              if (
                window.confirm(
                  `Delete category “${structureCategory.name}” and everything in it?`,
                )
              ) {
                updateCategories(categories.filter((c) => c.id !== structure.categoryId));
                setStructure(null);
              }
            } else if (structureGroup) {
              if (window.confirm(`Delete group “${structureGroup.name}” and its rolls?`)) {
                updateCategory(structure.categoryId, (c) => ({
                  ...c,
                  groups: c.groups.filter((g) => g.id !== structure.groupId),
                }));
                setStructure(null);
              }
            }
          }}
          onAddCategory={structure.kind === "category" ? addCategory : undefined}
          onCancel={() => setStructure(null)}
        />
      )}

      {editor && (
        <RollEditor
          initial={editor.roll}
          onSave={handleEditorSave}
          onCancel={() => setEditor(null)}
          onMove={
            editor.roll
              ? (direction) => {
                  const rollId = editor.roll!.id;
                  updateEditorGroup((rolls) =>
                    moveItem(rolls, rolls.findIndex((r) => r.id === rollId), direction),
                  );
                  setEditor(null);
                }
              : undefined
          }
          onDuplicate={
            editor.roll
              ? () => {
                  const roll = editor.roll!;
                  updateEditorGroup((rolls) => {
                    const index = rolls.findIndex((r) => r.id === roll.id);
                    return [
                      ...rolls.slice(0, index + 1),
                      { ...roll, id: newId(), name: `${roll.name} copy` },
                      ...rolls.slice(index + 1),
                    ];
                  });
                  setEditor(null);
                }
              : undefined
          }
          onDelete={
            editor.roll
              ? () => {
                  const roll = editor.roll!;
                  if (window.confirm(`Delete roll “${roll.name}”?`)) {
                    updateEditorGroup((rolls) => rolls.filter((r) => r.id !== roll.id));
                    setEditor(null);
                  }
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
