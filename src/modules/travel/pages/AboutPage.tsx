import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  Compass,
  HeartHandshake,
  Home,
  Map as MapIcon,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import heroCarpathiansImg from "@/assets/images/about_hero_carpathians_1797026087617.jpg";
import whatIsRovelaImg from "@/assets/images/about_what_is_rovela_1797026089274.jpg";
import ukraineLakesImg from "@/assets/images/about_ukraine_lakes_1797026089096.jpg";
import ukraineVillageImg from "@/assets/images/about_ukraine_village_1797026087561.jpg";
import hostRetreatImg from "@/assets/images/about_host_retreat_1797026088163.jpg";
import finaleSunsetImg from "@/assets/images/about_finale_sunset_1797026088235.jpg";
import catCottageImg from "@/assets/images/photo_cottage_1797012145716.jpg";
import catApartmentImg from "@/assets/images/photo_apartment_1797012146191.jpg";
import catGuesthouseImg from "@/assets/images/photo_guesthouse_1797012145834.jpg";
import catGlampingImg from "@/assets/images/photo_glamping_1797012146415.jpg";
import catTentImg from "@/assets/images/photo_tent_1797012147049.jpg";
import catMotorhomeImg from "@/assets/images/photo_motorhome_1797012157500.jpg";
import catCaravanImg from "@/assets/images/photo_caravan_1797012158224.jpg";
import catRvparkImg from "@/assets/images/photo_rvpark_1797012159113.jpg";
import ukraineHouseImg from "@/assets/images/photo_house_1797012145723.jpg";
import ukraineCampingImg from "@/assets/images/photo_camping_1797012146543.jpg";
import missionTerraceImg from "@/assets/images/photo_terrace_1797012158998.jpg";
import missionFirepitImg from "@/assets/images/photo_firepit_1797012159798.jpg";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Logo } from "@/modules/shared/ui/primitives";
import { RoleMenu } from "@/modules/shared/ui/role-menu";

interface AboutCategoryCard {
  id: string;
  catParam: string;
  title: string;
  description: string;
  image: string;
  alt: string;
}

export const ABOUT_CATEGORIES: AboutCategoryCard[] = [
  {
    id: "cottages",
    catParam: "cottage",
    title: "Будинки та котеджі",
    description: "Дерев'яні шале в горах і затишні котеджі для відпочинку з родиною чи друзями.",
    image: catCottageImg,
    alt: "Дерев'яний котедж серед карпатського лісу",
  },
  {
    id: "apartments",
    catParam: "apartment",
    title: "Квартири та апартаменти",
    description: "Стильні міські простори в історичних центрах і тихих кварталах України.",
    image: catApartmentImg,
    alt: "Світлі сучасні апартаменти для міських подорожей",
  },
  {
    id: "guesthouses",
    catParam: "guesthouse",
    title: "Садиби та гостьові будинки",
    description: "Щира українська гостинність, домашній затишок і справжня атмосфера регіону.",
    image: catGuesthouseImg,
    alt: "Затишна садиба та гостьовий будинок з подвір'ям",
  },
  {
    id: "glamping",
    catParam: "glamping",
    title: "Глемпінги та кемпінги",
    description: "Комфорт сучасного житла посеред лісів, полонин та під зоряним небом.",
    image: catGlampingImg,
    alt: "Глемпінг-купол на природі на заході сонця",
  },
  {
    id: "tents",
    catParam: "tent",
    title: "Наметові місця",
    description: "Перевірені природні галявини біля річок, озер і гірських маршрутів.",
    image: catTentImg,
    alt: "Намет на зеленій гірській галявині зранку",
  },
  {
    id: "motorhomes",
    catParam: "motorhome",
    title: "Автодоми та кемпери",
    description: "Свобода руху без прив'язки до одного місця — відкривай нові горизонти щодня.",
    image: catMotorhomeImg,
    alt: "Сучасний автодім на мальовничій дорозі",
  },
  {
    id: "caravans",
    catParam: "caravan",
    title: "Каравани та причепи",
    description: "Затишні мобільні простори біля води або в дорозі для незабутньої мандрівки.",
    image: catCaravanImg,
    alt: "Караван-причіп для сімейної подорожі біля озера",
  },
  {
    id: "rvparks",
    catParam: "rvpark",
    title: "Паркування для автодомів",
    description: "Облаштовані стоянки з електрикою, водою та зручним заїздом уздовж маршрутів.",
    image: catRvparkImg,
    alt: "Облаштований майданчик для паркування автодомів",
  },
];

function Reveal({
  children,
  className,
  delayMs = 0,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      return;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced) return;

    const rect = el.getBoundingClientRect();
    if (rect.top > window.innerHeight * 0.95) {
      setVisible(false);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={cn(
        "transition-all duration-700 ease-out will-change-[opacity,transform]",
        visible ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Navigation Header — cohesive with ROVELA NEXT */}
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Logo sub="TRAVEL" />

          <nav
            aria-label="Розділи сторінки Про нас"
            className="hidden items-center gap-6 text-sm font-medium text-muted-foreground lg:flex"
          >
            <a href="#what-is-rovela" className="transition-colors hover:text-foreground">
              Про платформу
            </a>
            <a href="#travel-world" className="transition-colors hover:text-foreground">
              Формати відпочинку
            </a>
            <a href="#discover-ukraine" className="transition-colors hover:text-foreground">
              Відкрий Україну
            </a>
            <a href="#for-hosts" className="transition-colors hover:text-foreground">
              Для власників
            </a>
            <a href="#mission" className="transition-colors hover:text-foreground">
              Місія
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-9 rounded-lg px-3.5">
              <Link to="/">
                <MapIcon className="size-4" />
                <span>До карти</span>
              </Link>
            </Button>
            <RoleMenu compact />
          </div>
        </div>
      </header>

      <main>
        {/* 1. HERO SECTION */}
        <section className="relative flex min-h-[84dvh] items-end overflow-hidden bg-ink">
          <img
            src={heroCarpathiansImg}
            alt="Дерев'яний будинок серед туманних схилів українських Карпат на світанку"
            referrerPolicy="no-referrer"
            className="absolute inset-0 size-full object-cover object-center"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/45 to-ink/25"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-r from-ink/75 via-ink/25 to-transparent"
          />

          <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-16 pt-28 sm:px-6 sm:pb-24 lg:px-8">
            <div className="max-w-3xl animate-rise">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-ember">
                ROVVELA · Україна
              </p>
              <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.06] tracking-tight text-ink-foreground sm:text-5xl lg:text-6xl">
                ROVVELA — відкривай Україну по-новому
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-foreground/85 sm:text-lg lg:text-xl">
                Знаходь особливі місця, відкривай нові маршрути та подорожуй по-своєму
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button
                  asChild
                  size="lg"
                  className="h-12 rounded-lg bg-ember px-6 text-sm font-semibold text-ember-foreground hover:bg-ember/90 sm:text-base"
                >
                  <Link to="/">
                    Знайти місце для відпочинку
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="h-12 rounded-lg border-ink-foreground/30 bg-ink/40 px-6 text-sm font-semibold text-ink-foreground backdrop-blur-md hover:bg-ink/60 hover:text-ink-foreground sm:text-base"
                >
                  <Link to="/host">Стати господарем</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* 2. ЩО ТАКЕ ROVELA */}
        <section id="what-is-rovela" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
            <Reveal className="lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                Що таке ROVVELA
              </p>
              <h2 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-foreground sm:text-4xl">
                Більше, ніж просто місце для ночівлі
              </h2>
              <div className="mt-6 space-y-4 text-base leading-relaxed text-muted-foreground sm:text-[17px]">
                <p>
                  ROVVELA — це сучасна платформа подорожей, яка об&apos;єднує людей та особливі місця
                  для відпочинку.
                </p>
                <p>
                  Тут можна знайти затишні будинки в горах, стильні квартири у містах, садиби біля
                  озер, глемпінги на природі, кемпінги та місця для подорожей на автодомі.
                </p>
                <p>
                  Ми допомагаємо відкривати не лише популярні напрямки, а й тихі, справжні та
                  маловідомі куточки країни, де відчувається атмосфера справжньої подорожі.
                </p>
                <p>
                  ROVVELA створена для тих, хто цінує свободу вибору, живі враження та комфортний
                  пошук житла без зайвої складності.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-3 gap-4 border-t border-border pt-6">
                <div>
                  <p className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
                    8+
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                    форматів відпочинку
                  </p>
                </div>
                <div>
                  <p className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
                    29 тис.+
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                    населених пунктів на карті
                  </p>
                </div>
                <div>
                  <p className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
                    24/7
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                    онлайн-пошук по всій країні
                  </p>
                </div>
              </div>
            </Reveal>

            <Reveal className="lg:col-span-6" delayMs={100}>
              <div className="relative overflow-hidden rounded-xl bg-secondary shadow-card">
                <img
                  src={whatIsRovelaImg}
                  alt="Ранкова кава на дерев'яній терасі з краєвидом на карпатські хребти"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            </Reveal>
          </div>
        </section>

        {/* 3. СВІТ ПОДОРОЖЕЙ ROVELA — 8 UNIQUE CATEGORIES */}
        <section
          id="travel-world"
          className="border-y border-border/70 bg-secondary/45 py-20 sm:py-28"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <Reveal className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                  Світ подорожей ROVVELA
                </p>
                <h2 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                  Кожен маршрут має свій формат відпочинку
                </h2>
                <p className="mt-3 text-base text-muted-foreground">
                  Обирайте те, що близьке саме вам сьогодні — від затишного котеджу в горах до
                  свободи подорожі на автодомі.
                </p>
              </div>
              <Button asChild variant="outline" className="w-fit rounded-lg">
                <Link to="/">
                  Дивитися всі локації
                  <ArrowUpRight className="size-4" />
                </Link>
              </Button>
            </Reveal>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {ABOUT_CATEGORIES.map((category, idx) => (
                <Reveal key={category.id} delayMs={Math.min(idx * 50, 250)}>
                  <Link
                    to="/"
                    search={{ cat: category.catParam }}
                    data-testid={`about-category-${category.catParam}`}
                    className="group flex h-full flex-col overflow-hidden rounded-xl border border-border/80 bg-card transition-all duration-300 hover:-translate-y-1 hover:border-primary/35 hover:shadow-float"
                  >
                    <div className="relative aspect-[4/3] overflow-hidden bg-secondary">
                      <img
                        src={category.image}
                        alt={category.alt}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-lg font-semibold leading-snug text-foreground">
                          {category.title}
                        </h3>
                        <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {category.description}
                      </p>
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* 4. ВІДКРИЙ УКРАЇНУ */}
        <section
          id="discover-ukraine"
          className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8"
        >
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-14">
            <Reveal className="lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                Відкрий Україну
              </p>
              <h2 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                Відкривай Україну разом із ROVVELA
              </h2>
              <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-[17px]">
                Від карпатських гір і лісових озер до старовинних міст, затишних сіл та морського
                узбережжя — Україна сповнена дивовижних місць, які варто побачити на власні очі.
              </p>
              <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-[17px]">
                Інтерактивна карта ROVVELA допомагає легко знаходити як відомі туристичні напрямки,
                так і невеликі населені пункти, відкриваючи нові маршрути та несподівані локації для
                відпочинку.
              </p>

              <div className="mt-7 space-y-3 border-t border-border pt-6 text-sm text-foreground">
                <div className="flex items-center gap-3">
                  <Compass className="size-4 shrink-0 text-primary" />
                  <span>Пошук за всіма областями, громадами, містами, селами й курортами</span>
                </div>
                <div className="flex items-center gap-3">
                  <MapIcon className="size-4 shrink-0 text-primary" />
                  <span>Зручний радіус пошуку поруч із обраною точкою на карті</span>
                </div>
              </div>

              <div className="mt-8">
                <Button asChild size="lg" className="h-12 rounded-lg px-6 text-sm font-semibold">
                  <Link to="/">
                    Дослідити Україну
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            </Reveal>

            <Reveal className="lg:col-span-7" delayMs={100}>
              <div className="grid grid-cols-12 gap-3.5 sm:gap-4">
                <div className="col-span-12 overflow-hidden rounded-xl bg-secondary shadow-card sm:col-span-7">
                  <img
                    src={ukraineLakesImg}
                    alt="Ранкове смарагдове озеро та дерев'яний пірс в Україні"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-[16/10] size-full object-cover"
                  />
                </div>
                <div className="col-span-12 overflow-hidden rounded-xl bg-secondary shadow-card sm:col-span-5">
                  <img
                    src={ukraineVillageImg}
                    alt="Сонячне карпатське село серед зелених полонин"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] size-full object-cover sm:aspect-auto"
                  />
                </div>
                <div className="col-span-6 overflow-hidden rounded-xl bg-secondary shadow-card">
                  <img
                    src={ukraineHouseImg}
                    alt="Затишний приватний будинок із садом для спокійного відпочинку"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] size-full object-cover"
                  />
                </div>
                <div className="col-span-6 overflow-hidden rounded-xl bg-secondary shadow-card">
                  <img
                    src={ukraineCampingImg}
                    alt="Лісовий кемпінг на березі води для відпочинку на природі"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] size-full object-cover"
                  />
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 5. ДЛЯ ВЛАСНИКІВ ЖИТЛА */}
        <section id="for-hosts" className="bg-forest-deep text-ink-foreground">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
            <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
              <Reveal className="order-2 lg:order-1 lg:col-span-6">
                <div className="overflow-hidden rounded-xl bg-ink-soft shadow-float">
                  <img
                    src={hostRetreatImg}
                    alt="Сучасний еко-будинок з теплою підсвіткою серед лісу ввечері"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
              </Reveal>

              <Reveal className="order-1 lg:order-2 lg:col-span-6" delayMs={100}>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ember">
                  Для власників житла · ROVVELA HOST
                </p>
                <h2 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-ink-foreground sm:text-4xl">
                  Маєш місце для відпочинку? Поділися ним зі світом
                </h2>
                <p className="mt-5 text-base leading-relaxed text-ink-foreground/80 sm:text-[17px]">
                  ROVVELA об&apos;єднує власників будинків, квартир, садиб, глемпінгів, кемпінгів та
                  майданчиків для автодомів із мандрівниками, які шукають справжні враження.
                </p>
                <p className="mt-4 text-base leading-relaxed text-ink-foreground/80 sm:text-[17px]">
                  У зручному кабінеті ROVVELA HOST легко додати оголошення, завантажити фотографії,
                  налаштувати сезонні ціни й календар доступності та приймати бронювання напряму.
                </p>

                <div className="mt-7 grid gap-4 border-t border-ink-foreground/15 pt-6 sm:grid-cols-2">
                  <div className="flex items-start gap-3">
                    <Home className="mt-0.5 size-4 shrink-0 text-ember" />
                    <span className="text-sm text-ink-foreground/85">
                      Покрокове додавання об&apos;єкта, фотографій та календаря доступності
                    </span>
                  </div>
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ember" />
                    <span className="text-sm text-ink-foreground/85">
                      Прозорі умови, перевірка оголошень та зручний контроль бронювань
                    </span>
                  </div>
                </div>

                <div className="mt-8">
                  <Button
                    asChild
                    size="lg"
                    className="h-12 rounded-lg bg-ember px-6 text-sm font-semibold text-ember-foreground hover:bg-ember/90"
                  >
                    <Link to="/host">
                      Стати господарем
                      <ArrowRight className="size-4" />
                    </Link>
                  </Button>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* 6. НАША МІСІЯ */}
        <section id="mission" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
            <Reveal className="lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                Наша місія
              </p>
              <h2 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                Більше місць. Більше вражень. Більше подорожей
              </h2>
              <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-[17px]">
                Ми створюємо платформу, яка робить подорожі доступнішими, прозорішими та ближчими до
                людей. ROVVELA підтримує локальних господарів, розвиває культуру внутрішнього туризму
                та допомагає кожному знаходити місця, куди хочеться повертатися знову.
              </p>

              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-card p-5">
                  <Sparkles className="size-5 text-primary" />
                  <h3 className="mt-3 font-display text-base font-semibold">Справжня атмосфера</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Відкриваємо місця з характером — від тихих гірських садиб до сміливих форматів
                    відпочинку на природі.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-5">
                  <HeartHandshake className="size-5 text-primary" />
                  <h3 className="mt-3 font-display text-base font-semibold">
                    Підтримка локальних громад
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Допомагаємо мандрівникам і власникам із усіх куточків України знаходити одне
                    одного безпосередньо.
                  </p>
                </div>
              </div>
            </Reveal>

            <Reveal className="lg:col-span-6" delayMs={100}>
              <div className="grid grid-cols-12 gap-4">
                <div className="col-span-8 overflow-hidden rounded-xl bg-secondary shadow-card">
                  <img
                    src={missionTerraceImg}
                    alt="Затишна дерев'яна тераса для відпочинку на свіжому повітрі"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/5] size-full object-cover"
                  />
                </div>
                <div className="col-span-4 flex flex-col justify-end">
                  <div className="overflow-hidden rounded-xl bg-secondary shadow-card">
                    <img
                      src={missionFirepitImg}
                      alt="Вечірнє вогнище біля лісової садиби"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="aspect-[3/4] size-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 7. ЗАВЕРШАЛЬНИЙ ЕКРАН */}
        <section className="relative overflow-hidden bg-ink py-24 sm:py-32">
          <img
            src={finaleSunsetImg}
            alt="Золотий захід сонця над панорамою карпатського хребта в Україні"
            loading="lazy"
            referrerPolicy="no-referrer"
            className="absolute inset-0 size-full object-cover object-center"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/60 to-ink/45"
          />

          <Reveal className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
            <h2 className="font-display text-3xl font-semibold leading-tight tracking-tight text-ink-foreground sm:text-5xl">
              Твоя наступна подорож починається тут
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-ink-foreground/85 sm:text-lg">
              Обирай напрямок на інтерактивній карті України, відкривай нові локації та бронюй
              відпочинок у кілька кліків.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <Button
                asChild
                size="lg"
                className="h-12 rounded-lg bg-ember px-7 text-sm font-semibold text-ember-foreground hover:bg-ember/90 sm:text-base"
              >
                <Link to="/">
                  Почати подорож
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 rounded-lg border-ink-foreground/30 bg-ink/40 px-6 text-sm font-semibold text-ink-foreground backdrop-blur-md hover:bg-ink/60 hover:text-ink-foreground sm:text-base"
              >
                <Link to="/host">Додати свій об&apos;єкт</Link>
              </Button>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-border bg-background">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-muted-foreground sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Logo sub="TRAVEL" />
            <span>· Україна</span>
          </div>
          <nav aria-label="Навігація підвалу" className="flex flex-wrap items-center gap-5">
            <Link to="/" className="transition-colors hover:text-foreground">
              Карта України
            </Link>
            <Link to="/host" className="transition-colors hover:text-foreground">
              ROVVELA HOST
            </Link>
            <Link to="/legal" className="transition-colors hover:text-foreground">
              Юридичні документи
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
