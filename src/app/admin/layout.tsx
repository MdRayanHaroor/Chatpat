import type { Metadata } from "next";
import { UpdateNotice } from "@/components/admin/app-install";

// Only the admin side can be installed. Guests just scan and order.
export const metadata: Metadata = {
  title: "Chatpat",
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "Chatpat", statusBarStyle: "default" },
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<UpdateNotice /></>;
}
