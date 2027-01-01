import { normalizeDriverId, normalizePrinterId } from "@/lib/foomatic/routes"

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/
const SAFE_ID_RE = /^[A-Za-z0-9._-]+$/
const SAFE_SEGMENT_RE = /^[A-Za-z0-9._+-]+$/
const MAX_DECODE_PASSES = 3

/**
 * Repeatedly percent-decode a value up to a bounded number of passes so
 * single-, double-, and triple-encoded traversal sequences (e.g. `%2e%2e`,
 * `%252e%252e`, `%2f`, `%5c`, `%00`) are caught. Returns `null` if the input
 * is malformed or still changing after `MAX_DECODE_PASSES`.
 */
function decodeFully(value: string): string | null {
  let current = value
  for (let i = 0; i < MAX_DECODE_PASSES; i++) {
    let next: string
    try {
      next = decodeURIComponent(current)
    } catch {
      return null
    }
    if (next === current) return current
    current = next
  }
  return null
}

function isSafePathSegment(segment: string, pattern: RegExp): boolean {
  if (!segment) return false
  if (segment === "." || segment === "..") return false
  if (segment.startsWith(".")) return false
  if (segment.includes("..")) return false
  return pattern.test(segment)
}

function hasUnsafeRawChars(value: string): boolean {
  return (
    !value ||
    CONTROL_CHARS_RE.test(value) ||
    value.includes("\\") ||
    value.includes("?") ||
    value.includes("#") ||
    value.includes(":")
  )
}

/**
 * Validate a Foomatic printer or driver identifier after decoding.
 * Returns the validated identifier, or `null` if invalid or unsafe.
 */
export function sanitizeFoomaticId(value: string | null | undefined): string | null {
  if (!value || CONTROL_CHARS_RE.test(value)) return null
  const decoded = decodeFully(value)
  if (!decoded || hasUnsafeRawChars(decoded)) return null
  if (decoded.includes("/")) return null
  if (!isSafePathSegment(decoded, SAFE_ID_RE)) return null
  return decoded
}

/**
 * Validate a legacy printer identifier (accepting optional `printer:` or
 * `printer/` prefixes) and derive a safe make segment.
 */
export function sanitizeLegacyPrinter(
  recnum: string | null | undefined
): { make: string; id: string } | null {
  if (!recnum || CONTROL_CHARS_RE.test(recnum)) return null
  const decoded = decodeFully(recnum)
  if (!decoded || CONTROL_CHARS_RE.test(decoded)) return null

  const stripped = normalizePrinterId(decoded.replace(/^printer:/, ""))
  const id = sanitizeFoomaticId(stripped)
  if (!id) return null

  const make = sanitizeFoomaticId(id.split("-")[0])
  if (!make) return null

  return { make, id }
}

/**
 * Validate a legacy driver identifier (accepting optional `driver/` prefix).
 */
export function sanitizeLegacyDriver(value: string | null | undefined): string | null {
  if (!value || CONTROL_CHARS_RE.test(value)) return null
  const decoded = decodeFully(value)
  if (!decoded || CONTROL_CHARS_RE.test(decoded)) return null

  return sanitizeFoomaticId(normalizeDriverId(decoded))
}

/**
 * Validate and encode a relative download path under `/download/files/`.
 * Rejects absolute paths, traversal segments (literal or encoded), backslashes,
 * schemes, queries, fragments, and control characters.
 */
export function buildSafeDownloadUrl(
  origin: string,
  rawFilename: string | null | undefined
): string {
  let baseUrl: URL
  try {
    baseUrl = new URL(origin)
  } catch {
    return `${origin}/download/`
  }

  const fallback = new URL("/download/", baseUrl.origin).toString()

  if (!rawFilename || CONTROL_CHARS_RE.test(rawFilename)) return fallback
  const decoded = decodeFully(rawFilename)
  if (!decoded || hasUnsafeRawChars(decoded)) return fallback
  if (decoded.startsWith("/") || decoded.endsWith("/")) return fallback

  const segments = decoded.split("/")
  if (!segments.every((seg) => isSafePathSegment(seg, SAFE_SEGMENT_RE))) {
    return fallback
  }

  const encodedPath = segments.map((seg) => encodeURIComponent(seg)).join("/")
  const basePath = baseUrl.pathname.replace(/\/+$/, "")
  const filesPrefix = `${basePath}/download/files/`

  let target: URL
  try {
    target = new URL(`${filesPrefix}${encodedPath}`, baseUrl.origin)
  } catch {
    return fallback
  }

  if (
    target.origin !== baseUrl.origin ||
    !target.pathname.startsWith(filesPrefix) ||
    target.pathname.includes("..")
  ) {
    return fallback
  }

  return target.toString()
}

/**
 * Validate and safely encode a PPD asset path under `/ppd/` or `/ppds/`.
 * Rejects traversal sequences (literal or encoded), backslashes, query/fragment
 * injection, schemes, and unexpected directories.
 */
export function sanitizePpdPath(rawPath: string | null | undefined): string | null {
  if (!rawPath || CONTROL_CHARS_RE.test(rawPath)) return null
  const decoded = decodeFully(rawPath)
  if (!decoded || hasUnsafeRawChars(decoded)) return null

  const prefix = decoded.startsWith("/ppds/")
    ? "/ppds/"
    : decoded.startsWith("/ppd/")
      ? "/ppd/"
      : null
  if (!prefix) return null

  const relative = decoded.slice(prefix.length)
  if (!relative || relative.endsWith("/")) return null

  const segments = relative.split("/")
  if (!segments.every((seg) => isSafePathSegment(seg, SAFE_SEGMENT_RE))) {
    return null
  }

  const encoded = `${prefix}${segments.map((seg) => encodeURIComponent(seg)).join("/")}`

  let parsed: URL
  try {
    parsed = new URL(encoded, "https://example.invalid")
  } catch {
    return null
  }

  if (
    parsed.origin !== "https://example.invalid" ||
    !parsed.pathname.startsWith(prefix) ||
    parsed.pathname.includes("..")
  ) {
    return null
  }

  return parsed.pathname
}
