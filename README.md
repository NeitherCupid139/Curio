# Curio

Curio is a native macOS reference library for visual design work. It combines local asset management, VLM-assisted classification, built-in image tools, cloud backup, and a native 3D model viewer in one desktop app.

## Features

- **Local reference library** — import images, videos, Figma files, and 3D models; browse them in a masonry grid, carousel, or detail stage.
- **AI classification** — configure any OpenAI-compatible VLM provider and auto-classify references with per-provider settings.
- **Built-in image tools** — compress, convert, resize, crop, rotate, and strip EXIF metadata without leaving the app.
- **Design asset support** — Figma thumbnails and oEmbed links, QuickLook/video thumbnails, and a native GPU viewer for GLB/glTF/OBJ/STL.
- **Cloud backup** — incremental snapshots to iCloud Drive, Google Drive, or OneDrive, with cross-device restore.
- **Native experience** — NSGo + TSX, no WebView, menu bar and Dynamic Island panel, multi-theme appearance.

## Tech stack

Go 1.27 · NSGo 0.7.0 · NSGo TSX 0.2.0 · Tailwind-style classes

## Getting started

```bash
go tool nsgo dev
```

Build release artifacts:

```bash
go tool nsgo build -target macos_arm64,windows_x64
```

Run the component gallery:

```bash
./scripts/dev-gallery.sh
```

## Repository layout

- `curio/` — TSX workbench, state store, and UI components.
- `internal/curiocore/` — Go core engine: persistence, VLM client, image tools, backup, and media parsing.
- `components/ui/` — local component library source.
- `bridge/` — Go/TSX bridges and native panel integration.
- `gallery/`, `:gallery/` — component gallery and its standalone dev project.
- `scripts/` — generation scripts, static gates, and dev helpers.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [LICENSES.md](LICENSES.md) for third-party notices.
