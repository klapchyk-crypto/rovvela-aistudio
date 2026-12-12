import { BedDouble, Building2, Bus, Caravan, FlameKindling, House, SquareParking, Tent, TentTree, TreePine, type LucideIcon } from "lucide-react";
import type { CategoryId } from "../types";

export const CATEGORY_ICON: Record<CategoryId, LucideIcon> = {
  apartment: Building2,
  house: House,
  cottage: TreePine,
  guesthouse: BedDouble,
  glamping: TentTree,
  camping: FlameKindling,
  tent: Tent,
  motorhome: Bus,
  caravan: Caravan,
  rvpark: SquareParking,
};

export function CategoryIcon({ id, className }: { id: CategoryId; className?: string }) {
  const Icon = CATEGORY_ICON[id];
  return <Icon className={className} />;
}
