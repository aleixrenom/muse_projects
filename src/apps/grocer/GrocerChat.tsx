import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { ChatIcon, CloseIcon, SendIcon } from "../../shared/components/icons";
import { IconButton } from "../../shared/components/IconButton";
import {
  CONTEXT_UNAVAILABLE_MESSAGE,
  MAX_CONTEXT_CHARS,
  fetchContextNote,
  saveContextNote,
  sendGrocerChat,
  type ChatMessageInput,
  type ContextProposal,
} from "./chatData";
import {
  parseChatMarkdown,
  type BlockNode,
  type InlineNode,
} from "./chatMarkdown";

/**
 * Grocer chatbot (phase 3): a floating button bottom-right opening a
 * floating chat panel above it — near-fullscreen on mobile,
 * ~380px on desktop; while open the bubble becomes the close (X)
 * button, staying in its corner. The component stays mounted for the whole signed-in
 * session, so closing the panel to check the dashboard and reopening
 * it keeps the conversation exactly as it was. Conversations are
 * never saved; the persistent piece is the context note, edited via
 * the Context button in the panel header and only written on an
 * explicit Save tap (the bot may propose, never write).
 *
 * While open, a blurred backdrop dims the page behind the panel
 * (clicking it closes, keeping the session). Z-index sits below
 * drawers/modals (55/60) and the photo viewer (50), so those
 * always open above the chat; the context editor sits higher.
 */

interface GrocerChatProps {
  userId: string;
  accessToken: string;
  /** Hidden (but kept mounted) during review/extraction. */
  hidden: boolean;
}

/** One message in the session conversation. */
interface ChatMessage extends ChatMessageInput {
  id: number;
  /**
   * The opening welcome message: shown as if the bot already spoke,
   * but never sent to the model as history.
   */
  isWelcome?: boolean;
  /** Bot-proposed context update attached to an assistant reply. */
  proposal?: ContextProposal;
  proposalState?: "pending" | "saving" | "saved" | "dismissed" | "error";
  proposalError?: string;
}

const WELCOME_MESSAGE =
  "Welcome. Ask me any questions about your grocery spending and I will answer to the best of my ability.";

let nextMessageId = 1;

/** A fresh conversation: just the bot's welcome message. */
function welcomeConversation(): ChatMessage[] {
  return [
    {
      id: nextMessageId++,
      role: "assistant",
      content: WELCOME_MESSAGE,
      isWelcome: true,
    },
  ];
}

export function GrocerChat({ userId, accessToken, hidden }: GrocerChatProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] =
    useState<ChatMessage[]>(welcomeConversation);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [contextOpen, setContextOpen] = useState(false);
  const viewport = useVisualViewport(open && !hidden);

  // Review/extraction hide the chat; its state (including an open
  // panel's conversation) survives because this component stays
  // mounted and only renders nothing meanwhile.
  useEffect(() => {
    if (hidden) {
      setOpen(false);
      setContextOpen(false);
    }
  }, [hidden]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bubbleRef = useRef<HTMLButtonElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  /** Focuses the chat input, but never on touch/small screens. */
  const focusInputIfDesktop = useCallback(() => {
    if (window.matchMedia("(pointer: fine) and (min-width: 641px)").matches) {
      inputRef.current?.focus();
    }
  }, []);

  // Keep the newest message in view.
  useEffect(() => {
    const element = messagesRef.current;
    if (element !== null) element.scrollTop = element.scrollHeight;
  }, [messages, sending, open]);

  // Focus the input on open only where a physical keyboard is
  // expected — on touch devices autofocus would pop the on-screen
  // keyboard up uninvited. Lock page scroll while open: the blurred
  // backdrop focuses attention on the chat.
  useEffect(() => {
    if (!open) return;
    focusInputIfDesktop();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open, focusInputIfDesktop]);

  const closePanel = useCallback(() => {
    setOpen(false);
    bubbleRef.current?.focus();
  }, []);


  // Escape closes the panel (the context editor handles its own).
  useEffect(() => {
    if (!open || contextOpen) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") closePanel();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open, contextOpen, closePanel]);

  /**
   * Sends a history ending in a user question; appends the reply.
   * The history is put on screen first (optimistic send): the user's
   * message and the typing indicator appear immediately, before any
   * network wait. Retry passes the already-shown history, so it
   * never duplicates the question.
   */
  const askWithHistory = useCallback(
    async (history: ChatMessage[]) => {
      setMessages(history);
      setSending(true);
      setSendError(null);
      try {
        const answer = await sendGrocerChat(
          // The welcome message is presentation only, not history.
          history
            .filter((message) => message.isWelcome !== true)
            .map(({ role, content }) => ({ role, content })),
          accessToken,
        );
        // Append functionally so state changes made while waiting
        // (e.g. saving an earlier context proposal) survive.
        setMessages((current) => [
          ...current,
          {
            id: nextMessageId++,
            role: "assistant",
            content: answer.reply,
            ...(answer.contextProposal !== undefined
              ? {
                  proposal: answer.contextProposal,
                  proposalState: "pending" as const,
                }
              : {}),
          },
        ]);
      } catch (error) {
        // The question stays on screen; Retry resends this history.
        setSendError(
          error instanceof Error ? error.message : "Grocer chat failed. Try again.",
        );
      } finally {
        setSending(false);
      }
    },
    [accessToken],
  );

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (trimmed === "" || sending) return;
    setDraft("");
    const history = [
      ...messages,
      { id: nextMessageId++, role: "user" as const, content: trimmed },
    ];
    // Show the question right away; askWithHistory re-asserts the
    // same history, which is also what makes Retry duplication-free.
    setMessages(history);
    void askWithHistory(history);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    ask(draft);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      ask(draft);
    }
  };

  const clearConversation = () => {
    setMessages(welcomeConversation());
    setSendError(null);
    focusInputIfDesktop();
  };

  /** Saves a bot-proposed context note after the user's Save tap. */
  const saveProposal = async (message: ChatMessage) => {
    if (message.proposal === undefined) return;
    const update = (patch: Partial<ChatMessage>) =>
      setMessages((current) =>
        current.map((entry) =>
          entry.id === message.id ? { ...entry, ...patch } : entry,
        ),
      );
    update({ proposalState: "saving", proposalError: undefined });
    try {
      await saveContextNote(userId, message.proposal.context);
      update({ proposalState: "saved" });
    } catch (error) {
      update({
        proposalState: "error",
        proposalError:
          error instanceof Error ? error.message : "Saving context failed.",
      });
    }
  };

  if (hidden) return null;

  return (
    <>
      <button
        ref={bubbleRef}
        type="button"
        className="grocer-chat-bubble"
        aria-label={open ? "Close chat" : "Ask Grocer"}
        aria-expanded={open}
        onClick={() => (open ? closePanel() : setOpen(true))}
      >
        {open ? <CloseIcon /> : <ChatIcon />}
      </button>

      {open && (
        <div
          className="grocer-chat-backdrop"
          onClick={closePanel}
          aria-hidden="true"
        />
      )}

      {open && (
        <section
          className="grocer-chat-panel"
          role="dialog"
          aria-label="Ask Grocer"
          style={
            viewport === null
              ? undefined
              : {
                  height: `${viewport.height}px`,
                  bottom: `${viewport.bottom}px`,
                }
          }
        >
          <header className="grocer-chat-header">
            <h2>Ask Grocer</h2>
            <div className="grocer-chat-header-actions">
              <button
                type="button"
                className="grocer-chat-context-button"
                onClick={() => setContextOpen(true)}
              >
                Context
              </button>
              {messages.length > 1 && (
                <button
                  type="button"
                  className="grocer-chat-header-button"
                  onClick={clearConversation}
                  disabled={sending}
                >
                  Clear
                </button>
              )}
            </div>
          </header>

          <div
            ref={messagesRef}
            className="grocer-chat-messages"
            role="log"
            aria-live="polite"
            aria-label="Conversation"
          >
            {messages.map((message) => (
              <div
                key={message.id}
                className={`grocer-chat-message grocer-chat-message-${message.role}`}
              >
                {message.role === "assistant" ? (
                  <ChatMarkdown content={message.content} />
                ) : (
                  <p>{message.content}</p>
                )}
                {message.proposal !== undefined &&
                  message.proposalState !== "dismissed" && (
                    <div className="grocer-chat-proposal">
                      <p className="grocer-chat-proposal-title">
                        Proposed context update
                      </p>
                      {message.proposal.reason !== "" && (
                        <p className="grocer-chat-proposal-reason">
                          {message.proposal.reason}
                        </p>
                      )}
                      <pre className="grocer-chat-proposal-text">
                        {message.proposal.context}
                      </pre>
                      {message.proposalState === "saved" ? (
                        <p className="grocer-chat-proposal-saved" role="status">
                          Saved to your context.
                        </p>
                      ) : (
                        <>
                          {message.proposalState === "error" && (
                            <p className="grocer-error" role="alert">
                              {message.proposalError}
                            </p>
                          )}
                          <div className="grocer-chat-proposal-actions">
                            <button
                              type="button"
                              className="grocer-button grocer-chat-proposal-save"
                              disabled={message.proposalState === "saving"}
                              onClick={() => void saveProposal(message)}
                            >
                              {message.proposalState === "saving"
                                ? "Saving…"
                                : "Save context"}
                            </button>
                            <button
                              type="button"
                              className="grocer-button grocer-button-secondary grocer-chat-proposal-save"
                              disabled={message.proposalState === "saving"}
                              onClick={() =>
                                setMessages((current) =>
                                  current.map((entry) =>
                                    entry.id === message.id
                                      ? { ...entry, proposalState: "dismissed" }
                                      : entry,
                                  ),
                                )
                              }
                            >
                              Dismiss
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
              </div>
            ))}

            {sending && (
              <div
                className="grocer-chat-message grocer-chat-message-assistant grocer-chat-typing"
                aria-label="Grocer is thinking"
              >
                <span />
                <span />
                <span />
              </div>
            )}

            {sendError !== null && !sending && (
              <div className="grocer-chat-error" role="alert">
                <p>{sendError}</p>
                <button
                  type="button"
                  className="grocer-button grocer-button-secondary grocer-chat-retry"
                  onClick={() => void askWithHistory(messages)}
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          <form className="grocer-chat-form" onSubmit={handleSubmit}>
            <label className="grocer-chat-input-label" htmlFor="grocer-chat-input">
              Ask about your groceries
            </label>
            <div className="grocer-chat-input-row">
              <textarea
                ref={inputRef}
                id="grocer-chat-input"
                className="grocer-chat-input"
                rows={1}
                maxLength={2000}
                placeholder="How much did we spend on…"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleInputKeyDown}
              />
              <button
                type="submit"
                className="grocer-chat-send"
                aria-label="Send question"
                disabled={sending || draft.trim() === ""}
              >
                <SendIcon />
              </button>
            </div>
          </form>
        </section>
      )}

      {contextOpen && (
        <ContextEditorModal
          userId={userId}
          onClose={() => {
            setContextOpen(false);
            focusInputIfDesktop();
          }}
        />
      )}
    </>
  );
}

/**
 * Tracks the visual viewport while the panel is open, so on mobile
 * the panel shrinks above the keyboard instead of hiding the input
 * behind it. Returns null where visualViewport is unavailable (the
 * CSS dvh sizing then applies).
 */
function useVisualViewport(
  active: boolean,
): { height: number; bottom: number } | null {
  const [viewport, setViewport] = useState<{
    height: number;
    bottom: number;
  } | null>(null);

  useEffect(() => {
    if (!active || window.visualViewport === null) {
      setViewport(null);
      return;
    }
    const visualViewport = window.visualViewport;
    const update = () => {
      // Desktop keeps its fixed ~380x600 panel from CSS; only the
      // near-fullscreen mobile panel tracks the visual viewport.
      if (window.innerWidth > 640) {
        setViewport(null);
        return;
      }
      // Keyboard height: layout viewport minus visual viewport.
      const keyboardOffset = Math.max(
        0,
        window.innerHeight - visualViewport.height - visualViewport.offsetTop,
      );
      // The panel sits above the bubble button (56px + 16px inset
      // + 12px gap = 84px) with an 8px top margin. With the
      // keyboard up the bubble is behind it, so the panel only
      // needs to clear the keyboard itself.
      const bottom = Math.max(84, keyboardOffset + 8);
      setViewport({
        height: Math.max(280, visualViewport.height - (bottom - keyboardOffset) - 8),
        bottom,
      });
    };
    update();
    visualViewport.addEventListener("resize", update);
    visualViewport.addEventListener("scroll", update);
    return () => {
      visualViewport.removeEventListener("resize", update);
      visualViewport.removeEventListener("scroll", update);
    };
  }, [active]);

  return viewport;
}

/**
 * Renders an assistant reply's light markdown as React elements
 * (see chatMarkdown.ts) — never raw HTML.
 */
function ChatMarkdown({ content }: { content: string }) {
  return (
    <div className="grocer-chat-markdown">
      {parseChatMarkdown(content).map((block, index) => (
        <ChatMarkdownBlock key={index} block={block} />
      ))}
    </div>
  );
}

function ChatMarkdownBlock({ block }: { block: BlockNode }) {
  if (block.type === "heading") {
    // Replies are small; every heading renders at one modest size.
    return (
      <p className="grocer-chat-markdown-heading">
        <ChatMarkdownInline nodes={block.content} />
      </p>
    );
  }
  if (block.type === "list") {
    const items = block.items.map((item, index) => (
      <li key={index}>
        <ChatMarkdownInline nodes={item} />
      </li>
    ));
    return block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
  }
  return (
    <p>
      {block.lines.map((line, index) => (
        <span key={index}>
          {index > 0 && <br />}
          <ChatMarkdownInline nodes={line} />
        </span>
      ))}
    </p>
  );
}

function ChatMarkdownInline({ nodes }: { nodes: InlineNode[] }) {
  return (
    <>
      {nodes.map((node, index) => {
        switch (node.type) {
          case "strong":
            return (
              <strong key={index}>
                <ChatMarkdownInline nodes={node.children} />
              </strong>
            );
          case "emphasis":
            return (
              <em key={index}>
                <ChatMarkdownInline nodes={node.children} />
              </em>
            );
          case "code":
            return <code key={index}>{node.text}</code>;
          case "link":
            return (
              <a
                key={index}
                href={node.href}
                target="_blank"
                rel="noreferrer noopener"
              >
                <ChatMarkdownInline nodes={node.children} />
              </a>
            );
          default:
            return <span key={index}>{node.text}</span>;
        }
      })}
    </>
  );
}

interface ContextEditorModalProps {
  userId: string;
  onClose: () => void;
}

/**
 * View/edit the persistent context note: household, routine meals,
 * pets, goals — whatever helps the bot interpret questions. Saving
 * is explicit; closing without saving discards edits.
 */
function ContextEditorModal({ userId, onClose }: ContextEditorModalProps) {
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "ready"; available: boolean }
    | { kind: "error"; message: string }
  >({ kind: "loading" });
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchContextNote()
      .then((note) => {
        if (cancelled) return;
        setDraft(note.context);
        setState({ kind: "ready", available: note.available });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          kind: "error",
          message:
            error instanceof Error
              ? error.message
              : "Could not load your context.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // Same rule as the chat input: no surprise keyboard on touch.
    if (
      state.kind === "ready" &&
      window.matchMedia("(pointer: fine) and (min-width: 641px)").matches
    ) {
      textareaRef.current?.focus();
    }
  }, [state.kind]);

  useEffect(() => {
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await saveContextNote(userId, draft);
      onClose();
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Saving context failed.",
      );
    } finally {
      setSaving(false);
    }
  };

  const available = state.kind === "ready" && state.available;

  return (
    <>
      <div
        className="grocer-options-backdrop show grocer-chat-context-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="grocer-top-products-modal show grocer-chat-context-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="grocer-chat-context-title"
      >
        <div className="grocer-options-head">
          <h2 id="grocer-chat-context-title">Context</h2>
          <IconButton
            label="Close context editor"
            className="grocer-options-close"
            onClick={onClose}
          >
            <CloseIcon />
          </IconButton>
        </div>

        {state.kind === "loading" && (
          <p className="grocer-note" aria-busy="true">
            Loading your context…
          </p>
        )}
        {state.kind === "error" && (
          <p className="grocer-error" role="alert">
            {state.message}
          </p>
        )}
        {state.kind === "ready" && !available && (
          <p className="grocer-warning" role="alert">
            {CONTEXT_UNAVAILABLE_MESSAGE}
          </p>
        )}
        {available && (
          <>
            <p className="grocer-note">
              What Grocer should know about your household and routine.
              It is included in every chat, and the bot can only
              propose changes — you approve them.
            </p>
            <label className="grocer-label" htmlFor="grocer-context-note">
              Routine and lifestyle note
            </label>
            <textarea
              ref={textareaRef}
              id="grocer-context-note"
              className="grocer-input grocer-chat-context-input"
              rows={9}
              maxLength={MAX_CONTEXT_CHARS}
              placeholder={
                "e.g. Two adults and a cat. Same breakfast and lunch every day, dinners from recipes, pizza on Fridays. Snacks and iltapala most evenings."
              }
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <p className="grocer-chat-context-count" aria-live="polite">
              {draft.length} / {MAX_CONTEXT_CHARS}
            </p>
            {saveError !== null && (
              <p className="grocer-error" role="alert">
                {saveError}
              </p>
            )}
            <div className="grocer-confirm-actions">
              <button
                type="button"
                className="grocer-button"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                {saving ? "Saving…" : "Save context"}
              </button>
              <button
                type="button"
                className="grocer-button grocer-button-secondary"
                disabled={saving}
                onClick={onClose}
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
