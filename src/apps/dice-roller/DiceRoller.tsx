import { useEffect, useRef, useState } from "react";
import { AppHeader } from "../../shared/components/AppHeader";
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
import {
  NO_TEMPORARY_MODIFIERS,
  hasTemporaryModifiers,
  rollOnce,
  type RollOutcome,
  type TemporaryModifiers,
} from "./rollEngine";
import { RollEditor } from "./RollEditor";
import { RollLine } from "./RollLine";
import "./diceRoller.css";

/** One entry in the session roll log. */
interface LogEntry {
  id: string;
  time: string;
  rollName: string;
  outcome: RollOutcome;
}

/** Where the editor is writing: an existing roll, or a new one in a group. */
interface EditorTarget {
  categoryId: string;
  groupId: string;
  roll: RollDefinition | null;
}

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
 * categories. Play mode rolls; edit mode (top-right toggle) edits and
 * cannot roll. Temporary modifiers arm for the next roll, then clear.
 */
export function DiceRoller() {
  const [state, setState] = useState<DiceRollerState>(loadState);
  const [editMode, setEditMode] = useState(false);
  const [temp, setTemp] = useState<TemporaryModifiers>(NO_TEMPORARY_MODIFIERS);
  const [results, setResults] = useState<Record<string, RollOutcome>>({});
  const [log, setLog] = useState<LogEntry[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [selectedCategory, setSelectedCategory] = useState(0);
  const [wideScreen, setWideScreen] = useState(
    () => window.matchMedia("(min-width: 900px)").matches,
  );
  const categoriesRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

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
  const visibleCategories = dropdownLayout
    ? [categories[Math.min(selectedCategory, categories.length - 1)]].filter(Boolean)
    : categories;

  /** Replaces the category list, keeping settings and collapsed state. */
  function updateCategories(next: RollCategory[]) {
    setState((current) => ({ ...current, categories: next }));
  }

  /** Applies a change to one category by id. */
  function updateCategory(id: string, change: (c: RollCategory) => RollCategory) {
    updateCategories(categories.map((c) => (c.id === id ? change(c) : c)));
  }

  /** Rolls a line, records it in the log, and clears temporary modifiers. */
  function handleRoll(roll: RollDefinition) {
    const outcome = rollOnce(roll, temp);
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
    setTemp(NO_TEMPORARY_MODIFIERS);
  }

  /** Saves the editor's roll into its group (insert or replace). */
  function handleEditorSave(roll: RollDefinition) {
    if (!editor) return;
    updateCategory(editor.categoryId, (category) => ({
      ...category,
      groups: category.groups.map((group) => {
        if (group.id !== editor.groupId) return group;
        const exists = group.rolls.some((r) => r.id === roll.id);
        return {
          ...group,
          rolls: exists
            ? group.rolls.map((r) => (r.id === roll.id ? roll : r))
            : [...group.rolls, roll],
        };
      }),
    }));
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
    } catch {
      window.alert("That file could not be read. Nothing changed.");
    }
  }

  /** Scrolls the mobile category pager to a category. */
  function goToCategory(index: number) {
    setSelectedCategory(index);
    const pager = categoriesRef.current;
    const page = pager?.children[index] as HTMLElement | undefined;
    page?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  }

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
        {editMode ? (
          <div className="dr-toolbar" aria-label="Edit tools">
            <span className="dr-toolbar-label">Editing — rolling is off</span>
            <button
              type="button"
              className="dr-quiet-button"
              onClick={() =>
                setState((s) => ({
                  ...s,
                  settings: {
                    ...s.settings,
                    resultSide: s.settings.resultSide === "right" ? "left" : "right",
                  },
                }))
              }
            >
              Result: {settings.resultSide}
            </button>
            <button
              type="button"
              className="dr-quiet-button"
              onClick={() =>
                setState((s) => ({
                  ...s,
                  settings: {
                    ...s.settings,
                    density: s.settings.density === "comfortable" ? "compact" : "comfortable",
                  },
                }))
              }
            >
              Density: {settings.density}
            </button>
            <button type="button" className="dr-quiet-button" onClick={exportState}>
              Export
            </button>
            <button
              type="button"
              className="dr-quiet-button"
              onClick={() => importRef.current?.click()}
            >
              Import
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importState(file);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              className="dr-quiet-button"
              onClick={() => {
                if (window.confirm("Reset to the example rolls? Your setup will be replaced.")) {
                  setState(exampleState());
                  setResults({});
                }
              }}
            >
              Reset to examples
            </button>
          </div>
        ) : (
          <div
            className={`dr-toolbar dr-temp${hasTemporaryModifiers(temp) ? " dr-temp-armed" : ""}`}
            aria-label="Temporary modifiers for the next roll"
          >
            <div className="dr-segmented" role="group" aria-label="Advantage">
              {(["disadvantage", "flat", "advantage"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={temp.advantage === value}
                  className={temp.advantage === value ? "dr-segment-on" : ""}
                  onClick={() => setTemp((t) => ({ ...t, advantage: value }))}
                >
                  {value === "flat" ? "Flat" : value === "advantage" ? "Adv" : "Dis"}
                </button>
              ))}
            </div>
            <div className="dr-stepper" aria-label="Situational modifier">
              <button type="button" onClick={() => setTemp((t) => ({ ...t, situational: t.situational - 1 }))}>−</button>
              <span>{temp.situational > 0 ? `+${temp.situational}` : temp.situational}</span>
              <button type="button" onClick={() => setTemp((t) => ({ ...t, situational: t.situational + 1 }))}>+</button>
            </div>
            <div className="dr-stepper" aria-label="Pool dice adjustment">
              <button type="button" onClick={() => setTemp((t) => ({ ...t, poolDelta: t.poolDelta - 1 }))}>−</button>
              <span>{temp.poolDelta > 0 ? `+${temp.poolDelta}d` : `${temp.poolDelta}d`}</span>
              <button type="button" onClick={() => setTemp((t) => ({ ...t, poolDelta: t.poolDelta + 1 }))}>+</button>
            </div>
            <div className="dr-segmented" role="group" aria-label="Bonus or penalty die">
              {(["penalty", "none", "bonus"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={temp.bonusPenalty === value}
                  className={temp.bonusPenalty === value ? "dr-segment-on" : ""}
                  onClick={() => setTemp((t) => ({ ...t, bonusPenalty: value }))}
                >
                  {value === "none" ? "d100" : value === "bonus" ? "Bonus" : "Penalty"}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="dr-quiet-button"
              onClick={() => setLogOpen((open) => !open)}
              aria-expanded={logOpen}
            >
              Log{log.length > 0 ? ` (${log.length})` : ""}
            </button>
          </div>
        )}

        {logOpen && !editMode && (
          <section className="dr-log" aria-label="Session roll log">
            <div className="dr-log-header">
              <h2>Session log</h2>
              <button type="button" className="dr-quiet-button" onClick={() => setLog([])}>
                Clear
              </button>
            </div>
            {log.length === 0 ? (
              <p className="dr-log-empty">No rolls yet this session.</p>
            ) : (
              <ul>
                {log.map((entry) => (
                  <li key={entry.id}>
                    <span className="dr-log-time">{entry.time}</span>
                    <span className="dr-log-name">{entry.rollName}</span>
                    <span className="dr-log-detail">
                      {entry.outcome.formula} · {entry.outcome.breakdown}
                    </span>
                    <strong className={`dr-log-result dr-result-${entry.outcome.tone}`}>
                      {entry.outcome.display}
                    </strong>
                    <span className="dr-log-verdict">{entry.outcome.verdict}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {!wideScreen && categories.length > 1 && (
          <nav className="dr-category-tabs" aria-label="Categories">
            {categories.map((category, index) => (
              <button
                key={category.id}
                type="button"
                aria-current={index === selectedCategory}
                className={index === selectedCategory ? "dr-tab-on" : ""}
                onClick={() => goToCategory(index)}
              >
                {category.name}
              </button>
            ))}
          </nav>
        )}
        {dropdownLayout && (
          <label className="dr-category-dropdown">
            <span>Category</span>
            <select
              value={Math.min(selectedCategory, categories.length - 1)}
              onChange={(event) => setSelectedCategory(Number(event.target.value))}
            >
              {categories.map((category, index) => (
                <option key={category.id} value={index}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        )}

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
            const index = Math.round(pager.scrollLeft / pager.clientWidth);
            if (index !== selectedCategory) setSelectedCategory(index);
          }}
        >
          {visibleCategories.map((category) => (
            <section key={category.id} className="dr-category" aria-label={category.name}>
              <div className="dr-category-header">
                {editMode ? (
                  <>
                    <input
                      className="dr-rename"
                      value={category.name}
                      aria-label="Category name"
                      onChange={(event) =>
                        updateCategory(category.id, (c) => ({ ...c, name: event.target.value }))
                      }
                    />
                    <button type="button" aria-label="Move category left" onClick={() => updateCategories(moveItem(categories, categories.indexOf(category), -1))}>←</button>
                    <button type="button" aria-label="Move category right" onClick={() => updateCategories(moveItem(categories, categories.indexOf(category), 1))}>→</button>
                    <button
                      type="button"
                      aria-label={`Delete category ${category.name}`}
                      onClick={() => {
                        if (window.confirm(`Delete category “${category.name}” and everything in it?`)) {
                          updateCategories(categories.filter((c) => c.id !== category.id));
                        }
                      }}
                    >
                      ✕
                    </button>
                  </>
                ) : (
                  <h2>{category.name}</h2>
                )}
              </div>

              {category.groups.map((group) => {
                const collapsed = collapsedGroupIds.includes(group.id);
                return (
                  <div key={group.id} className="dr-group">
                    <div className="dr-group-header">
                      <button
                        type="button"
                        className="dr-group-toggle"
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
                        <span aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
                        {editMode ? "" : group.name}
                      </button>
                      {editMode && (
                        <>
                          <input
                            className="dr-rename"
                            value={group.name}
                            aria-label="Group name"
                            onChange={(event) =>
                              updateCategory(category.id, (c) => ({
                                ...c,
                                groups: c.groups.map((g) =>
                                  g.id === group.id ? { ...g, name: event.target.value } : g,
                                ),
                              }))
                            }
                          />
                          <button type="button" aria-label="Move group up" onClick={() => updateCategory(category.id, (c) => ({ ...c, groups: moveItem(c.groups, c.groups.indexOf(group), -1) }))}>↑</button>
                          <button type="button" aria-label="Move group down" onClick={() => updateCategory(category.id, (c) => ({ ...c, groups: moveItem(c.groups, c.groups.indexOf(group), 1) }))}>↓</button>
                          <button
                            type="button"
                            aria-label={`Delete group ${group.name}`}
                            onClick={() => {
                              if (window.confirm(`Delete group “${group.name}” and its rolls?`)) {
                                updateCategory(category.id, (c) => ({
                                  ...c,
                                  groups: c.groups.filter((g) => g.id !== group.id),
                                }));
                              }
                            }}
                          >
                            ✕
                          </button>
                        </>
                      )}
                    </div>

                    {!collapsed && (
                      <div className="dr-group-rolls">
                        {group.rolls.map((roll, rollIndex) => (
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
                            onMove={(direction) =>
                              updateCategory(category.id, (c) => ({
                                ...c,
                                groups: c.groups.map((g) =>
                                  g.id === group.id
                                    ? { ...g, rolls: moveItem(g.rolls, rollIndex, direction) }
                                    : g,
                                ),
                              }))
                            }
                            onDuplicate={() =>
                              updateCategory(category.id, (c) => ({
                                ...c,
                                groups: c.groups.map((g) =>
                                  g.id === group.id
                                    ? {
                                        ...g,
                                        rolls: [
                                          ...g.rolls.slice(0, rollIndex + 1),
                                          { ...roll, id: newId(), name: `${roll.name} copy` },
                                          ...g.rolls.slice(rollIndex + 1),
                                        ],
                                      }
                                    : g,
                                ),
                              }))
                            }
                            onDelete={() => {
                              if (window.confirm(`Delete roll “${roll.name}”?`)) {
                                updateCategory(category.id, (c) => ({
                                  ...c,
                                  groups: c.groups.map((g) =>
                                    g.id === group.id
                                      ? { ...g, rolls: g.rolls.filter((r) => r.id !== roll.id) }
                                      : g,
                                  ),
                                }));
                              }
                            }}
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
                            + Add roll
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
                  + Add group
                </button>
              )}
            </section>
          ))}
        </div>

        {editMode && (
          <button
            type="button"
            className="dr-add-button dr-add-category"
            onClick={() =>
              updateCategories([
                ...categories,
                { id: newId(), name: "New category", groups: [] },
              ])
            }
          >
            + Add category
          </button>
        )}
      </main>

      {editor && (
        <RollEditor
          initial={editor.roll}
          onSave={handleEditorSave}
          onCancel={() => setEditor(null)}
        />
      )}
    </div>
  );
}
