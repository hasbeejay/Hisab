import { loginIdentifier } from "../lib/identity";
import Link from "./screen-link";
import { Install } from "./install";
import { useState, useSyncExternalStore } from "react";
import { ArrowRight, Eye, EyeOff, Moon, Sun } from "lucide-react";
import { Button } from "./ui/button";
import { db, save } from "../lib/data";

export function Brand() {
  return (
    <div className="brand">
      <i aria-hidden="true" />
      <span>
        Yara<span className="brand-pay">Pay</span>
      </span>
    </div>
  );
}

function subscribeTheme(listener: () => void) {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

function readTheme() {
  try {
    const saved = localStorage.getItem("yarapay-access-theme");
    return saved === "light" || saved === "dark" ? saved : undefined;
  } catch {
    return undefined;
  }
}

export function Auth({ page }: { page: string }) {
  const register = page === "register";
  const [visible, reveal] = useState(false),
    [busy, lock] = useState(false),
    [msg, set] = useState(""),
    [username, edit] = useState("");
  const [selection, choose] = useState<"dark" | "light">();
  const saved = useSyncExternalStore(subscribeTheme, readTheme, () => undefined);
  const theme = selection ?? saved;
  const handle = username.trim().toLowerCase();
  return (
    <main className="auth access" data-theme={theme}>
      <section>
        <header>
          <Link href="/">
            <Brand />
          </Link>
          <button
            type="button"
            aria-label="Toggle color theme"
            onClick={(e) => {
              const dark =
                getComputedStyle(e.currentTarget).colorScheme === "dark" ||
                (!theme && matchMedia("(prefers-color-scheme: dark)").matches);
              const next = dark ? "light" : "dark";
              choose(next);
              try {
                localStorage.setItem("yarapay-access-theme", next);
              } catch {
                /* Session only. */
              }
            }}
          >
            <Sun />
            <Moon />
          </button>
        </header>
        {!page ? (
          <>
            <h1>
              Every rupee
              <br />
              accounted for.
            </h1>
            <p>
              Keep track of loans, split bills with friends and see who owes
              whom.
            </p>
            <Link className="primary" href="/register">
              Create account <ArrowRight />
            </Link>
            <Link className="outline-btn" href="/login">
              Log in
            </Link>
            {db && <Install compact />}
          </>
        ) : (
          <>
            <h1>{register ? "Create an account" : "Welcome back"}</h1>
            <p>
              {register
                ? "Choose your YaraPay ID to start sharing ledgers."
                : "Log in to see your balances and shared bills."}
            </p>
            {!db && (
              <p role="alert">Account access is temporarily unavailable.</p>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy || !db) return;
                lock(true);
                set("");
                try {
                  const form = new FormData(e.currentTarget);
                  const name = String(form.get("name") ?? "").trim();
                  if (register && (!name || name.length > 80))
                    throw Error("Enter your name.");
                  const email = loginIdentifier(username, register),
                    password = String(form.get("password"));
                  if (register) {
                    const result = await db.auth.signUp({
                      email,
                      password,
                      options: { data: { display_name: name } },
                    });
                    if (result.error) throw result.error;
                    if (!result.data.session)
                      throw Error(
                        "Couldn’t start your session. Try logging in.",
                      );
                    try {
                      await save("profiles", "insert", "", {
                        name,
                        currency: "PKR",
                        theme: theme ?? "light",
                      });
                    } catch {
                      location.replace("/onboarding");
                      return;
                    }
                  } else {
                    const { error } = await db.auth.signInWithPassword({
                      email,
                      password,
                    });
                    if (error) throw error;
                  }
                  location.replace("/overview");
                } catch (err) {
                  set((err as Error).message);
                  lock(false);
                }
              }}
            >
              {register && (
                <label>
                  Name
                  <input
                    required
                    maxLength={80}
                    name="name"
                    autoComplete="name"
                    placeholder="Your full name"
                  />
                </label>
              )}
              <label htmlFor="username">Username</label>
              <div className="id-field">
                <input
                  id="username"
                  name="username"
                  value={username}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoCorrect="off"
                  required
                  maxLength={register ? 30 : 254}
                  placeholder={register ? "yourname" : "Username or YaraPay ID"}
                  onChange={(e) =>
                    edit(
                      register
                        ? e.target.value.toLowerCase().replace(/@yarapay$/, "")
                        : e.target.value,
                    )
                  }
                />
                {register && <span>@yarapay</span>}
              </div>
              {register && (
                <small aria-live="polite">
                  {/^[a-z0-9][a-z0-9_]{2,29}$/.test(handle)
                    ? "Your ID is " + handle + "@yarapay"
                    : "Use 3–30 letters, digits or underscores."}
                </small>
              )}
              <div className="login-secret">
                <label htmlFor="login-password">Password</label>
                <div>
                  <input
                    id="login-password"
                    required
                    minLength={register ? 8 : 1}
                    name="password"
                    type={visible ? "text" : "password"}
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    placeholder={
                      register ? "At least 8 characters" : "Enter your password"
                    }
                  />
                  <button
                    type="button"
                    aria-label={visible ? "Hide characters" : "Show characters"}
                    aria-pressed={visible}
                    onClick={() => reveal(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {register && (
                  <small>
                    Save your password securely. YaraPay IDs cannot receive
                    recovery emails.
                  </small>
                )}
              </div>
              {msg && <div role="alert">{msg}</div>}
              <Button disabled={busy || !db}>
                {busy ? "Please wait…" : register ? "Create account" : "Log in"}{" "}
                <ArrowRight size={18} />
              </Button>
            </form>
            <div className="login-links">
              {register ? "Already a member?" : "New to YaraPay?"}
              <Link href={register ? "/login" : "/register"}>
                {register ? "Log in" : "Create account"}
              </Link>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
