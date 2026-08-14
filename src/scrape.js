const { chromium, request } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL =
  'https://us-store.msi.com/Motherboards/Intel-Platform-Motherboard/INTEL-Z890/MAG-Z890-TOMAHAWK-WIFI';

const REVIEW_URL =
  'https://us-store.msi.com/index.php?route=product/product/review&product_id=2373';

const OUTPUT_PATH = path.join(
  __dirname,
  '..',
  'output',
  'product.json'
);

function cleanText(value) {
  return value
    ? value.replace(/\s+/g, ' ').trim()
    : null;
}

function parsePrice(value) {
  if (!value) return null;

  const match = String(value)
    .replace(/,/g, '')
    .match(/\d+(?:\.\d+)?/);

  return match ? Number(match[0]) : null;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function normalizeAvailability(value) {
  const text = cleanText(value)?.toLowerCase();

  if (!text) return null;

  if (text.includes('in stock')) {
    return 'in_stock';
  }

  if (text.includes('out of stock')) {
    return 'out_of_stock';
  }

  if (
    text.includes('pre-order') ||
    text.includes('pre order')
  ) {
    return 'pre_order';
  }

  return null;
}

async function getRequestContext() {
  return request.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
      'AppleWebKit/537.36 (KHTML, like Gecko) ' +
      'Chrome/151.0.0.0 Safari/537.36',

    extraHTTPHeaders: {
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',

      'Accept-Language':
        'en-US,en;q=0.9',

      'Cache-Control': 'no-cache',

      Pragma: 'no-cache',

      Referer:
        'https://www.google.com/',

      'Upgrade-Insecure-Requests':
        '1',
    },
  });
}

async function getPageHtml(requestContext) {
  const response = await requestContext.get(URL, {
    timeout: 60000,
    failOnStatusCode: false,
  });

  if (response.status() !== 200) {
    return null;
  }

  return response.text();
}

async function getReviewHtml(requestContext) {
  const response = await requestContext.get(
    REVIEW_URL,
    {
      timeout: 60000,
      failOnStatusCode: false,

      headers: {
        Accept:
          'text/html, */*; q=0.01',

        'X-Requested-With':
          'XMLHttpRequest',

        Referer:
          URL,

        'Accept-Language':
          'en-US,en;q=0.9',
      },
    }
  );

  if (response.status() !== 200) {
    return null;
  }

  return response.text();
}

async function getPageWithPlaywright() {
  const browser = await chromium.launch({
    headless: true,
  });

  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
      'AppleWebKit/537.36 (KHTML, like Gecko) ' +
      'Chrome/151.0.0.0 Safari/537.36',

    locale: 'en-US',

    viewport: {
      width: 1440,
      height: 900,
    },

    extraHTTPHeaders: {
      'Accept-Language':
        'en-US,en;q=0.9',
    },
  });

  const page = await context.newPage();

  const response = await page.goto(URL, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  const status =
    response?.status() ?? null;

  if (status === 200) {
    await page
      .waitForLoadState('networkidle', {
        timeout: 20000,
      })
      .catch(() => {});

    await page.waitForTimeout(3000);

    return {
      browser,
      context,
      page,
    };
  }

  await browser.close();

  return null;
}

async function createPage() {
  const browserPage =
    await getPageWithPlaywright();

  if (browserPage) {
    return {
      ...browserPage,
      requestContext: null,
    };
  }

  const requestContext =
    await getRequestContext();

  const html =
    await getPageHtml(requestContext);

  if (!html) {
    await requestContext.dispose();

    throw new Error(
      'MSI returned HTTP 403 for both browser navigation and API request.'
    );
  }

  const reviewHtml =
    await getReviewHtml(requestContext);

  const browser =
    await chromium.launch({
      headless: true,
    });

  const context =
    await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
        'AppleWebKit/537.36 (KHTML, like Gecko) ' +
        'Chrome/151.0.0.0 Safari/537.36',

      locale: 'en-US',

      viewport: {
        width: 1440,
        height: 900,
      },
    });

  const page =
    await context.newPage();

  await page.setContent(html, {
    waitUntil: 'domcontentloaded',
  });

  if (reviewHtml) {
    const reviewExists =
      await page.locator('#review').count();

    if (reviewExists) {
      await page.locator('#review').evaluate(
        (element, content) => {
          element.innerHTML = content;
        },
        reviewHtml
      );
    }
  }

  return {
    browser,
    context,
    page,
    requestContext,
  };
}

async function extractProduct(page) {
  await page.waitForSelector(
    'h2.title',
    {
      timeout: 30000,
    }
  );

  const product =
    await page.evaluate(() => {
      const clean = (value) =>
        value
          ? value.replace(/\s+/g, ' ').trim()
          : null;

      const getText = (element) =>
        clean(element?.textContent);

      const pageTitle =
        document.title || '';

      const brand =
        /\bMSI\b/i.test(pageTitle)
          ? 'MSI'
          : null;

      let itemId = null;

      for (
        const script of document.querySelectorAll(
          'script'
        )
      ) {
        const content =
          script.textContent || '';

        if (
          !content.includes('view_item')
        ) {
          continue;
        }

        const match =
          content.match(
            /["']id["']\s*:\s*["']([^"']+)["']/
          );

        if (match) {
          itemId = match[1];
          break;
        }
      }

      const title =
        getText(
          document.querySelector(
            'h2.title'
          )
        );

      const priceText =
        getText(
          document.querySelector(
            '#prices-new'
          )
        );

      const salePriceElement =
        document.querySelector(
          '#prices-old'
        ) ||
        document.querySelector(
          '.prices-old'
        ) ||
        document.querySelector(
          '.sale-price'
        );

      const salePriceText =
        getText(
          salePriceElement
        );

      let availabilityText = null;

      for (
        const element of document.querySelectorAll(
          'span'
        )
      ) {
        const value =
          getText(element);

        if (!value) {
          continue;
        }

        const normalized =
          value.toLowerCase();

        if (
          normalized === 'in stock' ||
          normalized === 'out of stock' ||
          normalized === 'pre-order' ||
          normalized === 'pre order'
        ) {
          availabilityText =
            value;

          break;
        }
      }

      const description =
        getText(
          document.querySelector(
            'h2.title + div p'
          )
        );

      const mainImage =
        document.querySelector(
          '#imagePopup'
        );

      const mainImageUrl =
        mainImage?.getAttribute(
          'popup_img'
        ) ||
        mainImage?.currentSrc ||
        mainImage?.src ||
        mainImage?.getAttribute(
          'data-src'
        ) ||
        null;

      const additionalImageMap =
        new Map();

      document
        .querySelectorAll(
          '.swiper-slide img.product-detail-thumb-bto'
        )
        .forEach((img) => {
          const slide =
            img.closest(
              '.swiper-slide'
            );

          const index =
            slide?.getAttribute(
              'data-swiper-slide-index'
            );

          const popupImg =
            img.getAttribute(
              'popup_img'
            );

          if (
            index === null ||
            index === undefined ||
            !popupImg
          ) {
            return;
          }

          if (
            !popupImg.includes(
              'asset-us-store.msi.com'
            )
          ) {
            return;
          }

          additionalImageMap.set(
            Number(index),
            popupImg
          );
        });

      const imageUrls =
        [
          ...additionalImageMap.entries(),
        ]
          .sort(
            ([indexA], [indexB]) =>
              indexA - indexB
          )
          .map(
            ([, url]) => url
          );

      const categoryTree =
        [
          ...document.querySelectorAll(
            'nav ol.breadcrumb li.breadcrumb-item'
          ),
        ]
          .map((item) => {
            const link =
              item.querySelector(
                'a'
              );

            return {
              name: getText(item),
              url:
                link?.href ||
                null,
            };
          })
          .filter(
            (item) =>
              item.name &&
              item.name
                .toLowerCase() !==
                'home'
          );

      const specs =
        [
          ...document.querySelectorAll(
            'table tr'
          ),
        ]
          .map((row) => {
            const name =
              getText(
                row.querySelector(
                  'th'
                )
              );

            const value =
              getText(
                row.querySelector(
                  'td'
                )
              );

            if (!name) {
              return null;
            }

            return {
              name,
              value:
                value || null,
            };
          })
          .filter(Boolean);

      let starRating = null;
      let reviewCount = null;

      const ratingElement =
        document.querySelector(
          '#average-rating-info'
        );

      const ratingText =
        getText(
          ratingElement
        );

      if (ratingText) {
        const ratingMatch =
          ratingText.match(
            /(\d+(?:\.\d+)?)\s*\((\d+)\)/
          );

        if (ratingMatch) {
          starRating =
            Number(
              ratingMatch[1]
            );

          reviewCount =
            Number(
              ratingMatch[2]
            );
        }
      }

      return {
        itemId,
        title,
        brand,
        priceText,
        salePriceText,
        availabilityText,
        description,
        mainImageUrl,
        imageUrls,
        categoryTree,
        specs,
        starRating,
        reviewCount,
      };
    });

  const mpnSpec =
    product.specs.find(
      (spec) =>
        spec.name
          .toLowerCase()
          .trim() ===
        'manufacturer number'
    );

  const categoryNames =
    product.categoryTree
      .map(
        (item) => item.name
      )
      .filter(Boolean);

  const categoryOnly =
    categoryNames.slice(0, -1);

  const additionalImages =
    unique(
      product.imageUrls.filter(
        (url) =>
          url !==
          product.mainImageUrl
      )
    );

  return {
    url: URL,

    item_id:
      product.itemId,

    title:
      cleanText(
        product.title
      ),

    brand:
      product.brand,

    product_category:
      categoryOnly.length
        ? categoryOnly.join(
            ' > '
          )
        : null,

    category_tree:
      product.categoryTree,

    description:
      cleanText(
        product.description
      ),

    price:
      parsePrice(
        product.priceText
      ),

    sale_price:
      parsePrice(
        product.salePriceText
      ),

    availability:
      normalizeAvailability(
        product.availabilityText
      ),

    image_url:
      product.mainImageUrl,

    additional_image_urls:
      additionalImages,

    specs:
      product.specs,

    star_rating:
      product.starRating,

    review_count:
      product.reviewCount,

    gtin: null,

    mpn:
      mpnSpec?.value || null,

    scraped_at:
      new Date().toISOString(),
  };
}

async function main() {
  let browser = null;
  let context = null;
  let requestContext = null;

  try {
    const result =
      await createPage();

    browser =
      result.browser;

    context =
      result.context;

    requestContext =
      result.requestContext;

    const product =
      await extractProduct(
        result.page
      );

    fs.mkdirSync(
      path.dirname(
        OUTPUT_PATH
      ),
      {
        recursive: true,
      }
    );

    fs.writeFileSync(
      OUTPUT_PATH,
      JSON.stringify(
        product,
        null,
        2
      ),
      'utf8'
    );

    console.log(
      'Product saved successfully!'
    );
  } catch (error) {
    console.error(
      `Scraping failed: ${error.message}`
    );

    process.exitCode = 1;
  } finally {
    if (requestContext) {
      await requestContext
        .dispose()
        .catch(() => {});
    }

    if (context) {
      await context
        .close()
        .catch(() => {});
    }

    if (browser) {
      await browser
        .close()
        .catch(() => {});
    }
  }
}

main();