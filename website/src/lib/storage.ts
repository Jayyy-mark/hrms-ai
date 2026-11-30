// MinIO / S3 private object storage helper with magic-byte verification.
// Replaces local disk public/uploads so files work across multi-replica Docker Swarm
// and private HR documents are never exposed without authentication.
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from "@aws-sdk/client-s3";

const g = globalThis as unknown as {
  __hrmsS3?: S3Client | null;
  __hrmsS3BucketReady?: boolean;
};

export function getStorageConfig() {
  const endpoint = process.env.MINIO_ENDPOINT?.trim() || "";
  const accessKeyId = process.env.MINIO_ACCESS_KEY?.trim() || "";
  const secretAccessKey = process.env.MINIO_SECRET_KEY?.trim() || "";
  const bucket = process.env.MINIO_BUCKET?.trim() || "hrms-files";
  const region = process.env.MINIO_REGION?.trim() || "us-east-1";
  const configured = Boolean(endpoint && accessKeyId && secretAccessKey);
  return { endpoint, accessKeyId, secretAccessKey, bucket, region, configured };
}

export function getS3Client(): S3Client | null {
  if (g.__hrmsS3 !== undefined) return g.__hrmsS3;
  const cfg = getStorageConfig();
  if (!cfg.configured) {
    g.__hrmsS3 = null;
    return null;
  }
  g.__hrmsS3 = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: true, // required for MinIO
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  return g.__hrmsS3;
}

export async function ensureBucket(): Promise<boolean> {
  const client = getS3Client();
  const { bucket } = getStorageConfig();
  if (!client) return false;
  if (g.__hrmsS3BucketReady) return true;
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    g.__hrmsS3BucketReady = true;
    return true;
  } catch {
    try {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
      g.__hrmsS3BucketReady = true;
      return true;
    } catch (err) {
      console.error("[storage] failed to ensure MinIO bucket:", err);
      return false;
    }
  }
}

export async function pingStorage(): Promise<{ ok: boolean; configured: boolean; error?: string }> {
  const client = getS3Client();
  const { bucket, configured } = getStorageConfig();
  if (!client || !configured) return { ok: false, configured: false, error: "MINIO_ENDPOINT not configured" };
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return { ok: true, configured: true };
  } catch (err) {
    return { ok: false, configured: true, error: err instanceof Error ? err.message : "MinIO check failed" };
  }
}

export async function uploadObject(params: {
  key: string;
  body: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
}): Promise<void> {
  const client = getS3Client();
  const { bucket } = getStorageConfig();
  if (!client) throw new Error("Object storage (MinIO) is not configured.");
  await ensureBucket();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
      Metadata: params.metadata,
    })
  );
}

export async function getObjectStream(key: string): Promise<{
  body: ReadableStream<Uint8Array> | null;
  contentType: string;
  contentLength?: number;
}> {
  const client = getS3Client();
  const { bucket } = getStorageConfig();
  if (!client) throw new Error("Object storage (MinIO) is not configured.");
  const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const stream = res.Body?.transformToWebStream() as ReadableStream<Uint8Array> | undefined;
  return {
    body: stream ?? null,
    contentType: res.ContentType || "application/octet-stream",
    contentLength: res.ContentLength,
  };
}

export async function deleteObject(key: string): Promise<void> {
  const client = getS3Client();
  const { bucket } = getStorageConfig();
  if (!client) return;
  try {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (err) {
    console.warn("[storage] deleteObject failed:", err);
  }
}

/**
 * Validate binary magic bytes so spoofed MIME types or disguised scripts (e.g. SVG/HTML) are rejected.
 */
export function detectSafeFileSignature(
  buffer: Buffer,
  claimedExt: string
): { valid: boolean; detectedMime?: string } {
  if (buffer.length < 4) {
    // Allow small plain-text/CSV files if they contain no HTML/script tags
    if (claimedExt === "txt" || claimedExt === "csv") {
      const text = buffer.toString("utf8");
      if (/<script|<svg|<html/i.test(text)) return { valid: false };
      return { valid: true, detectedMime: claimedExt === "csv" ? "text/csv" : "text/plain" };
    }
    return { valid: false };
  }

  const b0 = buffer[0];
  const b1 = buffer[1];
  const b2 = buffer[2];
  const b3 = buffer[3];

  // PNG: 89 50 4E 47
  if (b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47) {
    return { valid: true, detectedMime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (b0 === 0xff && b1 === 0xd8 && b2 === 0xff) {
    return { valid: true, detectedMime: "image/jpeg" };
  }
  // GIF: 47 49 46 38
  if (b0 === 0x47 && b1 === 0x49 && b2 === 0x46 && b3 === 0x38) {
    return { valid: true, detectedMime: "image/gif" };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { valid: true, detectedMime: "image/webp" };
  }
  // ICO: 00 00 01 00
  if (b0 === 0x00 && b1 === 0x00 && b2 === 0x01 && b3 === 0x00) {
    return { valid: true, detectedMime: "image/x-icon" };
  }
  // PDF: %PDF
  if (buffer.subarray(0, 4).toString("ascii") === "%PDF") {
    return { valid: true, detectedMime: "application/pdf" };
  }
  // OOXML (DOCX / XLSX): PK\x03\x04
  if (b0 === 0x50 && b1 === 0x4b && b2 === 0x03 && b3 === 0x04) {
    if (claimedExt === "docx") {
      return { valid: true, detectedMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    }
    if (claimedExt === "xlsx") {
      return { valid: true, detectedMime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
    }
  }
  // Legacy MS Office (DOC / XLS): D0 CF 11 E0
  if (b0 === 0xd0 && b1 === 0xcf && b2 === 0x11 && b3 === 0xe0) {
    if (claimedExt === "doc") return { valid: true, detectedMime: "application/msword" };
    if (claimedExt === "xls") return { valid: true, detectedMime: "application/vnd.ms-excel" };
  }
  // Plain text / CSV (reject active HTML/SVG/JS content)
  if (claimedExt === "txt" || claimedExt === "csv") {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096)).toString("utf8");
    if (/<script|<svg|<iframe|<!doctype\s+html|<html/i.test(sample)) {
      return { valid: false };
    }
    return { valid: true, detectedMime: claimedExt === "csv" ? "text/csv" : "text/plain" };
  }

  return { valid: false };
}
