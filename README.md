# Cloud Career Dashboard

Notion-backed dashboard for tracking cloud engineering roles, skills and learning progress. Hosted on Vercel.

## Setup

1. In Vercel, import this repository with the **Other** framework preset.
2. Add `NOTION_TOKEN`, `NOTION_JOBS_ID`, `NOTION_SKILLS_ID`, `NOTION_TECH_ID`, `NOTION_COMPANIES_ID`, `NOTION_INTERVIEWS_ID`, `NOTION_ROADMAP_ID` as server-side environment variables.
3. Add `DASHBOARD_PASSWORD` to protect private Notion content. Do not expose secrets using a `VITE_` or `NEXT_PUBLIC_` prefix.
4. Redeploy and open the Vercel URL; use the Notion Embed block to embed the URL.

The server-side Notion API integration must be granted read access to the underlying databases.

https://vercel.com/cloud-career-dashboard
