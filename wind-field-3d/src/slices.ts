import type { DimensionalDefinitionProperties } from "@arcgis/core/layers/support/DimensionalDefinition.js";

const months = {
  1: { label: "January", serviceSliceId: 0 },
  7: { label: "July", serviceSliceId: 24 },
} as const;

export type Month = keyof typeof months;
export const initialMonth: Month = 1;
const pressurePa = 17_500;

// excerpt:start
export function windSlice(month: Month) {
  const { label, serviceSliceId } = months[month];
  // StdTime is a month number, not a timestamp or a REST slice ID.
  const dimensions = [
    { variableName: "Vector-MagDir", dimensionName: "StdPressure", values: [pressurePa], isSlice: true },
    { variableName: "Vector-MagDir", dimensionName: "StdTime", values: [month], isSlice: true },
  ] satisfies DimensionalDefinitionProperties[];

  return {
    month,
    serviceSliceId,
    label: `${label} monthly average`,
    pressure: `${pressurePa / 100} hPa`,
    dimensions,
  };
}
// excerpt:end

export type WindSlice = ReturnType<typeof windSlice>;
