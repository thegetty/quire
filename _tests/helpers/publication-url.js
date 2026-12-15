const BASE_URL = "http://localhost:8080";

const PUBLICATION_PATH = process.env.QUIRE_TEST_PUB_PATHNAME
  ? "/test-publication-pathname"
  : "";

/**
 * Returns the URL for a page in the test publication
 *
 * @param {string} pathname - Page path, e.g. 'contents/'
 * @returns {string}
 */
export const getPublicationUrl = (pathname = "") => {
  const base = `${BASE_URL}${PUBLICATION_PATH}/`;

  return new URL(pathname.replace(/^\/+/, ""), base).href;
};
