export const skins = ["obsidian", "xerox", "swiss"] as const;
export type Skin = (typeof skins)[number];
