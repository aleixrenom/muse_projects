import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AppHeader } from "../../shared/components/AppHeader";
import { sendMagicLink, signOut } from "../../shared/auth/magicLink";
import { useSession } from "../../shared/auth/useSession";
import type { CategoryRow, ReceiptRow } from "../../shared/db/grocerTypes";
import {
  PhotoUploadError,
  applyLearnedAliases,
  extractReceipt,
  fetchCategories,
  fetchReceipts,
  isDuplicateReceipt,
  saveReceipt,
} from "./grocerData";
import { prepareReceiptPhoto, type PreparedPhoto } from "./imagePrep";
import { ReviewReceipt } from "./ReviewReceipt";
import { SpendingDashboard } from "./SpendingDashboard";
import {
  draftFromExtraction,
  formatCents,
  type ReceiptDraft,
} from "./receiptDraft";
import "./grocer.css";

/**
 * Grocer: photograph a Finnish grocery receipt, review what the AI
 * read, save it to the private database. The home screen shows the
 * spending dashboard and saved receipts; the chatbot comes later.
 */
export function Grocer() {
  const sessionState = useSession();

  return (
    <div className="grocer-page">
      <AppHeader appName="Grocer" />
      <main className="grocer-main">
        {sessionState.status === "not-configured" && <NotConfiguredCard />}
        {sessionState.status === "loading" && (
          <section className="grocer-card" aria-busy="true">
            <p className="grocer-note">Checking your session…</p>
          </section>
        )}
        {sessionState.status === "signed-out" && (
          <>
            <p className="grocer-intro">
              Photograph a grocery receipt and Grocer reads every item into
              your private database.
            </p>
            <SignInCard />
          </>
        )}
        {sessionState.status === "signed-in" && (
          <SignedInGrocer
            userId={sessionState.user.id}
            email={sessionState.user.email ?? "your account"}
            accessToken={sessionState.session.access_token}
          />
        )}
      </main>
    </div>
  );
}

/** Shown until the Supabase env vars exist in this build. */
function NotConfiguredCard() {
  return (
    <section className="grocer-card">
      <h2>Almost ready</h2>
      <p className="grocer-note">
        Grocer needs its database connected before sign-in works. The
        setup steps are in the README under “Grocer setup”.
      </p>
    </section>
  );
}

/** Email form that mails a one-time magic sign-in link. */
function SignInCard() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "sending" }
    | { kind: "sent" }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setState({ kind: "sending" });
    try {
      await sendMagicLink(email, window.location.href);
      setState({ kind: "sent" });
    } catch (error) {
      setState({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not send the sign-in link. Try again.",
      });
    }
  };

  if (state.kind === "sent") {
    return (
      <section className="grocer-card">
        <h2>Check your email</h2>
        <p className="grocer-note">
          A sign-in link is on its way to {email.trim()}. Tap it on this
          device and you will land back here, signed in.
        </p>
      </section>
    );
  }

  return (
    <section className="grocer-card">
      <h2>Sign in</h2>
      <p className="grocer-note">
        No password: we email you a one-time sign-in link.
      </p>
      <form className="grocer-form" onSubmit={handleSubmit}>
        <label className="grocer-label" htmlFor="grocer-email">
          Email
        </label>
        <input
          id="grocer-email"
          className="grocer-input"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button
          className="grocer-button"
          type="submit"
          disabled={state.kind === "sending"}
        >
          {state.kind === "sending" ? "Sending…" : "Email me a sign-in link"}
        </button>
        {state.kind === "error" && (
          <p className="grocer-error" role="alert">
            {state.message}
          </p>
        )}
      </form>
    </section>
  );
}

/** What the signed-in app is currently doing. */
type GrocerView =
  | { kind: "home" }
  | { kind: "extracting" }
  | {
      kind: "review";
      draft: ReceiptDraft;
      photo: PreparedPhoto;
      /** Downscaled copy for the strip; higher-res copy for the viewer.
       * Both are in-memory blobs: an object URL from the picked File
       * itself can fail to load later on Android. */
      photoUrl: string;
      viewerPhotoUrl: string;
    };

interface SignedInGrocerProps {
  userId: string;
  email: string;
  accessToken: string;
}

/**
 * The signed-in app: Add receipt + saved receipts list, extraction
 * progress, and the review screen before saving.
 */
function SignedInGrocer({ userId, email, accessToken }: SignedInGrocerProps) {
  const [view, setView] = useState<GrocerView>({ kind: "home" });
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRow[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reloadReceipts = useCallback(async () => {
    try {
      setReceipts(await fetchReceipts());
      setListError(null);
    } catch (error) {
      setListError(
        error instanceof Error ? error.message : "Could not load your receipts.",
      );
    }
  }, []);

  useEffect(() => {
    void reloadReceipts();
    void fetchCategories().then(setCategories);
  }, [reloadReceipts]);

  /** Photo picked: prepare, extract, prefill aliases, open review. */
  const handlePhotoChosen = async (file: File) => {
    setHomeError(null);
    setNotice(null);
    setView({ kind: "extracting" });
    try {
      const photo = await prepareReceiptPhoto(file);
      const extracted = await extractReceipt(photo, accessToken);
      const draft = await applyLearnedAliases(draftFromExtraction(extracted));
      setReviewError(null);
      setDuplicateWarning(false);
      setPhotoFailed(false);
      setView({
        kind: "review",
        draft,
        photo,
        photoUrl: URL.createObjectURL(photo.blob),
        viewerPhotoUrl: URL.createObjectURL(photo.viewerBlob),
      });
    } catch (error) {
      setView({ kind: "home" });
      setHomeError(
        error instanceof Error
          ? error.message
          : "Could not read that receipt. Try again.",
      );
    }
  };

  const closeReview = () => {
    if (view.kind === "review") {
      URL.revokeObjectURL(view.photoUrl);
      URL.revokeObjectURL(view.viewerPhotoUrl);
    }
    setView({ kind: "home" });
  };

  /**
   * Saves the reviewed draft. First save checks for a duplicate and
   * warns; "Save anyway" and "Save without photo" re-enter with the
   * corresponding allowance.
   */
  const handleSave = async (options: {
    allowDuplicate: boolean;
    includePhoto: boolean;
  }) => {
    if (view.kind !== "review" || saving) return;
    setSaving(true);
    setReviewError(null);
    try {
      if (!options.allowDuplicate && (await isDuplicateReceipt(view.draft))) {
        setDuplicateWarning(true);
        return;
      }
      await saveReceipt({
        ownerId: userId,
        draft: view.draft,
        photo: options.includePhoto ? view.photo : null,
        allowDuplicate: options.allowDuplicate,
      });
      closeReview();
      setNotice("Receipt saved.");
      await reloadReceipts();
      setDashboardRefreshKey((key) => key + 1);
    } catch (error) {
      if (error instanceof PhotoUploadError) {
        setPhotoFailed(true);
      } else {
        setReviewError(
          error instanceof Error
            ? error.message
            : "Saving failed. Your review is still here — try again.",
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  if (view.kind === "extracting") {
    return (
      <section className="grocer-card" aria-busy="true">
        <h2>Reading your receipt…</h2>
        <p className="grocer-note">
          The AI is reading every line. This usually takes a few seconds.
        </p>
      </section>
    );
  }

  if (view.kind === "review") {
    return (
      <ReviewReceipt
        draft={view.draft}
        categories={categories}
        photoUrl={view.photoUrl}
        viewerPhotoUrl={view.viewerPhotoUrl}
        saving={saving}
        error={reviewError}
        duplicateWarning={duplicateWarning}
        photoFailed={photoFailed}
        onDraftChange={(draft) => setView({ ...view, draft })}
        onSave={() =>
          void handleSave({ allowDuplicate: false, includePhoto: true })
        }
        onSaveAnyway={() => {
          setDuplicateWarning(false);
          void handleSave({ allowDuplicate: true, includePhoto: true });
        }}
        onSaveWithoutPhoto={() => {
          setPhotoFailed(false);
          void handleSave({
            allowDuplicate: duplicateWarning,
            includePhoto: false,
          });
        }}
        onCancel={closeReview}
      />
    );
  }

  return (
    <>
      <section className="grocer-card grocer-receipts-card">
        <h2>Receipts</h2>
        <p className="grocer-note">
          Photograph a grocery receipt and Grocer reads every item into
          your private database.
        </p>
        <input
          ref={fileInputRef}
          className="grocer-file-input"
          type="file"
          accept="image/*"
          aria-label="Receipt photo"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file !== undefined) void handlePhotoChosen(file);
          }}
        />
        <button
          className="grocer-button grocer-add-button"
          type="button"
          onClick={() => fileInputRef.current?.click()}
        >
          Add receipt
        </button>
        {notice !== null && (
          <p className="grocer-notice" role="status">
            {notice}
          </p>
        )}
        {homeError !== null && (
          <p className="grocer-error" role="alert">
            {homeError}
          </p>
        )}
      </section>

      <SpendingDashboard
        categories={categories}
        refreshKey={dashboardRefreshKey}
        hasReceipts={receipts === null ? null : receipts.length > 0}
      />

      <section className="grocer-card grocer-saved-card" aria-label="Saved receipts">
        <h2>Saved</h2>
        {receipts === null && listError === null && (
          <p className="grocer-note">Loading your receipts…</p>
        )}
        {listError !== null && (
          <>
            <p className="grocer-error" role="alert">
              Could not load receipts: {listError}
            </p>
            <button
              className="grocer-button grocer-button-secondary"
              type="button"
              onClick={() => void reloadReceipts()}
            >
              Try again
            </button>
          </>
        )}
        {receipts !== null && receipts.length === 0 && (
          <p className="grocer-note">
            No receipts yet. Add your first one above.
          </p>
        )}
        {receipts !== null && receipts.length > 0 && (
          <ul className="grocer-receipt-list">
            {receipts.map((receipt) => (
              <li key={receipt.id} className="grocer-receipt-row">
                <span className="grocer-receipt-store">
                  {receipt.chain}
                  {receipt.location !== null && ` ${receipt.location}`}
                </span>
                <span className="grocer-receipt-date">
                  {formatReceiptDate(receipt.purchased_at)}
                </span>
                <span className="grocer-receipt-total">
                  {formatCents(receipt.total_cents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grocer-card grocer-account-card">
        <p className="grocer-note">Signed in as {email}.</p>
        <button
          className="grocer-button grocer-button-secondary"
          type="button"
          disabled={signingOut}
          onClick={handleSignOut}
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </section>
    </>
  );
}

/** Short local date for the receipts list: "9.12.2026". */
function formatReceiptDate(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`;
}
