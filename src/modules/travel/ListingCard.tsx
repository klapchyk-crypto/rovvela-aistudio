import { Link } from "@tanstack/react-router";
import { Heart, MapPin, Star, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { CATEGORY_MAP } from "@/modules/shared/catalog";
import { money } from "@/modules/shared/format";
import { toggleFavorite, useApp } from "@/modules/shared/store";
import type { Listing } from "@/modules/shared/types";

export function FavButton({ id, className }: { id: string; className?: string }) {
  const app = useApp();
  const on = app.favorites.includes(id);
  return (
    <button
      type="button"
      aria-label={on ? "Прибрати з обраного" : "Додати до обраного"}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(id);
      }}
      className={cn(
        "glass grid size-9 place-items-center rounded-full transition-transform active:scale-90",
        className,
      )}
    >
      <Heart className={cn("size-4 transition-colors", on && "fill-ember text-ember")} />
    </button>
  );
}

export function ListingCard({ listing, eager = false }: { listing: Listing; eager?: boolean }) {
  const app = useApp();
  const def = CATEGORY_MAP[listing.category];
  const region = app.regions.find((r) => r.id === listing.region)?.name ?? "";
  const reviews = app.reviews.filter((r) => r.listingId === listing.id && r.status !== "hidden");
  const displayRating =
    listing.rating > 0 && listing.reviewsCount >= reviews.length
      ? listing.rating
      : reviews.length > 0
        ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10
        : 0;
  return (
    <Link
      to="/listing/$id"
      params={{ id: listing.id }}
      className="group relative flex animate-rise flex-col overflow-hidden rounded-xl border bg-card shadow-(--shadow-card) transition-shadow hover:shadow-(--shadow-float)"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-secondary">
        <img
          src={listing.photos[0]}
          alt={listing.title}
          width={1400}
          height={933}
          loading={eager ? "eager" : "lazy"}
          className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
        />
        <span className="glass absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-xs font-medium">
          {def.label}
        </span>
        {(listing.isTest || listing.isDemo || listing.status === "demo") && (
          <span
            className={cn(
              "absolute bottom-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium shadow-sm backdrop-blur-sm",
              listing.isTest
                ? "bg-amber-500/90 text-amber-950"
                : "bg-ink/75 text-ink-foreground",
            )}
          >
            {listing.isTest ? "TEST" : "Демонстраційне оголошення"}
          </span>
        )}
        <FavButton id={listing.id} className="absolute right-2.5 top-2.5" />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
          <h3 className="truncate font-sans text-[15px] font-semibold tracking-normal">
            {listing.title}
          </h3>
          {displayRating > 0 && (
            <span className="tabular flex items-center gap-1 text-sm font-medium">
              <Star className="size-3.5 fill-ember text-ember" />
              {displayRating.toFixed(1)}
            </span>
          )}
        </div>
        <p className="flex items-center gap-1 truncate text-sm text-muted-foreground">
          <MapPin className="size-3.5 shrink-0" />
          <span className="truncate">
            {listing.city}, {region} обл.
          </span>
        </p>
        <div className="mt-auto flex items-end justify-between pt-2">
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Users className="size-3.5" />
            до {listing.guests}
          </span>
          <span className="text-sm">
            <span className="tabular font-display text-lg font-semibold">
              {money(listing.price, listing.currency)}
            </span>{" "}
            <span className="text-muted-foreground">{def.unit}</span>
          </span>
        </div>
      </div>
    </Link>
  );
}
