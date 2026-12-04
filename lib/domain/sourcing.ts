/**
 * Vendor sourcing: from the whole directory, pick the vendors worth asking for THIS purchase.
 * Matches against what the seller sells (`category`), their active marketplace listings, and common
 * Nigerian trade-line groups (e.g. a provisions/supermarket shop matching "Indomie, Peak milk, detergent").
 * Direct specialist word matches outrank trade-group overlaps so niche shops stay first on niche requests,
 * while multi-category and general-merchandise stores are included and still catch broad requests.
 */

export const MAX_SHORTLIST = 8;
/** Fewer matches than this and broad-line merchants are added so a niche item still gets quotes. */
const MIN_SHORTLIST = 3;

export type Sourceable = {
  id: string;
  category: string;
  createdAt: Date;
  listings?: readonly { title: string; category: string }[];
};

const FILLER = new Set(["and", "the", "for", "with", "per", "pcs", "piece", "pieces", "unit", "units", "branded", "custom", "of"]);

function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("es") && /(ch|sh|x|s)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !FILLER.has(w))
    .map(stem);
}

const TRADE_GROUPS: readonly (readonly string[])[] = [
  // Provisions / supermarket / mini-mart / groceries
  [
    "provision", "provisions", "supermarket", "minimart", "mart", "grocery", "groceries", "foodstuff",
    "indomie", "noodle", "noodles", "rice", "beans", "garri", "semovita", "semolina", "milk", "milo",
    "bournvita", "sugar", "salt", "oil", "detergent", "soap", "diaper", "diapers", "pampers", "tissue",
    "toiletries", "toiletry", "drink", "drinks", "water", "snack", "snacks", "biscuit", "biscuits",
    "beverage", "beverages", "cereal", "cornflakes", "spaghetti", "pasta", "seasoning", "maggi",
  ],
  // Perfumes / beauty / cosmetics
  [
    "perfume", "perfumes", "fragrance", "fragrances", "cologne", "spray", "bodyspray", "deodorant",
    "skincare", "cosmetic", "cosmetics", "wig", "wigs", "hair", "cream", "lotion", "beauty", "makeup", "serum",
  ],
  // Fashion / clothing / footwear
  [
    "fashion", "cloth", "clothes", "clothing", "wear", "wears", "shirt", "shirts", "tshirt", "polo",
    "ankara", "asoebi", "fabric", "fabrics", "shoe", "shoes", "sneaker", "sneakers", "bag", "bags",
    "watch", "watches", "jewelry", "jewellery", "tailor", "dress", "dresses", "trouser", "jeans",
    "gown", "abaya", "kaftan", "cap", "caps",
  ],
  // Phones / electronics / solar
  [
    "phone", "phones", "iphone", "samsung", "tecno", "infinix", "redmi", "charger", "powerbank",
    "airpod", "airpods", "earbud", "earbuds", "accessory", "accessories", "laptop", "laptops",
    "electronic", "electronics", "inverter", "solar", "battery", "batteries", "generator", "fan",
    "television", "speaker",
  ],
  // Home / kitchen
  [
    "kitchen", "cookware", "blender", "pot", "pots", "plate", "plates", "flask", "bedsheet",
    "bedsheets", "duvet", "curtain", "curtains", "home", "household", "appliance", "appliances",
    "mattress", "pillow",
  ],
  // Printing / branding / packaging
  [
    "print", "printing", "branding", "banner", "banners", "flyer", "flyers", "sticker", "stickers",
    "souvenir", "souvenirs", "merch", "mug", "mugs", "brochure", "packaging", "nylon", "paperbag", "label",
  ],
  // Building / hardware
  [
    "cement", "paint", "tile", "tiles", "iron", "rod", "plumbing", "electrical", "building",
    "hardware", "wire", "cable", "pipe", "pipes", "roofing", "zinc",
  ],
  // Automobiles / parts / fleet
  [
    "auto", "automobile", "automobiles", "car", "cars", "vehicle", "vehicles", "spare", "spares",
    "part", "parts", "tyre", "tyres", "tire", "tires", "brake", "brakes", "engine", "lubricant", "truck",
  ],
  // Smart gadgets / tech / engineering
  [
    "tech", "technology", "technologies", "gadget", "gadgets", "smart", "smartwatch", "drone",
    "drones", "robotics", "hardware", "software", "engineering", "sensor", "sensors", "iot",
    "server", "servers", "router", "networking", "camera", "cctv", "device", "devices",
  ],
];

const WORD_TO_GROUPS = (() => {
  const map = new Map<string, number[]>();
  for (let gi = 0; gi < TRADE_GROUPS.length; gi++) {
    for (const raw of TRADE_GROUPS[gi] ?? []) {
      const w = stem(raw.toLowerCase());
      const list = map.get(w) ?? [];
      if (!list.includes(gi)) {
        list.push(gi);
        map.set(w, list);
      }
    }
  }
  return map;
})();

const BROAD_MERCHANT_WORDS = new Set(
  ["general", "variety", "supermarket", "minimart", "mart", "merchandise", "wholesale", "multi"].map(stem),
);

function groupsOf(words: Iterable<string>): Set<number> {
  const groups = new Set<number>();
  for (const w of words) {
    const matched = WORD_TO_GROUPS.get(w);
    if (matched) for (const g of matched) groups.add(g);
  }
  return groups;
}

export function shortlist<T extends Sourceable>(contacts: readonly T[], item: string, max = MAX_SHORTLIST): T[] {
  const wanted = new Set(wordsOf(item));
  const wantedGroups = groupsOf(wanted);
  const scored = contacts.map((c) => {
    const profileTags = new Set(wordsOf(c.category));
    const listingText = (c.listings ?? []).map((l) => `${l.title} ${l.category}`).join(" ");
    const listingTags = new Set(wordsOf(listingText));
    let score = 0;
    for (const w of wanted) {
      if (profileTags.has(w)) score += 3;
      else if (listingTags.has(w)) score += 2;
    }
    const vendorGroups = groupsOf([...profileTags, ...listingTags]);
    for (const g of wantedGroups) {
      if (vendorGroups.has(g)) score += 1;
    }
    let broad = false;
    for (const w of profileTags) {
      if (BROAD_MERCHANT_WORDS.has(w)) {
        broad = true;
        break;
      }
    }
    return { c, score, broad };
  });
  const byScore = (a: (typeof scored)[number], b: (typeof scored)[number]) =>
    b.score - a.score || a.c.createdAt.getTime() - b.c.createdAt.getTime();
  const matched = scored.filter((s) => s.score > 0).sort(byScore);
  if (matched.length < MIN_SHORTLIST) {
    for (const g of scored.filter((s) => s.broad && s.score === 0).sort(byScore)) {
      if (matched.length >= MIN_SHORTLIST) break;
      matched.push(g);
    }
  }
  return matched.slice(0, max).map((s) => s.c);
}
