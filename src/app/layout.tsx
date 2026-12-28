import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "NEXO — Video Publishing", description: "Manage and publish video content across Facebook Pages." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
