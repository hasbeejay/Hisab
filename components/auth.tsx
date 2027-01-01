import { loginIdentifier } from "../lib/identity";
import Link from "next/link";
import { Install } from "./install";
import { useState } from "react";
import { ArrowRight, ChartNoAxesColumn } from "lucide-react";
import { Button } from "./ui/button";
import { db } from "../lib/data";
import { z } from "zod";
export function Brand() {
  return (
    <div className="brand">
      <i>
        <ChartNoAxesColumn size={25} strokeWidth={3} />
      </i>
      Hisab
    </div>
  );
}
export function Auth({ page }: { page: string }) {
  const [msg, set] = useState(""),
    [busy, lock] = useState(false);
  const title: Record<string, string> = {
    login: "Welcome back",
    register: "Create an account",
    recover: "Recover password",
    reset: "Set new password",
  };
  return (
    <main className="auth">
      <section>
        <Link href="/">
          <Brand />
        </Link>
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
            </Link>{" "}
            <Link className="outline-btn" href="/login">
              Log in
            </Link>
            <p>
              <Link href="/demo">Explore the interactive demo →</Link>
            </p>
            {db && <Install compact />}
          </>
        ) : (
          <>
            <h1>{title[page]}</h1>
            {!db && (
              <div className="account-preview">
                <p>
                  Preview only. Account access requires a Supabase connection.
                </p>
                <Link href="/demo">Explore the demo instead →</Link>
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                lock(true);
                set("");
                try {
                  if (!db)
                    throw Error(
                      "Configure Supabase to sign in. You can explore the demo from the home page.",
                    );
                  const f = new FormData(e.currentTarget),
                    email =
                      page === "recover"
                        ? z.email().parse(f.get("email"))
                        : page === "reset"
                          ? ""
                          : loginIdentifier(
                              String(f.get("username")),
                              page === "register",
                            ),
                    password = String(f.get("password"));

                  const auth = db.auth;
                  const result =
                    page === "recover"
                      ? await auth.resetPasswordForEmail(email, {
                          redirectTo: location.origin + "/reset",
                        })
                      : page === "reset"
                        ? await auth.updateUser({ password })
                        : page === "register"
                          ? await auth.signUp({
                              email,
                              password,
                              options: {
                                emailRedirectTo:
                                  location.origin + "/onboarding",
                              },
                            })
                          : await auth.signInWithPassword({ email, password });
                  if (result.error) throw Error(result.error.message);
                  if (page === "recover")
                    set("Check your email for a link to continue.");
                  else if (
                    page === "register" &&
                    !(await auth.getSession()).data.session
                  )
                    set(
                      "Username signup needs email confirmation turned off in Supabase. Contact the app owner.",
                    );
                  else location.replace("/overview");
                } catch (err) {
                  set((err as Error).message);
                } finally {
                  lock(false);
                }
              }}
            >
              {(page === "login" || page === "register") && (
                <label>
                  Username
                  <input
                    required
                    name="username"
                    disabled={!db}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    autoCorrect="off"
                    placeholder={
                      page === "login"
                        ? "Username or existing email"
                        : "Choose your username"
                    }
                  />
                  {page === "register" && (
                    <small>
                      3–30 letters, digits or underscores. Save your password.
                      Username-only accounts cannot reset it by email.
                    </small>
                  )}
                </label>
              )}
              {page === "recover" && (
                <label>
                  Email
                  <input
                    disabled={!db}
                    required
                    name="email"
                    type="email"
                    autoComplete="email"
                  />
                </label>
              )}
              {page !== "recover" && (
                <label>
                  Password
                  <input
                    disabled={!db}
                    required
                    minLength={page === "login" ? 1 : 8}
                    name="password"
                    type="password"
                    autoComplete={
                      page === "login" ? "current-password" : "new-password"
                    }
                  />
                </label>
              )}
              <Button disabled={busy || !db}>
                {page === "login"
                  ? "Log in"
                  : page === "recover"
                    ? "Send recovery link"
                    : title[page]}
              </Button>
              <div role="status">{msg}</div>
            </form>
            {page === "login" ? (
              <>
                <Link href="/recover">Recover an email account</Link> ·{" "}
                <Link href="/register">Create account</Link>
              </>
            ) : (
              <Link href="/login">Back to log in</Link>
            )}
          </>
        )}
      </section>
    </main>
  );
}
