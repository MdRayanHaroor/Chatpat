"use client";
import type { Workbook, Worksheet, CellValue } from "exceljs";
import type { Diet } from "./types";

export type MenuRow = {
  id: string; category_id: string; name: string; description: string; price: number; diet: Diet; spice: number;
  emoji: string; image_url: string; available: boolean; popular: boolean; sort: number;
};
export type Category = { id: string; name: string; emoji: string; sort: number };

/** One spreadsheet row. `undefined` means the cell was blank, so an existing dish keeps its value. */
export type ImportRow = {
  line: number; category: string; name: string; price?: number; diet?: Diet; spice?: number; description?: string;
  emoji?: string; available?: boolean; popular?: boolean; imageUrl?: string; picture?: Blob; existing?: MenuRow;
};
export type ImportPlan = { add: ImportRow[]; update: ImportRow[]; newCategories: string[]; problems: string[]; notes: string[] };

const MAX_ROWS = 500;
const DIET: Record<string, Diet> = { veg: "veg", vegetarian: "veg", egg: "egg", eggetarian: "egg", nonveg: "nonveg", nonvegetarian: "nonveg" };
const DIET_LABEL: Record<Diet, string> = { veg: "Veg", egg: "Egg", nonveg: "Non-veg" };
const SPICE = ["None", "Mild", "Medium", "Hot"];

const COLUMNS = [
  { key: "category", header: "Category *", width: 20, help: "Required. The menu section, like Starters. A new name creates a new section." },
  { key: "name", header: "Dish name *", width: 30, help: "Required. A dish with the same name is updated. A new name is added." },
  { key: "price", header: "Price (₹) *", width: 13, help: "Required for new dishes. Rupees, like 250 or 99.50." },
  { key: "diet", header: "Type", width: 12, help: "Veg, Egg or Non-veg. New dishes are Veg if left blank.", list: ["Veg", "Egg", "Non-veg"] },
  { key: "spice", header: "Spice", width: 12, help: "None, Mild, Medium or Hot.", list: SPICE },
  { key: "description", header: "Description", width: 44, help: "Up to 200 letters." },
  { key: "available", header: "Available", width: 12, help: "Yes or No. No shows the dish as sold out.", list: ["Yes", "No"] },
  { key: "popular", header: "Favourite", width: 12, help: "Yes puts it under Everyone's favourites.", list: ["Yes", "No"] },
  { key: "emoji", header: "Emoji", width: 9, help: "Shown when a dish has no photo." },
  { key: "image", header: "Image", width: 26, help: "Optional. Insert a picture over the cell (Insert > Pictures > Place over Cells), or paste a link starting with https://" },
] as const;
type Key = (typeof COLUMNS)[number]["key"];

const same = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const load = async () => { const m = await import("exceljs"); return (m.default ?? m) as unknown as { Workbook: new () => Workbook }; };

/** Blank template, or the current menu ready to edit and import again. */
export async function menuWorkbook(cats: Category[] = [], items: MenuRow[] = []) {
  const { Workbook } = await load();
  const book = new Workbook();
  const sheet = book.addWorksheet("Menu", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = COLUMNS.map((c) => ({ key: c.key, header: c.header, width: c.width }));
  sheet.getRow(1).height = 24;
  sheet.getRow(1).eachCell((cell, n) => {
    const required = COLUMNS[n - 1].header.endsWith("*");
    cell.font = { bold: true, color: { argb: required ? "FFFFFFFF" : "FF2A1533" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: required ? "FFD7263D" : "FFFFB200" } };
    cell.alignment = { vertical: "middle" };
  });
  const names = new Map(cats.map((c) => [c.id, c.name]));
  for (const c of cats) for (const i of items.filter((x) => x.category_id === c.id)) {
    sheet.addRow({ category: names.get(i.category_id), name: i.name, price: i.price / 100, diet: DIET_LABEL[i.diet], spice: SPICE[i.spice], description: i.description, available: i.available ? "Yes" : "No", popular: i.popular ? "Yes" : "No", emoji: i.emoji, image: i.image_url });
  }
  COLUMNS.forEach((c, n) => {
    if (!("list" in c)) return;
    for (let r = 2; r <= MAX_ROWS + 1; r++) sheet.getCell(r, n + 1).dataValidation = { type: "list", allowBlank: true, formulae: [`"${c.list.join(",")}"`], showErrorMessage: true, errorTitle: "Pick from the list", error: `Use ${c.list.join(", ")}` };
  });
  sheet.getColumn("price").numFmt = "0.00";

  const help = book.addWorksheet("How to fill this in");
  help.columns = [{ width: 18 }, { width: 100 }];
  help.addRow(["Column", "What to put there"]).font = { bold: true };
  for (const c of COLUMNS) help.addRow([c.header, c.help]);
  help.addRow([]);
  help.addRow(["Updating", "Blank cells never erase anything. A dish you already have keeps its old value for any cell you leave empty."]);
  help.addRow(["Removing", "Dishes missing from this file stay on your menu. Delete them on the Menu page."]);
  return new Blob([await book.xlsx.writeBuffer() as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function text(v: CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("").trim();
    if ("hyperlink" in v) return String(v.hyperlink ?? "").trim() || text(v.text as CellValue);
    if ("result" in v) return text(v.result as CellValue);
    return "";
  }
  return String(v).trim();
}
/** For a normal text cell the label matters, not the link behind it. */
const label = (v: CellValue) => (v && typeof v === "object" && "hyperlink" in v ? text(v.text as CellValue) : text(v));
const isError = (v: CellValue) => Boolean(v && typeof v === "object" && ("error" in v || ("result" in v && v.result && typeof v.result === "object" && "error" in v.result)));

/** Read the file and work out what would change. Nothing is saved here. */
export async function readMenu(file: File, cats: Category[], items: MenuRow[]): Promise<ImportPlan> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Please choose an .xlsx file. In Excel, use Save As and pick Excel Workbook");
  if (file.size > 40 * 1024 * 1024) throw new Error("That file is over 40 MB. Split it, or use smaller pictures");
  const { Workbook } = await load();
  const book = new Workbook();
  try { await book.xlsx.load(await file.arrayBuffer()); } catch { throw new Error("We couldn't open that file. Save it again as .xlsx and retry"); }

  // find the sheet by its headings, so renamed sheets and moved columns still work
  let sheet: Worksheet | undefined;
  let at = new Map<Key, number>();
  const plain = (s: string) => s.toLowerCase().replace(/\(.*?\)|[^a-z]/g, "");
  for (const s of book.worksheets) {
    const found = new Map<Key, number>();
    s.getRow(1).eachCell((cell, n) => { const c = COLUMNS.find((x) => plain(x.header) === plain(label(cell.value))); if (c && !found.has(c.key)) found.set(c.key, n); });
    if (found.has("category") && found.has("name") && found.has("price")) { sheet = s; at = found; break; }
  }
  if (!sheet) throw new Error("The first row needs the headings Category, Dish name and Price. Download the template to get them right");

  const pictures = new Map<number, Blob>();
  for (const p of sheet.getImages()) {
    // the centre of the picture decides its row, so one that slightly overlaps a border still lands correctly
    const top = p.range.tl.nativeRow, bottom = p.range.br ? p.range.br.nativeRow : top;
    const line = Math.floor((top + bottom) / 2) + 1;
    const media = book.getImage(Number(p.imageId));
    if (media?.buffer && !pictures.has(line)) pictures.set(line, new Blob([media.buffer as unknown as BlobPart], { type: `image/${media.extension === "jpeg" ? "jpeg" : media.extension}` }));
  }

  const plan: ImportPlan = { add: [], update: [], newCategories: [], problems: [], notes: [] };
  const catName = new Map(cats.map((c) => [c.id, same(c.name)]));
  const knownCats = new Set(catName.values());
  const seen = new Map<string, number>();
  let rows = 0, cellPictures = 0;

  for (let line = 2; line <= sheet.rowCount; line++) {
    const row = sheet.getRow(line);
    const raw = (k: Key) => (at.has(k) ? row.getCell(at.get(k)!).value : null);
    const get = (k: Key) => label(raw(k));
    const category = get("category").replace(/\s+/g, " "), name = get("name").replace(/\s+/g, " ");
    if (!COLUMNS.some((c) => get(c.key)) && !pictures.has(line)) continue;
    if (++rows > MAX_ROWS) { plan.problems.push(`Only ${MAX_ROWS} dishes can be imported at once. Split the file into smaller ones.`); break; }

    const bad: string[] = [];
    const out: ImportRow = { line, category, name, picture: pictures.get(line) };
    if (!category) bad.push("category is missing"); else if (category.length > 40) bad.push("category is longer than 40 letters");
    if (!name) bad.push("dish name is missing"); else if (name.length > 60) bad.push("dish name is longer than 60 letters");

    if (name) {
      const matches = items.filter((i) => same(i.name) === same(name));
      out.existing = matches.find((i) => catName.get(i.category_id) === same(category)) ?? (matches.length === 1 ? matches[0] : undefined);
      const key = out.existing?.id ?? `${same(category)}|${same(name)}`;
      if (seen.has(key)) bad.push(`"${name}" is already on row ${seen.get(key)}`); else seen.set(key, line);
    }
    const price = get("price").replace(/[₹,\s]|rs\.?/gi, "");
    if (price) {
      const paise = Math.round(Number(price) * 100);
      if (!Number.isFinite(paise) || paise < 0 || paise > 10_000_000) bad.push(`price "${get("price")}" is not a valid amount`); else out.price = paise;
    } else if (!out.existing && name) bad.push("price is missing");

    const diet = get("diet");
    if (diet) { out.diet = DIET[plain(diet)]; if (!out.diet) bad.push(`type "${diet}" should be Veg, Egg or Non-veg`); }
    const spice = get("spice");
    if (spice) { const n = /^[0-3]$/.test(spice) ? Number(spice) : SPICE.findIndex((s) => same(s) === same(spice)); if (n < 0) bad.push(`spice "${spice}" should be ${SPICE.join(", ")}`); else out.spice = n; }
    for (const k of ["available", "popular"] as const) {
      const v = same(get(k));
      if (v) { if (["yes", "y", "true", "1"].includes(v)) out[k] = true; else if (["no", "n", "false", "0"].includes(v)) out[k] = false; else bad.push(`${k === "popular" ? "favourite" : k} "${get(k)}" should be Yes or No`); }
    }
    const description = get("description");
    if (description.length > 200) bad.push("description is longer than 200 letters"); else if (description) out.description = description;
    const emoji = get("emoji");
    if ([...emoji].length > 16) bad.push("emoji should be a single picture"); else if (emoji) out.emoji = emoji;
    const link = text(raw("image"));
    if (isError(raw("image"))) cellPictures++;
    else if (link && !out.picture) { if (link === out.existing?.image_url || /^https:\/\/\S+$/i.test(link)) out.imageUrl = link; else bad.push("image should be a picture or a link starting with https://"); }

    if (bad.length) { plan.problems.push(`Row ${line}: ${bad.join(", ")}.`); continue; }
    if (!knownCats.has(same(category))) { knownCats.add(same(category)); plan.newCategories.push(category); }
    (out.existing ? plan.update : plan.add).push(out);
  }
  if (!rows) throw new Error("There are no dishes in that file yet");
  if (cellPictures) plan.notes.push(`${cellPictures === 1 ? "1 picture is" : `${cellPictures} pictures are`} placed inside a cell, which can't be read. In Excel, right-click the picture and choose Place over Cells. The rest can still be imported.`);
  return plan;
}
