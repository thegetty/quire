import { expect, test } from '@playwright/test'
import { testWrapper } from '../helpers/shared'

test(`shows the hero img`, async ({ page }) => {
  await testWrapper(page, '/intro/').then(async () => {
    const heroImg = page.locator('img.hero-image')
    await expect.soft(heroImg).toBeVisible()
    // hack to test the image has loaded
    await expect.soft(heroImg).not.toHaveJSProperty('naturalWidth', 0)
  })
})

test(`renders inline figures`, async ({ page }) => {
  await testWrapper(page, '/essay/').then(async () => {
    const content = page.locator('section.quire-page__content > .container .content')
    const figures = page.locator('figure.q-figure--image:not(.q-figure--group__item)')
    const width = await content.evaluate((el) => {
      const styles = window.getComputedStyle(el)
      return el.clientWidth - parseInt(styles.paddingLeft) - parseInt(styles.paddingRight)
    })

    for (let figure of await figures.all()) {
      const classes = await figure.getAttribute('class')
      const figureBox = await figure.boundingBox()
      let figureBoxWidth = figureBox.width

      if (!!classes.match(/is-pulled/)) {
        // figure with right/left variation
        figureBoxWidth = 2 * figureBoxWidth
        await expect.soft(figure).toHaveCSS('float', /right|left/)
      }

      await expect.soft(figure).toBeVisible()
      await expect.soft(figure.locator('figcaption')).toBeVisible()
      await expect.soft(figureBoxWidth).toBe(width)
    }
  })
})

test(`renders figure groups`, async ({ page }) => {
  await testWrapper(page, '/essay/').then(async () => {
    const content = page.locator('section.quire-page__content > .container .content')
    const figuregroup = page.locator('figure.q-figure--group')
    const width = await content.evaluate((el) => {
      const styles = window.getComputedStyle(el)
      return el.clientWidth - parseInt(styles.paddingLeft) - parseInt(styles.paddingRight)
    })

    const figuregroupBox = await figuregroup.boundingBox()
    await expect.soft(figuregroupBox?.width).toBe(width)

    const figures = await figuregroup.getByRole('figure')
    const figCount = await figures.count()
    await expect.soft(figCount).toBe(2)

    for (let figure of await figures.all()) {
      const modalLinks = figure.getByRole('link')
      const count = await modalLinks.count()
      const figId = await figure.getAttribute('id')
      const hrefs = await modalLinks.evaluateAll((els) => els.map((el) => el.getAttribute('href')))

      await expect.soft(figure).toBeVisible()
      await expect.soft(figure.locator('figcaption')).toBeVisible()
      // renders the right lightbox links
      await expect.soft(count).toBe(2)
      await expect.soft(hrefs.every((e) => e == `#${figId}`)).toBe(true)
    }
  })
})

test(`renders lightbox slideshow with static images`, async ({ page }) => {
  await testWrapper(page, '/intro/').then(async () => {
    const modalLink = page.locator('.q-figure__modal-link').first()
    await modalLink.click()
    const modal = page.locator('q-modal')
    const slides = modal.locator('.q-lightbox-slides__slide')
    const slidesCount = await slides.count()

    const counter = modal.locator('.q-lightbox-ui__counter')
    const counterText = await counter.innerText()
    const fullscreenButton = modal.getByRole('button', { name: 'View Fullscreen' })
    const next = modal.getByRole('button', { name: 'Next (right arrow key)' })
    const prev = modal.getByRole('button', { name: 'Previous (left arrow key)' })

    // check the ui elements
    await expect.soft(modal).not.toHaveCSS('opacity', '0')
    await expect.soft(counterText).toBe(`1 of ${slidesCount}`)
    await expect.soft(fullscreenButton).toBeVisible()
    await expect.soft(next).toBeVisible()
    await expect.soft(prev).toBeVisible()

    await next.click()
    const current = await modal.locator('[data-lightbox-current="true"]')
    expect.soft(await current.getAttribute('id')).toBe('evans')

    const close = await modal.locator('#close-modal')
    await close.click()
    await expect.soft(modal).toHaveCSS('opacity', '0')
  })
})

test(`renders lightbox slideshow with IIIF images`, async ({ page }) => {
  await testWrapper(page, '/catalogue/1/').then(async () => {
    // two up layout
    const entry = page.locator('.quire-entry')

    const cps = entry.locator('canvas-panel')
    const entryLightbox = cps.nth(0)
    const inlineVariants = cps.nth(1)
    const inlineAnnotations = cps.nth(2)

    await expect.soft(entryLightbox).toHaveCSS('opacity', '1')
    await expect.soft(inlineVariants).toHaveCSS('opacity', '1')
    await expect.soft(inlineAnnotations).toHaveCSS('opacity', '1')

    const box = await entryLightbox.boundingBox()
    const entryBox = await entry.boundingBox()
    expect.soft(box?.height).toBe(entryBox?.height)

    const zoomin = entryLightbox.getByRole('button', { name: 'Zoom in' })
    const zoomout = entryLightbox.getByRole('button', { name: 'Zoom out' })
    await expect.soft(zoomin).toBeVisible()
    await expect.soft(zoomout).toBeVisible()

    // test the zoom button is disabled at maximum zoom
    await entryLightbox.evaluate((el) => el.zoomBy(0.01))
    await page.waitForFunction(() => {
      let cp = document.querySelector('.quire-entry canvas-panel')
      return cp.getZoom() > 0.8
    })
    await zoomin.click()
    await expect.soft(zoomin).toBeDisabled()
  })
})

// @todo reenable this when the bug has been fixed
test.skip(`updates on choice selection and syncs with lightbox`, async ({ page }) => {
  await testWrapper(page, '/catalogue/1/').then(async () => {
    // two up layout
    const entry = page.locator('.quire-entry')
    const cps = entry.locator('canvas-panel')
    const inlineVariants = cps.nth(1)
    const inlineAnnotations = cps.nth(2)

    // inline choice
    let choiceId = await inlineVariants.getAttribute('choice-id')
    await expect
      .soft(choiceId)
      .toBe('http://localhost:8080/iiif/mother-variants/lange-mother-b.jpg')
    const variantsChoice = await page.getByRole('radio', {
      name: 'Variant #2'
    })
    await variantsChoice.click()
    choiceId = await inlineVariants.getAttribute('choice-id')
    await expect
      .soft(choiceId)
      .toBe('http://localhost:8080/iiif/mother-variants/lange-mother-c.jpg')

    // inline annotation
    let thumbAnnotation = inlineAnnotations.locator('img[src$="thumb.png"]')
    await expect.soft(thumbAnnotation).toHaveCSS('opacity', '1')
    const annotationChoice = await page.getByRole('checkbox', {
      name: 'Thumb'
    })

    await annotationChoice.click()
    thumbAnnotation = inlineAnnotations.locator('img[src$="thumb.png"]')
    await expect.soft(thumbAnnotation).toHaveCSS('opacity', '0')

    // sync choice with lightbox
    await inlineVariants.click()
    const modal = page.locator('q-modal q-lightbox')
    const modalMotherVariant = modal.locator('canvas-panel').first()
    choiceId = await modalMotherVariant.getAttribute('choice-id')
    await expect
      .soft(choiceId)
      .toBe('http://localhost:8080/iiif/mother-variants/lange-mother-c.jpg')

    const modalChoices = modal.locator('#mother-variants')
    const modalChoice = modalChoices.getByRole('radio').last()
    await expect.soft(modalChoice).toBeChecked()

    const next = modal.getByRole('button', { name: 'Next (right arrow key)' })
    await next.click()

    // sync annotation with lightbox
    const modalAnnotations = modal.locator('#mother-annotations')
    const modalAnnotation = modalAnnotations.getByRole('checkbox').last()
    await expect.soft(modalAnnotation).not.toBeChecked()
  })
})

test('renders the interactive hero', async ({ page }) => {
  await testWrapper(page, '/catalogue/2/').then(async () => {
    const interactiveHero = page.locator('.quire-entry__lightbox q-lightbox')
    let currentSlide = interactiveHero.locator('[data-lightbox-current=true]')
    let zoomin = currentSlide.getByRole('button', { name: 'Zoom in' })
    let zoomout = currentSlide.getByRole('button', { name: 'Zoom out' })
    let caption = await currentSlide.locator('.q-lightbox-slides__caption-content').innerText()

    await expect.soft(zoomin).toBeVisible()
    await expect.soft(zoomout).toBeVisible()
    await expect.soft(caption.length).toBe(133)

    await page.keyboard.press('ArrowRight')
    currentSlide = interactiveHero.locator('[data-lightbox-current=true]')

    zoomin = currentSlide.getByRole('button', { name: 'Zoom in' })
    zoomout = currentSlide.getByRole('button', { name: 'Zoom out' })
    let newCaption = await currentSlide.locator('.q-lightbox-slides__caption-content').innerText()

    await expect.soft(zoomin).not.toBeVisible()
    await expect.soft(zoomout).not.toBeVisible()
    // check that the caption changed
    await expect.soft(newCaption.length).not.toBe(caption.length)
  })
})
