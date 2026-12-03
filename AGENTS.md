# Working on the animation examples

Each example is a standalone Vite project. Use Node.js 24.11 or newer and
pnpm 12.23.0. Enable Corepack, then run these commands inside the example
directory, not at the repository root:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

Run `pnpm test` when the example provides it. If your bundled Corepack does
not support pnpm 12, use `npx --yes pnpm@12.23.0` in place of `pnpm`.

- Keep the exact ArcGIS Maps SDK for JavaScript 5.2.x version pinned in
  `package.json` and `pnpm-lock.yaml`.
- Use the SDK and components' default
  [CDN asset paths](https://developers.arcgis.com/javascript/latest/working-with-assets/).
  Do not copy SDK asset directories into builds. Match the Core theme URL in
  `index.html` to the installed `@arcgis/core` version.
- Keep the data attribution in the example README. Route and rail geometry
  traced from OpenStreetMap remains under ODbL.
- Never add API keys or set a global `esriConfig.apiKey`.

## Shared example UI (Crowd Time Snapshots pilot)

Use the [light stylesheet](shared/example-theme.css) for the pilot. Keep a
byte-identical copy as `src/example-theme.css` inside the example, import it
from the local stylesheet, and list it in `example.json`. Check equality with
`cmp` when adopting or updating it. Do not import from outside the example:
the catalog and online editor stage it as a self-contained project.

Use this shell order and keep the view, controls, status, and credits visible:

```html
<body class="demo-page">
  <main class="demo-shell">
    <header class="demo-heading">Title and purpose</header>
    <arcgis-scene class="demo-view"></arcgis-scene>
    <section class="demo-panel">Controls and status</section>
    <footer class="demo-credit">Credits and interpretation notes</footer>
  </main>
</body>
```

Keep the neutral surfaces, blue action accents, visible keyboard focus, and
text labels for states. Technique-specific controls and map symbology may vary.
Use Play/Pause/Reset only where the technique supports those actions. Let
controls wrap and give the view the remaining space. Check desktop and portrait
at the actual embed size, including scrollbars inside widgets and overlays that
can cover attribution. Do not hide UI or clip the demo to make it fit.

## Metadata

`example.json` contains the directory `id`, title, summary, location, and the
`view`, `technique`, `useCase`, and `dataType` facets. `understand` explains
the approach, data, time, and what to change. `notices` lists cautions and
context. `motion` (optional) says in words what you see moving, for readers
who cannot watch the animation, and `avoidWhen` (optional) says when to choose
a different example or technique. Keep both true to the running example when
you change it. `files` lists the example's source and test files, and `excerpt` names
the listed TypeScript file that contains the excerpt markers. See
[example.schema.json](example.schema.json) for the exact structure. Catalog
posters, videos, and Learn topic links are not example metadata.
