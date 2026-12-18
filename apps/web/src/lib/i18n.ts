/** UI strings (English + Arabic). Admins can override any key from Admin → Content → Translations. */
export type Locale = 'en' | 'ar';

const en = {
  'nav.flights': 'Flights',
  'nav.hotels': 'Hotels',
  'nav.deals': 'Deals',
  'nav.contact': 'Contact',
  'nav.language': 'العربية',
  'hero.kicker': 'GraceLink Travel & Tourism',
  'hero.title': 'The world, beautifully compared.',
  'hero.subtitle': 'Compare prices from many airlines and travel partners, then book directly with the one you choose.',
  'tab.flights': 'Flights', 'tab.hotels': 'Hotels', 'tab.cars': 'Cars', 'tab.tours': 'Tours', 'tab.insurance': 'Insurance', 'tab.esim': 'eSIM', 'tab.transfers': 'Transfers', 'tab.other': 'More',
  'form.roundtrip': 'Round trip', 'form.oneway': 'One way', 'form.multicity': 'Multi-city',
  'form.from': 'From', 'form.to': 'To', 'form.depart': 'Depart', 'form.return': 'Return',
  'form.destination': 'Destination or city', 'form.checkin': 'Check-in', 'form.checkout': 'Check-out',
  'form.travellers': 'Travellers', 'form.adults': 'Adults', 'form.children': 'Children (2–11)', 'form.infants': 'Infants (under 2)', 'form.rooms': 'Rooms',
  'form.cabin': 'Cabin', 'cabin.economy': 'Economy', 'cabin.premium': 'Premium economy', 'cabin.business': 'Business', 'cabin.first': 'First',
  'form.addLeg': 'Add flight', 'form.removeLeg': 'Remove', 'form.search': 'Search', 'form.swap': 'Swap origin and destination',
  'form.flexible': 'My dates are flexible', 'form.done': 'Done', 'form.where': 'Where to?',
  'results.title': 'Search results',
  'results.poweredBy': 'Powered by GraceLink Travel',
  'results.sort.cheapest': 'Cheapest', 'results.sort.fastest': 'Fastest', 'results.sort.best': 'Best',
  'results.filters': 'Filters', 'results.stops': 'Stops', 'results.direct': 'Direct', 'results.oneStop': '1 stop', 'results.twoPlus': '2+ stops',
  'results.airlines': 'Airlines', 'results.departTime': 'Departure time', 'results.maxDuration': 'Max. duration', 'results.maxPrice': 'Max. price',
  'results.stars': 'Star rating', 'results.minRating': 'Min. guest rating', 'results.reset': 'Reset filters',
  'results.ownBadge': 'Issued by GraceLink', 'results.bookWhatsapp': 'Book with GraceLink on WhatsApp', 'results.orWhatsapp': 'Or book with our team on WhatsApp',
  'results.whatsappNote': 'Opens WhatsApp with your flight details. Our team confirms the fare and issues your ticket.', 'results.baggage': 'Baggage',
  'results.book': 'Book on {partner}', 'results.view': 'View deal on {partner}', 'results.alsoOn': 'Also on {n} more',
  'results.searching': 'Searching our partners…', 'results.none': 'No results matched. Try other dates or loosen the filters.',
  'results.count': '{n} results', 'results.providers': 'Partners searched', 'results.cached': 'Recently seen price — confirm on the partner site',
  'results.error': 'Something went wrong. Please try again.', 'results.perNight': '/ night', 'results.total': 'total',
  'results.leg': 'Flight {n}', 'results.calendar': 'Cheapest by day', 'results.outbound': 'Outbound', 'results.inbound': 'Return',
  'results.redirectNote': 'You will book directly with the partner. Prices can change until you confirm.',
  'results.redirectNoteOwn': 'Partner offers are booked directly with the partner. GraceLink fares are booked with our team on WhatsApp. Prices can change until you confirm.',
  'time.morning': 'Morning', 'time.afternoon': 'Afternoon', 'time.evening': 'Evening', 'time.night': 'Night',
  'home.deals': 'Handpicked deals', 'home.popular': 'Popular routes', 'home.destinations': 'Destinations we love', 'home.from': 'from',
  'home.why1t': 'Many partners, one search', 'home.why1': 'We compare airlines, online travel agencies and booking sites side by side.',
  'home.why2t': 'Book with the partner', 'home.why2': 'You pay the partner directly. GraceLink never charges a booking fee.',
  'home.why3t': 'Riyadh & London', 'home.why3': 'Real people in Saudi Arabia and the UK, ready to help with your trip.',
  'route.title': 'Flights from {from} to {to}', 'route.cheapest': 'Cheapest months', 'route.search': 'Search {from} → {to}',
  'dest.title': 'Travel to {city}', 'dest.flights': 'Popular flights to {city}',
  'contact.title': 'Talk to us', 'contact.sa': 'Saudi Arabia', 'contact.uk': 'United Kingdom', 'contact.whatsapp': 'WhatsApp',
  'footer.disclosure': 'GraceLink Travel is a comparison service. Bookings are made with our partners, who may pay us a commission. This does not change the price you pay.',
  'footer.rights': 'All rights reserved.',
  'currency.label': 'Currency',
  'redirect.title': 'We could not open that deal', 'redirect.body': 'The price may have expired. Please run your search again.', 'redirect.back': 'Back to search',
  'notfound.title': 'Page not found',
};

export type Key = keyof typeof en;

const ar: Record<Key, string> = {
  'nav.flights': 'رحلات طيران', 'nav.hotels': 'فنادق', 'nav.deals': 'عروض', 'nav.contact': 'اتصل بنا', 'nav.language': 'English',
  'hero.kicker': 'جريس لينك للسفر والسياحة',
  'hero.title': 'العالم، بمقارنة أجمل.',
  'hero.subtitle': 'قارن الأسعار من شركات طيران وشركاء سفر متعددين، ثم احجز مباشرة مع من تختار.',
  'tab.flights': 'طيران', 'tab.hotels': 'فنادق', 'tab.cars': 'سيارات', 'tab.tours': 'جولات', 'tab.insurance': 'تأمين', 'tab.esim': 'شريحة eSIM', 'tab.transfers': 'توصيل', 'tab.other': 'المزيد',
  'form.roundtrip': 'ذهاب وعودة', 'form.oneway': 'ذهاب فقط', 'form.multicity': 'وجهات متعددة',
  'form.from': 'من', 'form.to': 'إلى', 'form.depart': 'المغادرة', 'form.return': 'العودة',
  'form.destination': 'الوجهة أو المدينة', 'form.checkin': 'تسجيل الوصول', 'form.checkout': 'تسجيل المغادرة',
  'form.travellers': 'المسافرون', 'form.adults': 'بالغون', 'form.children': 'أطفال (2–11)', 'form.infants': 'رضّع (أقل من سنتين)', 'form.rooms': 'الغرف',
  'form.cabin': 'الدرجة', 'cabin.economy': 'السياحية', 'cabin.premium': 'السياحية المميزة', 'cabin.business': 'رجال الأعمال', 'cabin.first': 'الأولى',
  'form.addLeg': 'إضافة رحلة', 'form.removeLeg': 'حذف', 'form.search': 'بحث', 'form.swap': 'تبديل المغادرة والوصول',
  'form.flexible': 'تواريخي مرنة', 'form.done': 'تم', 'form.where': 'إلى أين؟',
  'results.title': 'نتائج البحث',
  'results.poweredBy': 'بدعم من جريس لينك للسفر',
  'results.sort.cheapest': 'الأرخص', 'results.sort.fastest': 'الأسرع', 'results.sort.best': 'الأفضل',
  'results.filters': 'التصفية', 'results.stops': 'التوقفات', 'results.direct': 'مباشر', 'results.oneStop': 'توقف واحد', 'results.twoPlus': 'توقفان أو أكثر',
  'results.airlines': 'شركات الطيران', 'results.departTime': 'وقت المغادرة', 'results.maxDuration': 'أقصى مدة', 'results.maxPrice': 'أقصى سعر',
  'results.stars': 'تصنيف النجوم', 'results.minRating': 'أدنى تقييم للضيوف', 'results.reset': 'إعادة الضبط',
  'results.ownBadge': 'صادرة من جريس لينك', 'results.bookWhatsapp': 'احجز مع جريس لينك عبر واتساب', 'results.orWhatsapp': 'أو احجز مع فريقنا عبر واتساب',
  'results.whatsappNote': 'يفتح واتساب مع تفاصيل رحلتك. يؤكد فريقنا السعر ويصدر تذكرتك.', 'results.baggage': 'الأمتعة',
  'results.book': 'احجز عبر {partner}', 'results.view': 'اعرض العرض على {partner}', 'results.alsoOn': 'متوفر أيضاً لدى {n} آخرين',
  'results.searching': 'نبحث لدى شركائنا…', 'results.none': 'لا توجد نتائج مطابقة. جرّب تواريخ أخرى أو خفّف التصفية.',
  'results.count': '{n} نتيجة', 'results.providers': 'الشركاء الذين بحثنا لديهم', 'results.cached': 'سعر شوهد مؤخراً — تأكد منه على موقع الشريك',
  'results.error': 'حدث خطأ. يرجى المحاولة مرة أخرى.', 'results.perNight': '/ ليلة', 'results.total': 'الإجمالي',
  'results.leg': 'الرحلة {n}', 'results.calendar': 'الأرخص حسب اليوم', 'results.outbound': 'الذهاب', 'results.inbound': 'العودة',
  'results.redirectNote': 'ستحجز مباشرة مع الشريك. قد تتغير الأسعار حتى تأكيد الحجز.',
  'results.redirectNoteOwn': 'تُحجز عروض الشركاء مباشرة مع الشريك، وتُحجز عروض جريس لينك مع فريقنا عبر واتساب. قد تتغير الأسعار حتى تأكيد الحجز.',
  'time.morning': 'صباحاً', 'time.afternoon': 'ظهراً', 'time.evening': 'مساءً', 'time.night': 'ليلاً',
  'home.deals': 'عروض مختارة', 'home.popular': 'وجهات رائجة', 'home.destinations': 'وجهات نحبها', 'home.from': 'ابتداءً من',
  'home.why1t': 'شركاء كثيرون، بحث واحد', 'home.why1': 'نقارن شركات الطيران ووكالات السفر ومواقع الحجز جنباً إلى جنب.',
  'home.why2t': 'احجز مع الشريك', 'home.why2': 'تدفع للشريك مباشرة. جريس لينك لا تفرض أي رسوم حجز.',
  'home.why3t': 'الرياض ولندن', 'home.why3': 'فريق حقيقي في السعودية والمملكة المتحدة جاهز لمساعدتك.',
  'route.title': 'رحلات من {from} إلى {to}', 'route.cheapest': 'أرخص الأشهر', 'route.search': 'ابحث {from} ← {to}',
  'dest.title': 'السفر إلى {city}', 'dest.flights': 'رحلات رائجة إلى {city}',
  'contact.title': 'تواصل معنا', 'contact.sa': 'المملكة العربية السعودية', 'contact.uk': 'المملكة المتحدة', 'contact.whatsapp': 'واتساب',
  'footer.disclosure': 'جريس لينك للسفر خدمة مقارنة. تتم الحجوزات مع شركائنا الذين قد يدفعون لنا عمولة، ولا يغيّر ذلك السعر الذي تدفعه.',
  'footer.rights': 'جميع الحقوق محفوظة.',
  'currency.label': 'العملة',
  'redirect.title': 'تعذّر فتح هذا العرض', 'redirect.body': 'ربما انتهت صلاحية السعر. يرجى إعادة البحث.', 'redirect.back': 'العودة إلى البحث',
  'notfound.title': 'الصفحة غير موجودة',
};

export const DICTS: Record<Locale, Record<Key, string>> = { en, ar };

export function makeT(locale: Locale, overrides: Partial<Record<string, string>> = {}) {
  const d = { ...DICTS[locale], ...overrides } as Record<string, string>;
  return (key: Key, vars: Record<string, string | number> = {}) =>
    (d[key] ?? DICTS.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

export const localePath = (locale: Locale, path: string) => (locale === 'ar' ? '/ar' + (path === '/' ? '/' : path) : path);
