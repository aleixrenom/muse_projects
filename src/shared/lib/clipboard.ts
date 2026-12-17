/**
 * Copies text to the clipboard, reporting whether it worked.
 *
 * Uses the async Clipboard API where available (secure contexts),
 * falling back to a temporary off-screen textarea and the legacy
 * `execCommand("copy")` for older browsers. Returns `false` when
 * neither route works, so callers can be honest instead of claiming
 * a copy that never happened.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API missing or refused; try the legacy route below.
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}
