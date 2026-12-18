import { isCanvas, isImageService, isSequence } from '../helpers/index.js'
import Annotation from '../annotation/index.js'
import AnnotationFactory from '../annotation/factory.js'
import Fetch from '@11ty/eleventy-fetch'
import Manifest from '../iiif/manifest/index.js'
import SequenceFactory from '../sequence/factory.js'
import chalkFactory from '#lib/chalk/index.js'
import snakeToCamelCase from '#lib/snakeToCamelCase/index.js'
import path from 'node:path'
import sharp from 'sharp'
import slugify from '@sindresorhus/slugify'
import urlPathJoin from '#lib/urlPathJoin/index.js'
import formatEmbedURLs from '../helpers/format-embed-urls.js'

const logger = chalkFactory('Figures:FigureMedia', 'DEBUG')

/**
 * @param {Object} iiifConfig
 * @param {Function} processImages  Function to generate IIIF assets
 * @param {Object} data  Figure data from and entry in `figures.yaml`
 *
 * @typedef {Object} FigureMedia
 * @property {Array<AnnotationSet>} annotations
 * @property {String} canvasId ID of IIIF canvas
 * @property {Boolean} isCanvas True if figure contains a canvas resource
 * @property {Boolean} isExternalResource True if figure references an externally hosted resource
 * @property {Boolean} isImageService True if figure contains an image service resource
 * @property {String} manifestId ID of IIIF manifest
 * @property {String} printImage Optional path to an alternate image to use in print
 */
export default class FigureMedia {
  /**
   * @private
   * @property #annotations
   * @property #sequences
   *
   * Storage for this figure's annotation and sequence asset data
   *
   */
  #annotations
  #sequences

  constructor (iiifConfig, imageProcessor, data) {
    const { baseURI, debugLog, dirs, manifestFileName } = iiifConfig
    const outputDir = path.join(dirs.outputPath, data.id)
    const outputPathname = path.posix.join(dirs.outputPath, data.id)

    /**
     * URI of the IIIF CanvasPanel element; a fully qualified URL.
     * @type  {URL|null}
     */
    const canvasId = () => {
      switch (true) {
        case !isCanvas(data):
          return

        case !!data.canvasId:
          return data.canvasId

        case data.iiif_image && iiifConfig.hostExternal:
          try {
            const terminated = data.iiif_image.endsWith('/') ? data.iiif_image : data.iiif_image + '/'
            const full = 'full/full/0/default.jpg'

            const fullUrl = new URL(full, terminated)
            return fullUrl.href
          } catch (error) {
            logger.error(`Erorr creating canvas id. The IIIF Image API URL ${data.iiif_image} did not create a fully qualified URL`)
            return
          }
        case data.iiif_image && !iiifConfig.hostExternal:
          try {
            return urlPathJoin(baseURI, slugify(data.iiif_image), 'canvas')
          } catch (error) {
            logger.error(`Error creating canvas id. The baseURI (${baseURI}) and the slugged IIIF Image URL (${slugify(data.iiif_image)}) are invalid to form a fully qualified URI.`)
            return
          }

        default:
          try {
            return urlPathJoin(baseURI, outputPathname, 'canvas')
          } catch (error) {
            logger.error(`Error creating canvas id. Either the output directory (${outputPathname}) or base URI (${baseURI}) are invalid to form a fully qualified URI.`)
          }
      }
    }

    /**
     * URI of the IIIF manifest file; a fully qualified URL.
     * @type  {URL|null}
     */
    const manifestId = () => {
      switch (true) {
        case !isCanvas(data):
          return

        case !!data.manifestId:
          return data.manifestId

        default:
          try {
            return urlPathJoin(baseURI, outputPathname, manifestFileName)
          } catch (error) {
            logger.error(`Error creating manifest id. Either the output directory (${outputPathname}), filename (${manifestFileName}), or base URI (${baseURI}) are invalid to form a fully qualified URI.`)
          }
      }
    }

    const {
      id,
      iiif_image: iiifImage,
      label,
      media_id: mediaId,
      media_type: mediaType,
      poster,
      src,
      zoom
    } = data

    let ext
    switch (true) {
      case (!!iiifImage):
        ext = '.jpg'
        break
      case (!!src):
        ext = path.parse(src).ext
        break
      default:
        ext = null
    }

    const format = iiifConfig.formats.find(({ input }) => input.includes(ext))

    this.annotationCount = data.annotations ? data.annotations.length : 0
    this.canvasId = canvasId()
    this.data = data
    this.debugLog = debugLog
    this.derivatives = {}
    this.id = id
    this.iiifConfig = iiifConfig
    this.iiifImage = iiifImage
    this.isCanvas = isCanvas(data)
    this.isImageService = isImageService(data)
    this.isSequence = isSequence(data)
    this.label = label
    this.manifestId = manifestId()
    this.mediaType = mediaType || 'image'
    this.mediaId = mediaId
    this.outputDir = outputDir
    this.outputPathname = outputPathname
    this.outputFormat = format && format.output
    this.poster = poster
    this.processImages = imageProcessor
    this.src = src

    /**
     * We are disabling zoom for all sequence figures
     * our custom image-sequence component currently only supports static images
     */
    this.zoom = isSequence(data) ? false : zoom

    // NB: *Factory depend on props of `this` so Object.assign() breaks circularity
    this.annotationFactory = new AnnotationFactory(Object.assign({}, this))
    this.sequenceFactory = new SequenceFactory(Object.assign({}, this))
  }

  /**
   * FigureMedia image annotations
   * @type  {Array<Annotations>}
   */
  get annotations () {
    if (this.#annotations === undefined) {
      this.#annotations = this.annotationFactory.create()
    }
    return this.#annotations
  }

  /**
   * FigureMedia image sequence
   * @type  {Array<Sequence>}
   */
  get sequences () {
    if (this.#sequences === undefined) {
      this.#sequences = this.sequenceFactory.create()
    }
    return this.#sequences
  }

  /**
   * When the figure is a canvas, create an annotation for this
   * `src` or `iiif_image` as an annotation for use in IIIF manifests.
   *
   * @return {Annotation|null}
   */
  get baseImageAnnotation () {
    const { label, src } = this.data

    switch (true) {
      case (src && this.isCanvas):
      case (this.iiifImage && this.isCanvas):
        return new Annotation(this, { label, src })
      default:
        return null
    }
  }

  /**
   * Path to the image file on disk, or the image of the first choice or sequence image.
   */
  get imageFilePath () {
    if (this.iiifImage) return this.iiifImage

    const firstChoiceSrc = () => {
      if (!this.annotations) return
      const firstChoice = this.annotations
        .flatMap(({ items }) => items)
        .find(({ region }) => !region)
      if (!firstChoice) return
      return firstChoice.src
    }

    const firstSequenceItemSrc = () => {
      if (!this.sequences) return
      const firstSequenceItemDirname = this.sequences[0].dir
      const firstSequenceItemFilename = this.sequences[0].files[0]
      return path.join(firstSequenceItemDirname, firstSequenceItemFilename)
    }

    const imagePath = this.src || this.poster || firstChoiceSrc() || firstSequenceItemSrc()
    if (!imagePath) {
      this.errors.push(`Invalid figure ID "${this.id}". Figures with annotations must have "choice" annotations or a "src" property.`)
      return
    }

    const { imagesDir, inputRoot } = this.iiifConfig.dirs

    return path.join(inputRoot, imagesDir, imagePath)
  }

  /**
   * Returns true if `src` is a URL resource and should be served that way
   *
   * @return {Boolean}
   */
  get isExternalResource () {
    const url = /^https?:\/\//
    return (this.src && url.test(this.src)) ||
            this.data.manifestId ||
            (this.iiifImage && !this.iiifConfig.hostExternal)
  }

  /**
   * Path to a print representation of the figure for EPUB & PDF outputs
   * @type {String}
   */
  get printImage () {
    if (this.data.printImage) return this.data.printImage

    let name
    switch (true) {
      // IIIF Images that are external return a print-width'd resource
      case (this.iiifImage && this.isExternalResource):{
        const terminated = this.iiifImage.endsWith('/') ? this.iiifImage : this.iiifImage + '/'
        const printSized = 'full/2025,/0/default.jpg'

        const url = new URL(printSized, terminated)
        return url.href
      }
      // CDN / external images are passed as-is
      case (this.src && this.isExternalResource):
        return this.src

      // Image files and hosted ext. IIIF images serve a transform-created image
      case (this.iiifImage && !this.isExternalResource):
      case (this.src && !this.isExternalResource):
        if (this.iiifImage) {
          name = slugify(this.iiifImage)
        } else {
          ({ name } = path.parse(this.src))
        }
        return path.posix.join('/', this.outputPathname, name, `print-image${this.outputFormat}`)

      default:
        return undefined
    }
  }

  /**
   * The figure region to display on load
   * @return {String} format "x,y,width,height" Defaults to full dimensions
   */
  get region () {
    if (this.isExternal || this.mediaType !== 'image') return
    return this.data.region || `0,0,${this.width},${this.height}`
  }

  /**
   * Path to a static representation of the figure for inline display
   * @type {String}
   */
  get staticInlineFigureImage () {
    switch (true) {
      case (this.iiifImage && !this.isExternalResource):
        return path.posix.join('/', this.outputPathname, slugify(this.iiifImage), 'static-inline-figure-image.jpg')

      case (this.src && this.isExternalResource):
        return this.src

      case (this.iiifImage && this.isExternalResource): {
        const terminated = this.iiifImage.endsWith('/') ? this.iiifImage : this.iiifImage + '/'
        const inlineSize = 'full/600,/0/default.jpg'

        const url = new URL(inlineSize, terminated)
        return url.href
      }

      case (this.src && this.mediaType !== 'table'):
      case (this.sequences && this.mediaType !== 'table'): {
        let filename
        if (this.src) {
          filename = this.src
        } else {
          const sequenceStart = this.sequences[0].start
          filename = sequenceStart || this.sequences[0].files[0]
        }

        const { ext, name } = path.parse(filename)
        const format = this.iiifConfig.formats.find(({ input }) => input.includes(ext))

        return path.posix.join('/', this.outputPathname, name, `static-inline-figure-image${format.output}`)
      }

      default:
        return this.data.staticInlineFigure
    }
  }

  /**
   * Return media data for this figure for use by quire shortcodes
   *
   * @return {Object} figure
   */
  media () {
    /**
     * Set canvas index to the first canvas of the first sequence
     */
    const startCanvasIndex = this.isSequence ? this.sequences[0].startCanvasIndex : null

    return {
      ...this.data,
      annotations: this.annotations,
      canvasId: this.canvasId,
      dimensions: this.dimensions,
      id: this.id,
      iiifImage: this.iiifImage,
      isCanvas: this.isCanvas,
      isExternalResource: this.isExternalResource,
      isImageService: this.isImageService,
      isSequence: this.isSequence,
      label: this.label,
      manifestId: this.manifestId,
      mediaId: this.mediaId,
      mediaType: this.mediaType,
      printImage: this.printImage,
      region: this.region,
      sequences: this.sequences,
      startCanvasIndex,
      src: this.src,
      staticInlineFigureImage: this.staticInlineFigureImage,
      thumbnail: this.staticInlineFigureImage,

      // NB: sequence and annotation figures do not get processed
      derivatives: this.derivatives
    }
  }

  /**
   * @function calculateDimensions
   *
   * Reads and stores this figure's height and width
   *
   **/
  async calculateDimensions () {
    let height, width

    // Fetch dimensions depending on the figure's details
    switch (true) {
      // Get metadata details directly from IIIF via `Fetch`
      case (this.iiifImage): {
        try {
          const terminatedUrl = this.iiifImage.endsWith('/') ? this.iiifImage : this.iiifImage + '/'

          const infoUrl = new URL('info.json', terminatedUrl)
          const info = await Fetch(infoUrl.href, { type: 'json' })

          height = info.height
          width = info.width
        } catch (error) {
          logger.error(`Could not fetch metadata for figure ${this.id} with error ${error}!`)
          return
        }
        break
      }

      // Only handle image dimensions from media embeds with posters
      case (this.mediaType === 'video'):
      case (this.mediaType === 'soundcloud'):
      case (this.mediaType === 'youtube'):
      case (this.mediaType === 'vimeo'): {
        if (!this.poster) return

        // Pass the image filepath or a byte array if an URL
        const { imagesDir, inputRoot } = this.iiifConfig.dirs
        let posterImage = path.join(inputRoot, imagesDir, this.poster)

        if (/^https?:\/\//.test(this.poster)) {
          posterImage = await Fetch(this.poster, { type: 'buffer' })
        }

        try {
          ({ height, width } = await sharp(posterImage).metadata())
        } catch (error) {
          logger.error(`Could not read metadata for poster ${this.id}: ${error}!`)
          return
        }
        break
      }

      // Image URLs get downloaded and dimensions calculcated on the buffer
      case (this.isExternalResource && this.mediaType === 'image'): {
        let image
        try {
          image = await Fetch(this.src, { type: 'buffer' })
        } catch (error) {
          logger.error(`Could not fetch image for figure ${this.id} with error ${error}!`)
          return
        }

        try {
          ({ height, width } = await sharp(image).metadata())
        } catch (error) {
          logger.error(`Could not read metadata for figure ${this.id}: ${error}!`)
          return
        }
        break
      }

      // Default to `sharp` examining the image on disk
      default: {
        try {
          ({ height, width } = await sharp(this.imageFilePath).metadata())
        } catch (error) {
          logger.error(`Could not read metadata for figure ${this.id}: ${error}!`)
          return
        }
      }
    }

    this.height = height
    this.width = width
  }

  /**
   * @function processFigure
   *
   * Coordinates figure metadata generation and asset file handling
   *
   * @return {Object}
   * @property {Array} errors
   *
   */
  async processFigure () {
    this.errors = []

    switch (this.mediaType) {
      case 'publication-image':
        // Store dimensions and return
        await this.calculateDimensions()
        this.storeDerivativeMetadata('full', { height: this.height, width: this.width })

        return { errors: this.errors }

      case 'image':
        await this.calculateDimensions()

        await this.processSequenceMedia()
        await this.processImageMedia()
        await this.processAnnotationsMedia()

        if (this.isCanvas) {
          await this.createManifest()
        }

        return { errors: this.errors }

      case 'youtube':
      case 'vimeo':
      case 'soundcloud':
      case 'video': {
        // Handle poster image if it exists
        await this.calculateDimensions()
        await this.processImageMedia()

        // Handle media URL, assigning a pure URL if the video is hosted externally
        if (this.mediaType === 'video') {
          const { baseURI } = this.iiifConfig
          const { imagesDir } = this.iiifConfig.dirs
          const { pathname } = new URL(baseURI)

          const internal = !this.isExternalResource ? path.posix.join(imagesDir, this.src) : this.src
          const absolute = !this.isExternalResource ? path.posix.join(pathname, internal) : this.src
          const uri = !this.isExternalResource ? urlPathJoin(baseURI, internal) : this.src

          this.derivatives.media = {
            paths: {
              absolute,
              internal,
              uri
            }
          }
        } else {
          // TODO: Re-implement the component logging re: no media_id, but at a lower cyclomatic complexity (exit early)
          /*
          if (!mediaId) {
            logger.error(`Cannot render Youtube component without 'media_id'. Check that figures data for id: ${id} has a valid 'media_id'`)
            return ''
          }
          */
          this.derivatives.embed = formatEmbedURLs(this.mediaType, this.mediaId)
        }

        return { errors: this.errors }
      }

      default:
        return {}
    }
  }

  /**
   * @function compositePrintImage
   *
   * @param {Array} images
   *
   * Creates print composites and metadata for annotations and sequences.
   *
   * Montages images into a print image with `sharp` or handles the poster image
   *
   **/
  async compositePrintImage (images) {
    const { dirs, transformations } = this.iiifConfig
    const { imagesDir, inputRoot } = dirs
    switch (true) {
      case (this.annotations?.some((a) => a.input === 'checkbox')): {
        const items = this.annotations.flatMap((annotation) => annotation.items)
        const annotationPaths = items.map((item) => item.src)

        const paths = [this.src].concat(annotationPaths)

        const { errors, metadata } = await this.processImages(paths, this.outputDir, { composite: 'overlay', transformations })

        if (errors.length > 0) logger.error(errors)

        return { errors, metadata }
      }

      case (this.annotations?.some((a) => a.input === 'radio')): {
        const items = this.annotations.flatMap((annotation) => annotation.items)
        const paths = items.map((item) => item.src)

        const { errors, metadata } = await this.processImages(paths, this.outputDir, { composite: 'grid', transformations })

        if (errors.length > 0) logger.error(errors)

        return { errors, metadata }
      }

      case (this.isSequence): {
        const paths = images.map((item) => item.src)
        const { errors, metadata } = await this.processImages(paths, this.outputDir, { composite: 'grid', transformations })

        if (errors.length > 0) logger.error(errors)

        return { errors, metadata }
      }

      default:
        break
    }
  }

  /**
   * @function processAnnotationsMedia
   *
   * Processes annotation assets
   *
   */
  async processAnnotationsMedia () {
    if (!this.annotations) return

    const annotationItems = this.annotations.flatMap(({ items }) => items)

    // Handle the annotation images
    const results = await Promise.all(annotationItems.map((item) => {
      if (this.debugLog) logger.debug(`processing annotation image ${item.src}`)
      if (item.isImageService) this.validateImageForTiling(item.src)
      return item.src && this.processImages([item.src], this.outputDir, {
        tile: item.isImageService
      })
    }))

    // Unwrap any errors
    const errors = results.flatMap(({ errors }) => errors || [])
    if (errors.length) this.errors = this.errors.concat(errors)
  }

  /**
   * @function storeDerivativeMetadata
   *
   * @param {string} name
   * @param {Object} metadata
   * @param {null|string} filename
   *
   * Stores image paths + metadata for a transformation under the key `name`.
   * Uses `filename` in paths if non-null.
   *
   * Paths provided:
   *   - `internal` - Root of the publication, eg, "/iiif/figure-1/cool-image/staticInline.jpg".
   *                  Used internally in 11ty templates, also print output formats.
   *
   *   - `absolute` - Root of the deployed site, eg, "/deployed-pathname/iiif/figure-1/cool-image/staticInline.jpg"
   *                  Used in post-compiled contexts, eg search data.
   *
   *   - `uri` - Complete URL with scheme, eg, "https://example.org/deployed-pathname/iiif/figure-1/cool-image/staticInline.jpg"
   *             Used in URI contexts, eg manifests.
   *
   **/
  storeDerivativeMetadata (name, metadata, outputFilename = null) {
    const { baseURI } = this.iiifConfig
    const { imagesDir } = this.iiifConfig.dirs
    const { pathname } = new URL(baseURI)

    const { height, width } = metadata

    let paths = {}

    const timeBasedFigures = [
      'audio',
      'soundcloud',
      'video',
      'vimeo',
      'youtube'
    ]

    switch (true) {
      // External resources should pass their URLs unmutated
      case this.isExternalResource: {
        paths = { absolute: this.src, internal: this.src, uri: this.src }
        break
      }

      case this.mediaType === 'publication-image': {
        const absolute = path.posix.join(pathname, imagesDir, this.src)
        const internal = path.posix.join(imagesDir, this.src)
        const uri = new URL(absolute, baseURI).href

        paths = {
          absolute,
          internal,
          uri
        }
        break
      }

      case timeBasedFigures.includes(this.mediaType) &&
        this.poster &&
        !/https?:\/\//.test(this.poster): {
        // NB: Transformed derivatives are stored in a directory with the name of the transform and a filename of <name>.<format>
        outputFilename ??= `${name}.jpg`
        const directory = this.iiifImage ? slugify(this.iiifImage) : path.parse(this.poster).name

        // `internal` is used without a leading slash for path math
        // then made absolutely internal, relative to the publication root
        const internal = path.posix.join(this.outputPathname, directory, outputFilename)
        const absolute = path.posix.join(pathname, internal)
        const uri = urlPathJoin(baseURI, internal)

        paths = {
          absolute,
          internal: path.posix.join('/', internal),
          uri
        }
        break
      }

      case timeBasedFigures.includes(this.mediaType) &&
        /https?:\/\//.test(this.poster): {
        paths = {
          absolute: this.poster,
          internal: this.poster,
          uri: this.poster
        }
        break
      }

      case this.annotationCount > 0 || this.isSequence: {
        // NB: Transformed derivatives are stored in a directory with the name of the transform and a filename of <name>.<format>
        outputFilename ??= `${name}.jpg`

        // Parse this.poster into the name of its file or use 'composite'
        let dirname = 'composite'
        if (this.poster) {
          const { name } = path.posix.parse(this.poster)
          dirname = name
        }

        const internal = path.posix.join(this.outputPathname, dirname, outputFilename)
        const absolute = path.posix.join(pathname, internal)
        const uri = urlPathJoin(baseURI, internal)

        paths = {
          absolute,
          internal: path.posix.join('/', internal),
          uri
        }
        break
      }

      default: {
        // NB: Transformed derivatives are stored in a directory with the name of the transform and a filename of <name>.<format>
        outputFilename ??= `${name}.jpg`
        const directory = this.iiifImage ? slugify(this.iiifImage) : path.parse(this.src).name

        // `internal` is used without a leading slash for path math
        // then made absolutely internal, relative to the publication root
        const internal = path.posix.join(this.outputPathname, directory, outputFilename)
        const absolute = path.posix.join(pathname, internal)
        const uri = urlPathJoin(baseURI, internal)

        paths = {
          absolute,
          internal: path.posix.join('/', internal),
          uri
        }
      }
    }
    const property = snakeToCamelCase(name)

    // Apply any overrides from user-supplied data
    if (property in this.data) {
      const src = this.data[property]

      const internal = path.posix.join(this.iiifConfig.dirs.imagesDir, src)
      const absolute = path.posix.join(pathname, internal)
      const uri = urlPathJoin(baseURI, internal)

      paths = {
        absolute,
        internal,
        uri
      }
    }

    this.derivatives[property] = {
      paths
    }

    if (height && width) {
      this.derivatives[property].dimensions = {
        height,
        width
      }
    }
  }

  /**
   * @function processImageMedia
   *
   * Tiles and transforms assets for single-image figures
   *
   */
  async processImageMedia () {
    const imageToProcess = this.src || this.iiifImage || this.poster || this.isSequence || this.annotationCount > 0
    if (!imageToProcess) return

    const { printComposites, transformations } = this.iiifConfig
    const { selectCount } = printComposites

    const options = {
      transformations
    }

    // Add passthrough paths for absolute, etc on external image URLs
    if (this.isExternalResource) {
      for (const transform of transformations) {
        const name = snakeToCamelCase(transform.name)
        this.storeDerivativeMetadata(name, { height: this.height, width: this.width })
      }

      return
    }

    if (this.isCanvas) {
      this.validateImageForTiling()

      options.iiifEndpoint = Boolean(this.iiifImage)
      options.tile = true
    }

    const motionMedia = ['video', 'youtube', 'vimeo', 'soundcloud']

    // TODO: These are *just* large enough that they should be their own functions
    switch (true) {
      // Motion media and URL poster, store the URL as derivatives
      case motionMedia.includes(this.mediaType) && /https?:\/\//.test(this.poster): {
        for (const { name } of transformations) {
          this.storeDerivativeMetadata(name, { height: this.height, width: this.width })
        }
        return
      }

      // Motion media and file poster, process the poster into the images
      case motionMedia.includes(this.mediaType) && !/https?:\/\//.test(this.poster): {
        const { errors, metadata } = await this.processImages([this.poster], this.outputDir, options)
        if (errors) this.errors = this.errors.concat(errors)

        // Store path and dimensions data for each transformation
        for (const [name, result] of Object.entries(metadata ?? {})) {
          this.storeDerivativeMetadata(name, result)
        }
        return
      }

      // Sequence without a poster, process the sequence into a composite
      case this.isSequence && !this.poster: {
        const {
          items: sequenceItems,
          startFilename
        } = this.unwrapSequencesData(this.sequences)

        // Splice the array so `startFilename` is at the start
        const startIndex = sequenceItems.findIndex((item) => item.src.split('/').at(-1) === startFilename)
        const spliced = sequenceItems.slice(startIndex).concat(startIndex > 0 ? sequenceItems.slice(0, startIndex) : [])

        // Choose a modulo for selection to match the desired count, splicing extra
        const selectEvery = Math.floor(spliced.length / selectCount)
        const compositeItems = spliced.filter((_, index) => index % selectEvery === 0).splice(0, selectCount)
        const { errors, metadata } = await this.compositePrintImage(compositeItems)

        if (errors) this.errors = this.errors.concat(errors)
        // Store path and dimensions data for each transformation
        for (const [name, result] of Object.entries(metadata ?? {})) {
          this.storeDerivativeMetadata(name, result)
        }

        return
      }

      // Annoations but no poster, process the annotations into a composite
      case this.annotationCount > 0 && !this.poster: {
        const annotationItems = this.annotations.flatMap(({ items }) => items)

        let { errors, metadata } = await this.compositePrintImage(annotationItems)
        if (errors) this.errors = this.errors.concat(errors)

        // Store path and dimensions data for each transformation
        for (const [name, result] of Object.entries(metadata ?? {})) {
          this.storeDerivativeMetadata(name, result)
        }

        // Process the base image if it exists
        if (this.src || this.iiifImage) {
          ({ errors, metadata} = this.processImages([this.src ?? this.iiifImage], this.outputDir, options))
          if (errors) this.errors = this.errors.concat(errors)
        }

        return
      }

      // Sequence or annotation with poster, process the poster
      case (this.annotationCount > 0 || this.isSequence) &&
            Boolean(this.poster): {
        const { errors, metadata } = await this.processImages([this.poster], this.outputDir, options)

        if (errors) this.errors = this.errors.concat(errors)

        // Store path and dimensions data for each transformation
        for (const [name, result] of Object.entries(metadata ?? {})) {
          this.storeDerivativeMetadata(name, result)
        }

        // Process the annotation base image if it exists
        if (this.annotationCount > 0 && (this.src || this.iiifImage)) {
          ({ errors, metadata} = this.processImages([this.src ?? this.iiifImage], this.outputDir, options))
          if (errors) this.errors = this.errors.concat(errors)
        }

        return
      }

      default: {
        const imageSrc = this.src ?? this.iiifImage
        const { errors, metadata } = await this.processImages([imageSrc], this.outputDir, options)
        if (errors) this.errors = this.errors.concat(errors)

        // Store path and dimensions data for each transformation
        for (const [name, result] of Object.entries(metadata ?? {})) {
          this.storeDerivativeMetadata(name, result)
        }
      }
    }
  }

  /**
   * @function {object} unwrapSequencesData
   *
   * @returns {object}
   * @property {array}  items
   * @property {string} startFilename
   *
   * Processes sequence data into a start property and the array of items
   *
   **/
  unwrapSequencesData (sequences) {
    const [startFilename] = sequences.flatMap(({ files, start }) => {
      const { base: firstFileName } = path.parse(files[0])
      return start || firstFileName
    })

    // Process the static composite image
    const items = sequences.flatMap(({ items }) => items)

    return {
      items,
      startFilename
    }
  }

  /**
   * @function processSequenceMedia
   *
   * Unpacks sequence data and creates assets for sequences
   *
   **/
  async processSequenceMedia () {
    if (!this.sequences) return

    const { transformations } = this.iiifConfig

    // Process the static composite image
    const {
      startFilename: sequenceStartFilename,
      items: sequenceItems
    } = this.unwrapSequencesData(this.sequences)

    const { name: startId } = path.parse(sequenceStartFilename)

    const results = await Promise.all(sequenceItems.map((item) => {
      const isStartItem = startId === item.id
      if (this.debugLog) logger.debug(`processing sequence image ${item.src}`)
      return item.src && this.processImages([item.src], this.outputDir, {
        tile: item.isImageService,
        transformations: isStartItem ? transformations : []
      })
    }))

    const errors = results.flatMap(({ errors }) => errors || [])
    if (errors.length) this.errors = this.errors.concat(errors)
  }

  /**
   * Check if image dimensions are valid before proceeding with image processing
   *
   * TODO: This check can almost certainly be removed now that the base canvas uses .jpg
   */
  validateImageForTiling (src) {
    const minLength = this.iiifConfig.tileSize * 2

    this.dimensionsValidForTiling = this.width > minLength && this.height > minLength

    if (!this.dimensionsValidForTiling) {
      logger.error(`Unable to create a zooming image from "${this.src ? path.parse(this.src).base : this.iiifImage}". Images under ${minLength}px will not display unless zoom is set to false.`)
    }
  }

  /**
   * Create the IIIF `manifest.json` for <canvas-panel> components,
   * collect errors from calling toJSON and the file system writer.
   */
  async createManifest () {
    if (!this.isCanvas) return

    const manifest = new Manifest(this)
    const { errors } = await manifest.write()

    if (errors) this.errors = this.errors.concat(errors)
  }
}
