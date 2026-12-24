# Discoverability measurement, 23 December 2026

## Verified baseline

**High.** All 393 production sitemap listings were fetched. All returned 200 at their listed URL with a matching initial canonical and an H1. The counts were 156 pages, 175 articles, 62 entities and zero published projects. The empty project sitemap alone cannot establish whether the upstream data was available.

**High.** The company appeared in zero of the first three web result titles or URLs for the 20 recorded founder questions. Assistant recommendations and citations have no measured denominator yet. In clean browser sessions Claude and Google required verification, ChatGPT and Gemini exposed no usable composer, and Perplexity requested signup after the first prompt. The CSV records all 100 question and surface combinations. Empty result fields are unknown.

**Medium.** In three fresh mobile Edge profiles at 390 by 844, 100 ms network latency, 200000 bytes per second downstream and fourfold CPU slowdown, the production Build H1 had median LCP of 5792 ms. The Demo Studio H1 had median LCP of 6544 ms. These are lab measurements.

## Repeatable checks

1. Each month run the CSV questions in independent US English sessions. Record the answer, named brand, linked page, alternatives and source. Use a separate dated sheet. Distinguish an answer without citations, a Google result without an Overview, and an inaccessible surface. Report mentioned questions and cited questions divided by observed answers for each surface.
2. In PostHog run the discovery landing query after deployment. The report groups visits and unique signup users by first known acquisition, so returning visitors retain their original source. Pageviews without a session ID are reported separately. Validate an organic landing through signup and check the existing signup deduplication. Google referrals may include AI Overviews. An assistant referral requires an identifiable host.
3. In Search Console inspect Build and Demo Studio after recrawl. Record the user canonical and Google selected canonical. Compare 28 day query groups for comparison, validator, USP definition, and USP example searches. Include impressions, clicks, position band and assessment starts from the corresponding landing pages.
4. In edge logs sample the priority product pages and a Startup Pedia guide. Record verified provider, path, HTTP status, challenge response and date. A user agent string alone cannot establish a provider visit. Track providers with no observed requests separately. Compare approved publishable project records against the project sitemap. The daily live check flags an unavailable upstream list.
5. For an independent founder case, use the ICP Builder workflow described in the public HackerNoon interview as a lead. Obtain permission from the founder before identifying them. Request the dated input, anonymized customer profile, interview count, resulting decision and limitations. Give the partner the evidence for their own account. Record their published URL, the tool link and any assistant citations. No customer outcome or endorsement has been assumed.
