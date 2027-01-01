const colors = [
  "var(--apricot)",
  "#ded4fa",
  "var(--coral)",
  "#f9d9bf",
  "#c1b7e0",
  "#f5c8ce",
];

export function Avatar({
  user,
}: {
  user: { name: string; avatar: string | null };
}) {
  return (
    <i
      className="avatar"
      style={{
        backgroundColor:
          colors[
            Array.from(user.name).reduce(
              (index, letter) =>
                (index * 31 + letter.charCodeAt(0)) % colors.length,
              0,
            )
          ],
        backgroundImage: user.avatar
          ? "url(" + JSON.stringify(user.avatar) + ")"
          : undefined,
      }}
    >
      {!user.avatar &&
        user.name
          .split(/\s+/)
          .slice(0, 2)
          .map((x) => x[0])
          .join("")
          .toUpperCase()}
    </i>
  );
}
