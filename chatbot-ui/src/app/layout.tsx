import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HRMS AI Assistant",
  description: "Secure MCP, LangGraph & Qdrant RAG AI workspace for HRMS Admins",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
