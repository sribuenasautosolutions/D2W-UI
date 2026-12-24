/* ==========================================================================
   Boodmo review: which existing D2W vehicle a parsed Boodmo row names exactly.
   Only exact, unique matches are preselected. Anything missing, conflicting or
   ambiguous stops the preselection, and the reviewer chooses. Nothing here saves
   or approves anything.
   ========================================================================== */

/** Lower case, no outer spaces, single inner spaces. "" for a missing value. */
export const normalName = (value) => (value == null ? "" : String(value).trim().replace(/\s+/g, " ").toLowerCase());

const isActive = (entry) => entry?.active !== false && entry?.isActive !== false;

/**
 * The single active entry whose name equals `name`, or a reason why there is none.
 * Returns { match } or { reason }.
 */
export function uniqueByName(entries, name, nameOf, label, extra = () => true) {
  const wanted = normalName(name);
  if (!wanted) return { reason: `The Boodmo row gives no ${label}.` };
  const found = (entries || []).filter((entry) => isActive(entry) && normalName(nameOf(entry)) === wanted && extra(entry));
  if (found.length === 1) return { match: found[0] };
  if (found.length === 0) return { reason: `No active ${label} named "${String(name).trim()}" exists.` };
  return { reason: `${found.length} active ${label}s are named "${String(name).trim()}". Choose one.` };
}

/** Backend enum spelling: "Petrol CNG" and "petrol-cng" become PETROL_CNG. "" when missing. */
export const enumName = (value) => (value == null ? "" : String(value).trim().toUpperCase().replace(/[\s./-]+/g, "_"));

/** The engine code without spaces, upper case. "" when missing. */
const codeOf = (value) => (value == null ? "" : String(value).replace(/\s+/g, "").toUpperCase());

/**
 * Engine capacity in litres, rounded to 0.1 L: "1.2 L", "1.2L", "1197cc", "1197 cc". A bare number counts as litres up
 * to 10 and as cc from 500. Undefined when nothing was given, null when the value cannot be read.
 */
export function litres(value) {
  if (value == null || String(value).trim() === "") return undefined;
  const text = String(value).trim().toLowerCase().replace(",", ".");
  const match = text.match(/^(\d+(?:\.\d+)?)\s*(l|ltr|litre|liter|litres|liters|cc|cm3)?$/);
  if (!match) return null;
  const number = Number(match[1]);
  const unit = match[2];
  let result;
  if (unit === "cc" || unit === "cm3") result = number / 1000;
  else if (unit) result = number;
  else if (number > 0 && number <= 10) result = number;
  else if (number >= 500) result = number / 1000;
  else return null;
  return Math.round(result * 10) / 10;
}

const MATCH = "match";
const DIFFERS = "differs";
const UNCONFIRMED = "unconfirmed";
export const COMPARISON = { MATCH, DIFFERS, UNCONFIRMED };

const yearMonth = (year, month) => (year ? `${month ? String(month).padStart(2, "0") + "." : ""}${year}` : "");

/**
 * Compares the parsed Boodmo row with a D2W variant, line by line. Each line: { key, label, boodmo, d2w, state, blocks }.
 * state: match, differs, or unconfirmed (the Boodmo row gives no value, or a value cannot be read). blocks: the line
 * stops automatic preselection.
 */
export function compareVariant(suggestion, variant) {
  const s = suggestion || {};
  const v = variant || {};
  const lines = [];
  const line = (key, label, boodmo, d2w, state, blocks) => lines.push({ key, label, boodmo, d2w, state, blocks });

  // Exact variant name and type. A missing name never matches; a type matches only when both say the same, both empty included.
  const name = normalName(s.variantName);
  line("variantName", "Variant name", s.variantName, v.variantName,
    !name ? UNCONFIRMED : name === normalName(v.variantName) ? MATCH : DIFFERS, !name || name !== normalName(v.variantName));
  const typeSame = normalName(s.variantType) === normalName(v.variantType);
  line("variantType", "Variant type", s.variantType, v.variantType, typeSame ? MATCH : DIFFERS, !typeSame);

  // Fuel and transmission are required.
  for (const [key, label, boodmo, d2w] of [
    ["fuel", "Fuel", s.fuel, v.fuelType],
    ["transmission", "Transmission", s.transmission, v.transmission],
  ]) {
    const wanted = enumName(boodmo);
    const state = !wanted ? UNCONFIRMED : wanted === enumName(d2w) ? MATCH : DIFFERS;
    line(key, label, boodmo, d2w, state, state !== MATCH);
  }

  // Engine capacity and code: a value the row gives must agree. A value it does not give is only "not confirmed".
  const wantedLitres = litres(s.engineCapacity);
  const haveLitres = litres(v.engineCapacity);
  let capacityState;
  if (wantedLitres === undefined) capacityState = UNCONFIRMED;
  else if (wantedLitres === null || haveLitres === null) capacityState = UNCONFIRMED; // cannot be read: ambiguous
  else capacityState = wantedLitres === haveLitres ? MATCH : DIFFERS;
  line("engineCapacity", "Engine capacity", s.engineCapacity, v.engineCapacity, capacityState,
    wantedLitres !== undefined && capacityState !== MATCH);

  const wantedCode = codeOf(s.engineCode);
  const codeState = !wantedCode ? UNCONFIRMED : wantedCode === codeOf(v.engineCode) ? MATCH : DIFFERS;
  line("engineCode", "Engine code", s.engineCode, v.engineCode, codeState, Boolean(wantedCode) && codeState !== MATCH);

  // Shown for the reviewer only; they never stop the preselection and nothing is changed.
  const informational = (key, label, boodmo, d2w) => {
    const a = normalName(boodmo);
    line(key, label, boodmo, d2w, !a ? UNCONFIRMED : a === normalName(d2w) ? MATCH : DIFFERS, false);
  };
  informational("start", "Start (month.year)", yearMonth(s.startYear, s.startMonth), yearMonth(v.variantStartYear, v.variantStartMonth));
  informational("end", "End (month.year)", yearMonth(s.endYear, s.endMonth), yearMonth(v.variantEndYear, v.variantEndMonth));
  informational("powerHp", "Horsepower", s.powerHp, v.enginePowerHp);

  return lines;
}

/**
 * The variant to preselect among the generation's variants: { match } when exactly one active variant passes every
 * blocking comparison, otherwise { reason }.
 */
export function preselectVariant(suggestion, variants) {
  const active = (variants || []).filter(isActive);
  if (active.length === 0) return { reason: "The generation has no active variant." };
  if (!normalName(suggestion?.variantName)) return { reason: "The Boodmo row gives no variant name." };
  const passing = active.filter((variant) => !compareVariant(suggestion, variant).some((entry) => entry.blocks));
  if (passing.length === 1) return { match: passing[0] };
  if (passing.length > 1) return { reason: `${passing.length} variants match equally. Choose one.` };
  const sameName = active.filter((variant) => normalName(variant.variantName) === normalName(suggestion.variantName));
  if (sameName.length === 0) return { reason: `No active variant named "${String(suggestion.variantName).trim()}" exists in this generation.` };
  const named = `${sameName.length === 1 ? "A variant" : `${sameName.length} variants`} named "${String(suggestion.variantName).trim()}"`;
  return {
    reason: `${named} ${sameName.length === 1 ? "exists" : "exist"}, but the variant type, fuel, transmission or engine`
      + " does not agree or cannot be confirmed. Compare and choose.",
  };
}

/**
 * The vehicles a reviewer may choose from when no variant matches exactly: every active variant of the row's make and
 * model, fewest differences first. { candidates: [{ variant, generation, differences }] } or { reason } when the make or
 * model itself is not known. Nothing here is chosen for the reviewer.
 */
export async function findCandidates(suggestion, loaders) {
  const s = suggestion || {};
  const make = uniqueByName(await loaders.makes(), s.make, (m) => m.makeName ?? m.name, "make");
  if (!make.match) return make;
  const model = uniqueByName(await loaders.models(make.match.id), s.model, (m) => m.modelName ?? m.name, "model");
  if (!model.match) return model;
  const generations = (await loaders.generations(model.match.id)).filter(isActive);
  const lists = await Promise.all(generations.map(async (generation) =>
    (await loaders.variants(generation.id)).filter(isActive).map((variant) => ({
      variant, generation, differences: differencesOf(s, variant, generation),
    }))));
  const candidates = lists.flat().sort((a, b) => a.differences.length - b.differences.length);
  return candidates.length ? { candidates } : { reason: "This model has no active variant." };
}

/** What a reviewer must check before linking a row to this variant: every line that differs, the generation included. */
export function differencesOf(suggestion, variant, generation) {
  const s = suggestion || {};
  const lines = compareVariant(s, variant).filter((line) => line.state === DIFFERS);
  if (generation) {
    const wanted = s.generationName ? `${String(s.generationName).trim()}${s.facelift ? " facelift" : ""}` : "";
    const have = `${generation.generationName ?? ""}${generation.facelift ? " facelift" : ""}`;
    if (wanted && normalName(wanted) !== normalName(have)) {
      lines.unshift({ key: "generation", label: "Generation", boodmo: wanted, d2w: have, state: DIFFERS, blocks: true });
    }
  }
  return lines;
}

/**
 * The one existing variant a parsed row names exactly, walking make, model, generation and variant: { match } or
 * { reason }. loaders: { makes(), models(makeId), generations(modelId), variants(generationId) }, each a promise.
 */
export async function findExactVariant(suggestion, loaders) {
  const s = suggestion || {};
  const make = uniqueByName(await loaders.makes(), s.make, (m) => m.makeName ?? m.name, "make");
  if (!make.match) return make;
  const model = uniqueByName(await loaders.models(make.match.id), s.model, (m) => m.modelName ?? m.name, "model");
  if (!model.match) return model;
  const facelift = Boolean(s.facelift);
  const generation = uniqueByName(await loaders.generations(model.match.id), s.generationName, (g) => g.generationName,
    facelift ? "facelift generation" : "generation", (g) => Boolean(g.facelift) === facelift);
  if (!generation.match) return generation;
  return preselectVariant(s, await loaders.variants(generation.match.id));
}
