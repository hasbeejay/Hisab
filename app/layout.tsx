import { Router } from "../components/router";
import "./global.css";
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#312c51",
};
export const metadata = {
  title: "Splitly • Every rupee accounted for.",
  description: "Personal ledgers and shared expenses",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "Splitly", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Router />
        {children}
      </body>
    </html>
  );
}
