// Brand fonts are bundled with the app (not loaded from Google), so rendered images can embed them.
// Each is downloaded only when a design uses it.
const LOADERS: Record<string, () => Promise<unknown>> = {
  Inter: () => Promise.all([import('@fontsource/inter/400.css'), import('@fontsource/inter/700.css')]),
  Poppins: () => Promise.all([import('@fontsource/poppins/400.css'), import('@fontsource/poppins/700.css')]),
  Montserrat: () => Promise.all([import('@fontsource/montserrat/400.css'), import('@fontsource/montserrat/700.css')]),
  'Space Grotesk': () => Promise.all([import('@fontsource/space-grotesk/400.css'), import('@fontsource/space-grotesk/700.css')]),
  'DM Sans': () => Promise.all([import('@fontsource/dm-sans/400.css'), import('@fontsource/dm-sans/700.css')]),
  'Playfair Display': () => Promise.all([import('@fontsource/playfair-display/400.css'), import('@fontsource/playfair-display/700.css')]),
  'DM Serif Display': () => import('@fontsource/dm-serif-display/400.css'),
  Lora: () => Promise.all([import('@fontsource/lora/400.css'), import('@fontsource/lora/700.css')]),
  'Bebas Neue': () => import('@fontsource/bebas-neue/400.css'),
}

const loaded = new Map<string, Promise<unknown>>()

/** Loads the given fonts and waits until the browser can draw with them. */
export async function loadFonts(...families: string[]) {
  await Promise.all(
    families.map((family) => {
      if (!loaded.has(family)) {
        // A failed download is forgotten, so the next render tries again
        const loading = (LOADERS[family] ?? LOADERS.Inter)().catch((e) => {
          loaded.delete(family)
          throw e
        })
        loaded.set(family, loading)
      }
      return loaded.get(family)
    }),
  )
  // CSS only declares a font; ask for each weight so it's actually downloaded before rendering
  await Promise.all(
    families.flatMap((family) => [
      document.fonts.load(`400 40px "${family}"`),
      document.fonts.load(`700 40px "${family}"`),
    ]),
  ).catch(() => {})
  await document.fonts.ready
}
