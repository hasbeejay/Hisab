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
        <a href="/">
          <Brand />
        </a>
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
            <a className="primary" href="/register">
              Get started <ArrowRight />
            </a>{" "}
            <a className="outline-btn" href="/login">
              Sign in
            </a>
            <p>
              <a href="/demo">Explore the interactive demo →</a>
            </p>
            <Install compact />
          </>
        ) : (
          <>
            <h1>{title[page]}</h1>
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
                    email = String(f.get("email")),
                    password = String(f.get("password"));
                  if (page !== "reset") z.email().parse(email);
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
                  if (
                    page === "recover" ||
                    (page === "register" &&
                      !(await auth.getSession()).data.session)
                  )
                    set("Check your email for a link to continue.");
                  else location.replace("/overview");
                } catch (err) {
                  set((err as Error).message);
                } finally {
                  lock(false);
                }
              }}
            >
              {page !== "reset" && (
                <label>
                  Email
                  <input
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
              <Button disabled={busy}>
                {page === "login"
                  ? "Sign in"
                  : page === "recover"
                    ? "Send recovery link"
                    : title[page]}
              </Button>
              <div role="status">{msg}</div>
            </form>
            {page === "login" ? (
              <>
                <a href="/recover">Forgot password?</a> ·{" "}
                <a href="/register">Register</a>
              </>
            ) : (
              <a href="/login">Back to sign in</a>
            )}
          </>
        )}
      </section>
    </main>
  );
}
