import { html } from "#lib/common-tags/index.js";
/**
 * Renders a native or embedded video player with a caption
 *
 * @param      {Object}  eleventyConfig  eleventy configuration
 * @param      {Object}  figure          The figure object
 *
 * @return     {String}  HTML containing a video player and a caption
 */
export default function (eleventyConfig) {
  const figureCaption = eleventyConfig.getFilter("figureCaption");
  const figureLabel = eleventyConfig.getFilter("figureLabel");
  const figureVideoElement = eleventyConfig.getFilter("figureVideoElement");

  return function ({
    aspect_ratio: aspectRatio,
    caption,
    credit,
    derivatives,
    id,
    label,
    lightbox,
    mediaId,
    mediaType,
    poster,
    src,
    lazyLoading,
  }) {
    const isEmbed = mediaType === "vimeo" || mediaType === "youtube";
    const videoElement = figureVideoElement({
      derivatives,
      id,
      lazyLoading,
      lightbox,
      mediaId,
      mediaType,
      poster,
      src,
    });

    const labelElement = figureLabel({ caption, id, label });
    const captionElement = figureCaption({ caption, derivatives, content: labelElement, credit });

    return html`
      <div
        class="q-figure__media-wrapper ${isEmbed && "q-figure__media-wrapper--" + (aspectRatio || "widescreen")}"
      >
        ${videoElement}
      </div>
      ${captionElement}
    `;
  };
}
