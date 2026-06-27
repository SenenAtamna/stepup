# PWA Icons Setup Instructions

To complete the PWA setup, you need to add the following icon files to the `/public` folder:

## Required Icons:

1. **pwa-192x192.png** - 192x192 pixels PNG icon
2. **pwa-512x512.png** - 512x512 pixels PNG icon
3. **pwa-maskable-192x192.png** - 192x192 pixels maskable PNG icon
4. **pwa-maskable-512x512.png** - 512x512 pixels maskable PNG icon
5. **apple-touch-icon.png** - 180x180 pixels PNG icon for iOS

## How to Create These Icons:

### Option 1: Use an Online Tool
Visit https://www.pwabuilder.com/imageGenerator and upload your logo/icon to generate all required sizes automatically.

### Option 2: Manual Creation
1. Create a square logo/icon (at least 512x512 pixels)
2. Use an image editor to resize to the required dimensions
3. For maskable icons, ensure the important content is in the center "safe zone" (80% of the image)

## Icon Guidelines:

- **Regular icons**: Can use the full canvas
- **Maskable icons**: Keep important content within the center 80% circle
- **Apple touch icon**: Should have rounded corners and no transparency
- Use PNG format for best compatibility
- Ensure high contrast and clarity at small sizes

## Current Status:
The app is currently using SVG favicons as placeholders. Replace them with proper PNG icons for better PWA support across all devices.
