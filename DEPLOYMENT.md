# Deployment notes

## Build

Run `npm ci`, `npm test` and `npm run build`. Vercel can use the Vite configuration in vercel.json. Netlify uses netlify.toml and publishes dist.

## Data and paper catalog

Student profiles, attempts, imported questions and PDFs currently live in each browser's IndexedDB. They are not part of this Git repository and do not synchronize across devices. Export a backup from Settings before changing browsers or clearing local data.

The workspace PDF catalog is provided by Vite's local middleware. Static Vercel and Netlify deployments do not run that middleware. Students can still use browser-based PDF upload and extraction, but the bundled workspace catalog requires a hosted catalog implementation before it can work online. A shared database and hosted student accounts also remain future work.

The CATPYQ and GATEPYQ directories contain source documents supplied for local use. Confirm publication rights before making any of them publicly downloadable. The GATE 2K27 folder is intentionally excluded from version control because it includes unrelated preparation and application documents.

## Release checklist

- Verify the build and tests.
- Decide which papers may be published and review their extraction and answer keys.
- Test the deployed site with a fresh browser profile and a sample CBT.
- Plan shared data storage and an independent privacy and security review before onboarding real students.
