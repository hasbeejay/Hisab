import App from "../../components/app";
export default async function Page({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  const path = (await params).path ?? [];
  const demo = path[0] === "demo";
  const [page, id] = demo ? path.slice(1) : path;
  return <App key={path.join("/")} demo={demo} page={page ?? (demo ? "overview" : "")} id={id} />;
}
