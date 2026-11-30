// Authenticated file proxy for MinIO (with local .storage dev fallback).
// Public branding keys (public/*) are readable without auth; all company/employee files
// require a valid session and company-subtree authorization.
import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { collectCompanySubtreeIds, getAccessContext } from "@/lib/guard";
import { getObjectStream, getStorageConfig } from "@/lib/storage";

export const dynamic = "force-dynamic";

const INLINE_SAFE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/x-icon",
  "application/pdf",
]);

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  ico: "image/x-icon",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
};

function sanitizeSegments(segments: string[]): string[] | null {
  if (!segments || segments.length === 0 || segments.length > 5) return null;
  for (const seg of segments) {
    if (!seg || seg === "." || seg === ".." || seg.includes("..") || seg.includes("\\") || seg.includes("\0")) {
      return null;
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(seg)) return null;
  }
  return segments;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ key: string[] }> }
) {
  const { key: rawSegments } = await params;
  const segments = sanitizeSegments(rawSegments);
  if (!segments) {
    return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
  }

  const storageKey = segments.join("/");
  const companySegment = segments[0];
  const filename = segments[segments.length - 1];
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const isPublicBranding = companySegment === "public";

  if (!isPublicBranding) {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!ctx.isSuperAdmin && companySegment !== "global") {
      if (!ctx.companyId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const allowedCompanyIds = await collectCompanySubtreeIds(ctx.companyId);
      if (!allowedCompanyIds.includes(companySegment)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
  }

  const downloadParam = req.nextUrl.searchParams.get("download") === "1";

  try {
    const storageCfg = getStorageConfig();
    if (storageCfg.configured) {
      const obj = await getObjectStream(storageKey);
      if (!obj.body) {
        return NextResponse.json({ error: "File not found" }, { status: 404 });
      }
      const contentType = obj.contentType || MIME_BY_EXT[ext] || "application/octet-stream";
      const disposition =
        !downloadParam && INLINE_SAFE_MIME.has(contentType) ? "inline" : `attachment; filename="${filename}"`;

      return new NextResponse(obj.body, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": disposition,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": isPublicBranding ? "public, max-age=86400" : "private, no-store",
          ...(obj.contentLength ? { "Content-Length": String(obj.contentLength) } : {}),
        },
      });
    }

    // Local dev fallback (.storage/)
    const baseDir = path.resolve(process.cwd(), ".storage");
    const targetPath = path.resolve(baseDir, ...segments);
    if (!targetPath.startsWith(baseDir + path.sep)) {
      return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
    }

    const bytes = await readFile(targetPath);
    const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
    const disposition =
      !downloadParam && INLINE_SAFE_MIME.has(contentType) ? "inline" : `attachment; filename="${filename}"`;

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": isPublicBranding ? "public, max-age=86400" : "private, no-store",
        "Content-Length": String(bytes.length),
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
