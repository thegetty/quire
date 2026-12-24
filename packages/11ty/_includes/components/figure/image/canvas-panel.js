import { html } from "#lib/common-tags/index.js";
import chalkFactory from "#lib/chalk/index.js";

/**
 * CanvasPanel shortcode that renders the Digirati <canvas-panel> web component
 * @see {@link https://iiif-canvas-panel.netlify.app/docs/intro/ Canvas Panel Documentation}
 */
export default function (eleventyConfig) {
  const logger = chalkFactory("shortcodes:canvasPanel");

  /**
   * Canvas Panel Shortcode
   *
   * @param  {Object} params `figure` data from `figures.yaml`
   * @property  {String} canvasId The id of the canvas to render
   * @property  {String} choiceId The id of the choice to use as default (optional, and only applicable to canvases with choices)
   * @property  {String} id The id property of the figure in figures.yaml
   * @property  {String} manifestId The id of the manifest to render
   * @property  {String} preset <canvas-panel> preset {@link https://iiif-canvas-panel.netlify.app/docs/examples/responsive-image#presets}
   *
   * @return {String}        <canvas-panel> markup
   */
  return function (data) {
    const {
      annotations,
      canvasId,
      choiceId: choice,
      height = "",
      id,
      iiifContent,
      manifestId,
      preset = "responsive",
      region = "",
      virtualSizes = "",
      width = "",
    } = data;

    if (!manifestId && !iiifContent) {
      logger.error(`Invalid params for figure "${id}": `, data);
      return "";
    }

    let choiceId = choice;
    const allAnnotations = (annotations ?? []).flatMap((anno) => anno.items);
    if (allAnnotations.some((a) => a.type === "choice") && !choice) {
      const defaultAnnotation = allAnnotations.at(0);
      const selectedAnnotation = allAnnotations.find((item) => item.selected);

      choiceId = selectedAnnotation ? selectedAnnotation.uri : defaultAnnotation.uri;
    }

    const zoomButtons =
      preset === "zoom"
        ? html`
            <div class="canvaspanel-ui__zoom">
              <button
                class="canvaspanel-ui__zoom-button canvaspanel-ui__zoom-button--in"
                data-lightbox-zoomin
                aria-label="Zoom in"
              />
              <button
                class="canvaspanel-ui__zoom-button canvaspanel-ui__zoom-button--out"
                data-lightbox-zoomout
                aria-label="Zoom out"
              />
            </div>
          `
        : "";

    return html`
      <canvas-panel
        canvas-id="${canvasId}"
        choice-id="${choiceId}"
        height="${height}"
        iiif-content="${iiifContent}"
        manifest-id="${manifestId}"
        preset="${preset}"
        region="${region}"
        virtual-sizes="${virtualSizes}"
        width="${width}"
      >
        ${zoomButtons}
      </canvas-panel>
    `;
  };
}
