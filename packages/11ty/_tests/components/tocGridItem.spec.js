/**
 * tocGridItem.spec.js
 *
 * Tests for the `tocGridItem` component
 *
 **/
import { JSDOM } from "jsdom";
import test from "ava";
import tocGridItemImage from "../../_includes/components/table-of-contents/item/image.js";

test("Ensure Table of Contents Grid Item Image use staticInlineFigureImage metadata if available", (t) => {
  // Init the component with an empty config and initialized figure media data hunk
  const imageComponent = tocGridItemImage({ globalData: { config: { figures: {} } } });
  const figureMedia = {
    derivatives: {
      staticInlineFigureImage: {
        paths: {
          internal: "/_assets/test.jpg",
          absolute: "/pathname/_assets/test.jpg",
          uri: "https://example.org/test.jpg",
        },
        dimensions: {
          height: 250,
          width: 250,
        },
      },
    },
  };

  // Render out the TOC image, parse it and interrogate the attributes
  const rendered = imageComponent(figureMedia);
  t.not(rendered, "");

  const parsed = JSDOM.fragment(rendered);

  const img = parsed.querySelector("img[src]");

  const src = img.getAttribute("src");
  const height = Number(img.getAttribute("height"));
  const width = Number(img.getAttribute("width"));

  t.is(src, figureMedia.derivatives.staticInlineFigureImage.paths.internal);
  t.is(height, figureMedia.derivatives.staticInlineFigureImage.dimensions.height);
  t.is(width, figureMedia.derivatives.staticInlineFigureImage.dimensions.width);
});
