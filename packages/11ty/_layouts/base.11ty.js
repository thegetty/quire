import path from "node:path";
import { html } from "#lib/common-tags/index.js";

/**
 * Base layout as a JavaScript method
 *
 * @param      {Object}  data    Final data from the Eleventy data cascade
 * @return     {Function}  Template render function
 */
export default async function (data) {
  const { classes, collections, content, pageData, publication } = data;
  const { inputPath, outputPath, url } = pageData || {};
  const id = this.slugify(url) || path.parse(inputPath).name;
  const pageId = `page-${id}`;
  const figures = pageData.page.figures;
  const shouldIndex = data.search !== false;
  const search = shouldIndex ? "data-pagefind-body" : "";

  return html`
    <!doctype html>
    <html lang="${publication.language}">
      ${this.head(data)}
      <body>
        ${this.icons(data)} ${this.iconscc(data)}
        <div class="quire no-js" id="container">
          <div
            aria-expanded="false"
            class="quire__secondary"
            id="site-menu"
            role="contentinfo"
            data-outputs-exclude="epub,pdf"
          >
            ${this.menu({ collections, pageData })}
          </div>
          <div class="quire__primary">
            ${this.navigation(data)}
            <main
              class="quire-page ${classes}"
              data-output-path="${outputPath}"
              data-page-id="${pageId}"
              ${search}
            >
              ${content}
            </main>
          </div>
          ${this.search(data)}
        </div>
        ${await this.modal(figures)} ${this.scripts()}
      </body>
    </html>
  `;
}
