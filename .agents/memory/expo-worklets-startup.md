---
name: Expo Worklets startup
description: Preventing a blank StepUp Mobile startup caused by an uncompiled or cached Worklets bundle.
---

StepUp Mobile uses Reanimated 4 with `react-native-worklets`, so the Worklets Babel plugin must remain enabled. After changing Babel configuration, clear Metro's disposable caches before restarting; a normal restart can continue serving the previously transformed bundle.

**Why:** Without the plugin, Expo web can fail before React mounts with `WorkletsError: Failed to create a worklet`, producing a completely blank preview. Adding the plugin alone did not fix the running preview until the Metro cache was cleared.

**How to apply:** Preserve the Worklets plugin when editing mobile Babel configuration. If the same pre-mount crash remains after a Babel change, clear Metro/haste caches and restart the existing Expo workflow before changing application code.