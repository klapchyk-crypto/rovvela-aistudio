-- ============================================================================
-- ROVVELA NEXT — Demo Showcase Seed (All 42 Demo Listings + Settings)
-- Migration: 202604120005_seed_demo_listings.sql
-- Safe & idempotent: ON CONFLICT DO NOTHING, all demo items marked is_demo=true
-- ============================================================================

-- 1. Default platform settings, 25 Ukrainian regions & 10 legal documents
insert into public.platform_settings (
  id, platform_name, support_email, default_currency, commission_pct, provider_fee_pct,
  category_commissions, premoderation, min_photos, max_photos, min_description,
  moderation_sla_hours, auto_flag_complaints, notify_new_listing, notify_complaint,
  notify_payout, notify_digest, show_demo_listings, disabled_categories, regions, legal_docs
) values (
  'platform', 'ROVVELA', 'support@rovvela.com', 'UAH',
  10, 2,
  '{}'::jsonb, true,
  3, 10, 60,
  24, true,
  true, true,
  false, true,
  true, array[]::text[], '[{"id":"kyiv","name":"Київська","enabled":true,"cities":["Київ"]},{"id":"lviv","name":"Львівська","enabled":true,"cities":["Львів","Славське","Трускавець"]},{"id":"odesa","name":"Одеська","enabled":true,"cities":["Одеса","Затока","Вилкове"]},{"id":"if","name":"Івано-Франківська","enabled":true,"cities":["Яремче","Буковель","Верховина","Ворохта","Івано-Франківськ","Микуличин","Косів"]},{"id":"zak","name":"Закарпатська","enabled":true,"cities":["Ужгород","Мукачево","Синевир"]},{"id":"khm","name":"Хмельницька","enabled":true,"cities":["Кам''янець-Подільський","Бакота"]},{"id":"chv","name":"Чернівецька","enabled":true,"cities":["Чернівці"]},{"id":"vol","name":"Волинська","enabled":true,"cities":["Шацьк","Світязь"]},{"id":"pol","name":"Полтавська","enabled":true,"cities":["Полтава","Миргород"]},{"id":"chn","name":"Чернігівська","enabled":true,"cities":["Чернігів"]},{"id":"vin","name":"Вінницька","enabled":true,"cities":["Вінниця"]},{"id":"ter","name":"Тернопільська","enabled":true,"cities":["Тернопіль"]},{"id":"myk","name":"Миколаївська","enabled":true,"cities":["Коблеве"]},{"id":"chk","name":"Черкаська","enabled":true,"cities":["Умань","Канів"]},{"id":"kha","name":"Харківська","enabled":true,"cities":["Харків"]},{"id":"zap","name":"Запорізька","enabled":true,"cities":["Запоріжжя"]},{"id":"zhy","name":"Житомирська","enabled":true,"cities":["Житомир"]},{"id":"dni","name":"Дніпропетровська","enabled":true,"cities":[]},{"id":"don","name":"Донецька","enabled":true,"cities":[]},{"id":"kir","name":"Кіровоградська","enabled":true,"cities":[]},{"id":"luh","name":"Луганська","enabled":true,"cities":[]},{"id":"riv","name":"Рівненська","enabled":true,"cities":[]},{"id":"sum","name":"Сумська","enabled":true,"cities":[]},{"id":"khe","name":"Херсонська","enabled":true,"cities":[]},{"id":"cri","name":"АР Крим","enabled":true,"cities":[]}]'::jsonb, '[{"id":"terms","slug":"terms","title":"Угода користувача","category":"general","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Базові умови користування платформою ROVVELA для мандрівників та гостей.","content":"1. Загальні положення\nПлатформа ROVVELA (далі — «Платформа») надає інформаційно-технологічний сервіс для пошуку, бронювання та оплати об''єктів розміщення в Україні, включаючи квартири, будинки, котеджі, садиби, глемпінги, кемпінги, місця для наметів, автодоми, каравани та стоянки для автодомів.\n\n2. Реєстрація та обліковий запис\nКористувач зобов''язується надавати достовірні дані під час реєстрації (через Google або Email/Пароль), підтверджувати електронну пошту та зберігати конфіденційність облікових даних. Забороняється створювати фіктивні акаунти або видавати себе за інших осіб.\n\n3. Роль Платформи\nROVVELA виступає технологічним посередником між мандрівником і власником об''єкта розміщення, забезпечуючи прозорий розрахунок вартості, фіксацію умов бронювання, комунікацію та супровід спірних ситуацій.\n\n4. Права та обов''язки користувача\nМандрівник зобов''язується дотримуватися правил проживання конкретного об''єкта, своєчасно оплачувати бронювання та дбайливо ставитися до майна власника. Адміністрація ROVVELA CONTROL має право призупинити або заблокувати акаунт у разі шахрайства чи системних порушень правил.\n\n5. Застосовне право\nЦя Угода регулюється законодавством України. У разі виходу сервісу на ринок ЄС застосовуються додаткові положення про захист прав споживачів відповідної юрисдикції."},{"id":"host-terms","slug":"host-terms","title":"Умови використання для власників","category":"general","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Вимоги до власників об''єктів, модерації, актуальності календаря та виплат.","content":"1. Статус власника (Host)\nВласником може стати зареєстрований користувач із підтвердженою електронною поштою, який має законне право здавати об''єкт розміщення в оренду або надавати туристичні послуги на території України.\n\n2. Вимоги до оголошень і модерація\nКожне нове оголошення або істотне редагування проходить попередню модерацію в ROVVELA CONTROL. Власник гарантує достовірність опису, фотографій, координат на карті, цін і переліку зручностей. Самостійна публікація без схвалення модератора технічно заблокована.\n\n3. Календар і підтвердження бронювань\nВласник зобов''язаний підтримувати календар доступності в актуальному стані та своєчасно підтверджувати або відхиляти запити на бронювання. Безпідставні скасування підтверджених бронювань можуть призвести до обмеження показу оголошення.\n\n4. Комісія та виплати\nЗа успішно завершені бронювання Платформа утримує сервісну комісію згідно з актуальними Правилами комісії. Залишок коштів зараховується на доступний баланс власника та виплачується за запитом на вказані реквізити (IBAN / картка) після перевірки адміністратором або через підключений платіжний провайдер.\n\n5. Податкові зобов''язання\nВласник самостійно несе відповідальність за декларування доходів та сплату податків відповідно до чинного законодавства України (ФОП, юридична або фізична особа)."},{"id":"privacy","slug":"privacy","title":"Політика конфіденційності","category":"privacy","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Які дані збирає ROVVELA, як вони захищаються та які права має користувач (Україна + GDPR).","content":"1. Принципи захисту даних\nROVVELA поважає приватність користувачів і здійснює обробку персональних даних відповідно до Закону України «Про захист персональних даних» та принципів Регламенту ЄС 2016/679 (GDPR).\n\n2. Які дані ми збираємо\n- Облікові дані: ім''я, електронна пошта, телефон, місто, обрана роль.\n- Дані бронювань: обрані дати, кількість гостей, суми оплат, історія поїздок.\n- Дані власників: описи об''єктів, фотографії, реквізити для виплат (зберігаються з обмеженим доступом).\n- Комунікація: повідомлення між мандрівником і власником, звернення до підтримки, відгуки.\n\n3. Цілі обробки\nДані використовуються виключно для надання сервісу бронювання, перевірки оплат, виплат власникам, запобігання шахрайству, модерації та виконання вимог законодавства.\n\n4. Права користувача\nВи маєте право на доступ до своїх даних, їх виправлення, обмеження обробки, експорт (переносимість) та видалення облікового запису («право на забуття») за зверненням до підтримки платформи.\n\n5. Зберігання та безпека\nАутентифікація забезпечується Supabase Auth, дані захищені політиками розмежування доступу PostgreSQL Row Level Security (RLS), а платіжні вебхуки перевіряються криптографічним підписом. Реквізити банківських карток не зберігаються на серверах ROVVELA."},{"id":"personal-data","slug":"personal-data","title":"Політика обробки персональних даних","category":"privacy","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Правові підстави, строки зберігання та передача даних третім сторонам (платіжні шлюзи, пошта).","content":"1. Правові підстави обробки\nОбробка персональних даних здійснюється на підставі згоди суб''єкта персональних даних (фіксується дата та версія погодження під час реєстрації), необхідності виконання договору бронювання та законних інтересів безпеки Платформи.\n\n2. Категорії отримувачів даних\nДані можуть передаватися обмеженому колу технологічних партнерів виключно в обсязі, необхідному для роботи сервісу:\n- хмарна інфраструктура, база даних та аутентифікація (Supabase / PostgreSQL);\n- сертифіковані платіжні провайдери (LiqPay, WayForPay, Fondy, Monobank або Stripe);\n- сервіси транзакційної електронної пошти.\n\n3. Строки зберігання\nДані облікового запису зберігаються протягом періоду активності профілю. Фінансові та бухгалтерські записи про платежі, повернення та виплати зберігаються протягом строку, встановленого податковим законодавством України.\n\n4. Відкликання згоди\nКористувач може відкликати згоду на обробку даних або подати запит на видалення профілю через кабінет підтримки ROVVELA. Видалення не скасовує зобов''язань щодо вже підтверджених активних бронювань."},{"id":"cookies","slug":"cookies","title":"Політика файлів cookie","category":"privacy","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Використання технічних cookie та локального сховища браузера для сесій і карти.","content":"1. Що таке файли cookie та локальне сховище\nCookie та локальні налаштування браузера використовуються для коректної роботи сайту, збереження сесії входу та обраних об''єктів до авторизації.\n\n2. Типи даних, які ми використовуємо\n- Обов''язкові технічні cookie та токени сесії (Supabase Auth): підтримують активну сесію входу та захист від несанкціонованого доступу.\n- Функціональні налаштування інтерфейсу: збереження списку обраних об''єктів для неавторизованих гостей (rovela-ui-prefs) та стан карти.\n\n3. Сторонні картографічні сервіси\nДля відображення інтерактивної карти України використовуються картографічні тайли OpenStreetMap / CARTO, які можуть отримувати стандартні технічні HTTP-заголовки запиту.\n\n4. Керування cookie\nВи можете обмежити або очистити cookie в налаштуваннях вашого браузера, однак відключення обов''язкових технічних cookie унеможливить вхід у кабінет."},{"id":"booking-rules","slug":"booking-rules","title":"Правила бронювання","category":"bookings","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Порядок вибору дат, розрахунку вартості, захисту від подвійних бронювань та заселення.","content":"1. Створення бронювання\nМандрівник обирає дати заїзду та виїзду, кількість гостей і перевіряє фінальну вартість, яка автоматично розраховується з урахуванням базової або сезонної ціни та доплати за додаткових гостей.\n\n2. Перевірка доступності\nПеред створенням і підтвердженням бронювання система автоматично перевіряє мінімальний строк проживання, максимальну кількість гостей, закриті власником дати та активні блокування календаря (bookingLocks), що унеможливлює подвійне бронювання одних і тих самих дат.\n\n3. Статуси бронювання\n- Очікує підтвердження (pending) — запит створено, очікується оплата та/або підтвердження власником.\n- Підтверджено (confirmed) — дати заблоковано, бронювання активне.\n- Завершено (completed) — проживання відбулося, гість може залишити відгук, а кошти стають доступними для виплати власнику.\n- Скасовано (cancelled) — дати звільнено, за наявності оплати ініціюється повернення згідно з політикою скасування.\n\n4. Заїзд і виїзд\nЧас заїзду та виїзду вказано на сторінці кожного об''єкта. Індивідуальні умови узгоджуються з власником у внутрішньому чаті ROVVELA."},{"id":"cancellation-refund","slug":"cancellation-refund","title":"Правила скасування та повернення коштів","category":"bookings","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Гнучка, помірна та сувора політики скасування і порядок розрахунку суми повернення.","content":"1. Політики скасування\nКожен власник обирає одну з трьох прозорих політик, яка відображається до моменту оплати:\n- Гнучка (Flexible): 100% повернення при скасуванні не пізніше ніж за 1 добу до заїзду; 50% — у день заїзду.\n- Помірна (Moderate): 100% повернення при скасуванні не пізніше ніж за 5 діб до заїзду; 50% — за 1–4 доби до заїзду; 0% — у день заїзду.\n- Сувора (Strict): 100% повернення при скасуванні не пізніше ніж за 14 діб до заїзду; 50% — за 7–13 діб до заїзду; 0% — менше ніж за 7 діб.\n\n2. Скасування з ініціативи власника або адміністратора\nЯкщо бронювання скасовується з вини власника або через недоступність об''єкта, мандрівнику гарантується 100% повернення сплаченої суми.\n\n3. Порядок повернення коштів\nПовернення здійснюється на ту саму платіжну картку або рахунок, з якого була проведена оплата, через підключений платіжний провайдер. Строк зарахування залежить від банку-емітента (зазвичай 1–5 банківських днів)."},{"id":"commission-rules","slug":"commission-rules","title":"Правила комісії платформи","category":"finance","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Прозорий розрахунок комісії ROVVELA, чистого доходу власника та виплат.","content":"1. Розмір комісії\nСтандартна сервісна комісія Платформи встановлюється в налаштуваннях ROVVELA CONTROL (за замовчуванням 12%) та фіксується для кожного бронювання в момент його створення.\n\n2. Порядок розрахунку\nКомісія утримується із загальної суми бронювання та не додається приховано понад ціну, показану мандрівнику:\n- Загальна сума бронювання (100%) — сплачується мандрівником.\n- Комісія ROVVELA — частка платформи за технологічний сервіс, еквайринг, модерацію та підтримку.\n- Дохід власника — чиста сума до виплати (Загальна сума мінус комісія).\n\n3. Доступність коштів до виплати\nОплачені кошти перебувають у статусі «В очікуванні» до моменту фактичного завершення проживання (completed). Після завершення бронювання сума переходить у «Доступно до виплати», і власник може подати запит на виплату.\n\n4. Повернення при скасуванні\nУ разі повного повернення коштів мандрівнику комісія та очікувана виплата власника за таким бронюванням анулюються."},{"id":"disputes","slug":"disputes","title":"Порядок вирішення спорів","category":"finance","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Досудове врегулювання, звернення в підтримку ROVVELA CONTROL та фіксація доказів.","content":"1. Першочергове врегулювання в чаті\nУ разі виникнення непорозумінь щодо заселення, стану об''єкта або умов проживання мандрівник і власник мають спершу зафіксувати ситуацію у внутрішньому чаті ROVVELA протягом 24 годин з моменту виявлення проблеми.\n\n2. Звернення до підтримки ROVVELA CONTROL\nЯкщо сторони не дійшли згоди самостійно, будь-яка сторона створює звернення у службі підтримки Платформи, додаючи номер бронювання та детальний опис обставин.\n\n3. Розгляд адміністратором\nКоманда ROVVELA CONTROL аналізує історію листування, умови оголошення, політику скасування та статуси оплат. Усі рішення адміністратора (часткове або повне повернення, приховування порушуючого відгуку, блокування об''єкта) фіксуються в журналі аудиту.\n\n4. Судовий порядок\nСпори, не врегульовані шляхом переговорів і медіації Платформи, підлягають розгляду в судовому порядку відповідно до законодавства України."},{"id":"platform-rules","slug":"platform-rules","title":"Правила використання платформи","category":"general","version":"1.0-draft","updatedAt":"2026-12-11T10:00:00","updatedBy":"ROVVELA Legal Template","requiresLawyerReview":true,"summary":"Стандарти безпеки спільноти, чесні відгуки та заборона обходу бронювань.","content":"1. Чесна комунікація та відгуки\nВідгук може залишити лише користувач, який реально завершив поїздку через ROVVELA. Заборонені образи, нецензурна лексика, спам, шантаж або публікація чужих персональних даних.\n\n2. Заборона неправомірного контенту\nНа Платформі заборонено завантажувати файли, що не є зображеннями, чужі фотографії без права використання, а також оголошення про неіснуючі або небезпечні об''єкти.\n\n3. Безпека платежів\nДля захисту коштів мандрівника та гарантії виплати власнику всі розрахунки рекомендовано проводити виключно через офіційний платіжний шлюз ROVVELA.\n\n4. Санкції за порушення\nЗалежно від тяжкості порушення адміністратор ROVVELA CONTROL може надіслати оголошення на доопрацювання, тимчасово призупинити публікацію, приховати відгук або заблокувати обліковий запис користувача."}]'::jsonb
) on conflict (id) do nothing;

-- 2. Default global commission rule
insert into public.platform_commissions (scope, commission_pct, provider_fee_pct, active, updated_by)
select 'global', 10, 2, true, 'system-seed'
where not exists (select 1 from public.platform_commissions where scope = 'global' and active = true);

-- 3. Demo showcase host profiles (is_demo = true, no auth login)
insert into public.profiles (id, role, status, full_name, email, phone, city, about, joined_at, is_demo)
values ('h-1', 'host', 'active', 'Олена Коваль', 'h1@demo.rovvela.example', '+380 50 000 00 10', 'Київ', '', '2026-02-25'::date, true)
on conflict (id) do nothing;
insert into public.profiles (id, role, status, full_name, email, phone, city, about, joined_at, is_demo)
values ('h-2', 'host', 'active', 'Тарас Гнатюк', 'h2@demo.rovvela.example', '+380 50 000 00 11', 'Львів', '', '2026-07-31'::date, true)
on conflict (id) do nothing;
insert into public.profiles (id, role, status, full_name, email, phone, city, about, joined_at, is_demo)
values ('h-3', 'host', 'active', 'Марія Савчук', 'h3@demo.rovvela.example', '+380 50 000 00 12', 'Одеса', '', '2026-03-22'::date, true)
on conflict (id) do nothing;
insert into public.profiles (id, role, status, full_name, email, phone, city, about, joined_at, is_demo)
values ('h-4', 'host', 'active', 'Богдан Литвин', 'h4@demo.rovvela.example', '+380 50 000 00 13', 'Дніпро', '', '2026-07-01'::date, true)
on conflict (id) do nothing;
insert into public.profiles (id, role, status, full_name, email, phone, city, about, joined_at, is_demo)
values ('h-5', 'host', 'active', 'Наталія Ткачук', 'h5@demo.rovvela.example', '+380 50 000 00 14', 'Харків', '', '2025-08-20'::date, true)
on conflict (id) do nothing;
insert into public.profiles (id, role, status, full_name, email, phone, city, about, joined_at, is_demo)
values ('h-6', 'host', 'active', 'Олег Кравець', 'h6@demo.rovvela.example', '+380 50 000 00 15', 'Вінниця', '', '2026-02-10'::date, true)
on conflict (id) do nothing;
insert into public.profiles (id, role, status, full_name, email, phone, city, about, joined_at, is_demo)
values ('h-7', 'host', 'active', 'Ірина Палій', 'h7@demo.rovvela.example', '+380 50 000 00 16', 'Тернопіль', '', '2026-06-08'::date, true)
on conflict (id) do nothing;
insert into public.profiles (id, role, status, full_name, email, phone, city, about, joined_at, is_demo)
values ('h-8', 'host', 'active', 'Василь Дмитрук', 'h8@demo.rovvela.example', '+380 50 000 00 17', 'Луцьк', '', '2026-07-09'::date, true)
on conflict (id) do nothing;

-- 4. All 42 ROVVELA demo showcase listings (33 visible showcase items marked status = 'demo', is_demo = true)
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-1', 'h-2', 'apartment', 'demo', true, 'Лофт біля площі Ринок', 'Затишна квартира з продуманим інтер''єром, якісною постіллю та всім потрібним для короткої чи довгої подорожі. Поруч кав''ярні, транспорт і головні місця міста.',
  4, 4, 2, 2, 1, array['Поруч метро', 'Самостійне заселення', 'Тихий двір']::text[],
  'Україна', 'lviv', 'Львів', 'вул. Демонстраційна, 49', 49.8648167334849, 24.034039091852307,
  2400, 'UAH', 2, 300, 1, 0,
  'strict', '15:00', '11:00', '', '',
  4.4, 31, 2906, '[{"at":"2026-06-09T10:00:00","actor":"Тарас Гнатюк","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-06-10T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-06-09T10:00:00'::timestamptz, '2026-12-05T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-1', 'listing-photos', null, 'rovela-demo://apartment', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-1' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-1', 'listing-photos', null, 'rovela-demo://bedroom', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-1' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-1', 'listing-photos', null, 'rovela-demo://kitchen', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-1' and sort_order = 2);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-1', 'balcony') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-2', 'h-3', 'apartment', 'demo', true, 'Квартира з видом на Дніпро', 'Затишна квартира з продуманим інтер''єром, якісною постіллю та всім потрібним для короткої чи довгої подорожі. Поруч кав''ярні, транспорт і головні місця міста.',
  3, 3, 2, 2, 1, array['Вид на місто', 'Поруч метро', 'Тихий двір']::text[],
  'Україна', 'kyiv', 'Київ', 'вул. Демонстраційна, 72', 50.460816071510685, 30.55307541646212,
  3200, 'UAH', 2, 400, 2, 0,
  'strict', '15:00', '11:00', '', '',
  4.6, 46, 704, '[{"at":"2026-08-07T10:00:00","actor":"Марія Савчук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-08-08T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-08-07T10:00:00'::timestamptz, '2026-12-10T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-2', 'listing-photos', null, 'rovela-demo://apartment', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-2' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-2', 'listing-photos', null, 'rovela-demo://kitchen', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-2' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-2', 'listing-photos', null, 'rovela-demo://bedroom', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-2' and sort_order = 2);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-2', 'balcony') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-1', 'l-2', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 4500)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-3', 'h-4', 'apartment', 'demo', true, 'Студія біля моря', 'Затишна квартира з продуманим інтер''єром, якісною постіллю та всім потрібним для короткої чи довгої подорожі. Поруч кав''ярні, транспорт і головні місця міста.',
  2, 2, 1, 1, 1, array['Поруч метро', 'Самостійне заселення', 'Тихий двір']::text[],
  'Україна', 'odesa', 'Одеса', 'вул. Демонстраційна, 33', 46.47187237392645, 30.74172704841867,
  1900, 'UAH', 2, 250, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.7, 45, 1614, '[{"at":"2026-10-12T10:00:00","actor":"Богдан Литвин","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-10-13T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-10-12T10:00:00'::timestamptz, '2026-12-10T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-3', 'listing-photos', null, 'rovela-demo://apartment', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-3' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-3', 'listing-photos', null, 'rovela-demo://bedroom', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-3' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-3', 'listing-photos', null, 'rovela-demo://kitchen', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-3' and sort_order = 2);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'elevator') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-3', 'balcony') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-4', 'h-5', 'apartment', 'demo', true, 'Апартаменти в старому місті', 'Затишна квартира з продуманим інтер''єром, якісною постіллю та всім потрібним для короткої чи довгої подорожі. Поруч кав''ярні, транспорт і головні місця міста.',
  3, 3, 2, 2, 1, array['Історичний центр', 'Поруч метро', 'Тихий двір']::text[],
  'Україна', 'chv', 'Чернівці', 'вул. Демонстраційна, 61', 48.27265912621319, 25.944406453351675,
  1700, 'UAH', 2, 200, 1, 0,
  'strict', '15:00', '11:00', '', '',
  4.8, 28, 3390, '[{"at":"2026-06-08T10:00:00","actor":"Наталія Ткачук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-06-09T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-06-08T10:00:00'::timestamptz, '2026-12-09T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-4', 'listing-photos', null, 'rovela-demo://apartment', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-4' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-4', 'listing-photos', null, 'rovela-demo://kitchen', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-4' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-4', 'listing-photos', null, 'rovela-demo://bedroom', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-4' and sort_order = 2);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-4', 'elevator') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-5', 'h-6', 'apartment', 'moderation', true, 'Світла квартира в центрі', 'Затишна квартира з продуманим інтер''єром, якісною постіллю та всім потрібним для короткої чи довгої подорожі. Поруч кав''ярні, транспорт і головні місця міста.',
  2, 2, 1, 1, 1, array['Історичний центр', 'Вид на місто', 'Поруч метро']::text[],
  'Україна', 'kha', 'Харків', 'вул. Демонстраційна, 65', 50.00625016328785, 36.26393259004653,
  1500, 'UAH', 2, 200, 1, 0,
  'flexible', '15:00', '11:00', '', '',
  0, 0, 1, '[{"at":"2026-08-02T10:00:00","actor":"Олег Кравець","action":"Об''єкт створено та надіслано на перевірку","note":""}]'::jsonb, '2026-08-02T10:00:00'::timestamptz, '2026-12-04T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-5', 'listing-photos', null, 'rovela-demo://apartment', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-5' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-5', 'listing-photos', null, 'rovela-demo://bedroom', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-5' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-5', 'listing-photos', null, 'rovela-demo://kitchen', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-5' and sort_order = 2);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-5', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-5', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-5', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-5', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-5', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-5', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-5', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-5', 'balcony') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-6', 'h-7', 'apartment', 'demo', true, 'Квартира над Ужем', 'Затишна квартира з продуманим інтер''єром, якісною постіллю та всім потрібним для короткої чи довгої подорожі. Поруч кав''ярні, транспорт і головні місця міста.',
  4, 4, 2, 2, 1, array['Історичний центр', 'Вид на місто', 'Поруч метро']::text[],
  'Україна', 'zak', 'Ужгород', 'вул. Демонстраційна, 77', 48.610040680858496, 22.277224131626635,
  1600, 'UAH', 2, 200, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.3, 81, 3431, '[{"at":"2026-08-08T10:00:00","actor":"Ірина Палій","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-08-09T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-08-08T10:00:00'::timestamptz, '2026-12-10T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-6', 'listing-photos', null, 'rovela-demo://apartment', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-6' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-6', 'listing-photos', null, 'rovela-demo://kitchen', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-6' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-6', 'listing-photos', null, 'rovela-demo://bedroom', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-6' and sort_order = 2);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'elevator') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-6', 'balcony') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-7', 'h-8', 'house', 'demo', true, 'Хата під стріхою', 'Окремий будинок із подвір''ям для спокійного відпочинку родиною чи компанією. Простора вітальня, обладнана кухня та місце для вечорів надворі.',
  5, 5, 2, 3, 1, array['Власний сад', 'Автентичний інтер''єр', 'Закрита територія']::text[],
  'Україна', 'chk', 'Канів', 'вул. Демонстраційна, 24', 49.767338295525875, 31.47859032606706,
  2100, 'UAH', 2, 250, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.5, 50, 4105, '[{"at":"2026-10-12T10:00:00","actor":"Василь Дмитрук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-10-13T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-10-12T10:00:00'::timestamptz, '2026-12-08T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-7', 'listing-photos', null, 'rovela-demo://house', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-7' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-7', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-7' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-7', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-7' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-7', 'listing-photos', null, 'rovela-demo://bedroom', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-7' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-7', 'listing-photos', null, 'rovela-demo://kitchen', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-7' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'fireplace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-7', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-8', 'h-3', 'house', 'demo', true, 'Будинок над озером Світязь', 'Окремий будинок із подвір''ям для спокійного відпочинку родиною чи компанією. Простора вітальня, обладнана кухня та місце для вечорів надворі.',
  6, 6, 2, 3, 2, array['Автентичний інтер''єр']::text[],
  'Україна', 'vol', 'Світязь', 'вул. Демонстраційна, 74', 51.46469206710532, 23.823837418958547,
  2800, 'UAH', 2, 350, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.8, 70, 712, '[{"at":"2026-06-23T10:00:00","actor":"Марія Савчук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-06-24T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-06-23T10:00:00'::timestamptz, '2026-12-07T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-8', 'listing-photos', null, 'rovela-demo://house', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-8' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-8', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-8' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-8', 'listing-photos', null, 'rovela-demo://bedroom', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-8' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-8', 'listing-photos', null, 'rovela-demo://kitchen', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-8' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-8', 'listing-photos', null, 'rovela-demo://terrace', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-8' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-8', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-7', 'l-8', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 3900)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-9', 'h-4', 'house', 'demo', true, 'Садиба біля фортеці', 'Окремий будинок із подвір''ям для спокійного відпочинку родиною чи компанією. Простора вітальня, обладнана кухня та місце для вечорів надворі.',
  6, 6, 2, 3, 2, array['Власний сад', 'Закрита територія', 'Підходить для компаній']::text[],
  'Україна', 'khm', 'Кам''янець-Подільський', 'вул. Демонстраційна, 79', 48.66847568456363, 26.620028730339556,
  2300, 'UAH', 2, 300, 1, 0,
  'flexible', '15:00', '11:00', '', '',
  4.6, 70, 3674, '[{"at":"2026-03-06T10:00:00","actor":"Богдан Литвин","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-03-07T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-03-06T10:00:00'::timestamptz, '2026-12-09T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-9', 'listing-photos', null, 'rovela-demo://house', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-9' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-9', 'listing-photos', null, 'rovela-demo://bedroom', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-9' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-9', 'listing-photos', null, 'rovela-demo://kitchen', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-9' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-9', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-9' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-9', 'listing-photos', null, 'rovela-demo://firepit', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-9' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'fireplace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-9', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-10', 'h-5', 'house', 'paused', true, 'Будинок у Затоці', 'Окремий будинок із подвір''ям для спокійного відпочинку родиною чи компанією. Простора вітальня, обладнана кухня та місце для вечорів надворі.',
  7, 7, 3, 4, 2, array['Власний сад', 'Автентичний інтер''єр', 'Закрита територія']::text[],
  'Україна', 'odesa', 'Затока', 'вул. Демонстраційна, 23', 46.058336354804226, 30.501091254781933,
  3400, 'UAH', 2, 400, 2, 0,
  'moderate', '15:00', '11:00', 'admin', 'Публікацію призупинено до завершення перевірки документів.',
  4.6, 77, 3221, '[{"at":"2026-03-12T10:00:00","actor":"Наталія Ткачук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-03-13T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""},{"at":"2026-12-08T09:20:00","actor":"Тетяна Чорна","action":"Публікацію призупинено","note":"Публікацію призупинено до завершення перевірки документів."}]'::jsonb, '2026-03-12T10:00:00'::timestamptz, '2026-12-08T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-10', 'listing-photos', null, 'rovela-demo://house', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-10' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-10', 'listing-photos', null, 'rovela-demo://kitchen', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-10' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-10', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-10' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-10', 'listing-photos', null, 'rovela-demo://firepit', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-10' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-10', 'listing-photos', null, 'rovela-demo://bedroom', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-10' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-10', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-9', 'l-10', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 4800)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-11', 'h-6', 'house', 'demo', true, 'Будинок із садом', 'Окремий будинок із подвір''ям для спокійного відпочинку родиною чи компанією. Простора вітальня, обладнана кухня та місце для вечорів надворі.',
  5, 5, 2, 3, 1, array['Власний сад', 'Біля води', 'Закрита територія']::text[],
  'Україна', 'pol', 'Полтава', 'вул. Демонстраційна, 55', 49.59497844938114, 34.5334874379389,
  1800, 'UAH', 2, 200, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.6, 78, 1647, '[{"at":"2026-03-29T10:00:00","actor":"Олег Кравець","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-03-30T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-03-29T10:00:00'::timestamptz, '2026-12-05T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-11', 'listing-photos', null, 'rovela-demo://house', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-11' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-11', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-11' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-11', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-11' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-11', 'listing-photos', null, 'rovela-demo://bedroom', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-11' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-11', 'listing-photos', null, 'rovela-demo://kitchen', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-11' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-11', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-12', 'h-1', 'cottage', 'demo', true, 'A-frame у Яремчі', 'Дерев''яний котедж серед лісу з панорамними вікнами та терасою. Зранку — туман над хребтами, ввечері — камін і тиша.',
  4, 4, 2, 2, 1, array['Вид на гори', 'Чан на території']::text[],
  'Україна', 'if', 'Яремче', 'вул. Демонстраційна, 77', 48.447811620170256, 24.55489512980357,
  4200, 'UAH', 2, 500, 2, 2000,
  'moderate', '15:00', '11:00', '', '',
  4.6, 64, 3344, '[{"at":"2026-07-30T10:00:00","actor":"Олена Коваль","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-07-31T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-07-30T10:00:00'::timestamptz, '2026-12-09T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-12', 'listing-photos', null, 'rovela-demo://cottage', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-12' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-12', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-12' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-12', 'listing-photos', null, 'rovela-demo://bedroom', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-12' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-12', 'listing-photos', null, 'rovela-demo://kitchen', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-12' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-12', 'listing-photos', null, 'rovela-demo://terrace', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-12' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'fireplace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-12', 'hottub') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-11', 'l-12', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 5900)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-13', 'h-1', 'cottage', 'demo', true, 'Котедж із чаном', 'Дерев''яний котедж серед лісу з панорамними вікнами та терасою. Зранку — туман над хребтами, ввечері — камін і тиша.',
  8, 8, 3, 4, 2, array['Вид на гори', 'Поруч підйомник', 'Чан на території']::text[],
  'Україна', 'if', 'Буковель', 'вул. Демонстраційна, 27', 48.36425864972808, 24.4322417601265,
  6500, 'UAH', 2, 800, 2, 2000,
  'strict', '15:00', '11:00', '', '',
  4.3, 25, 580, '[{"at":"2026-08-20T10:00:00","actor":"Олена Коваль","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-08-21T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-08-20T10:00:00'::timestamptz, '2026-12-05T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-13', 'listing-photos', null, 'rovela-demo://cottage', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-13' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-13', 'listing-photos', null, 'rovela-demo://bedroom', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-13' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-13', 'listing-photos', null, 'rovela-demo://kitchen', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-13' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-13', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-13' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-13', 'listing-photos', null, 'rovela-demo://firepit', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-13' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-13', 'hottub') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-12', 'l-13', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 9100)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-14', 'h-2', 'cottage', 'demo', true, 'Шале у Славському', 'Дерев''яний котедж серед лісу з панорамними вікнами та терасою. Зранку — туман над хребтами, ввечері — камін і тиша.',
  6, 6, 2, 3, 2, array['Закрита територія']::text[],
  'Україна', 'lviv', 'Славське', 'вул. Демонстраційна, 32', 48.81312884015963, 23.4843757837899,
  5200, 'UAH', 2, 600, 2, 2000,
  'strict', '15:00', '11:00', '', '',
  4.5, 4, 4583, '[{"at":"2026-04-11T10:00:00","actor":"Тарас Гнатюк","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-04-12T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-04-11T10:00:00'::timestamptz, '2026-12-04T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-14', 'listing-photos', null, 'rovela-demo://cottage', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-14' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-14', 'listing-photos', null, 'rovela-demo://kitchen', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-14' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-14', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-14' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-14', 'listing-photos', null, 'rovela-demo://firepit', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-14' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-14', 'listing-photos', null, 'rovela-demo://bedroom', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-14' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'fireplace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-14', 'hottub') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-13', 'l-14', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 7300)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-15', 'h-7', 'cottage', 'moderation', true, 'Котедж на полонині', 'Дерев''яний котедж серед лісу з панорамними вікнами та терасою. Зранку — туман над хребтами, ввечері — камін і тиша.',
  6, 6, 2, 3, 2, array['Вид на гори', 'Поруч підйомник', 'Закрита територія']::text[],
  'Україна', 'if', 'Верховина', 'вул. Демонстраційна, 39', 48.16335182182677, 24.78432982104644,
  3900, 'UAH', 2, 450, 2, 0,
  'moderate', '15:00', '11:00', '', '',
  0, 0, 28, '[{"at":"2026-06-30T10:00:00","actor":"Ірина Палій","action":"Об''єкт створено та надіслано на перевірку","note":""}]'::jsonb, '2026-06-30T10:00:00'::timestamptz, '2026-12-11T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-15', 'listing-photos', null, 'rovela-demo://cottage', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-15' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-15', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-15' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-15', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-15' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-15', 'listing-photos', null, 'rovela-demo://bedroom', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-15' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-15', 'listing-photos', null, 'rovela-demo://kitchen', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-15' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'fireplace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-15', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-14', 'l-15', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 5500)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-16', 'h-1', 'cottage', 'needs_fixes', true, 'Лісовий котедж', 'Дерев''яний котедж серед лісу з панорамними вікнами та терасою. Зранку — туман над хребтами, ввечері — камін і тиша.',
  5, 5, 2, 3, 1, array['Вид на гори', 'Закрита територія']::text[],
  'Україна', 'if', 'Микуличин', 'вул. Демонстраційна, 34', 48.429581714477386, 24.6092259580642,
  4600, 'UAH', 2, 550, 2, 2000,
  'moderate', '15:00', '11:00', '', 'Додайте щонайменше одне фото санвузла та уточніть адресу — точка на карті не збігається з описом.',
  0, 0, 20, '[{"at":"2026-09-04T10:00:00","actor":"Олена Коваль","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-12-09T11:10:00","actor":"Сергій Олійник","action":"Запитано виправлення","note":"Додайте щонайменше одне фото санвузла та уточніть адресу — точка на карті не збігається з описом."}]'::jsonb, '2026-09-04T10:00:00'::timestamptz, '2026-12-06T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-16', 'listing-photos', null, 'rovela-demo://cottage', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-16' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-16', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-16' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-16', 'listing-photos', null, 'rovela-demo://bedroom', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-16' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-16', 'listing-photos', null, 'rovela-demo://kitchen', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-16' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-16', 'listing-photos', null, 'rovela-demo://terrace', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-16' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-16', 'hottub') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-15', 'l-16', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 6400)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-17', 'h-8', 'guesthouse', 'demo', true, 'Гостьовий дім «Ґражда»', 'Гостьовий дім із господарями поруч: домашні сніданки, поради щодо маршрутів і справжня місцева гостинність.',
  2, 2, 1, 1, 1, array['Домашня кухня', 'Спільна вітальня', 'Власна ферма']::text[],
  'Україна', 'if', 'Ворохта', 'вул. Демонстраційна, 2', 48.31026749608107, 24.56279375876114,
  1400, 'UAH', 2, 150, 1, 0,
  'strict', '15:00', '11:00', '', '',
  4.4, 81, 1736, '[{"at":"2026-03-20T10:00:00","actor":"Василь Дмитрук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-03-21T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-03-20T10:00:00'::timestamptz, '2026-12-09T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-17', 'listing-photos', null, 'rovela-demo://guesthouse', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-17' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-17', 'listing-photos', null, 'rovela-demo://bedroom', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-17' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-17', 'listing-photos', null, 'rovela-demo://kitchen', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-17' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-17', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-17' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-17', 'listing-photos', null, 'rovela-demo://firepit', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-17' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'fireplace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-17', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-18', 'h-7', 'guesthouse', 'demo', true, 'Гостьовий дім у Мукачеві', 'Гостьовий дім із господарями поруч: домашні сніданки, поради щодо маршрутів і справжня місцева гостинність.',
  3, 3, 2, 2, 1, array['Спільна вітальня', 'Власна ферма']::text[],
  'Україна', 'zak', 'Мукачево', 'вул. Демонстраційна, 11', 48.46507832152173, 22.68327750195265,
  1300, 'UAH', 2, 150, 1, 0,
  'flexible', '15:00', '11:00', '', '',
  4.6, 68, 822, '[{"at":"2026-08-03T10:00:00","actor":"Ірина Палій","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-08-04T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-08-03T10:00:00'::timestamptz, '2026-12-07T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-18', 'listing-photos', null, 'rovela-demo://guesthouse', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-18' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-18', 'listing-photos', null, 'rovela-demo://kitchen', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-18' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-18', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-18' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-18', 'listing-photos', null, 'rovela-demo://firepit', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-18' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-18', 'listing-photos', null, 'rovela-demo://bedroom', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-18' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'workspace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'fireplace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-18', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-19', 'h-8', 'guesthouse', 'demo', true, 'Садиба в Косові', 'Гостьовий дім із господарями поруч: домашні сніданки, поради щодо маршрутів і справжня місцева гостинність.',
  4, 4, 2, 2, 1, array['Господарі поруч', 'Спільна вітальня']::text[],
  'Україна', 'if', 'Косів', 'вул. Демонстраційна, 69', 48.29043011906091, 25.06695574933663,
  1200, 'UAH', 2, 150, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.5, 75, 2285, '[{"at":"2026-05-30T10:00:00","actor":"Василь Дмитрук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-05-31T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-05-30T10:00:00'::timestamptz, '2026-12-07T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-19', 'listing-photos', null, 'rovela-demo://guesthouse', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-19' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-19', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-19' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-19', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-19' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-19', 'listing-photos', null, 'rovela-demo://bedroom', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-19' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-19', 'listing-photos', null, 'rovela-demo://kitchen', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-19' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'fireplace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-19', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-20', 'h-2', 'guesthouse', 'rejected', true, 'Гостьовий дім біля бювету', 'Гостьовий дім із господарями поруч: домашні сніданки, поради щодо маршрутів і справжня місцева гостинність.',
  2, 2, 1, 1, 1, array['Господарі поруч']::text[],
  'Україна', 'lviv', 'Трускавець', 'вул. Демонстраційна, 70', 49.268627263002095, 23.515044748675077,
  1500, 'UAH', 2, 200, 1, 0,
  'flexible', '15:00', '11:00', '', 'Фотографії не відповідають об''єкту, опис скопійовано з іншого оголошення.',
  0, 0, 31, '[{"at":"2026-11-08T10:00:00","actor":"Тарас Гнатюк","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-12-06T16:45:00","actor":"Ірина Бондар","action":"Відхилено","note":"Фотографії не відповідають об''єкту, опис скопійовано з іншого оголошення."}]'::jsonb, '2026-11-08T10:00:00'::timestamptz, '2026-12-04T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-20', 'listing-photos', null, 'rovela-demo://guesthouse', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-20' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-20', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-20' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-20', 'listing-photos', null, 'rovela-demo://bedroom', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-20' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-20', 'listing-photos', null, 'rovela-demo://kitchen', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-20' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-20', 'listing-photos', null, 'rovela-demo://terrace', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-20' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'washer') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'tv') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'pool') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'sauna') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-20', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-21', 'h-7', 'glamping', 'demo', true, 'Купол над Синевиром', 'Комфорт готелю серед природи: тепле ліжко, власна тераса та зоряне небо над головою. Ідеально для відпочинку удвох.',
  2, 2, 0, 1, 1, array['Прозорий купол', 'Вид на гори', 'Усамітнення']::text[],
  'Україна', 'zak', 'Синевир', 'вул. Демонстраційна, 35', 48.64293725262675, 23.687679669518026,
  3800, 'UAH', 2, 450, 2, 0,
  'flexible', '15:00', '11:00', '', '',
  4.4, 27, 4673, '[{"at":"2026-06-14T10:00:00","actor":"Ірина Палій","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-06-15T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-06-14T10:00:00'::timestamptz, '2026-12-11T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-21', 'listing-photos', null, 'rovela-demo://glamping', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-21' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-21', 'listing-photos', null, 'rovela-demo://bedroom', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-21' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-21', 'listing-photos', null, 'rovela-demo://kitchen', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-21' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-21', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-21' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-21', 'listing-photos', null, 'rovela-demo://firepit', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-21' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'firepit') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-21', 'hottub') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-20', 'l-21', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 5300)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-22', 'h-3', 'glamping', 'demo', true, 'Глемпінг у соснах', 'Комфорт готелю серед природи: тепле ліжко, власна тераса та зоряне небо над головою. Ідеально для відпочинку удвох.',
  2, 2, 0, 1, 1, array['Біля води', 'Зоряне небо']::text[],
  'Україна', 'vol', 'Шацьк', 'вул. Демонстраційна, 38', 51.490791454885155, 23.92934546397626,
  3100, 'UAH', 2, 350, 2, 0,
  'moderate', '15:00', '11:00', '', '',
  4.7, 4, 4226, '[{"at":"2026-08-14T10:00:00","actor":"Марія Савчук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-08-15T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-08-14T10:00:00'::timestamptz, '2026-12-09T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-22', 'listing-photos', null, 'rovela-demo://glamping', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-22' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-22', 'listing-photos', null, 'rovela-demo://kitchen', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-22' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-22', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-22' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-22', 'listing-photos', null, 'rovela-demo://firepit', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-22' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-22', 'listing-photos', null, 'rovela-demo://bedroom', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-22' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'hottub') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-22', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-21', 'l-22', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 4300)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-23', 'h-4', 'glamping', 'demo', true, 'Глемпінг над Дністром', 'Комфорт готелю серед природи: тепле ліжко, власна тераса та зоряне небо над головою. Ідеально для відпочинку удвох.',
  3, 3, 0, 2, 1, array['Прозорий купол', 'Біля води', 'Зоряне небо']::text[],
  'Україна', 'khm', 'Бакота', 'вул. Демонстраційна, 32', 48.613270014175214, 27.02809507409856,
  2900, 'UAH', 2, 350, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.3, 51, 4145, '[{"at":"2026-04-21T10:00:00","actor":"Богдан Литвин","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-04-22T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-04-21T10:00:00'::timestamptz, '2026-12-07T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-23', 'listing-photos', null, 'rovela-demo://glamping', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-23' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-23', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-23' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-23', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-23' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-23', 'listing-photos', null, 'rovela-demo://bedroom', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-23' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-23', 'listing-photos', null, 'rovela-demo://kitchen', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-23' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'hottub') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-23', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-22', 'l-23', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 4100)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-24', 'h-1', 'glamping', 'moderation', true, 'Купольний табір «Зорі»', 'Комфорт готелю серед природи: тепле ліжко, власна тераса та зоряне небо над головою. Ідеально для відпочинку удвох.',
  2, 2, 0, 1, 1, array['Прозорий купол']::text[],
  'Україна', 'if', 'Микуличин', 'вул. Демонстраційна, 7', 48.37440877731424, 24.585984236765654,
  3600, 'UAH', 2, 450, 2, 0,
  'moderate', '15:00', '11:00', '', '',
  0, 0, 1, '[{"at":"2026-04-17T10:00:00","actor":"Олена Коваль","action":"Об''єкт створено та надіслано на перевірку","note":""}]'::jsonb, '2026-04-17T10:00:00'::timestamptz, '2026-12-10T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-24', 'listing-photos', null, 'rovela-demo://glamping', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-24' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-24', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-24' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-24', 'listing-photos', null, 'rovela-demo://bedroom', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-24' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-24', 'listing-photos', null, 'rovela-demo://kitchen', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-24' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-24', 'listing-photos', null, 'rovela-demo://terrace', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-24' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'terrace') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'meals') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'kids') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-24', 'hottub') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-23', 'l-24', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 5000)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-25', 'h-5', 'camping', 'demo', true, 'Кемпінг «Тиха затока»', 'Облаштований кемпінг із рівними ділянками, душем і місцем для вогнища. Підходить для наметів та автодомів.',
  4, 14, 0, 0, 0, array['Сосновий ліс', 'Прокат спорядження', 'Місця для автодомів']::text[],
  'Україна', 'myk', 'Коблеве', 'вул. Демонстраційна, 36', 46.68739462433755, 31.187377109877765,
  450, 'UAH', 2, 50, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  5, 10, 4171, '[{"at":"2026-11-10T10:00:00","actor":"Наталія Ткачук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-11-11T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-11-10T10:00:00'::timestamptz, '2026-12-06T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-25', 'listing-photos', null, 'rovela-demo://camping', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-25' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-25', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-25' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-25', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-25' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-25', 'listing-photos', null, 'rovela-demo://tent', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-25' and sort_order = 3);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'shop') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-25', 'security') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-26', 'h-3', 'camping', 'demo', true, 'Кемпінг біля Світязя', 'Облаштований кемпінг із рівними ділянками, душем і місцем для вогнища. Підходить для наметів та автодомів.',
  4, 24, 0, 0, 0, array['Берег озера', 'Місця для автодомів', 'Дитячий майданчик']::text[],
  'Україна', 'vol', 'Світязь', 'вул. Демонстраційна, 47', 51.49557853636052, 23.890558189928534,
  380, 'UAH', 2, 50, 1, 0,
  'flexible', '15:00', '11:00', '', '',
  4.7, 29, 1652, '[{"at":"2026-10-15T10:00:00","actor":"Марія Савчук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-10-16T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-10-15T10:00:00'::timestamptz, '2026-12-04T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-26', 'listing-photos', null, 'rovela-demo://camping', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-26' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-26', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-26' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-26', 'listing-photos', null, 'rovela-demo://tent', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-26' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-26', 'listing-photos', null, 'rovela-demo://firepit', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-26' and sort_order = 3);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'firepit') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-26', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-27', 'h-6', 'camping', 'moderation', true, 'Кемпінг на Хортиці', 'Облаштований кемпінг із рівними ділянками, душем і місцем для вогнища. Підходить для наметів та автодомів.',
  4, 9, 0, 0, 0, array['Берег озера', 'Прокат спорядження']::text[],
  'Україна', 'zap', 'Запоріжжя', 'вул. Демонстраційна, 20', 47.85917076202687, 35.15790111501739,
  350, 'UAH', 2, 50, 1, 0,
  'strict', '15:00', '11:00', '', '',
  0, 0, 5, '[{"at":"2026-07-15T10:00:00","actor":"Олег Кравець","action":"Об''єкт створено та надіслано на перевірку","note":""}]'::jsonb, '2026-07-15T10:00:00'::timestamptz, '2026-12-08T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-27', 'listing-photos', null, 'rovela-demo://camping', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-27' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-27', 'listing-photos', null, 'rovela-demo://tent', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-27' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-27', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-27' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-27', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-27' and sort_order = 3);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-27', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-27', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-27', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-27', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-27', 'firepit') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-27', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-27', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-27', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-28', 'h-6', 'camping', 'demo', true, 'Кемпінг над Тетеревом', 'Облаштований кемпінг із рівними ділянками, душем і місцем для вогнища. Підходить для наметів та автодомів.',
  4, 28, 0, 0, 0, array['Місця для автодомів']::text[],
  'Україна', 'zhy', 'Житомир', 'вул. Демонстраційна, 63', 50.23336983040236, 28.69172491141483,
  300, 'UAH', 2, 50, 1, 0,
  'flexible', '15:00', '11:00', '', '',
  4.7, 56, 3924, '[{"at":"2026-09-22T10:00:00","actor":"Олег Кравець","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-09-23T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-09-22T10:00:00'::timestamptz, '2026-12-09T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-28', 'listing-photos', null, 'rovela-demo://camping', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-28' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-28', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-28' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-28', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-28' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-28', 'listing-photos', null, 'rovela-demo://tent', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-28' and sort_order = 3);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'shop') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-28', 'security') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-29', 'h-8', 'tent', 'demo', true, 'Місце під намет із видом на Говерлу', 'Тиха ділянка для власного намету з гарним краєвидом. Вода та місце для вогнища поруч, авто можна залишити неподалік.',
  3, 12, 0, 0, 0, array['Дика природа']::text[],
  'Україна', 'if', 'Ворохта', 'вул. Демонстраційна, 22', 48.29357056272681, 24.52969620710984,
  180, 'UAH', 2, 50, 1, 0,
  'strict', '15:00', '11:00', '', '',
  4.9, 38, 4797, '[{"at":"2026-02-17T10:00:00","actor":"Василь Дмитрук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-02-18T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-02-17T10:00:00'::timestamptz, '2026-12-10T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-29', 'listing-photos', null, 'rovela-demo://tent', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-29' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-29', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-29' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-29', 'listing-photos', null, 'rovela-demo://camping', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-29' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-29', 'listing-photos', null, 'rovela-demo://firepit', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-29' and sort_order = 3);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-29', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-29', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-29', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-29', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-29', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-29', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-29', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-29', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-30', 'h-4', 'tent', 'demo', true, 'Намет на березі Дністра', 'Тиха ділянка для власного намету з гарним краєвидом. Вода та місце для вогнища поруч, авто можна залишити неподалік.',
  3, 25, 0, 0, 0, array['Вид на гори', 'Дика природа', 'Під''їзд авто']::text[],
  'Україна', 'khm', 'Бакота', 'вул. Демонстраційна, 17', 48.58941211603582, 27.00468536662683,
  150, 'UAH', 2, 50, 1, 0,
  'flexible', '15:00', '11:00', '', '',
  4.5, 4, 1773, '[{"at":"2026-03-10T10:00:00","actor":"Богдан Литвин","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-03-11T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-03-10T10:00:00'::timestamptz, '2026-12-11T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-30', 'listing-photos', null, 'rovela-demo://tent', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-30' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-30', 'listing-photos', null, 'rovela-demo://camping', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-30' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-30', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-30' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-30', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-30' and sort_order = 3);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-30', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-30', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-30', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-30', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-30', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-30', 'lake') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-30', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-31', 'h-6', 'tent', 'demo', true, 'Галявина в сосновому лісі', 'Тиха ділянка для власного намету з гарним краєвидом. Вода та місце для вогнища поруч, авто можна залишити неподалік.',
  2, 12, 0, 0, 0, array['Рівна ділянка']::text[],
  'Україна', 'chn', 'Чернігів', 'вул. Демонстраційна, 74', 51.51797429406251, 31.29953578837514,
  120, 'UAH', 2, 50, 1, 0,
  'flexible', '15:00', '11:00', '', '',
  4.6, 49, 3248, '[{"at":"2026-09-11T10:00:00","actor":"Олег Кравець","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-09-12T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-09-11T10:00:00'::timestamptz, '2026-12-04T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-31', 'listing-photos', null, 'rovela-demo://tent', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-31' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-31', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-31' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-31', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-31' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-31', 'listing-photos', null, 'rovela-demo://camping', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-31' and sort_order = 3);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-31', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-31', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-31', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-31', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-31', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-31', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-32', 'h-3', 'motorhome', 'demo', true, 'Автодім на чотири місця', 'Повністю споряджений автодім: кухня, душ, опалення та спальні місця. Беріть ключі й вирушайте власним маршрутом.',
  4, 4, 0, 2, 0, array['Автоматична коробка', 'Категорія B', 'Без обмеження пробігу']::text[],
  'Україна', 'kyiv', 'Київ', 'вул. Демонстраційна, 10', 50.42355436432399, 30.553049338684975,
  4800, 'UAH', 2, 600, 2, 2000,
  'flexible', '15:00', '11:00', '', '',
  5, 23, 1792, '[{"at":"2026-06-21T10:00:00","actor":"Марія Савчук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-06-22T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-06-21T10:00:00'::timestamptz, '2026-12-05T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-32', 'listing-photos', null, 'rovela-demo://motorhome', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-32' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-32', 'listing-photos', null, 'rovela-demo://tent', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-32' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-32', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-32' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-32', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-32' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-32', 'listing-photos', null, 'rovela-demo://camping', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-32' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-32', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-32', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-32', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-32', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-32', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-32', 'fridge') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-32', 'insurance') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-32', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-31', 'l-32', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 6700)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-33', 'h-2', 'motorhome', 'demo', true, 'Компактний кемпер для двох', 'Повністю споряджений автодім: кухня, душ, опалення та спальні місця. Беріть ключі й вирушайте власним маршрутом.',
  2, 2, 0, 1, 0, array['Доставка до клієнта']::text[],
  'Україна', 'lviv', 'Львів', 'вул. Демонстраційна, 21', 49.8690925809674, 23.995981439531594,
  4200, 'UAH', 2, 500, 2, 2000,
  'moderate', '15:00', '11:00', '', '',
  4.9, 86, 2005, '[{"at":"2026-03-02T10:00:00","actor":"Тарас Гнатюк","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-03-03T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-03-02T10:00:00'::timestamptz, '2026-12-11T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-33', 'listing-photos', null, 'rovela-demo://motorhome', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-33' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-33', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-33' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-33', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-33' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-33', 'listing-photos', null, 'rovela-demo://camping', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-33' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-33', 'listing-photos', null, 'rovela-demo://tent', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-33' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'fridge') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'solar') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'bikerack') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-33', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-32', 'l-33', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 5900)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-34', 'h-1', 'motorhome', 'demo', true, 'Автодім для подорожі Карпатами', 'Повністю споряджений автодім: кухня, душ, опалення та спальні місця. Беріть ключі й вирушайте власним маршрутом.',
  5, 5, 0, 3, 0, array['Доставка до клієнта']::text[],
  'Україна', 'if', 'Івано-Франківськ', 'вул. Демонстраційна, 79', 48.90327563347984, 24.70037503975108,
  4500, 'UAH', 2, 550, 2, 2000,
  'moderate', '15:00', '11:00', '', '',
  4.5, 57, 4285, '[{"at":"2026-06-12T10:00:00","actor":"Олена Коваль","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-06-13T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-06-12T10:00:00'::timestamptz, '2026-12-06T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-34', 'listing-photos', null, 'rovela-demo://motorhome', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-34' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-34', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-34' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-34', 'listing-photos', null, 'rovela-demo://camping', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-34' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-34', 'listing-photos', null, 'rovela-demo://tent', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-34' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-34', 'listing-photos', null, 'rovela-demo://firepit', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-34' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-34', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-34', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-34', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-34', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-34', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-34', 'fridge') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-34', 'solar') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-34', 'bikerack') on conflict (listing_id, amenity_code) do nothing;
insert into public.seasonal_prices (id, listing_id, label, start_date, end_date, nightly_price)
values ('s-33', 'l-34', 'Святковий сезон', '2026-12-28'::date, '2027-01-08'::date, 6300)
on conflict (id) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-35', 'h-3', 'caravan', 'demo', true, 'Караван біля озера', 'Затишний караван із маркізою та меблями для відпочинку надворі. Усе необхідне всередині, природа — за дверима.',
  3, 3, 0, 2, 0, array['Стаціонарно на ділянці', 'Можна буксирувати', 'Біля води']::text[],
  'Україна', 'vol', 'Шацьк', 'вул. Демонстраційна, 2', 51.488742086670364, 23.9465658066757,
  1600, 'UAH', 2, 200, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.7, 78, 2370, '[{"at":"2026-10-16T10:00:00","actor":"Марія Савчук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-10-17T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-10-16T10:00:00'::timestamptz, '2026-12-06T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-35', 'listing-photos', null, 'rovela-demo://caravan', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-35' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-35', 'listing-photos', null, 'rovela-demo://camping', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-35' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-35', 'listing-photos', null, 'rovela-demo://tent', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-35' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-35', 'listing-photos', null, 'rovela-demo://firepit', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-35' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-35', 'listing-photos', null, 'rovela-demo://terrace', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-35' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'fridge') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'solar') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'bikerack') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'awning') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'parking') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-35', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-36', 'h-5', 'caravan', 'blocked', true, 'Ретро-караван у саду', 'Затишний караван із маркізою та меблями для відпочинку надворі. Усе необхідне всередині, природа — за дверима.',
  2, 2, 0, 1, 0, array['Можна буксирувати']::text[],
  'Україна', 'vin', 'Вінниця', 'вул. Демонстраційна, 1', 49.23898255529292, 28.467727054633944,
  1400, 'UAH', 2, 150, 1, 0,
  'moderate', '15:00', '11:00', '', 'Повторні скарги гостей на невідповідність умов.',
  4.9, 13, 534, '[{"at":"2026-05-25T10:00:00","actor":"Наталія Ткачук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-05-26T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""},{"at":"2026-12-02T12:00:00","actor":"Ірина Бондар","action":"Об''єкт заблоковано","note":"Повторні скарги гостей на невідповідність умов."}]'::jsonb, '2026-05-25T10:00:00'::timestamptz, '2026-12-05T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-36', 'listing-photos', null, 'rovela-demo://caravan', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-36' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-36', 'listing-photos', null, 'rovela-demo://tent', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-36' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-36', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-36' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-36', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-36' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-36', 'listing-photos', null, 'rovela-demo://camping', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-36' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-36', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-36', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-36', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-36', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-36', 'bikerack') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-36', 'awning') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-36', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-37', 'h-5', 'caravan', 'demo', true, 'Караван на узбережжі', 'Затишний караван із маркізою та меблями для відпочинку надворі. Усе необхідне всередині, природа — за дверима.',
  4, 4, 0, 2, 0, array['Біля води', 'Ретро-стиль']::text[],
  'Україна', 'odesa', 'Затока', 'вул. Демонстраційна, 63', 46.06383611630462, 30.484717121925204,
  1800, 'UAH', 2, 200, 1, 0,
  'strict', '15:00', '11:00', '', '',
  4.5, 64, 4092, '[{"at":"2026-03-11T10:00:00","actor":"Наталія Ткачук","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-03-12T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-03-11T10:00:00'::timestamptz, '2026-12-04T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-37', 'listing-photos', null, 'rovela-demo://caravan', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-37' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-37', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-37' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-37', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-37' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-37', 'listing-photos', null, 'rovela-demo://camping', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-37' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-37', 'listing-photos', null, 'rovela-demo://tent', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-37' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-37', 'kitchen') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-37', 'heating') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-37', 'ac') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-37', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-37', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-37', 'fridge') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-37', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-37', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-38', 'h-1', 'rvpark', 'demo', true, 'Стоянка «Карпатський двір»', 'Майданчик для автодомів із підключенням до електрики, питною водою та зливом. Зручний під''їзд і спокійна територія.',
  4, 29, 0, 0, 0, array['Довжина до 8 м', 'Цілодобовий заїзд', 'Поруч траса']::text[],
  'Україна', 'if', 'Яремче', 'вул. Демонстраційна, 17', 48.43761423418299, 24.55517985858396,
  500, 'UAH', 2, 50, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.9, 17, 4630, '[{"at":"2026-09-23T10:00:00","actor":"Олена Коваль","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-09-24T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-09-23T10:00:00'::timestamptz, '2026-12-05T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-38', 'listing-photos', null, 'rovela-demo://rvpark', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-38' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-38', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-38' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-38', 'listing-photos', null, 'rovela-demo://camping', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-38' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-38', 'listing-photos', null, 'rovela-demo://tent', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-38' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-38', 'listing-photos', null, 'rovela-demo://firepit', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-38' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'greywater') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'chemtoilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'security') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-38', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-39', 'h-4', 'rvpark', 'demo', true, 'Кемпер-майданчик біля Умані', 'Майданчик для автодомів із підключенням до електрики, питною водою та зливом. Зручний під''їзд і спокійна територія.',
  4, 14, 0, 0, 0, array['Довжина до 8 м', 'Тверде покриття', 'Тінь від дерев']::text[],
  'Україна', 'chk', 'Умань', 'вул. Демонстраційна, 32', 48.7680192429075, 30.253415775097164,
  400, 'UAH', 2, 50, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.8, 28, 1933, '[{"at":"2026-08-19T10:00:00","actor":"Богдан Литвин","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-08-20T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-08-19T10:00:00'::timestamptz, '2026-12-10T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-39', 'listing-photos', null, 'rovela-demo://rvpark', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-39' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-39', 'listing-photos', null, 'rovela-demo://camping', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-39' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-39', 'listing-photos', null, 'rovela-demo://tent', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-39' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-39', 'listing-photos', null, 'rovela-demo://firepit', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-39' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-39', 'listing-photos', null, 'rovela-demo://terrace', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-39' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-39', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-39', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-39', 'greywater') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-39', 'chemtoilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-39', 'security') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-39', 'shop') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-39', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-39', 'accessible') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-40', 'h-5', 'rvpark', 'moderation', true, 'Стоянка біля Дунаю', 'Майданчик для автодомів із підключенням до електрики, питною водою та зливом. Зручний під''їзд і спокійна територія.',
  4, 29, 0, 0, 0, array['Довжина до 8 м']::text[],
  'Україна', 'odesa', 'Вилкове', 'вул. Демонстраційна, 66', 45.41390043225326, 29.560951565448196,
  420, 'UAH', 2, 50, 1, 0,
  'strict', '15:00', '11:00', '', '',
  0, 0, 33, '[{"at":"2026-06-02T10:00:00","actor":"Наталія Ткачук","action":"Об''єкт створено та надіслано на перевірку","note":""}]'::jsonb, '2026-06-02T10:00:00'::timestamptz, '2026-12-08T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-40', 'listing-photos', null, 'rovela-demo://rvpark', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-40' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-40', 'listing-photos', null, 'rovela-demo://tent', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-40' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-40', 'listing-photos', null, 'rovela-demo://firepit', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-40' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-40', 'listing-photos', null, 'rovela-demo://terrace', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-40' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-40', 'listing-photos', null, 'rovela-demo://camping', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-40' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-40', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-40', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-40', 'greywater') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-40', 'chemtoilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-40', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-40', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-40', 'shop') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-40', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-41', 'h-2', 'rvpark', 'demo', true, 'Майданчик для автодомів у Тернополі', 'Майданчик для автодомів із підключенням до електрики, питною водою та зливом. Зручний під''їзд і спокійна територія.',
  4, 10, 0, 0, 0, array['Поруч траса', 'Тінь від дерев']::text[],
  'Україна', 'ter', 'Тернопіль', 'вул. Демонстраційна, 75', 49.53199854834843, 25.63143859048858,
  380, 'UAH', 2, 50, 1, 0,
  'flexible', '15:00', '11:00', '', '',
  4.7, 32, 2614, '[{"at":"2026-02-20T10:00:00","actor":"Тарас Гнатюк","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-02-21T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-02-20T10:00:00'::timestamptz, '2026-12-05T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-41', 'listing-photos', null, 'rovela-demo://rvpark', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-41' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-41', 'listing-photos', null, 'rovela-demo://firepit', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-41' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-41', 'listing-photos', null, 'rovela-demo://terrace', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-41' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-41', 'listing-photos', null, 'rovela-demo://camping', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-41' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-41', 'listing-photos', null, 'rovela-demo://tent', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-41' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-41', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-41', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-41', 'greywater') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-41', 'chemtoilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-41', 'shower') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-41', 'toilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-41', 'bbq') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-41', 'pets') on conflict (listing_id, amenity_code) do nothing;
insert into public.listings (
  id, host_id, category, status, is_demo, title, description,
  guests, sleeps, bedrooms, beds, bathrooms, features,
  country, region, city, address, lat, lng,
  price, currency, included_guests, extra_guest_fee, min_nights, deposit,
  cancellation, check_in_time, check_out_time, paused_by, moderation_note,
  rating, reviews_count, views, history, created_at, updated_at
) values (
  'l-42', 'h-6', 'rvpark', 'demo', true, 'Кемпер-стоп Миргород', 'Майданчик для автодомів із підключенням до електрики, питною водою та зливом. Зручний під''їзд і спокійна територія.',
  4, 21, 0, 0, 0, array['Довжина до 8 м', 'Цілодобовий заїзд', 'Тінь від дерев']::text[],
  'Україна', 'pol', 'Миргород', 'вул. Демонстраційна, 43', 49.952286580052224, 33.58472163827717,
  360, 'UAH', 2, 50, 1, 0,
  'moderate', '15:00', '11:00', '', '',
  4.3, 7, 2877, '[{"at":"2026-07-11T10:00:00","actor":"Олег Кравець","action":"Об''єкт створено та надіслано на перевірку","note":""},{"at":"2026-07-12T14:30:00","actor":"Ірина Бондар","action":"Схвалено до публікації","note":""}]'::jsonb, '2026-07-11T10:00:00'::timestamptz, '2026-12-08T10:00:00'::timestamptz
) on conflict (id) do nothing;
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-42', 'listing-photos', null, 'rovela-demo://rvpark', 0, true
where not exists (select 1 from public.listing_photos where listing_id = 'l-42' and sort_order = 0);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-42', 'listing-photos', null, 'rovela-demo://terrace', 1, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-42' and sort_order = 1);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-42', 'listing-photos', null, 'rovela-demo://camping', 2, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-42' and sort_order = 2);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-42', 'listing-photos', null, 'rovela-demo://tent', 3, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-42' and sort_order = 3);
insert into public.listing_photos (listing_id, storage_bucket, storage_path, url, sort_order, is_cover)
select 'l-42', 'listing-photos', null, 'rovela-demo://firepit', 4, false
where not exists (select 1 from public.listing_photos where listing_id = 'l-42' and sort_order = 4);
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-42', 'electricity') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-42', 'water') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-42', 'greywater') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-42', 'chemtoilet') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-42', 'wifi') on conflict (listing_id, amenity_code) do nothing;
insert into public.listing_amenities (listing_id, amenity_code)
values ('l-42', 'bbq') on conflict (listing_id, amenity_code) do nothing;
