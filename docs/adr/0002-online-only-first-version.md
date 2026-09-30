# Online-only in the first version, no offline study

KhuenJai is a mobile-friendly website that needs an internet connection to study, even though Anki's offline review is one of its most-loved features. Offline study needs two-way sync and rules for edits made on two devices at once, which would roughly double the work before the app has users. We may add offline study later (for example as an installable PWA). Until then, all data lives on the server, and the browser holds no copy of its own that would have to be kept in sync.

## Considered Options

- **Offline-capable PWA with sync**: matches Anki, but conflict resolution is the hardest part of the product.
- **Native mobile app**: a second codebase and app store releases, too much for a first version.
