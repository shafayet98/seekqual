import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useNavigate,
  useLocation,
  useParams,
} from "react-router-dom";
import {
  BookOpen,
  Compass,
  Bookmark,
  Plus,
  ArrowUpRight,
  ArrowRight,
  Search,
  ChevronDown,
  X,
  Sparkles,
  Upload,
  ImagePlus,
  Check,
  Clock3,
  Users,
  Globe2,
  LockKeyhole,
  Trophy,
  Volume2,
  Settings,
  LogOut,
  Menu,
  Leaf,
  MoveUpRight,
  LoaderCircle,
  Camera,
  ChevronLeft,
  RotateCcw,
  CircleHelp,
  CheckCircle2,
  SlidersHorizontal,
  Heart,
  CircleAlert,
  Moon,
  Sun,
  Languages,
} from "lucide-react";
import { api, formatTime } from "./api";
import { pageLanguages } from "../shared/languages";
import { useTheme } from "./theme";
import "./vendor/bootstrap.min.css";
import "./styles.css";
import "./themes.css";
import "./hero.css";

const AppContext = createContext();
const useApp = () => useContext(AppContext);

function AppProvider({ children }) {
  const { theme, toggleTheme } = useTheme();
  const [user, setUser] = useState(null),
    [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState(null),
    [toast, setToast] = useState(null),
    [config, setConfig] = useState(null);
  useEffect(() => {
    api("/auth/me")
      .then((d) => setUser(d.user))
      .catch(() => {})
      .finally(() => setAuthReady(true));
    api("/config")
      .then(setConfig)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(id);
  }, [toast]);
  const notify = (message) => setToast({ message, id: Date.now() });
  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        authReady,
        authMode,
        setAuthMode,
        notify,
        config,
        theme,
        toggleTheme,
      }}
    >
      {children}
      {authMode && <AuthModal />}
      {toast && (
        <div className="toast-note" role="status">
          <CheckCircle2 size={19} />
          <span>{toast.message}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </AppContext.Provider>
  );
}

function Modal({ children, title, onClose, wide = false }) {
  const ref = useRef(null),
    previousFocus = useRef(document.activeElement);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const el = ref.current;
    (el.querySelector("input,button,select,textarea") || el).focus();
    function key(e) {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const nodes = [
          ...el.querySelectorAll(
            'button,a,input,select,textarea,[tabindex="0"]',
          ),
        ].filter((n) => !n.disabled);
        if (!nodes.length) return;
        if (e.shiftKey && document.activeElement === nodes[0]) {
          e.preventDefault();
          nodes.at(-1).focus();
        } else if (!e.shiftKey && document.activeElement === nodes.at(-1)) {
          e.preventDefault();
          nodes[0].focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = before;
      document.removeEventListener("keydown", key);
      previousFocus.current?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="modal-backdrop-custom"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className={`dialog-card ${wide ? "dialog-wide" : ""}`}
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <button
          className="icon-button modal-close"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X size={21} />
        </button>
        {children}
      </section>
    </div>
  );
}

function AuthModal() {
  const { authMode, setAuthMode, setUser, notify } = useApp();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const register = authMode === "register";
  const recovering = authMode === "recovery";
  const confirming = authMode === "confirmation";
  const close = React.useCallback(() => setAuthMode(null), [setAuthMode]);
  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const form = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const data = await api(
        `/auth/${confirming ? "resend-confirmation" : recovering ? "forgot-password" : register ? "register" : "login"}`,
        {
          method: "POST",
          body: form,
        },
      );
      if (recovering || confirming || data.requiresEmailConfirmation) {
        setMessage(data.message);
        return;
      }
      setUser(data.user);
      setAuthMode(null);
      notify(
        register
          ? "Your next chapter starts here. Welcome to Seekquel!"
          : "Welcome back. Your bookshelf is waiting.",
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        confirming
          ? "Confirm your email"
          : recovering
            ? "Recover your account"
            : register
              ? "Create your account"
              : "Welcome back"
      }
      onClose={close}
    >
      <div className="dialog-emblem">
        <BookOpen size={30} />
      </div>
      <p className="eyebrow">A SPACE FOR CURIOUS MINDS</p>
      <h2>
        {confirming
          ? "One more step to your next chapter."
          : recovering
            ? "Find your way back."
            : register
              ? "Start your next chapter."
              : "Back for another chapter?"}
      </h2>
      <p className="muted">
        {confirming
          ? "We’ll send a fresh confirmation link to your email address."
          : recovering
            ? "We’ll send you a link to choose a new password. Open it in this browser."
            : register
              ? "Save your discoveries, share your puzzles, and make every word count."
              : "Sign in to your personal little corner of the library."}
      </p>
      {message ? (
        <div className="auth-message" role="status">
          <CheckCircle2 size={24} />
          <p>{message}</p>
          {register && (
            <button
              className="plain-link"
              onClick={() => {
                setMessage("");
                setError("");
                setAuthMode("confirmation");
              }}
            >
              Resend confirmation email
            </button>
          )}
          <button
            className="btn btn-paper full-width"
            onClick={() => {
              setMessage("");
              setError("");
              setAuthMode("login");
            }}
          >
            Back to sign in
            <ArrowRight size={17} />
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="stack-form">
          {register && (
            <label>
              Your name
              <input
                className="form-control"
                name="name"
                placeholder="What should we call you?"
                minLength={2}
                maxLength={50}
                required
                autoComplete="name"
              />
            </label>
          )}
          <label>
            Email address
            <input
              className="form-control"
              type="email"
              name="email"
              placeholder="you@example.com"
              maxLength={254}
              required
              autoComplete="email"
            />
          </label>
          {!recovering && !confirming && (
            <label>
              Password
              <input
                className="form-control"
                type="password"
                name="password"
                placeholder={
                  register ? "At least 8 characters" : "Your password"
                }
                minLength={register ? 8 : 1}
                maxLength={128}
                autoComplete={register ? "new-password" : "current-password"}
                required
              />
            </label>
          )}
          {!register && !recovering && !confirming && (
            <button
              type="button"
              className="plain-link forgot-password"
              disabled={busy}
              onClick={() => {
                setError("");
                setAuthMode("recovery");
              }}
            >
              Forgot your password?
            </button>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          <button className="btn btn-forest full-width" disabled={busy}>
            {busy ? (
              <LoaderCircle className="spin" size={18} />
            ) : (
              <>
                {confirming
                  ? "Send confirmation email"
                  : recovering
                    ? "Send recovery link"
                    : register
                      ? "Create account"
                      : "Sign in"}
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>
      )}
      <p className="auth-switch">
        {register ? "Already part of the story?" : "New around here?"}{" "}
        <button
          onClick={() => {
            setAuthMode(register ? "login" : "register");
            setError("");
            setMessage("");
          }}
          disabled={busy}
        >
          {register ? "Sign in" : "Create an account"}
        </button>
      </p>
    </Modal>
  );
}

function AuthResultPage() {
  const { setAuthMode } = useApp();
  const { search } = useLocation();
  const recovering = new URLSearchParams(search).get("flow") === "recovery";
  return (
    <div className="page-wrap inner-page">
      <EmptyState
        icon={LockKeyhole}
        title="Let’s try a fresh link."
        text={
          recovering
            ? "This recovery link has expired, was already used, or was opened in another browser. Request a new recovery email and open it in the browser where you started."
            : "We couldn’t complete your email confirmation. Your email may already be confirmed—try signing in with your password, or request a new confirmation email. Older links must open in the browser where you signed up."
        }
        action={
          <div className="d-flex gap-3 flex-wrap justify-content-center">
            <button
              className="btn btn-forest"
              onClick={() => setAuthMode(recovering ? "recovery" : "confirmation")}
            >
              {recovering ? "Request a recovery link" : "Resend confirmation email"}
              <ArrowRight size={17} />
            </button>
            <button className="btn btn-paper" onClick={() => setAuthMode("login")}>
              Sign in
            </button>
          </div>
        }
      />
    </div>
  );
}

function ConfirmEmailPage() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const { setUser, setAuthMode, notify } = useApp();
  const tokenHash = new URLSearchParams(search).get("token_hash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const data = await api("/auth/confirm-email", {
        method: "POST",
        body: { tokenHash },
      });
      setUser(data.user);
      navigate("/", { replace: true });
      notify("Your email is confirmed. Welcome to Seekquel!");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-wrap inner-page">
      <EmptyState
        icon={BookOpen}
        title={
          tokenHash
            ? "Welcome to your next chapter."
            : "This confirmation link is incomplete."
        }
        text="Confirm your email address to finish setting up your account."
        action={
          <div className="auth-message">
            {error && <ErrorNote>{error}</ErrorNote>}
            {tokenHash && !error && (
              <button className="btn btn-forest" disabled={busy} onClick={confirm}>
                {busy ? (
                  <LoaderCircle className="spin" size={18} />
                ) : (
                  "Confirm email address"
                )}
              </button>
            )}
            {(!tokenHash || error) && (
              <button
                className="btn btn-forest"
                onClick={() => setAuthMode("confirmation")}
              >
                Resend confirmation email
              </button>
            )}
            <button className="plain-link" onClick={() => setAuthMode("login")}>
              Already confirmed? Sign in
            </button>
          </div>
        }
      />
    </div>
  );
}

function ResetPasswordPage() {
  const { setUser, setAuthMode, notify } = useApp();
  const navigate = useNavigate();
  const [valid, setValid] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("/auth/recovery")
      .then((data) => {
        if (active) setValid(data.valid);
      })
      .catch(() => {
        if (active) setValid(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function submit(e) {
    e.preventDefault();
    setError("");
    const values = Object.fromEntries(new FormData(e.currentTarget));
    if (values.newPassword !== values.confirmPassword)
      return setError("Your new passwords don’t match.");
    setBusy(true);
    try {
      const data = await api("/auth/reset-password", {
        method: "POST",
        body: { newPassword: values.newPassword },
      });
      setUser(data.user);
      notify("Your password has been updated. Welcome back.");
      navigate("/settings", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (valid === null) return <Loading text="Checking your recovery link…" />;
  if (!valid)
    return (
      <div className="page-wrap inner-page">
        <EmptyState
          icon={LockKeyhole}
          title="A fresh link is waiting."
          text="Request a password recovery email, then open its link in this browser."
          action={
            <button
              className="btn btn-forest"
              onClick={() => setAuthMode("recovery")}
            >
              Send a recovery link
              <ArrowRight size={17} />
            </button>
          }
        />
      </div>
    );
  return (
    <div className="page-wrap inner-page recovery-page">
      <p className="eyebrow">YOUR NEXT CHAPTER</p>
      <h1>Make your space yours again.</h1>
      <p className="muted">Choose a new password with at least 8 characters.</p>
      <form className="panel stack-form recovery-form" onSubmit={submit}>
        <label>
          New password
          <input
            className="form-control"
            type="password"
            name="newPassword"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
        </label>
        <label>
          Confirm new password
          <input
            className="form-control"
            type="password"
            name="confirmPassword"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button className="btn btn-forest" disabled={busy}>
          {busy ? (
            <LoaderCircle size={17} className="spin" />
          ) : (
            <LockKeyhole size={17} />
          )}
          Save new password
        </button>
      </form>
    </div>
  );
}

function Avatar({ user, size = "" }) {
  return user?.avatar ? (
    <img
      className={`avatar ${size}`}
      src={user.avatar}
      alt={`${user.name}’s profile`}
    />
  ) : (
    <span className={`avatar ${size}`}>
      {user?.name
        ?.split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase() || <BookOpen size={16} />}
    </span>
  );
}

function ThemeToggle() {
  const { theme, toggleTheme } = useApp();
  const label =
    theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      className="icon-button theme-toggle"
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      aria-pressed={theme === "dark"}
    >
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

function Layout() {
  const { user, setUser, setAuthMode, notify } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false),
    [help, setHelp] = useState(false);
  const location = useLocation();
  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const pageName =
    location.pathname === "/"
      ? "Discover"
      : location.pathname === "/create"
        ? "Create a puzzle"
        : location.pathname === "/library"
          ? "My library"
          : location.pathname === "/settings"
            ? "Settings"
            : location.pathname.startsWith("/profile")
              ? "Reader profile"
              : "The reading room";
  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
      setUser(null);
      notify("You’re signed out. See you next chapter.");
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <div className="mobile-header">
        <Link to="/" className="brand">
          <span className="brand-mark">
            <BookOpen size={23} />
          </span>
          seekquel<span className="brand-dot">.</span>
        </Link>
        <div className="mobile-header-actions">
          <ThemeToggle />
          <button
            className="icon-button"
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {mobileOpen && (
        <div className="sidebar-scrim" onClick={() => setMobileOpen(false)} />
      )}
      <aside className={`sidebar ${mobileOpen ? "is-open" : ""}`}>
        <Link to="/" className="brand">
          <span className="brand-mark">
            <BookOpen size={25} />
          </span>
          seekquel<span className="brand-dot">.</span>
        </Link>
        <div className="sidebar-intro">
          A little reading.
          <br />A little discovery.
        </div>
        <div className="nav-label">YOUR READING ROOM</div>
        <nav className="side-nav" aria-label="Main navigation">
          <NavLink to="/" end>
            <Compass size={20} />
            Discover
            <ArrowUpRight className="nav-arrow" size={16} />
          </NavLink>
          <NavLink to="/library">
            <Bookmark size={20} />
            My library
          </NavLink>
          <NavLink to="/create">
            <Plus size={21} />
            Create a puzzle<span className="tiny-new">NEW</span>
          </NavLink>
        </nav>
        <div className="sidebar-bottom">
          <button
            className="plain-link help-link"
            onClick={() => setHelp(true)}
          >
            <CircleHelp size={18} />
            How it works
            <ArrowUpRight size={15} />
          </button>
          {user ? (
            <div className="account-block">
              <Link className="account-link" to={`/profile/${user.id}`}>
                <Avatar user={user} />
                <span>
                  <strong>{user.name}</strong>
                  <small>Your little bookshelf</small>
                </span>
              </Link>
              <Link
                className="icon-button"
                to="/settings"
                aria-label="Account settings"
              >
                <Settings size={18} />
              </Link>
              <button
                className="icon-button"
                aria-label="Sign out"
                onClick={logout}
              >
                <LogOut size={17} />
              </button>
            </div>
          ) : (
            <div className="guest-account">
              <button
                className="btn btn-forest full-width"
                onClick={() => setAuthMode("register")}
              >
                Join the reading room
                <ArrowUpRight size={16} />
              </button>
              <span>
                Already a reader?{" "}
                <button onClick={() => setAuthMode("login")}>Sign in</button>
              </span>
            </div>
          )}
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb-label">
            <span className="breadcrumb-dot" />
            {pageName}
            <span className="breadcrumb-slash">/</span>
            <span className="breadcrumb-tagline">
              A fresh perspective, one word at a time.
            </span>
          </div>
          <div className="topbar-right">
            <ThemeToggle />
            <span className="live-dot" />
            Stay curious
            {user ? (
              <Link to={`/profile/${user.id}`} aria-label="Your profile">
                <Avatar user={user} size="small" />
              </Link>
            ) : (
              <button
                className="top-signin"
                onClick={() => setAuthMode("login")}
              >
                Sign in
                <ArrowUpRight size={14} />
              </button>
            )}
          </div>
        </header>
        <main id="main-content">
          <Routes>
            <Route path="/" element={<Discover />} />
            <Route path="/create" element={<CreatePuzzle />} />
            <Route path="/library" element={<Library />} />
            <Route path="/puzzle/:id" element={<PuzzlePage />} />
            <Route path="/profile/:id" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/confirm-email" element={<ConfirmEmailPage />} />
            <Route path="/auth/result" element={<AuthResultPage />} />
            <Route
              path="*"
              element={
                <EmptyState
                  icon={BookOpen}
                  title="This page is still unwritten."
                  text="Let’s find you a good puzzle instead."
                  action={
                    <Link className="btn btn-forest" to="/">
                      Back to Discover
                      <ArrowRight size={17} />
                    </Link>
                  }
                />
              }
            />
          </Routes>
        </main>
        <footer className="site-footer">
          <span>
            <BookOpen size={15} />A new chapter for your favorite words.
          </span>
          <span>
            Made for the love of reading <Heart size={12} />
          </span>
        </footer>
      </div>
      {help && (
        <Modal title="How Seekquel works" onClose={() => setHelp(false)} wide>
          <p className="eyebrow">FROM PAGE TO PLAY</p>
          <h2>A new way to read between the lines.</h2>
          <div className="how-steps">
            {[
              [
                Camera,
                "01",
                "Capture a chapter",
                "Upload a clear book page and select its language: English, Bengali, Indonesian, French, or Spanish. A single page with at least 60 words works best.",
              ],
              [
                Sparkles,
                "02",
                "Let curiosity take over",
                "AI checks the page’s language and readability, translates it to English when needed, and picks English words for your puzzle.",
              ],
              [
                Search,
                "03",
                "Seek. Find. Understand.",
                "Drag across letters, or tap the first and last letter. Find words, learn their meanings, and listen to their pronunciation.",
              ],
              [
                Globe2,
                "04",
                "Pass the good words on",
                "Keep your puzzle private or publish it for other readers. Signed-in readers can compare their completion times.",
              ],
            ].map(([Icon, n, title, text]) => (
              <div className="how-step" key={n}>
                <span>
                  <Icon size={23} />
                </span>
                <div>
                  <small>CHAPTER {n}</small>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </div>
          <Link
            to="/create"
            className="btn btn-forest"
            onClick={() => setHelp(false)}
          >
            Create your first puzzle
            <ArrowRight size={18} />
          </Link>
        </Modal>
      )}
    </div>
  );
}

function HeroArt() {
  const rows = [
    "HORIZONWAB",
    "ECURIOUSRF",
    "ALPESTORY",
    "RBOOKSDWE",
    "TSUNLIGHT",
    "WANDERISM",
    "GARDENVOP",
    "FINDJOYAK",
    "READMOREX",
  ];
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="art-circle" />
      <svg className="hero-spark spark-one" viewBox="0 0 60 60">
        <path d="M30 2v56M2 30h56M10 10l40 40M10 50l40-40" />
      </svg>
      <span className="hero-small-star">✧</span>
      <div className="art-page">
        <span className="page-chapter">CHAPTER I</span>
        <h3>
          The Secret
          <br />
          Garden
        </h3>
        <div className="page-leaf">
          <Leaf size={28} strokeWidth={1.2} />
        </div>
        <p>
          When a little door opens,
          <br />a whole new world begins.
        </p>
        {Array.from({ length: 8 }, (_, i) => (
          <div
            className="page-line"
            key={i}
            style={{ width: `${[100, 98, 100, 85, 100, 96, 100, 63][i]}%` }}
          />
        ))}
        <span className="page-number">12</span>
      </div>
      <div className="art-puzzle">
        <div className="mini-puzzle-title">
          <span>THE WORDS WITHIN</span>
          <Sparkles size={13} />
        </div>
        <div className="mini-grid">
          {rows.flatMap((row, r) =>
            row
              .slice(0, 9)
              .split("")
              .map((letter, c) => (
                <span
                  key={`${r}-${c}`}
                  className={
                    r === 1 && c > 0 && c < 8
                      ? "mini-found"
                      : r === 6 && c < 6
                        ? "mini-found-two"
                        : ""
                  }
                >
                  {letter}
                </span>
              )),
          )}
        </div>
        <div className="mini-puzzle-footer">
          <span>
            <Check size={11} />
            CURIOUS
          </span>
          <span>
            <Check size={11} />
            GARDEN
          </span>
        </div>
      </div>
      <div className="floating-word">
        <span className="word-card-icon">
          <Sparkles size={19} />
        </span>
        <div>
          <strong>serendipity</strong>
          <span>
            finding something beautiful
            <br />
            when you least expect it.
          </span>
        </div>
        <span className="word-doodle">↗</span>
      </div>
      <div className="art-caption">
        a page full of possibilities{" "}
        <svg viewBox="0 0 60 35">
          <path d="M2 8Q25 40 54 6M42 9l13-5-1 14" />
        </svg>
      </div>
    </div>
  );
}

function BookArt({ cover, color }) {
  return (
    <div className={`book-art ${color || "sage"}`} aria-hidden="true">
      <div className="cover-speckles" />
      {cover === "alice" ? (
        <>
          <span className="cover-orbit orbit-one" />
          <span className="cover-orbit orbit-two" />
          <span className="cover-word cover-word-top">CURIOUSER &</span>
          <span className="cover-word cover-word-bottom">CURIOUSER.</span>
          <svg className="rabbit-art" viewBox="0 0 180 155">
            <path
              d="M62 73C40 28 45 1 55 9c9 8 13 38 21 57C75 28 90 8 98 17c10 10-5 37-11 58 26 7 34 22 29 42-6 26-40 32-64 21-19-9-22-32-10-48 6-8 12-12 20-17Z"
              fill="#f7f4dc"
              stroke="#526648"
              strokeWidth="1.8"
            />
            <path
              d="M69 73C60 42 52 21 53 17M81 70c2-22 9-39 12-44"
              fill="none"
              stroke="#c5b5a6"
              strokeWidth="3"
            />
            <circle cx="95" cy="93" r="3" fill="#344c36" />
            <path
              d="m108 104 6 3-7 4M105 110l-16 6m16-10-17 1"
              fill="none"
              stroke="#344c36"
              strokeWidth="1.5"
            />
            <path d="M48 130q29-17 59-2l-4 15-28-7-28 8Z" fill="#bb6f4c" />
            <circle cx="75" cy="136" r="5" fill="#efc28f" />
          </svg>
          <span className="cover-star alice-star">✳</span>
        </>
      ) : cover === "garden" || cover === "original" ? (
        <>
          <span className="cover-word garden-word">
            LET CURIOSITY
            <br />
            TAKE ROOT.
          </span>
          <svg className="garden-art" viewBox="0 0 250 175">
            <path
              d="M123 177q-8-73 12-150M124 125Q77 80 57 69m68 36q40-42 66-48m-67 82q44-16 75-7M129 78q-21-25-47-37"
              fill="none"
              stroke="#526648"
              strokeWidth="3"
            />
            <path
              d="M128 81Q92 89 83 45q40 2 45 36M125 129Q75 138 54 75q55 9 71 54M127 108q12-52 63-54-8 43-63 54M124 145q41-36 77-14-24 35-77 14M134 48q-12-35 17-48 18 31-17 48"
              fill="#778563"
            />
            <path
              d="M72 162q-17-23-31-15 0 28 31 15M170 169q15-21 32-12-2 24-32 12"
              fill="#c38f6c"
            />
            <circle cx="56" cy="63" r="12" fill="#e7c577" />
            <circle cx="191" cy="51" r="11" fill="#f2dfa9" />
          </svg>
          <span className="cover-sun">☼</span>
        </>
      ) : cover === "stars" ? (
        <>
          <div className="stars-background">
            ✧<span>✦</span>
            <i>✧</i>
            <b>·</b>
          </div>
          <span className="cover-word stars-word">
            THERE’S A WHOLE
            <br />
            UNIVERSE IN A WORD.
          </span>
          <svg className="planet-art" viewBox="0 0 230 160">
            <circle
              cx="115"
              cy="80"
              r="50"
              fill="#b3a3c9"
              stroke="#6d6086"
              strokeWidth="1.5"
            />
            <path
              d="M73 53q45 31 88 13M66 76q44 27 95 14M75 106q35 18 70 12"
              fill="none"
              stroke="#9482ad"
              strokeWidth="5"
            />
            <ellipse
              cx="115"
              cy="80"
              rx="104"
              ry="21"
              fill="none"
              stroke="#ede6f3"
              strokeWidth="11"
              transform="rotate(-25 115 80)"
            />
            <path
              d="m174 19 2 10 11 2-10 3-2 11-4-11-10-3 11-2Z"
              fill="#f4e9c5"
            />
          </svg>
        </>
      ) : cover === "world" ? (
        <>
          <span className="cover-word">
            WORDS CAN TAKE
            <br />
            YOU ANYWHERE.
          </span>
          <Globe2 className="simple-cover-icon" size={116} strokeWidth={0.8} />
          <span className="cover-star">✧</span>
        </>
      ) : cover === "letters" ? (
        <>
          <span className="cover-word">
            A FEW WORDS.
            <br />A LITTLE WARMTH.
          </span>
          <BookOpen
            className="simple-cover-icon"
            size={110}
            strokeWidth={0.8}
          />
          <span className="cover-star">♡</span>
        </>
      ) : (
        <>
          <span className="cover-word">
            THE WONDER
            <br />
            IS IN THE EVERYDAY.
          </span>
          <svg className="notice-art" viewBox="0 0 180 140">
            <path d="M35 55h95v25a47 47 0 0 1-95 0Z" fill="#a5ae81" />
            <path
              d="M130 61h12a19 19 0 1 1 0 38h-13"
              fill="none"
              stroke="#a5ae81"
              strokeWidth="8"
            />
            <path
              d="M64 40q-12-12 0-24m23 24q-12-12 0-24m23 24q-12-12 0-24"
              fill="none"
              stroke="#b59b67"
              strokeWidth="2"
            />
            <ellipse cx="83" cy="127" rx="67" ry="5" fill="#d6cb9e" />
          </svg>
        </>
      )}
    </div>
  );
}

function ErrorNote({ children }) {
  return (
    <div className="error-note" role="alert">
      <CircleAlert size={18} />
      <span>{children}</span>
    </div>
  );
}
function Loading({ text = "Turning the page…" }) {
  return (
    <div className="loading-state">
      <LoaderCircle size={26} className="spin" />
      <span>{text}</span>
    </div>
  );
}
function EmptyState({ icon: Icon = BookOpen, title, text, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={32} strokeWidth={1.3} />
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}

function PuzzleCard({ puzzle, onSave }) {
  const { user, setAuthMode, notify } = useApp();
  const [saving, setSaving] = useState(false);
  async function save() {
    if (!user) return setAuthMode("register");
    setSaving(true);
    try {
      const d = await api(`/puzzles/${puzzle.id}/save`, { method: "POST" });
      onSave?.(puzzle.id, d.saved);
      notify(
        d.saved
          ? "Tucked away in your library."
          : "Removed from your saved puzzles.",
      );
    } catch (e) {
      notify(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <article className="puzzle-card">
      <Link
        className="card-art-link"
        to={`/puzzle/${puzzle.id}`}
        aria-label={`Play ${puzzle.title}`}
      >
        <BookArt cover={puzzle.cover} color={puzzle.color} />
        <span className={`difficulty-pill ${puzzle.difficulty}`}>
          <i />
          <span>{puzzle.difficulty}</span>
        </span>
        {!puzzle.published && (
          <span className="private-pill">
            <LockKeyhole size={11} />
            Private
          </span>
        )}
      </Link>
      <div className="puzzle-card-body">
        <div className="card-category">
          {puzzle.category}
          <span>{puzzle.wordCount} words</span>
        </div>
        <Link className="card-title" to={`/puzzle/${puzzle.id}`}>
          <h3>{puzzle.title}</h3>
          <ArrowUpRight size={20} />
        </Link>
        <p className="card-book">
          <BookOpen size={13} />
          <span>{puzzle.book}</span>
        </p>
        <div className="card-meta">
          <Link
            className="card-creator"
            to={
              puzzle.creator.id === "library"
                ? "/"
                : `/profile/${puzzle.creator.id}`
            }
          >
            <Avatar user={puzzle.creator} size="tiny" />
            <span>
              {puzzle.creator.id === "library"
                ? "Seekquel Library"
                : puzzle.creator.name}
            </span>
          </Link>
          <span className="card-plays" title="Completed plays">
            <Users size={13} />
            {puzzle.plays}
          </span>
          <button
            className={`icon-button save-button ${puzzle.saved ? "is-saved" : ""}`}
            aria-label={
              puzzle.saved ? `Unsave ${puzzle.title}` : `Save ${puzzle.title}`
            }
            disabled={saving}
            onClick={save}
          >
            <Bookmark size={17} fill={puzzle.saved ? "currentColor" : "none"} />
          </button>
        </div>
        {puzzle.myBest != null && (
          <div className="personal-best">
            <Trophy size={13} />
            Your best chapter: {formatTime(puzzle.myBest)}
          </div>
        )}
      </div>
    </article>
  );
}

function Discover() {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [category, setCategory] = useState("All puzzles"),
    [query, setQuery] = useState(""),
    [sort, setSort] = useState("newest");
  const { user } = useApp();
  useEffect(() => {
    api("/puzzles")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [user]);
  const puzzles = (data?.puzzles || [])
    .filter(
      (p) =>
        (category === "All puzzles" || p.category === category) &&
        `${p.title} ${p.book} ${p.author} ${p.creator.name}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "popular"
        ? b.plays - a.plays
        : sort === "easy"
          ? ["easy", "medium", "hard"].indexOf(a.difficulty) -
            ["easy", "medium", "hard"].indexOf(b.difficulty)
          : b.createdAt - a.createdAt,
    );
  const save = (id, saved) =>
    setData((d) => ({
      ...d,
      puzzles: d.puzzles.map((p) => (p.id === id ? { ...p, saved } : p)),
    }));
  return (
    <div className="discover-page page-wrap">
      <section className="hero-section">
        <div className="hero-copy">
          <span className="eyebrow hero-eyebrow">
            <span>✳</span> FOR THE CURIOUS AT HEART
          </span>
          <h1>
            Every page holds
            <br />a little <em>discovery.</em>
          </h1>
          <p>
            Turn a page from your favorite book into a word search.
            <br className="desktop-break" /> Find the words. Learn their
            stories. Keep your curiosity alive.
          </p>
          <div className="hero-buttons">
            <Link to="/create" className="btn btn-forest">
              <Plus size={19} />
              Create a puzzle
              <ArrowUpRight size={17} />
            </Link>
            <a href="#community" className="btn btn-paper">
              Explore puzzles
              <ArrowRight size={17} />
            </a>
          </div>
          <div className="hero-footnote">
            <span className="tiny-book-stack">
              <BookOpen size={15} />
              <Leaf size={14} />
              <Sparkles size={14} />
            </span>
            From your bookshelf to a whole new world.
          </div>
        </div>
        <HeroArt />
      </section>
      <section className="community-section" id="community">
        <div className="section-heading">
          <div>
            <span className="eyebrow">THE COMMUNITY BOOKSHELF</span>
            <h2>
              A good word gets around<span className="green-dot">.</span>
            </h2>
            <p>
              Puzzles made from well-loved pages. Find one that speaks to you.
            </p>
          </div>
          <span className="puzzle-count">
            <span className="live-dot" />
            {data?.stats?.puzzles || "…"} puzzles to discover
          </span>
        </div>
        <div className="discovery-toolbar">
          <div
            className="category-tabs"
            role="group"
            aria-label="Filter puzzles by category"
          >
            {["All puzzles", "Classics", "Nature", "Science", "Adventure"].map(
              (c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  className={category === c ? "active" : ""}
                >
                  {c === "All puzzles" && <Compass size={14} />}
                  {c}
                </button>
              ),
            )}
          </div>
          <div className="search-sort">
            <label className="search-field">
              <Search size={16} />
              <input
                aria-label="Search puzzles"
                placeholder="Find a little inspiration…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button aria-label="Clear search" onClick={() => setQuery("")}>
                  <X size={14} />
                </button>
              )}
            </label>
            <label className="sort-field">
              <SlidersHorizontal size={15} />
              <select
                aria-label="Sort puzzles"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="newest">Newest first</option>
                <option value="popular">Most played</option>
                <option value="easy">Easiest first</option>
              </select>
              <ChevronDown size={13} />
            </label>
          </div>
        </div>
        {error ? (
          <ErrorNote>{error}</ErrorNote>
        ) : !data ? (
          <Loading text="Finding your next discovery…" />
        ) : puzzles.length ? (
          <div className="row puzzle-grid">
            {puzzles.map((p) => (
              <div key={p.id} className="col-sm-6 col-lg-4">
                <PuzzleCard puzzle={p} onSave={save} />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Search}
            title="No words on this shelf just yet."
            text="Try another search or explore a different category."
            action={
              <button
                className="btn btn-paper"
                onClick={() => {
                  setQuery("");
                  setCategory("All puzzles");
                }}
              >
                Explore all puzzles
                <ArrowRight size={17} />
              </button>
            }
          />
        )}
      </section>
      <section className="bottom-invitation">
        <div>
          <span className="invitation-spark">✳</span>
          <div>
            <h3>Your favorite page could be someone’s next discovery.</h3>
            <p>Bring a book. We’ll bring a little magic.</p>
          </div>
        </div>
        <Link className="plain-link" to="/create">
          Make something worth finding
          <ArrowUpRight size={18} />
        </Link>
      </section>
    </div>
  );
}

function CreatePuzzle() {
  const { user, authReady, setAuthMode, config, notify } = useApp();
  const [file, setFile] = useState(null),
    [preview, setPreview] = useState(null),
    [language, setLanguage] = useState("en"),
    [difficulty, setDifficulty] = useState(user?.difficulty || "medium");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [dragOver, setDragOver] = useState(false),
    [step, setStep] = useState(0);
  const input = useRef(null),
    navigate = useNavigate();
  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (user?.difficulty) setDifficulty(user.difficulty);
  }, [user?.difficulty]);
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setStep((v) => Math.min(v + 1, 2)), 9000);
    return () => clearInterval(id);
  }, [busy]);
  function chooseFile(f) {
    setError("");
    if (!f) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type))
      return setError("Please choose a JPG, PNG, or WebP photo.");
    if (f.size > 10 * 1024 * 1024)
      return setError(
        "This photo is a little too big. Choose an image under 10 MB.",
      );
    setFile(f);
  }
  async function generate(e) {
    e.preventDefault();
    if (!user) return setAuthMode("register");
    if (!file) return setError("Choose a photo of your book page first.");
    setError("");
    setBusy(true);
    setStep(0);
    const form = new FormData(e.currentTarget);
    form.set("image", file);
    form.set("difficulty", difficulty);
    form.set("language", language);
    try {
      const data = await api("/puzzles", { method: "POST", body: form });
      notify("A new discovery, saved privately in your library.");
      navigate(`/puzzle/${data.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-wrap inner-page">
      <Link className="back-link" to="/">
        <ChevronLeft size={16} />
        Back to the bookshelf
      </Link>
      <div className="page-heading">
        <p className="eyebrow">FROM YOUR BOOKSHELF, WITH POSSIBILITY</p>
        <h1>
          Give your page a <em>second story.</em>
        </h1>
        <p>A photograph, a few good words, and a whole new way to explore.</p>
      </div>
      <div className="row create-layout">
        <div className="col-md-8">
          <form onSubmit={generate} className="panel create-panel">
            <div className="language-picker">
              <label htmlFor="page-language">
                <Languages size={18} />
                Page language
              </label>
              <select
                id="page-language"
                name="language"
                className="form-control"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                disabled={busy}
                aria-describedby="page-language-help"
              >
                {Object.entries(pageLanguages).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
              <p id="page-language-help">
                {language === "en"
                  ? "Choose the language printed on your page. Your puzzle will be in English."
                  : `We’ll check your ${pageLanguages[language]} page, translate it to English, then build an English word search.`}
              </p>
            </div>
            <div className="panel-step-heading">
              <span>01</span>
              <div>
                <h2>Start with a page</h2>
                <p>
                  Something that made you pause. Or just the page you’re on.
                </p>
              </div>
            </div>
            <input
              ref={input}
              className="visually-hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Upload a book page"
              onChange={(e) => {
                chooseFile(e.target.files[0]);
                e.target.value = "";
              }}
              disabled={busy}
            />
            <div
              className={`upload-zone ${dragOver ? "drag-over" : ""} ${preview ? "has-preview" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (!busy) chooseFile(e.dataTransfer.files[0]);
              }}
            >
              {preview ? (
                <>
                  <img src={preview} alt="Your uploaded book page" />
                  <div className="preview-file">
                    <span>
                      <CheckCircle2 size={16} />
                      {file.name}
                    </span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Remove uploaded photo"
                      disabled={busy}
                      onClick={() => setFile(null)}
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="change-photo btn btn-paper"
                    disabled={busy}
                    onClick={() => input.current.click()}
                  >
                    <Camera size={16} />
                    Change photo
                  </button>
                </>
              ) : (
                <>
                  <span className="upload-illustration">
                    <ImagePlus size={35} strokeWidth={1.3} />
                    <span>✧</span>
                  </span>
                  <h3>Drop a little inspiration here</h3>
                  <p>Drag your book page photo here, or choose one below.</p>
                  <button
                    type="button"
                    className="btn btn-paper"
                    onClick={() => input.current.click()}
                  >
                    <Upload size={16} />
                    Choose a photo
                  </button>
                  <small>JPG, PNG, or WebP · Up to 10 MB</small>
                </>
              )}
            </div>
            <div className="photo-tips">
              <Check size={14} />
              <span>
                One page, good lighting, and text that’s easy to read.
              </span>
            </div>
            <div className="panel-step-heading second-step">
              <span>02</span>
              <div>
                <h2>Make it your kind of challenge</h2>
                <p>A gentle warm-up or a good stretch for your mind?</p>
              </div>
            </div>
            <div className="difficulty-options">
              {[
                ["easy", "A gentle start", "12 × 12 grid"],
                ["medium", "A little adventure", "14 × 14 grid"],
                ["hard", "Go a little deeper", "16 × 16 grid"],
              ].map(([value, title, description]) => (
                <label
                  key={value}
                  className={`difficulty-option ${difficulty === value ? "selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="difficulty"
                    value={value}
                    checked={difficulty === value}
                    onChange={() => setDifficulty(value)}
                    disabled={busy}
                  />
                  <span className={`difficulty-dots ${value}`}>
                    <i />
                    <i />
                    <i />
                  </span>
                  <strong>{title}</strong>
                  <span>{description}</span>
                  <small>{value}</small>
                </label>
              ))}
            </div>
            <label className="title-label">
              A title for your puzzle <span>(optional)</span>
              <input
                className="form-control"
                name="title"
                maxLength={80}
                placeholder="Or leave it to a little inspiration…"
                disabled={busy}
              />
            </label>
            {config && !config.aiConfigured && (
              <div className="info-note">
                <Sparkles size={20} />
                <div>
                  <strong>The page reader is waiting to be connected.</strong>
                  <p>
                    You can prepare your photo here and explore the library
                    puzzles in the meantime.
                  </p>
                </div>
              </div>
            )}
            {error && <ErrorNote>{error}</ErrorNote>}
            <div className="generate-footer">
              <p>
                <LockKeyhole size={14} />
                Your puzzle starts private.
                <br />
                <span>Share it when you’re ready.</span>
              </p>
              <button
                type="submit"
                className="btn btn-forest"
                disabled={busy || !authReady || config?.aiConfigured === false}
              >
                {busy ? (
                  <>
                    <LoaderCircle size={18} className="spin" />
                    {
                      [
                        "Reading your page…",
                        language === "en"
                          ? "Finding the good words…"
                          : "Translating and finding words…",
                        "Creating your discovery…",
                      ][step]
                    }
                  </>
                ) : (
                  <>
                    <Sparkles size={18} />
                    Create my puzzle
                    <ArrowUpRight size={17} />
                  </>
                )}
              </button>
            </div>
            <p className="upload-disclosure">
              Your photo is sent to OpenAI to check, read, and translate the
              page when needed. Seekquel keeps the puzzle words, not your photo,
              full passage, or translation.
            </p>
          </form>
        </div>
        <aside className="col-md-4">
          <div className="create-aside">
            <span className="aside-star">✳</span>
            <h3>
              A good page makes
              <br />a great beginning.
            </h3>
            <p>
              Our page reader looks for a few things before the magic happens.
            </p>
            <ul className="check-list">
              <li>
                <CheckCircle2 size={18} />
                <div>
                  <strong>A real book page</strong>
                  <span>
                    A printed page or a clear scan, with at least 60 words.
                  </span>
                </div>
              </li>
              <li>
                <CheckCircle2 size={18} />
                <div>
                  <strong>Words we can read</strong>
                  <span>
                    English, Bengali, Indonesian, French, or Spanish prose, in
                    sharp focus and good light.
                  </span>
                </div>
              </li>
              <li>
                <CheckCircle2 size={18} />
                <div>
                  <strong>A story, not an equation</strong>
                  <span>
                    No mathematical exercises, code, or symbol-heavy text.
                  </span>
                </div>
              </li>
            </ul>
            <div className="aside-bottom">
              <BookOpen size={25} strokeWidth={1.1} />
              <p>
                If a page isn’t quite right, we’ll let you know. There’s always
                another chapter.
              </p>
            </div>
          </div>
          <Link className="sample-link" to="/">
            Just here to play?
            <span>
              There’s a whole bookshelf waiting.
              <ArrowUpRight size={17} />
            </span>
          </Link>
        </aside>
      </div>
    </div>
  );
}

function AuthGate({
  children,
  title = "A little space of your own.",
  text = "Sign in to save your favorite puzzles and keep your discoveries together.",
}) {
  const { user, authReady, setAuthMode } = useApp();
  if (!authReady) return <Loading />;
  if (!user)
    return (
      <EmptyState
        icon={Bookmark}
        title={title}
        text={text}
        action={
          <button
            className="btn btn-forest"
            onClick={() => setAuthMode("register")}
          >
            Make yourself at home
            <ArrowRight size={17} />
          </button>
        }
      />
    );
  return children;
}

function Library() {
  return (
    <div className="page-wrap inner-page">
      <div className="page-heading">
        <p className="eyebrow">YOUR OWN LITTLE COLLECTION</p>
        <h1>
          A bookshelf full of <em>possibility.</em>
        </h1>
        <p>
          The puzzles you’ve loved, the pages you’ve shared, and the words
          you’ve found.
        </p>
      </div>
      <AuthGate>
        <LibraryContent />
      </AuthGate>
    </div>
  );
}
function LibraryContent() {
  const { user } = useApp();
  const [data, setData] = useState(null),
    [tab, setTab] = useState("saved"),
    [error, setError] = useState("");
  useEffect(() => {
    api("/library")
      .then(setData)
      .catch((e) => setError(e.message));
  }, [user.id]);
  const save = (id, saved) =>
    setData((d) => ({
      ...d,
      saved: saved ? d.saved : d.saved.filter((p) => p.id !== id),
      created: d.created.map((p) => (p.id === id ? { ...p, saved } : p)),
      completed: d.completed.map((p) => (p.id === id ? { ...p, saved } : p)),
    }));
  return (
    <>
      <div className="library-toolbar">
        <div className="category-tabs">
          {[
            ["saved", "Saved for later", Bookmark],
            ["created", "My creations", Sparkles],
            ["completed", "Completed", CheckCircle2],
          ].map(([key, label, Icon]) => (
            <button
              key={key}
              className={tab === key ? "active" : ""}
              onClick={() => setTab(key)}
            >
              <Icon size={15} />
              {label}
              <span className="tab-count">{data?.[key]?.length || 0}</span>
            </button>
          ))}
        </div>
        <Link to="/create" className="btn btn-forest btn-small">
          <Plus size={16} />
          Create a puzzle
        </Link>
      </div>
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : !data ? (
        <Loading />
      ) : data[tab].length ? (
        <div className="row puzzle-grid">
          {data[tab].map((p) => (
            <div key={p.id} className="col-sm-6 col-lg-4">
              <PuzzleCard puzzle={p} onSave={save} />
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={
            tab === "completed"
              ? Trophy
              : tab === "created"
                ? Sparkles
                : Bookmark
          }
          title={
            tab === "completed"
              ? "Your first finish is waiting."
              : tab === "created"
                ? "Every puzzle begins with a page."
                : "Leave a bookmark for later."
          }
          text={
            tab === "completed"
              ? "Complete a puzzle and your best time will find its home here."
              : tab === "created"
                ? "Turn a page from your current read into something worth sharing."
                : "Tap the bookmark on a puzzle to tuck it away on this shelf."
          }
          action={
            <Link
              className="btn btn-forest"
              to={tab === "created" ? "/create" : "/"}
            >
              {tab === "created"
                ? "Create your first puzzle"
                : "Explore the bookshelf"}
              <ArrowRight size={17} />
            </Link>
          }
        />
      )}
    </>
  );
}

function ProfilePage() {
  const { id } = useParams(),
    { user } = useApp();
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    setData(null);
    setError("");
    api(`/users/${id}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [id, user]);
  const own = user?.id === id;
  if (error)
    return (
      <div className="page-wrap inner-page">
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  if (!data) return <Loading />;
  return (
    <div className="page-wrap inner-page">
      <Link className="back-link" to="/">
        <ChevronLeft size={16} />
        Back to the bookshelf
      </Link>
      <section className="profile-banner">
        <span className="profile-decoration" aria-hidden="true">
          ✳
        </span>
        <Avatar user={data.user} size="profile-avatar" />
        <div className="profile-copy">
          <span className="eyebrow">A FELLOW CURIOUS MIND</span>
          <h1>{data.user.name}</h1>
          <p>
            {data.user.bio || "Turning pages. Finding words. Staying curious."}
          </p>
          <span className="joined-label">
            <BookOpen size={14} />
            In the reading room since{" "}
            {new Date(data.user.createdAt).toLocaleDateString("en", {
              month: "long",
              year: "numeric",
            })}
          </span>
        </div>
        {own && (
          <Link className="btn btn-paper btn-small profile-edit" to="/settings">
            <Settings size={15} />
            Edit profile
          </Link>
        )}
      </section>
      <div className="profile-stats">
        <div>
          <strong>{data.puzzles.length}</strong>
          <span>Puzzles {own ? "created" : "shared"}</span>
        </div>
        <div>
          <strong>{data.stats.completed}</strong>
          <span>Chapters completed</span>
        </div>
        <div>
          <strong>{data.stats.words}</strong>
          <span>Words found in completed games</span>
        </div>
      </div>
      <div className="section-heading profile-puzzles-heading">
        <div>
          <span className="eyebrow">
            {own ? "YOUR" : "THEIR"} CONTRIBUTION TO THE STORY
          </span>
          <h2>
            {own
              ? "Pages from your bookshelf."
              : `A bookshelf worth exploring.`}
          </h2>
        </div>
        {own && (
          <Link className="plain-link" to="/create">
            Add a new chapter
            <Plus size={17} />
          </Link>
        )}
      </div>
      {data.puzzles.length ? (
        <div className="row puzzle-grid">
          {data.puzzles.map((p) => (
            <div className="col-sm-6 col-lg-4" key={p.id}>
              <PuzzleCard
                puzzle={p}
                onSave={(puzzleId, saved) =>
                  setData((d) => ({
                    ...d,
                    puzzles: d.puzzles.map((q) =>
                      q.id === puzzleId ? { ...q, saved } : q,
                    ),
                  }))
                }
              />
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={BookOpen}
          title="A story still taking shape."
          text={
            own
              ? "Your first puzzle will feel right at home here."
              : "This reader hasn’t shared any puzzles yet."
          }
          action={
            own && (
              <Link to="/create" className="btn btn-forest">
                Create your first puzzle
                <ArrowRight size={17} />
              </Link>
            )
          }
        />
      )}
    </div>
  );
}

function SettingsPage() {
  return (
    <div className="page-wrap inner-page settings-page">
      <div className="page-heading">
        <p className="eyebrow">MAKE YOURSELF AT HOME</p>
        <h1>
          Your story. <em>Your space.</em>
        </h1>
        <p>A few little details that make this corner of the library yours.</p>
      </div>
      <AuthGate>
        <SettingsContent />
      </AuthGate>
    </div>
  );
}
function SettingsContent() {
  const { user, setUser, notify } = useApp();
  const [busy, setBusy] = useState(false),
    [avatarBusy, setAvatarBusy] = useState(false),
    [error, setError] = useState(""),
    [passwordError, setPasswordError] = useState(""),
    [passwordBusy, setPasswordBusy] = useState(false);
  const avatarInput = useRef(null);
  async function profile(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await api("/profile", {
        method: "PATCH",
        body: Object.fromEntries(new FormData(e.currentTarget)),
      });
      setUser(data.user);
      notify("Your profile feels a little more like you.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function avatar(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    if (file.size > 10 * 1024 * 1024)
      return setError("Choose a profile photo under 10 MB.");
    setAvatarBusy(true);
    setError("");
    const form = new FormData();
    form.append("image", file);
    try {
      const data = await api("/profile/avatar", { method: "POST", body: form });
      setUser(data.user);
      notify("Looking like your own little corner now.");
    } catch (err) {
      setError(err.message);
    } finally {
      setAvatarBusy(false);
    }
  }
  async function password(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setPasswordError("");
    if (values.newPassword !== values.confirmPassword)
      return setPasswordError("Your new passwords don’t match.");
    setPasswordBusy(true);
    try {
      await api("/profile/password", { method: "POST", body: values });
      form.reset();
      notify("Your password has been updated.");
    } catch (err) {
      setPasswordError(err.message);
    } finally {
      setPasswordBusy(false);
    }
  }
  return (
    <div className="settings-layout">
      <section className="panel settings-panel">
        <div className="settings-title">
          <h2>The person behind the pages</h2>
          <span>YOUR PROFILE</span>
        </div>
        <div className="avatar-setting">
          <Avatar user={user} size="profile-avatar" />
          <div>
            <button
              className="btn btn-paper btn-small"
              disabled={avatarBusy}
              onClick={() => avatarInput.current.click()}
            >
              {avatarBusy ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Camera size={16} />
              )}
              Change profile photo
            </button>
            <p>JPG, PNG, or WebP. A little personality welcome.</p>
            <input
              ref={avatarInput}
              className="visually-hidden"
              type="file"
              aria-label="Choose profile picture"
              accept="image/jpeg,image/png,image/webp"
              onChange={avatar}
            />
          </div>
        </div>
        <form onSubmit={profile} className="stack-form">
          <label>
            Your name
            <input
              name="name"
              className="form-control"
              defaultValue={user.name}
              minLength={2}
              maxLength={50}
              required
            />
          </label>
          <label>
            A little about you
            <textarea
              name="bio"
              className="form-control"
              defaultValue={user.bio}
              rows={3}
              maxLength={300}
              placeholder="Your current read, your favorite word, or a little hello…"
            />
            <span className="field-hint">
              Up to 300 characters. Visible on your profile.
            </span>
          </label>
          <label>
            Your usual kind of challenge
            <select
              name="difficulty"
              className="form-control"
              defaultValue={user.difficulty}
            >
              <option value="easy">Easy — a gentle start</option>
              <option value="medium">Medium — a little adventure</option>
              <option value="hard">Hard — go a little deeper</option>
            </select>
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="form-action-row">
            <Link to={`/profile/${user.id}`} className="plain-link">
              View your profile
              <ArrowUpRight size={16} />
            </Link>
            <button className="btn btn-forest" disabled={busy}>
              {busy ? (
                <LoaderCircle className="spin" size={17} />
              ) : (
                <Check size={17} />
              )}
              Save changes
            </button>
          </div>
        </form>
      </section>
      <section className="panel settings-panel">
        <div className="settings-title">
          <h2>Keep your space yours</h2>
          <span>ACCOUNT SECURITY</span>
        </div>
        <div className="account-email">
          <span>Account email</span>
          <strong>{user.email}</strong>
        </div>
        <form className="stack-form" onSubmit={password}>
          <label>
            Current password
            <input
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              className="form-control"
              required
              maxLength={128}
            />
          </label>
          <div className="row">
            <div className="col-sm-6">
              <label>
                New password
                <input
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  className="form-control"
                  required
                  minLength={8}
                  maxLength={128}
                />
              </label>
            </div>
            <div className="col-sm-6">
              <label>
                Confirm new password
                <input
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  className="form-control"
                  required
                  minLength={8}
                  maxLength={128}
                />
              </label>
            </div>
          </div>
          {passwordError && <ErrorNote>{passwordError}</ErrorNote>}
          <div className="form-action-row">
            <span className="field-hint">At least 8 characters.</span>
            <button className="btn btn-paper" disabled={passwordBusy}>
              {passwordBusy ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <LockKeyhole size={16} />
              )}
              Update password
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

const lineColors = [
  "#dce6b8",
  "#f2d8b8",
  "#dfd4ed",
  "#c9e3dd",
  "#f0d0d0",
  "#e4dfac",
  "#cbdde9",
  "#e3d6c0",
  "#d5e1bf",
  "#d4cfe9",
  "#f2dfb6",
  "#d1e4d2",
];
function selectionCells(start, end) {
  if (!start || !end) return [];
  const dr = end[0] - start[0],
    dc = end[1] - start[1];
  if (dr && dc && Math.abs(dr) !== Math.abs(dc)) return [];
  return Array.from(
    { length: Math.max(Math.abs(dr), Math.abs(dc)) + 1 },
    (_, i) => [start[0] + Math.sign(dr) * i, start[1] + Math.sign(dc) * i],
  );
}

function WordGrid({ grid, found, active, submitting, onSelect }) {
  const ref = useRef(null),
    gesture = useRef(null);
  const [anchor, setAnchor] = useState(null),
    [preview, setPreview] = useState(null),
    [focusCell, setFocusCell] = useState([0, 0]);
  const size = grid.length;
  useEffect(() => {
    if (!active) {
      setAnchor(null);
      setPreview(null);
    }
  }, [active]);
  function cellAt(x, y) {
    const el = document.elementFromPoint(x, y)?.closest("[data-cell]");
    return el && ref.current?.contains(el)
      ? el.dataset.cell.split(",").map(Number)
      : null;
  }
  function down(e) {
    if (!active || submitting || (e.pointerType === "mouse" && e.button !== 0))
      return;
    const cell = cellAt(e.clientX, e.clientY);
    if (!cell) return;
    e.preventDefault();
    gesture.current = {
      start: anchor || cell,
      original: cell,
      end: cell,
      moved: false,
      prior: Boolean(anchor),
    };
    setPreview({ start: anchor || cell, end: cell });
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const g = gesture.current;
    if (!g) return;
    const cell = cellAt(e.clientX, e.clientY);
    if (!cell) return;
    if (cell[0] !== g.original[0] || cell[1] !== g.original[1]) g.moved = true;
    g.end = cell;
    setPreview({ start: g.start, end: cell });
  }
  function up(e) {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    if (g.moved || g.prior) {
      onSelect(g.start, cellAt(e.clientX, e.clientY) || g.end);
      setAnchor(null);
      setPreview(null);
    } else {
      setAnchor(g.start);
      setPreview({ start: g.start, end: g.start });
    }
  }
  function keyDown(e, r, c) {
    if (!active || submitting) return;
    const arrows = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    if (arrows[e.key]) {
      e.preventDefault();
      const [dr, dc] = arrows[e.key];
      const next = [(r + dr + size) % size, (c + dc + size) % size];
      setFocusCell(next);
      ref.current.querySelector(`[data-cell="${next.join(",")}"]`).focus();
      if (anchor) setPreview({ start: anchor, end: next });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (anchor) {
        onSelect(anchor, [r, c]);
        setAnchor(null);
        setPreview(null);
      } else {
        setAnchor([r, c]);
        setPreview({ start: [r, c], end: [r, c] });
      }
    } else if (e.key === "Escape") {
      setAnchor(null);
      setPreview(null);
    }
  }
  const previewCells = preview
    ? selectionCells(preview.start, preview.end)
    : [];
  const lines = Object.entries(found || {}).map(([word, cells], i) => ({
    word,
    cells,
    color: lineColors[i % lineColors.length],
  }));
  if (previewCells.length)
    lines.push({ word: "preview", cells: previewCells, color: "#b5c4a2" });
  const highlightedCells = new Set(
    lines.flatMap((line) => line.cells.map((cell) => cell.join(","))),
  );
  return (
    <div
      ref={ref}
      className={`word-grid ${active ? "grid-active" : ""} ${submitting ? "grid-submitting" : ""}`}
      style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        gesture.current = null;
        setPreview(null);
        setAnchor(null);
      }}
      role="group"
      aria-label="Word search grid. Use arrow keys to move, Enter to choose the first and last letter, Escape to cancel."
    >
      <svg
        className="grid-lines"
        viewBox={`0 0 ${size * 100} ${size * 100}`}
        aria-hidden="true"
      >
        {lines.map(({ word, cells, color }) => (
          <line
            key={word}
            x1={cells[0][1] * 100 + 50}
            y1={cells[0][0] * 100 + 50}
            x2={cells.at(-1)[1] * 100 + 50}
            y2={cells.at(-1)[0] * 100 + 50}
            stroke={color}
            strokeWidth={76}
            strokeLinecap="round"
          />
        ))}
      </svg>
      {grid.flatMap((row, r) =>
        row.map((letter, c) => (
          <button
            type="button"
            key={`${r}-${c}`}
            data-cell={`${r},${c}`}
            className={`grid-cell ${highlightedCells.has(`${r},${c}`) ? "highlighted-cell" : ""} ${anchor?.[0] === r && anchor?.[1] === c ? "anchor-cell" : ""}`}
            tabIndex={
              active && focusCell[0] === r && focusCell[1] === c ? 0 : -1
            }
            disabled={!active}
            aria-label={`Row ${r + 1}, column ${c + 1}: ${letter}`}
            onKeyDown={(e) => keyDown(e, r, c)}
          >
            {letter}
          </button>
        )),
      )}
    </div>
  );
}

function WordModal({ word, onClose }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [speaking, setSpeaking] = useState(false),
    [speechError, setSpeechError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api(`/words/${word.toLowerCase()}`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
      window.speechSynthesis?.cancel();
    };
  }, [word]);
  function pronounce() {
    if (!("speechSynthesis" in window))
      return setSpeechError(
        "Your browser doesn’t support spoken pronunciation. The phonetic spelling is shown above.",
      );
    window.speechSynthesis.cancel();
    setSpeechError("");
    const utterance = new SpeechSynthesisUtterance(word.toLowerCase());
    utterance.lang = "en-US";
    utterance.rate = 0.8;
    const voices = window.speechSynthesis.getVoices();
    const voice =
      voices.find((v) => v.lang === "en-US") ||
      voices.find((v) => v.lang.startsWith("en"));
    if (voice) utterance.voice = voice;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      setSpeechError("Pronunciation isn’t available on this device right now.");
    };
    window.speechSynthesis.speak(utterance);
  }
  return (
    <Modal title={`Learn the word ${word.toLowerCase()}`} onClose={onClose}>
      <span className="dialog-emblem">
        <BookOpen size={26} />
      </span>
      <p className="eyebrow">A WORD WORTH KEEPING</p>
      <h2 className="dictionary-word">
        {word.toLowerCase()}
        <span>.</span>
      </h2>
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : !data ? (
        <Loading text="Looking between the lines…" />
      ) : (
        <>
          <div className="pronunciation-row">
            <span>
              {data.partOfSpeech} <i>·</i> {data.pronunciation}
            </span>
            <button
              className={`icon-button pronunciation-button ${speaking ? "speaking" : ""}`}
              onClick={pronounce}
              aria-label={`Pronounce ${word.toLowerCase()}`}
            >
              <Volume2 size={19} />
            </button>
          </div>
          <p className="dictionary-definition">{data.definition}</p>
          <div className="dictionary-example">
            <span>IN A SENTENCE</span>
            <p>“{data.example}”</p>
          </div>
          {speechError && (
            <p className="field-hint" role="status">
              {speechError}
            </p>
          )}
          <p className="dictionary-footer">
            <Leaf size={15} />
            One more word in your world.
          </p>
        </>
      )}
    </Modal>
  );
}

function Leaderboard({ puzzle, refresh }) {
  const [entries, setEntries] = useState(null),
    [error, setError] = useState("");
  const { user } = useApp();
  useEffect(() => {
    setError("");
    api(`/puzzles/${puzzle.id}/leaderboard`)
      .then((d) => setEntries(d.entries))
      .catch((e) => setError(e.message));
  }, [puzzle.id, refresh, puzzle.published]);
  if (!puzzle.published) return null;
  return (
    <section className="panel leaderboard-panel">
      <div className="leaderboard-title">
        <Trophy size={19} />
        <h3>A little friendly curiosity</h3>
      </div>
      <p>Best completion times from fellow readers.</p>
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : !entries ? (
        <Loading text="Finding fellow readers…" />
      ) : !entries.length ? (
        <div className="leaderboard-empty">
          <span>Be the first to leave your mark.</span>
          <small>Complete this puzzle while signed in to join the board.</small>
        </div>
      ) : (
        <ol className="leaderboard-list">
          {entries.map((entry, i) => (
            <li
              key={entry.userId}
              className={entry.userId === user?.id ? "your-entry" : ""}
            >
              <span className={`rank rank-${i}`}>
                {i === 0 ? (
                  <Trophy size={16} />
                ) : (
                  String(i + 1).padStart(2, "0")
                )}
              </span>
              <Link to={`/profile/${entry.userId}`}>
                {entry.name}
                {entry.userId === user?.id && <small>you</small>}
              </Link>
              <strong>{formatTime(entry.time)}</strong>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function PuzzlePage() {
  const { id } = useParams(),
    { user, setAuthMode, notify } = useApp();
  const [puzzle, setPuzzle] = useState(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(null),
    [busy, setBusy] = useState(false),
    [starting, setStarting] = useState(false),
    [word, setWord] = useState(null),
    [elapsed, setElapsed] = useState(0),
    [selectionMessage, setSelectionMessage] = useState(""),
    [leaderRefresh, setLeaderRefresh] = useState(0),
    [publishing, setPublishing] = useState(false);
  const [publishConfirm, setPublishConfirm] = useState(false),
    [saving, setSaving] = useState(false);
  const timeSync = useRef({ elapsed: 0, local: performance.now() });
  useEffect(() => {
    let cancelled = false;
    setPuzzle(null);
    setAttempt(null);
    setError("");
    setElapsed(0);
    setSelectionMessage("");
    api(`/puzzles/${id}`)
      .then((p) => {
        if (!cancelled) setPuzzle(p);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id, user?.id]);
  useEffect(() => {
    if (!attempt || attempt.completedAt) return;
    const tick = () =>
      setElapsed(
        timeSync.current.elapsed + performance.now() - timeSync.current.local,
      );
    const interval = setInterval(tick, 250);
    tick();
    return () => clearInterval(interval);
  }, [attempt]);
  function sync(data) {
    timeSync.current = { elapsed: data.elapsedMs, local: performance.now() };
    setElapsed(data.elapsedMs);
    setAttempt(data);
  }
  async function start() {
    setStarting(true);
    setSelectionMessage("");
    try {
      const data = await api(`/puzzles/${id}/attempts`, { method: "POST" });
      sync(data);
    } catch (e) {
      setSelectionMessage(e.message);
    } finally {
      setStarting(false);
    }
  }
  async function select(start, end) {
    if (busy || !attempt || attempt.completedAt) return;
    if (!selectionCells(start, end).length)
      return setSelectionMessage(
        "Words run in straight lines. Try horizontal, vertical, or diagonal.",
      );
    setBusy(true);
    try {
      const data = await api(`/puzzles/${id}/attempts/${attempt.id}/words`, {
        method: "POST",
        body: { start, end },
      });
      sync(data);
      setSelectionMessage(
        data.alreadyFound
          ? `You’ve already found ${data.word.toLowerCase()}.`
          : `${data.word.toLowerCase()} — a lovely find. Tap it to discover its meaning.`,
      );
      if (data.completedAt) {
        setLeaderRefresh((v) => v + 1);
        notify("Every word found. Another chapter complete!");
      }
    } catch (e) {
      setSelectionMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!user) return setAuthMode("register");
    setSaving(true);
    try {
      const d = await api(`/puzzles/${id}/save`, { method: "POST" });
      setPuzzle((p) => ({ ...p, saved: d.saved }));
      notify(
        d.saved
          ? "Tucked away in your library."
          : "Removed from your saved puzzles.",
      );
    } catch (e) {
      notify(e.message);
    } finally {
      setSaving(false);
    }
  }
  async function publish() {
    setPublishing(true);
    try {
      const d = await api(`/puzzles/${id}`, {
        method: "PATCH",
        body: { published: !puzzle.published },
      });
      setPuzzle((p) => ({ ...p, ...d }));
      setPublishConfirm(false);
      notify(
        d.published
          ? "Your puzzle is now on the community bookshelf."
          : "Your puzzle is private again.",
      );
    } catch (e) {
      notify(e.message);
    } finally {
      setPublishing(false);
    }
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify("Puzzle link copied. Pass a good word on.");
    } catch {
      notify("Copy the page address to share this puzzle.");
    }
  }
  const closeWord = React.useCallback(() => setWord(null), []);
  if (error)
    return (
      <div className="page-wrap inner-page">
        <Link className="back-link" to="/">
          <ChevronLeft size={16} />
          Back to the bookshelf
        </Link>
        <EmptyState
          icon={LockKeyhole}
          title="This chapter isn’t open."
          text={error}
          action={
            <Link className="btn btn-forest" to="/">
              Explore the bookshelf
              <ArrowRight size={16} />
            </Link>
          }
        />
      </div>
    );
  if (!puzzle) return <Loading />;
  const found = attempt?.found || {},
    count = Object.keys(found).length,
    complete = Boolean(attempt?.completedAt);
  return (
    <div className="page-wrap inner-page play-page">
      <Link className="back-link" to="/">
        <ChevronLeft size={16} />
        Back to the bookshelf
      </Link>
      <header className="play-heading">
        <div>
          <div className="play-eyebrow">
            <span className="eyebrow">{puzzle.category}</span>
            <span>·</span>
            <span>{puzzle.wordCount} words to discover</span>
            <span className={`inline-difficulty ${puzzle.difficulty}`}>
              {puzzle.difficulty}
            </span>
          </div>
          <h1>
            {puzzle.title}
            <span className="green-dot">.</span>
          </h1>
          <p>
            <BookOpen size={15} />
            {puzzle.book}
            {puzzle.author && <span>by {puzzle.author}</span>}
          </p>
          {puzzle.sourceLanguage && puzzle.sourceLanguage !== "en" && (
            <div className="translation-label">
              <Languages size={14} />
              <span>
                Translated from {pageLanguages[puzzle.sourceLanguage]} · English
                word search
              </span>
            </div>
          )}
        </div>
        <div className="play-actions">
          <button
            className={`btn btn-paper btn-small ${puzzle.saved ? "saved-action" : ""}`}
            onClick={save}
            disabled={saving}
          >
            <Bookmark size={16} fill={puzzle.saved ? "currentColor" : "none"} />
            {puzzle.saved ? "Saved" : "Save puzzle"}
          </button>
          {puzzle.published && (
            <button
              className="icon-button share-button"
              onClick={share}
              aria-label="Copy puzzle link"
            >
              <ArrowUpRight size={20} />
            </button>
          )}
          {puzzle.owned && (
            <button
              className={`btn ${puzzle.published ? "btn-paper" : "btn-forest"} btn-small`}
              disabled={publishing}
              onClick={() =>
                puzzle.published ? publish() : setPublishConfirm(true)
              }
            >
              {publishing ? (
                <LoaderCircle size={16} className="spin" />
              ) : puzzle.published ? (
                <LockKeyhole size={15} />
              ) : (
                <Globe2 size={15} />
              )}
              {puzzle.published ? "Make private" : "Publish puzzle"}
            </button>
          )}
        </div>
      </header>
      {complete && (
        <div className="completion-banner">
          <span className="completion-icon">
            <Trophy size={31} strokeWidth={1.4} />
          </span>
          <div>
            <span className="eyebrow">ANOTHER CHAPTER COMPLETE</span>
            <h2>Look at all the words you found.</h2>
            <p>
              {puzzle.wordCount} little discoveries in{" "}
              <strong>{formatTime(attempt.elapsedMs)}</strong>.{" "}
              {user
                ? "Your time is saved to your profile."
                : "Your guest time is saved in this browser’s play session."}
            </p>
          </div>
          <button
            className="btn btn-paper"
            onClick={() => {
              setAttempt(null);
              setElapsed(0);
              setSelectionMessage("");
            }}
          >
            <RotateCcw size={16} />
            Play again
          </button>
        </div>
      )}
      <div className="row play-layout">
        <div className="col-md-8">
          <section className="panel board-panel">
            <div className="board-topline">
              <span>
                <span className="live-dot" />
                {complete
                  ? "CHAPTER COMPLETE"
                  : attempt
                    ? "A LITTLE TIME FOR CURIOSITY"
                    : "YOUR NEXT LITTLE ADVENTURE"}
              </span>
              <div className="game-timer">
                <Clock3 size={16} />
                <span aria-label={`Elapsed time ${formatTime(elapsed)}`}>
                  {formatTime(elapsed)}
                </span>
              </div>
            </div>
            <div className="board-wrap">
              <WordGrid
                grid={puzzle.grid}
                found={found}
                active={Boolean(attempt && !complete)}
                submitting={busy}
                onSelect={select}
              />
              {!attempt && (
                <div className="board-start-overlay">
                  <div>
                    <span className="start-emblem">
                      <Search size={28} strokeWidth={1.2} />
                    </span>
                    <h2>A little wonder awaits.</h2>
                    <p>
                      Take a breath. Find the words.
                      <br />
                      See what stays with you.
                    </p>
                    <button
                      className="btn btn-forest"
                      onClick={start}
                      disabled={starting}
                    >
                      {starting ? (
                        <LoaderCircle className="spin" size={18} />
                      ) : (
                        <Search size={17} />
                      )}
                      {starting ? "Opening your chapter…" : "Start exploring"}
                      <ArrowRight size={17} />
                    </button>
                    {!user && (
                      <small>
                        Playing as a guest.{" "}
                        <button onClick={() => setAuthMode("login")}>
                          Sign in first to save your time to your profile.
                        </button>
                      </small>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="board-instructions">
              <MoveUpRight size={17} />
              <span>
                Drag through a word, or tap its first and last letter.
                <br />
                <small>
                  {puzzle.difficulty === "easy"
                    ? "Look right, down, and diagonally down to the right."
                    : "Words can hide in all eight directions, even backwards."}
                </small>
              </span>
            </div>
          </section>
          <div className="selection-status" role="status" aria-live="polite">
            {busy ? (
              <>
                <LoaderCircle size={15} className="spin" />
                Keeping your discovery…
              </>
            ) : (
              selectionMessage || (
                <>
                  <Leaf size={15} />A little patience. A little curiosity.
                  You’ve got this.
                </>
              )
            )}
          </div>
          <Leaderboard puzzle={puzzle} refresh={leaderRefresh} />
        </div>
        <aside className="col-md-4">
          <section className="panel words-panel">
            <div className="word-list-heading">
              <div>
                <span className="eyebrow">HIDING BETWEEN THE LINES</span>
                <h2>Words to discover</h2>
              </div>
              <span className="found-counter">
                {count}
                <small>/{puzzle.wordCount}</small>
              </span>
            </div>
            <div
              className="word-progress"
              role="progressbar"
              aria-label="Words found"
              aria-valuemin={0}
              aria-valuemax={puzzle.wordCount}
              aria-valuenow={count}
            >
              <span style={{ width: `${(count / puzzle.wordCount) * 100}%` }} />
            </div>
            <div className="word-list">
              {puzzle.words.map((w) => {
                const index = Object.keys(found).indexOf(w);
                return (
                  <button
                    key={w}
                    className={`word-list-item ${found[w] ? "word-is-found" : ""}`}
                    onClick={() => setWord(w)}
                    disabled={!found[w]}
                    aria-label={
                      found[w]
                        ? `Learn the meaning of ${w.toLowerCase()}`
                        : `${w.toLowerCase()}, not found yet`
                    }
                  >
                    <span
                      className="word-check"
                      style={
                        found[w]
                          ? {
                              background: lineColors[index % lineColors.length],
                            }
                          : {}
                      }
                    >
                      {found[w] && <Check size={12} />}
                    </span>
                    <span>{w.toLowerCase()}</span>
                    {found[w] && <ArrowUpRight size={15} />}
                  </button>
                );
              })}
            </div>
            <div className="word-learning-tip">
              <Sparkles size={17} />
              <p>
                A word is just the beginning.
                <br />
                <span>
                  Tap a found word for its meaning, a sentence, and
                  pronunciation.
                </span>
              </p>
            </div>
          </section>
          <div className="play-book-note">
            <BookOpen size={22} strokeWidth={1.2} />
            <p>{puzzle.description}</p>
            <span>
              Shared by{" "}
              <Link
                to={
                  puzzle.creator.id === "library"
                    ? "/"
                    : `/profile/${puzzle.creator.id}`
                }
              >
                {puzzle.creator.name}
              </Link>
            </span>
          </div>
          {!puzzle.published && (
            <div className="private-note">
              <LockKeyhole size={15} />
              <span>
                Your own little discovery.
                <br />
                <small>This puzzle is private until you publish it.</small>
              </span>
            </div>
          )}
        </aside>
      </div>
      {word && <WordModal word={word} onClose={closeWord} />}
      {publishConfirm && (
        <Modal
          title="Publish your puzzle"
          onClose={() => {
            if (!publishing) setPublishConfirm(false);
          }}
        >
          <span className="dialog-emblem">
            <Globe2 size={28} />
          </span>
          <p className="eyebrow">PASS A GOOD WORD ON</p>
          <h2>A discovery worth sharing.</h2>
          <p className="muted">
            “{puzzle.title}” will appear on the community bookshelf. Everyone
            can play it and see signed-in readers’ best times.
          </p>
          <div className="info-note">
            <BookOpen size={19} />
            <p>
              Your puzzle words and profile are shared. Your uploaded photo and
              the full book page stay off the bookshelf.
            </p>
          </div>
          <button
            className="btn btn-forest full-width"
            disabled={publishing}
            onClick={publish}
          >
            {publishing ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Globe2 size={17} />
            )}
            Publish to the bookshelf
            <ArrowUpRight size={17} />
          </button>
        </Modal>
      )}
    </div>
  );
}

class ErrorBoundary extends React.Component {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(error) {
    console.error(error);
  }
  render() {
    return this.state.error ? (
      <div className="app-error">
        <BookOpen size={40} />
        <h1>Let’s turn a fresh page.</h1>
        <p>
          Something interrupted this chapter. Reload to find your place again.
        </p>
        <button
          className="btn btn-forest"
          onClick={() => window.location.reload()}
        >
          Reload Seekquel
          <RotateCcw size={17} />
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppProvider>
          <Layout />
        </AppProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
