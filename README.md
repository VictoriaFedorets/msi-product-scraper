# MSI Product Page Scraper

A small Node.js scraper for extracting product information from an MSI product page using Playwright.

The scraper opens the product page, extracts the available product data, normalizes the values, and saves the result as JSON.

## Tech Stack

- Node.js
- JavaScript
- Playwright

## Target Page

MSI MAG Z890 TOMAHAWK WIFI:

https://us-store.msi.com/Motherboards/Intel-Platform-Motherboard/INTEL-Z890/MAG-Z890-TOMAHAWK-WIFI

## Extracted Data

The scraper extracts:

- Product URL
- Product ID when available
- Product title
- Brand
- Product category
- Category tree
- Description
- Regular price
- Sale price
- Availability
- Main product image
- Additional product images
- Technical specifications
- Star rating
- Review count
- GTIN when available
- Manufacturer part number (MPN)
- Scrape timestamp

Missing values are normalized to `null`, while list fields are returned as empty arrays when no values are available.

## Project Structure

msi-product-scraper/
├── src/
│   └── scrape.js
├── output/
│   └── product.json
├── .gitignore
├── package.json
└── README.md

## Installation

Install the project dependencies:

npm install

Install the Playwright Chromium browser:

npx playwright install chromium

## Run

Run the scraper with:

npm run scrape

The scraper creates or overwrites:

output/product.json

## Output

The generated JSON follows the required schema.

The actual values are extracted from the MSI product page at runtime.

## Implementation Notes

The scraper primarily uses Playwright browser navigation and DOM selectors to extract data from the live page.

If normal browser navigation is unavailable, the scraper uses a Playwright API request as a fallback.

Product reviews are loaded separately when necessary so that the average rating and review count can be extracted.

Prices are converted from strings to numbers, and availability is normalized to:

- in_stock
- out_of_stock
- pre_order
- null

GTIN is set to null when it is not available on the product page or in the accessible page data.

## Error Handling

The scraper:

- handles failed page requests;
- handles unavailable review data;
- validates the product page before extraction;
- creates the output directory if it does not exist;
- closes Playwright browser and request contexts after execution.

## Requirements

- Node.js
- npm
- Chromium browser installed through Playwright