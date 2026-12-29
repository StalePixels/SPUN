import type { Theme } from "..";

export const nbn: Theme = {
  id: "nbn",
  label: "NextBestNetwork",
  icon: "bi-circle-half",
  modes: ["light", "dark", "auto"],
  // Same cookie as the other NextBestNetwork sites, so the mode follows the user there.
  modeCookie: "NBN-theme",
};
