import { describe, expect, it } from "vitest"
import { resolveLegacyCgi } from "../legacy-cgi"
import {
  buildSafeDownloadUrl,
  sanitizeFoomaticId,
  sanitizeLegacyDriver,
  sanitizeLegacyPrinter,
  sanitizePpdPath,
} from "../legacy-path"
import { resolveLegacyPpdMatic } from "../legacy-php"

const TRAVERSAL_VECTORS = [
  "../etc/passwd",
  "../../etc/passwd",
  "..\\etc\\passwd",
  "..\\..\\windows\\system32\\cmd.exe",
  "%2e%2e/etc/passwd",
  "%2e%2e%2fetc%2fpasswd",
  "%2e%2e%5cetc%5cpasswd",
  "%252e%252e%252fetc%252fpasswd",
  "%252e%252e%255cetc%255cpasswd",
  "%25252e%25252e%25252fetc%25252fpasswd",
  "%2525252e%2525252e%2525252fetc",
  "foo/../../bar",
  "foo\\..\\bar",
  "foo%00bar",
  "foo\0bar",
  "foo\r\nbar",
  "/etc/passwd",
  "//evil.example/foo",
  "https://evil.example/foo",
  "foo?bar=1",
  "foo#bar",
  ".",
  "..",
  ".hidden",
  "foo..bar",
  "%E0%A4%A",
]

describe("sanitizeFoomaticId", () => {
  it("accepts legitimate printer and driver IDs", () => {
    expect(sanitizeFoomaticId("HP-LaserJet_4")).toBe("HP-LaserJet_4")
    expect(sanitizeFoomaticId("gutenprint")).toBe("gutenprint")
    expect(sanitizeFoomaticId("hpijs-pcl5e")).toBe("hpijs-pcl5e")
    expect(sanitizeFoomaticId("Brother-HL-2140")).toBe("Brother-HL-2140")
    expect(sanitizeFoomaticId("epson-escpr-1.7.2")).toBe("epson-escpr-1.7.2")
  })

  it("rejects empty values and all traversal/injection vectors", () => {
    expect(sanitizeFoomaticId(null)).toBeNull()
    expect(sanitizeFoomaticId(undefined)).toBeNull()
    expect(sanitizeFoomaticId("")).toBeNull()
    for (const payload of TRAVERSAL_VECTORS) {
      expect(sanitizeFoomaticId(payload), payload).toBeNull()
    }
  })

  it("rejects slashes and backslashes inside IDs", () => {
    expect(sanitizeFoomaticId("a/b")).toBeNull()
    expect(sanitizeFoomaticId("a\\b")).toBeNull()
    expect(sanitizeFoomaticId("a%2fb")).toBeNull()
    expect(sanitizeFoomaticId("a%5cb")).toBeNull()
  })
})

describe("sanitizeLegacyDriver and sanitizeLegacyPrinter", () => {
  it("accepts optional legacy prefixes", () => {
    expect(sanitizeLegacyDriver("driver/gutenprint")).toBe("gutenprint")
    expect(sanitizeLegacyDriver("gutenprint")).toBe("gutenprint")
    expect(sanitizeLegacyPrinter("printer:HP-LaserJet_4")).toEqual({
      make: "HP",
      id: "HP-LaserJet_4",
    })
    expect(sanitizeLegacyPrinter("printer/HP-LaserJet_4")).toEqual({
      make: "HP",
      id: "HP-LaserJet_4",
    })
  })

  it("rejects traversal after prefix stripping", () => {
    expect(sanitizeLegacyDriver("driver/../etc/passwd")).toBeNull()
    expect(sanitizeLegacyDriver("driver/%2e%2e%2fetc")).toBeNull()
    expect(sanitizeLegacyPrinter("printer:../etc/passwd")).toBeNull()
    expect(sanitizeLegacyPrinter("printer:HP-..\\secret")).toBeNull()
    expect(sanitizeLegacyPrinter("printer/%252e%252e%252fsecret")).toBeNull()
  })
})

describe("buildSafeDownloadUrl", () => {
  const origin = "https://openprinting.github.io"

  it("builds safe URLs for legitimate download paths", () => {
    expect(buildSafeDownloadUrl(origin, "foomatic-filters-4.0.17.tar.gz")).toBe(
      "https://openprinting.github.io/download/files/foomatic-filters-4.0.17.tar.gz"
    )
    expect(buildSafeDownloadUrl(origin, "PPD/HP/hp-laserjet.ppd")).toBe(
      "https://openprinting.github.io/download/files/PPD/HP/hp-laserjet.ppd"
    )
    expect(buildSafeDownloadUrl(origin, "driver_2.3+dfsg.deb")).toBe(
      "https://openprinting.github.io/download/files/driver_2.3%2Bdfsg.deb"
    )
  })

  it("falls back to /download/ when filename is missing or empty", () => {
    expect(buildSafeDownloadUrl(origin, null)).toBe("https://openprinting.github.io/download/")
    expect(buildSafeDownloadUrl(origin, "")).toBe("https://openprinting.github.io/download/")
  })

  it("rejects traversal, encoded traversal, backslashes, and external URLs", () => {
    for (const payload of TRAVERSAL_VECTORS) {
      expect(buildSafeDownloadUrl(origin, payload), payload).toBe(
        "https://openprinting.github.io/download/"
      )
    }
    expect(buildSafeDownloadUrl(origin, "PPD//HP/hp.ppd")).toBe(
      "https://openprinting.github.io/download/"
    )
    expect(buildSafeDownloadUrl(origin, "PPD/HP/")).toBe(
      "https://openprinting.github.io/download/"
    )
  })
})

describe("sanitizePpdPath", () => {
  it("accepts legitimate /ppd/ and /ppds/ paths", () => {
    expect(sanitizePpdPath("/ppds/HP-LaserJet_4-gutenprint.ppd")).toBe(
      "/ppds/HP-LaserJet_4-gutenprint.ppd"
    )
    expect(sanitizePpdPath("/ppd/HP/hp-laserjet.ppd")).toBe("/ppd/HP/hp-laserjet.ppd")
  })

  it("rejects paths outside /ppd/ and /ppds/", () => {
    expect(sanitizePpdPath("/etc/passwd")).toBeNull()
    expect(sanitizePpdPath("/ppds-evil/a.ppd")).toBeNull()
    expect(sanitizePpdPath("ppds/a.ppd")).toBeNull()
  })

  it("rejects traversal variants under /ppd/ and /ppds/", () => {
    for (const payload of TRAVERSAL_VECTORS) {
      expect(sanitizePpdPath(`/ppds/${payload}`), payload).toBeNull()
      expect(sanitizePpdPath(`/ppd/${payload}`), payload).toBeNull()
    }
  })

  it("rejects empty, trailing slash, and double slash paths", () => {
    expect(sanitizePpdPath(null)).toBeNull()
    expect(sanitizePpdPath("")).toBeNull()
    expect(sanitizePpdPath("/ppds/")).toBeNull()
    expect(sanitizePpdPath("/ppds/HP/")).toBeNull()
    expect(sanitizePpdPath("/ppds//HP-LaserJet.ppd")).toBeNull()
  })
})

describe("resolveLegacyCgi", () => {
  it("resolves legitimate legacy CGI endpoints", () => {
    expect(
      resolveLegacyCgi("show_driver", new URLSearchParams({ driver: "gutenprint" }))
    ).toEqual({
      href: "/foomatic/driver/gutenprint",
      external: false,
    })
    expect(
      resolveLegacyCgi("show_license", new URLSearchParams({ driver: "gutenprint" }))
    ).toEqual({
      href: "/foomatic/driver/gutenprint#license",
      external: false,
    })
    expect(
      resolveLegacyCgi("show_printer", new URLSearchParams({ recnum: "printer:HP-LaserJet_4" }))
    ).toEqual({
      href: "/foomatic/printer/HP/HP-LaserJet_4",
      external: false,
    })
    expect(
      resolveLegacyCgi("download", new URLSearchParams({ filename: "foomatic-4.0.tar.gz" }))
    ).toEqual({
      href: expect.stringMatching(/\/download\/files\/foomatic-4\.0\.tar\.gz$/),
      external: true,
    })
  })

  it("falls back safely for traversal attempts in download, driver, and printer params", () => {
    for (const payload of TRAVERSAL_VECTORS) {
      const download = resolveLegacyCgi("download", new URLSearchParams({ filename: payload }))
      expect(download.external).toBe(true)
      expect(download.href).toMatch(/\/download\/$/)

      expect(resolveLegacyCgi("show_driver", new URLSearchParams({ driver: payload }))).toEqual({
        href: "/foomatic/drivers",
        external: false,
      })

      expect(resolveLegacyCgi("show_license", new URLSearchParams({ driver: payload }))).toEqual({
        href: "/foomatic/drivers",
        external: false,
      })

      expect(resolveLegacyCgi("show_printer", new URLSearchParams({ recnum: payload }))).toEqual({
        href: "/foomatic/printers",
        external: false,
      })

      expect(resolveLegacyCgi("wikish_history", new URLSearchParams({ id: payload }))).toEqual({
        href: "/foomatic/printers",
        external: false,
      })
    }
  })
})

describe("resolveLegacyPpdMatic", () => {
  it("resolves legitimate PPD asset and preview links", () => {
    expect(
      resolveLegacyPpdMatic(new URLSearchParams({ printer: "HP-LaserJet_4", driver: "gutenprint" }))
    ).toEqual({
      assetPath: "/ppds/HP-LaserJet_4-gutenprint.ppd",
      fallbackHref: "/foomatic/printers",
    })

    expect(
      resolveLegacyPpdMatic({
        printer: "HP-LaserJet_4",
        driver: "gutenprint",
        show: "1",
      })
    ).toEqual({
      internalHref: "/foomatic/ppd-o-matic?driver=gutenprint&printer=HP-LaserJet_4&show=1",
      fallbackHref: "/foomatic/printers",
    })
  })

  it("falls back safely when driver or printer contain traversal sequences", () => {
    for (const payload of TRAVERSAL_VECTORS) {
      expect(
        resolveLegacyPpdMatic({ printer: "HP-LaserJet_4", driver: payload }),
        `driver=${payload}`
      ).toEqual({
        fallbackHref: "/foomatic/printers",
      })

      expect(
        resolveLegacyPpdMatic({ printer: payload, driver: "gutenprint" }),
        `printer=${payload}`
      ).toEqual({
        fallbackHref: "/foomatic/printers",
      })

      expect(
        resolveLegacyPpdMatic(
          new URLSearchParams({ printer: payload, driver: "gutenprint", show: "1" })
        ),
        `URLSearchParams printer=${payload}`
      ).toEqual({
        fallbackHref: "/foomatic/printers",
      })
    }
  })
})
