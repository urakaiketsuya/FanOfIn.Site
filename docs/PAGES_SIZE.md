# GitHub Pages size monitoring

Open the **Deploy to GitHub Pages** run summary for the current upload, remaining space, changes from previous successful main deployments and largest contributors. Download the small **pages-size** artifact for the measurements in JSON. Each report is retained for 90 days and can carry forward up to ten previous successful runs after their site archives expire. Failed runs do not become future baselines.

- At **900 MB** the release check warns that at most 100 MB remains.
- An increase of **10 MB** or more since the previous measured deployment triggers an additional warning on deployment.
- At **1,000,000,000 bytes** the release check blocks upload. The deployment job also checks the actual uploaded size before publishing.

Run `npm run release:check` locally to see the estimated compressed size and contributors. Pull requests show these estimates in the Actions summary. GitHub's actual upload size takes priority on deployment. When GitHub metadata is unavailable the report labels the estimate and the size limit still applies.

## Investigating growth

Start with the compressed group changes. Each group is archived separately using the site's tar and DEFLATE settings. They are estimates and may not add up to the upload total. For `data`, `media` and `images`, each subdirectory has its own group and the parent counts only direct files. The individual file list shows uncompressed bytes. A large JSON file may contribute less to the upload than a directory of smaller JPEGs.

Compare the report with the prior revision before changing generated content. Keep published data, routes and share previews intact. A dash in the group change column means the earlier upload had no recorded breakdown.
