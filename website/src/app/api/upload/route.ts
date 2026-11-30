// Secure file upload endpoint:
// - Blocks SVG/HTML/active scripts (prevents Stored XSS)
// - Validates real binary magic bytes (not just client MIME/extension)
// - Stores files in private MinIO bucket (with local .storage fallback in dev)
// - Returns authenticated /api/files/<key> URLs (never unauthenticated public/uploads)
import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { getAccessContext } from "@/lib/guard";
import {
  detectSafeFileSignature,
  getStorageConfig,
  uploadObject,
} from "@/lib/storage";

// SVG intentionally excluded to prevent Stored XSS
const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

const DOC_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv",
]);

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "ico"]);
const DOC_EXTS = new Set(["pdf", "doc", "docx", "xls", "xlsx", "txt", "csv"]);

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_DOC_SIZE = 25 * 1024 * 1024; // 25MB

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/plain": "txt",
  "text/csv": "csv",
};

function getExtension(file: File): string {
  const fromType = EXT_BY_TYPE[file.type.toLowerCase()];
  if (fromType) return fromType;

  const originalName = file.name || "";
  const dotIndex = originalName.lastIndexOf(".");
  if (dotIndex !== -1) {
    const rawExt = originalName.slice(dotIndex + 1).toLowerCase().trim();
    if (/^[a-z0-9]{1,8}$/.test(rawExt)) {
      return rawExt;
    }
  }
  return "bin";
}

export async function POST(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const requestedScope = String(formData.get("scope") ?? "private").toLowerCase();
    const rawCategory = String(formData.get("category") ?? "general")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "");
    const category = rawCategory || "general";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }

    const ext = getExtension(file);
    const mime = file.type.toLowerCase();

    if (ext === "svg" || mime.includes("svg") || ext === "html" || ext === "htm" || ext === "js") {
      return NextResponse.json(
        { error: "SVG, HTML, and script uploads are disabled for security reasons." },
        { status: 400 }
      );
    }

    const isImage = IMAGE_TYPES.has(mime) || IMAGE_EXTS.has(ext);
    const isDoc = DOC_TYPES.has(mime) || DOC_EXTS.has(ext);

    if (!isImage && !isDoc) {
      return NextResponse.json(
        {
          error: `Unsupported file type (${file.type || ext}). Allowed: PNG, JPG, WebP, GIF, ICO, PDF, DOC, DOCX, XLS, XLSX, CSV, TXT.`,
        },
        { status: 400 }
      );
    }

    if (isImage && file.size > MAX_IMAGE_SIZE) {
      return NextResponse.json({ error: "Image must be smaller than 10MB." }, { status: 400 });
    }
    if (isDoc && file.size > MAX_DOC_SIZE) {
      return NextResponse.json({ error: "Document must be smaller than 25MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const sig = detectSafeFileSignature(buffer, ext);
    if (!sig.valid) {
      return NextResponse.json(
        { error: "File content does not match an allowed safe format." },
        { status: 400 }
      );
    }

    // Only SUPER_ADMIN or ADMIN may upload public branding assets (logos/favicons/backgrounds)
    const isPublicBranding =
      requestedScope === "public" && isImage && (ctx.isSuperAdmin || ctx.role === "ADMIN");
    const companySegment = isPublicBranding
      ? "public"
      : ctx.companyId
        ? ctx.companyId.replace(/[^a-zA-Z0-9_-]/g, "")
        : "global";

    const filename = `${randomUUID()}.${ext}`;
    const storageKey = `${companySegment}/${category}/${filename}`;
    const safeMime = sig.detectedMime ?? (isImage ? `image/${ext}` : "application/octet-stream");

    const storageCfg = getStorageConfig();
    if (storageCfg.configured) {
      await uploadObject({
        key: storageKey,
        body: buffer,
        contentType: safeMime,
        metadata: {
          uploadedby: ctx.session.userId,
          companyid: ctx.companyId ?? "global",
        },
      });
    } else {
      // Dev fallback: store outside public/ so files are still gated through /api/files/[...key]
      const localDir = path.join(process.cwd(), ".storage", companySegment, category);
      await mkdir(localDir, { recursive: true });
      await writeFile(path.join(localDir, filename), buffer);
    }

    return NextResponse.json({
      url: `/api/files/${storageKey}`,
      storageKey,
      size: file.size,
      type: safeMime,
      name: file.name,
    });
  } catch (err) {
    console.error("upload error", err);
    return NextResponse.json({ error: "Upload failed." }, { status: 500 });
  }
}
