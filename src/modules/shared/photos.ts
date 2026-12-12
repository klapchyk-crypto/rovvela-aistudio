import apartment from "@/assets/images/photo_apartment_1797012146191.jpg";
import bedroom from "@/assets/images/photo_bedroom_1797012158766.jpg";
import camping from "@/assets/images/photo_camping_1797012146543.jpg";
import caravan from "@/assets/images/photo_caravan_1797012158224.jpg";
import cottage from "@/assets/images/photo_cottage_1797012145716.jpg";
import firepit from "@/assets/images/photo_firepit_1797012159798.jpg";
import glamping from "@/assets/images/photo_glamping_1797012146415.jpg";
import guesthouse from "@/assets/images/photo_guesthouse_1797012145834.jpg";
import house from "@/assets/images/photo_house_1797012145723.jpg";
import kitchen from "@/assets/images/photo_kitchen_1797012158296.jpg";
import motorhome from "@/assets/images/photo_motorhome_1797012157500.jpg";
import rvpark from "@/assets/images/photo_rvpark_1797012159113.jpg";
import tent from "@/assets/images/photo_tent_1797012147049.jpg";
import terrace from "@/assets/images/photo_terrace_1797012158998.jpg";
import type { CategoryId } from "./types";

/** Illustrative photos generated for the prototype — one cover per category. */
export const COVER: Record<CategoryId, string> = {
  apartment,
  house,
  cottage,
  guesthouse,
  glamping,
  camping,
  tent,
  motorhome,
  caravan,
  rvpark,
};

const DEMO_ASSET_MAP: Record<string, string> = {
  apartment,
  bedroom,
  camping,
  caravan,
  cottage,
  firepit,
  glamping,
  guesthouse,
  house,
  kitchen,
  motorhome,
  rvpark,
  tent,
  terrace,
};

const INDOOR = [bedroom, kitchen, terrace, firepit];
const OUTDOOR = [firepit, terrace, camping, tent];
const INDOOR_CATS: CategoryId[] = ["apartment", "house", "cottage", "guesthouse", "glamping"];

export function galleryFor(category: CategoryId, index: number): string[] {
  const pool = INDOOR_CATS.includes(category)
    ? category === "apartment"
      ? [bedroom, kitchen]
      : INDOOR
    : OUTDOOR.filter((u) => u !== COVER[category]);
  const shift = index % pool.length;
  return [COVER[category], ...pool.slice(shift), ...pool.slice(0, shift)];
}

/**
 * Resolves logical `rovela-demo://<key>` URLs stored in Supabase `listing_photos`
 * to bundled Vite asset URLs while leaving real Supabase Storage HTTPS URLs intact.
 */
export function resolveListingPhotoUrl(url: string, fallbackCategory?: CategoryId): string {
  if (url.startsWith("rovela-demo://")) {
    const key = url.slice("rovela-demo://".length).toLowerCase();
    return DEMO_ASSET_MAP[key] ?? (fallbackCategory ? COVER[fallbackCategory] : apartment);
  }
  return url;
}
