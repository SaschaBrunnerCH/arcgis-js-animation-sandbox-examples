import esriConfig from "@arcgis/core/config.js";

esriConfig.assetsPath = new URL("./", document.baseURI).href;
esriConfig.request.useIdentity = false;
