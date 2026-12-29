import { expect, test } from '@playwright/test'

const pathname = process.env.QUIRE_TEST_PUB_PATHNAME ? '/test-publication-pathname' : ''
const publication = `http://localhost:8080${pathname}`
const catalog = `${publication}/catalogue/`

// The default starter's content/_data/objects.yaml is not part of the browser build.
const entries = [
  {
    id: '1',
    title: 'Human Erosion in California / Migrant Mother',
    artist: 'Dorothea Lange',
    dimensions: '34.1 cm × 26.8 cm (13 7⁄16 in × 10 9⁄16 in.)',
    figures: ['cat-1']
  },
  {
    id: '2',
    title: 'Bud Fields and His Wife Ivy, and His Daughter Ellen, Hale County, Alabama',
    artist: 'Walker Evans',
    dimensions: '19.4 x 24.4 (7 5⁄8 x 9 5⁄8 in.)',
    figures: ['cat-2', 'cat-2-b', 'cat-2-c']
  }
]

test('the catalog offers the configured filters and their distinct values', async ({ page }) => {
  await page.goto(catalog)
  const filters = page.locator('.object-filters')
  await expect(filters.getByRole('combobox')).toHaveCount(2)
  await expect(filters.getByLabel('Artist').locator('option')).toHaveText([
    'All', ...entries.map(entry => entry.artist)
  ])
  await expect(filters.getByLabel('Year').locator('option')).toHaveText(['All', '1936'])
})

test('applying and resetting a filter changes the visible catalog entries', async ({ page }) => {
  await page.goto(catalog)
  const cards = page.locator('.object-card:visible [data-field-name="title"]')
  const titles = entries.map(entry => entry.title)
  await expect(cards).toHaveText(titles)

  const artist = page.getByLabel('Artist', { exact: true })
  await artist.selectOption(entries[1].artist)
  await page.getByRole('button', { name: /Apply .*Filter/ }).click()
  await expect(cards).toHaveText([entries[1].title])

  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(artist).toHaveValue('')
  await expect(cards).toHaveText(titles)
})

for (const { id, title, artist, dimensions, figures } of entries) {
  test(`catalog entry ${id} links to its own page and tombstone`, async ({ page }) => {
    await page.goto(catalog)
    await page.locator('.object-card').filter({ hasText: title }).click()
    await expect(page).toHaveURL(`${catalog}${id}/`)

    const tombstone = page.locator('.quire-entry__tombstone')
    await expect(tombstone).toBeVisible()
    await expect(tombstone.locator('th')).toHaveText(['Artist', 'Year', 'Dimensions', 'Medium', 'Location'])
    await expect(tombstone.locator('td')).toHaveText([
      artist, '1936', dimensions, 'Gelatin silver print', 'J. Paul Getty Museum'
    ])
  })

  test(`catalog entry ${id} displays every figure in its lightbox`, async ({ page }) => {
    // A blank canvas is visible even if the image service returns 404.
    const [tile] = await Promise.all([
      page.waitForResponse(`${publication}/iiif/${figures[0]}/*/tiles/**/default.jpg`),
      page.goto(`${catalog}${id}/`)
    ])
    expect(tile.ok(), tile.url()).toBe(true)

    const lightbox = page.locator('.quire-entry__lightbox q-lightbox')
    await expect(lightbox.locator('[slot="slides"]')).toHaveCount(figures.length)

    const current = lightbox.locator('[data-lightbox-current]')
    for (const [index, figure] of figures.entries()) {
      if (index) await lightbox.locator('[data-lightbox-next]').click()
      await expect(current).toHaveId(figure)
      // Each object's main image is IIIF. The additional views are static images.
      if (index === 0) {
        const panel = current.locator('canvas-panel')
        await expect(panel).toHaveAttribute('canvas-id', `${publication}/iiif/${figure}/canvas`)
        await expect(panel.locator('canvas')).toBeVisible()
      } else {
        const image = current.getByRole('img')
        await expect(image).toHaveAttribute('src', new RegExp(`/iiif/${figure}/`))
        await expect(image).toBeVisible()
        await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
      }
    }
  })
}
