# Search visibility launch and measurement

The code changes improve local relevance and crawlable answers. They do not guarantee indexing, rankings, Google FAQ results or AI citations. The Fronx page is an enquiry page and must not claim stock until verified.

## Release checks

1. Deploy the updated public HTML, `fronx.html`, `vehicles-1.xml` and inventory refresh script through the existing hosting process. These workspace edits are not a deployment.
2. Confirm the preferred hostname. Existing code uses `https://www.autoxolk.com/`; the research browser reported a redirect to the non-www hostname, while a direct HTTP check returned 403. Inspect the actual redirect chain before changing canonicals. Choose one HTTPS host, redirect the other permanently, and align canonical URLs, structured-data IDs, sitemap URLs and the generator's SITE setting. Do not block verified search crawlers at the CDN/firewall.
3. In Google Search Console, verify the domain and submit `sitemap.xml`. Use URL Inspection and its live test for the homepage, inventory, Fronx, Vezel and a vehicle detail URL. Check successful fetching, rendered content, selected canonical and indexing eligibility. Request indexing for the main changed pages.
4. Validate representative pages in Google's Rich Results Test and Schema.org Validator. FAQ markup describes visible answers; it does not promise a dealership FAQ search feature.
5. Check mobile PageSpeed Insights and field Core Web Vitals. Existing Tailwind CDN, third-party fonts and hero media still need a separate performance review; no performance score has been measured in this task.

## Local business work requiring the owner's account

- Claim or verify the real Google Business Profile. Use the real business name, appropriate car dealer category, correct map pin, address, phone, hours and website. Confirm these details with the owner before changing them.
- Keep the site's No. 225 Colombo Road, Raththanapitiya, Boralesgamuwa address and 077 030 4276 phone consistent with the profile and legitimate business directories.
- Add current showroom and vehicle photographs. Ask actual customers for honest reviews without incentives or fabricated reviews.
- Keep inventory prices, sold status and vehicle locations accurate. The existing refresh workflow is scheduled every six hours; confirm it runs successfully in GitHub Actions and that hosting publishes its commits.

## Measure results

Record a baseline in Search Console, then compare equal date ranges for impressions, clicks, CTR and average position. Track `car sales in boralesgamuwa`, `car sales in colombo`, `colombo cars`, `suzuki fronx colombo` and `honda vezel colombo`, alongside calls and genuine enquiries. Positions vary by location, device and searcher. Do not present a single personalised search screenshot as proof of a universal first-place ranking.

Google's guidance for AI search uses the same foundations: accessible pages, useful original content and accurate business details. No special AI file or schema guarantees inclusion.

References: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide and https://developers.google.com/search/docs/appearance/structured-data/local-business

Local checks: `python -m unittest discover -s tests -p test_seo.py` and `node --test tests/catalog.test.cjs`.
