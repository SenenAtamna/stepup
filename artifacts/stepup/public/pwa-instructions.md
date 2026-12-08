# StepUp PWA icons

The icon set is maintained from the canonical `favicon.png` artwork.

- `favicon.png`: primary 512×512 brand asset used by application components.
- `favicon-192.png` and `favicon-512.png`: regular PWA icons with transparent rounded corners.
- `favicon-maskable-192.png` and `favicon-maskable-512.png`: opaque maskable icons with a centered safe zone.
- `apple-touch-icon.png`: opaque 180×180 iOS home-screen icon.

`manifest.json` and `index.html` reference the active assets. When replacing the artwork, regenerate this complete set and update the favicon query version and service-worker cache name.
