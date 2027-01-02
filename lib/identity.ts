// Supabase Auth uses an email identifier internally. This reserved domain
// cannot receive mail. Account names are case-insensitive.
const suffix = "@accounts.hisab.invalid";
export function loginIdentifier(value: string, register = false) {
  const name = value.trim().toLowerCase().replace(/@yarapay$/, "");
  if (!register && name.includes("@")) return name;
  if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(name))
    throw Error(
      "Use 3–30 letters, digits or underscores. Start with a letter or digit.",
    );
  return name + suffix;
}
export function accountName(email?: string) {
  return email?.endsWith(suffix) ? email.slice(0, -suffix.length) : undefined;
}
