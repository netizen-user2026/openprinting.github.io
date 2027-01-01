import { siteConfig } from "@/config/site.config"
import {
  buildSafeDownloadUrl,
  sanitizeLegacyDriver,
  sanitizeLegacyPrinter,
} from "@/lib/foomatic/legacy-path"
import { driverHref, printerHref } from "@/lib/foomatic/routes"

export interface LegacyCgiResolution {
  href: string
  external: boolean
}

export function resolveLegacyCgi(
  endpoint: string,
  params: URLSearchParams
): LegacyCgiResolution {
  const internal = (href: string): LegacyCgiResolution => ({ href, external: false })
  const external = (href: string): LegacyCgiResolution => ({ href, external: true })

  switch (endpoint) {
    case "show_driver":
    case "execution": {
      const driver = sanitizeLegacyDriver(params.get("driver"))
      return internal(driver ? driverHref(driver) : "/foomatic/drivers")
    }
    case "show_license": {
      const driver = sanitizeLegacyDriver(params.get("driver"))
      return internal(driver ? `${driverHref(driver)}#license` : "/foomatic/drivers")
    }
    case "show_printer": {
      const printer = sanitizeLegacyPrinter(params.get("recnum"))
      if (!printer) return internal("/foomatic/printers")
      return internal(printerHref(printer.id, printer.make))
    }
    case "wikish_history": {
      const printer = sanitizeLegacyPrinter(params.get("id"))
      if (!printer) return internal("/foomatic/printers")
      return internal(printerHref(printer.id, printer.make))
    }
    case "printer_list": {
      const make = params.get("make")
      return internal(
        make
          ? `/foomatic/printers?manufacturer=${encodeURIComponent(make)}`
          : "/foomatic/printers"
      )
    }
    case "driver_list":
      return internal("/foomatic/drivers")
    case "download": {
      const origin = siteConfig.destinations.legacyPrinters.replace(/\/printers\/?$/, "")
      return external(buildSafeDownloadUrl(origin, params.get("filename")))
    }
    default:
      return internal("/foomatic/printers")
  }
}
