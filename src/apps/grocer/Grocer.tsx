import { useEffect, useRef, useState, type FormEvent } from "react";
import { AppHeader } from "../../shared/components/AppHeader";
import { QuietActionButton } from "../../shared/components/QuietActionButton";
import { ReceiptIcon } from "../../shared/components/icons";
import { sendMagicLink, signOut } from "../../shared/auth/magicLink";
import { useSession } from "../../shared/auth/useSession";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import {
  PhotoUploadError,
  applyLearnedAliases,
  extractReceipt,
  fetchCategories,
  fetchProductSuggestions,
  isDuplicateReceipt,
  saveReceipt,
} from "./grocerData";
import { GrocerChat } from "./GrocerChat";
import { prepareReceiptPhoto, type PreparedPhoto } from "./imagePrep";
import { ReviewReceipt } from "./ReviewReceipt";
import { SavedPurchases } from "./SavedPurchases";
import { SpendingDashboard } from "./SpendingDashboard";
import { validateManualDraft, type ProductSuggestion } from "./manualEntry";
import {
  blankManualDraft,
  draftFromExtraction,
  type ReceiptDraft,
} from "./receiptDraft";
import "./grocer.css";

/**
 * Grocer: photograph a Finnish grocery receipt (or type a purchase
 * in manually), review it, save it to the private database. The
 * home screen is Add receipt / Add manually plus the spending
 * dashboard, with the Ask Grocer chatbot
 * floating bottom-right, plus a saved-purchases submenu for
 * checking/editing what was saved.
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

/**
 * Extraction progress: a receipt being scanned, line by line.
 * Purely decorative animation (transform/opacity only, so it stays
 * cheap on mobile; still under reduced motion) — the status text
 * is for screen readers, and there is no fake percentage: how long
 * the model takes is genuinely unknown.
 */
function ReceiptReadingCard() {
  return (
    <section className="grocer-card grocer-reading-card" aria-busy="true">
      <p className="sr-only" role="status">
        Reading your receipt…
      </p>
      <div className="grocer-reading-receipt" aria-hidden="true">
        <span className="grocer-reading-scan" />
        <span className="grocer-reading-line grocer-reading-line-title" />
        <span className="grocer-reading-line" />
        <span className="grocer-reading-line grocer-reading-line-short" />
        <span className="grocer-reading-line" />
        <span className="grocer-reading-line grocer-reading-line-shorter" />
        <span className="grocer-reading-line" />
        <span className="grocer-reading-line grocer-reading-line-total" />
      </div>
    </section>
  );
}

/** What the signed-in app is currently doing. */
type GrocerView =
  | { kind: "home" }
  | { kind: "saved" }
  | { kind: "extracting" }
  | {
      kind: "review";
      /** Manual entry reuses review with a blank draft and no photo. */
      mode: "receipt" | "manual";
      draft: ReceiptDraft;
      photo: PreparedPhoto | null;
      /** Downscaled copy for the strip; higher-res copy for the viewer.
       * Both are in-memory blobs: an object URL from the picked File
       * itself can fail to load later on Android. */
      photoUrl: string | null;
      viewerPhotoUrl: string | null;
    };

interface SignedInGrocerProps {
  userId: string;
  email: string;
  accessToken: string;
}

/**
 * The signed-in app: Add receipt + spending dashboard, extraction
 * progress, and the review screen before saving.
 */
function SignedInGrocer({ userId, email, accessToken }: SignedInGrocerProps) {
  const [view, setView] = useState<GrocerView>({ kind: "home" });
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [productSuggestions, setProductSuggestions] = useState<
    ProductSuggestion[]
  >([]);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void fetchCategories().then(setCategories);
    void fetchProductSuggestions().then(setProductSuggestions);
  }, []);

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
        mode: "receipt",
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

  /** Opens the review screen with a blank manual draft. */
  const handleAddManually = () => {
    setHomeError(null);
    setNotice(null);
    setReviewError(null);
    setDuplicateWarning(false);
    setPhotoFailed(false);
    setView({
      kind: "review",
      mode: "manual",
      draft: blankManualDraft(),
      photo: null,
      photoUrl: null,
      viewerPhotoUrl: null,
    });
  };

  const closeReview = () => {
    if (view.kind === "review") {
      if (view.photoUrl !== null) URL.revokeObjectURL(view.photoUrl);
      if (view.viewerPhotoUrl !== null)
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
    const manual = view.mode === "manual";
    setSaving(true);
    setReviewError(null);
    try {
      // Manual drafts are validated and totalled from their lines;
      // the typed draft stays untouched if saving fails.
      const draft = manual ? validateManualDraft(view.draft) : view.draft;
      if (
        !options.allowDuplicate &&
        (await isDuplicateReceipt(draft, { allowEmptyChain: manual }))
      ) {
        setDuplicateWarning(true);
        return;
      }
      await saveReceipt({
        ownerId: userId,
        draft,
        photo: options.includePhoto ? view.photo : null,
        allowDuplicate: options.allowDuplicate,
        allowEmptyChain: manual,
      });
      closeReview();
      setNotice(manual ? "Purchase saved." : "Receipt saved.");
      void fetchProductSuggestions().then(setProductSuggestions);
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

  // One return with the chat mounted alongside every view, so its
  // session conversation survives home <-> review switches. The
  // bubble hides during extraction/review/saved (it would cover
  // actions).
  const viewContent =
    view.kind === "saved" ? (
      <SavedPurchases
        userId={userId}
        categories={categories}
        productSuggestions={productSuggestions}
        onBack={() => setView({ kind: "home" })}
        onChanged={() => {
          void fetchProductSuggestions().then(setProductSuggestions);
          setDashboardRefreshKey((key) => key + 1);
        }}
      />
    ) : view.kind === "extracting" ? (
      <ReceiptReadingCard />
    ) : view.kind === "review" ? (
      <ReviewReceipt
        draft={view.draft}
        categories={categories}
        mode={view.mode}
        productSuggestions={productSuggestions}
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
    ) : (
    <>
      <section className="grocer-card grocer-receipts-card">
        <div className="grocer-receipts-head">
          <h2>Receipts</h2>
          <QuietActionButton
            className="grocer-saved-button"
            icon={<ReceiptIcon />}
            onClick={() => {
              setHomeError(null);
              setNotice(null);
              setView({ kind: "saved" });
            }}
          >
            Saved purchases
          </QuietActionButton>
        </div>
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
        <div className="grocer-add-actions">
          <button
            className="grocer-button grocer-add-button"
            type="button"
            onClick={() => fileInputRef.current?.click()}
          >
            Add receipt
          </button>
          <button
            className="grocer-button grocer-button-secondary grocer-add-button"
            type="button"
            onClick={handleAddManually}
          >
            Add manually
          </button>
        </div>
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
        userId={userId}
        refreshKey={dashboardRefreshKey}
      />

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

  return (
    <>
      {viewContent}
      <GrocerChat
        userId={userId}
        accessToken={accessToken}
        hidden={view.kind !== "home"}
      />
    </>
  );
}

