import { Launch } from "../components/launch";
import { Router } from "../components/router";
import "./global.css";
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#193b4b",
};
export const metadata = {
  title: "YaraPay • Every rupee accounted for.",
  description: "Split bills, track loans and settle up with friends.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "YaraPay", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Launch />
        <Router />
        {children}
      </body>
    </html>
  );
}
