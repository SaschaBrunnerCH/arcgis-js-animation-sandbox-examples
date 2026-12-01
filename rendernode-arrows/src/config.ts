// Imported first, before any component registers, so every asset and the basemap setup are set in time.
import esriConfig from "@arcgis/core/config.js";
import { setAssetPath } from "@arcgis/map-components";

const base = new URL("./", document.baseURI);
esriConfig.assetsPath = base.href;
setAssetPath(new URL("map-components/", base));

// The basemap uses the legacy id "gray-vector", which loads without a key or sign-in. To switch to a
// basemap style id such as "arcgis/light-gray", uncomment these lines and set VITE_ARCGIS_API_KEY in .env.
// const apiKey = import.meta.env.VITE_ARCGIS_API_KEY?.trim() || "";
// if (apiKey) {
//   esriConfig.apiKeys.basemapStyles = apiKey;
//   esriConfig.request.useIdentity = false;
// }
