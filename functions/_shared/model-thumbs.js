// Public Printables preview images. Model files stay on Printables; these are cover images only.
export const MODEL_THUMBS = {
  "34889": "https://media.printables.com/media/prints/34889/images/344759_4de0f33c-b413-45b3-a4e6-d5870aced6d7/thumbs/cover/1200x630/png/large_display_karcher_hose_adapter_-_machine_side.png",
  "147035": "https://media.printables.com/media/prints/147035/images/1386397_64dd7be4-6a2b-407a-b6db-d129b338b355/thumbs/cover/1200x630/jpg/20220305_155244.jpg"
};

export function modelThumb(id) {
  const url = MODEL_THUMBS[String(id || "")];
  return url && /^https:\/\/media\.printables\.com\//i.test(url) ? url : "";
}
