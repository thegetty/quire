# Image Processing Management

The `ImageProcessor` class is a lightweight abstraction for managing image processing used by in the `FigureMedia` class. Its primary interface is `processImages()`, which is bound to the class factory during its initialization and then passed to `FigureMedia` instances.

## Modules

There are three modules activated by the options passed to `processImages()`:

- `Compositor`: combines images into gridded or overlaid composites from sequence or annotation figures for use in static image modes (thumbnails, print, pdf, epub).
- `Tiler`: tiles images to prepare them for being served via the IIIF Images API.
- `Transformer`: resizes images for all image-based figures.
