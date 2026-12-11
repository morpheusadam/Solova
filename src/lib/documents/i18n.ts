import { minorUnitFactor } from "~/lib/money";

import { type BillingCycle, type DateLike, type DocLang, toUtcDate } from "./types";

/**
 * Printed-document vocabulary in English, Turkish and Arabic, plus the date,
 * number and currency formatting each language uses. Templates read these as
 * {{t.total}}, {{t.subject}}, …
 */

const LABELS = {
  EN: {
    quotation: "Quotation",
    invoice: "Invoice",
    contract: "Service Agreement",
    quotationNo: "Quotation No.",
    invoiceNo: "Invoice No.",
    contractNo: "Contract No.",
    date: "Date",
    issueDate: "Issue date",
    validUntil: "Valid until",
    dueDate: "Due date",
    to: "To",
    billTo: "Bill to",
    attn: "Attn.",
    subject: "Subject",
    reference: "Reference",
    no: "#",
    description: "Description",
    period: "Period",
    qty: "Qty",
    unitPrice: "Unit price",
    discount: "Discount",
    taxShort: "VAT",
    taxRate: "VAT %",
    amount: "Amount",
    subtotal: "Subtotal",
    total: "Total",
    totalDue: "Total due",
    paid: "Paid",
    balanceDue: "Balance due",
    included: "Included",
    branch: "branch",
    branchesLabel: "Branches",
    branchesOpenNote: "Prices marked “/ branch” are charged for each branch.",
    notes: "Notes",
    terms: "Terms & conditions",
    paymentDetails: "Payment details",
    taxId: "Tax ID",
    taxOffice: "Tax office",
    recurringCharges: "Recurring charges",
    optionalServices: "Optional services",
    optionsOne: "You may choose one of these options or none; they cannot be combined.",
    optionsAny: "You may choose any combination of these options.",
    perCycle: "per cycle",
    parties: "Parties",
    provider: "Service provider",
    client: "Client",
    effectiveDate: "Effective date",
    endDate: "End date",
    scopeAndFees: "Scope & fees",
    contractValue: "Contract value",
    monthlyFee: "Monthly fee",
    billing: "Billing",
    basedOnQuotation: "Based on quotation",
    clauses: "Terms of agreement",
    signatures: "Signatures",
    signName: "Name",
    signTitle: "Title",
    signature: "Signature",
    signDate: "Date",
    page: "Page",
  },
  TR: {
    quotation: "Fiyat Teklifi",
    invoice: "Fatura",
    contract: "Hizmet Sözleşmesi",
    quotationNo: "Teklif No",
    invoiceNo: "Fatura No",
    contractNo: "Sözleşme No",
    date: "Tarih",
    issueDate: "Düzenleme tarihi",
    validUntil: "Geçerlilik",
    dueDate: "Son ödeme tarihi",
    to: "Sayın",
    billTo: "Fatura edilen",
    attn: "İlgili",
    subject: "Konu",
    reference: "Referans",
    no: "#",
    description: "Açıklama",
    period: "Süre",
    qty: "Miktar",
    unitPrice: "Birim fiyat",
    discount: "İndirim",
    taxShort: "KDV",
    taxRate: "KDV %",
    amount: "Tutar",
    subtotal: "Ara toplam",
    total: "Toplam",
    totalDue: "Genel toplam",
    paid: "Ödenen",
    balanceDue: "Kalan tutar",
    included: "Dahil",
    branch: "şube",
    branchesLabel: "Şube sayısı",
    branchesOpenNote: "“/ şube” olarak belirtilen fiyatlar her şube için ayrı ücretlendirilir.",
    notes: "Notlar",
    terms: "Şartlar ve koşullar",
    paymentDetails: "Ödeme bilgileri",
    taxId: "VKN",
    taxOffice: "Vergi dairesi",
    recurringCharges: "Tekrarlayan ücretler",
    optionalServices: "İsteğe bağlı hizmetler",
    optionsOne: "Bu seçeneklerden birini seçebilir ya da hiçbirini seçmeyebilirsiniz; seçenekler birleştirilemez.",
    optionsAny: "Bu seçeneklerden dilediğinizi birlikte seçebilirsiniz.",
    perCycle: "dönem başına",
    parties: "Taraflar",
    provider: "Hizmet sağlayıcı",
    client: "Müşteri",
    effectiveDate: "Yürürlük tarihi",
    endDate: "Bitiş tarihi",
    scopeAndFees: "Kapsam ve ücretler",
    contractValue: "Sözleşme bedeli",
    monthlyFee: "Aylık ücret",
    billing: "Faturalandırma",
    basedOnQuotation: "Dayanak teklif",
    clauses: "Sözleşme hükümleri",
    signatures: "İmzalar",
    signName: "Ad Soyad",
    signTitle: "Unvan",
    signature: "İmza",
    signDate: "Tarih",
    page: "Sayfa",
  },
  AR: {
    quotation: "عرض سعر",
    invoice: "فاتورة",
    contract: "عقد تقديم خدمات",
    quotationNo: "رقم العرض",
    invoiceNo: "رقم الفاتورة",
    contractNo: "رقم العقد",
    date: "التاريخ",
    issueDate: "تاريخ الإصدار",
    validUntil: "صالح حتى",
    dueDate: "تاريخ الاستحقاق",
    to: "إلى",
    billTo: "فاتورة إلى",
    attn: "عناية",
    subject: "الموضوع",
    reference: "المرجع",
    no: "م",
    description: "الوصف",
    period: "المدة",
    qty: "الكمية",
    unitPrice: "سعر الوحدة",
    discount: "الخصم",
    taxShort: "ض.ق.م",
    taxRate: "ض.ق.م %",
    amount: "المبلغ",
    subtotal: "المجموع الفرعي",
    total: "الإجمالي",
    totalDue: "الإجمالي المستحق",
    paid: "المدفوع",
    balanceDue: "المبلغ المتبقي",
    included: "مشمول",
    branch: "فرع",
    branchesLabel: "عدد الفروع",
    branchesOpenNote: "الأسعار المذكورة «/ فرع» تُحتسب عن كل فرع.",
    notes: "ملاحظات",
    terms: "الشروط والأحكام",
    paymentDetails: "بيانات الدفع",
    taxId: "الرقم الضريبي",
    taxOffice: "مكتب الضرائب",
    recurringCharges: "الرسوم المتكررة",
    optionalServices: "خدمات اختيارية",
    optionsOne: "يمكن اختيار أحد الخيارات أو عدم اختيار أيٍّ منها، ولا يمكن الجمع بينها.",
    optionsAny: "يمكن اختيار أيٍّ من هذه الخيارات أو الجمع بينها.",
    perCycle: "لكل دورة",
    parties: "الأطراف",
    provider: "مقدم الخدمة",
    client: "العميل",
    effectiveDate: "تاريخ السريان",
    endDate: "تاريخ الانتهاء",
    scopeAndFees: "النطاق والرسوم",
    contractValue: "قيمة العقد",
    monthlyFee: "الرسوم الشهرية",
    billing: "الفوترة",
    basedOnQuotation: "بناءً على العرض",
    clauses: "بنود الاتفاقية",
    signatures: "التوقيعات",
    signName: "الاسم",
    signTitle: "المنصب",
    signature: "التوقيع",
    signDate: "التاريخ",
    page: "صفحة",
  },
} as const;

export type DocLabels = { [K in keyof (typeof LABELS)["EN"]]: string };

export function labelsFor(lang: DocLang): DocLabels {
  return LABELS[lang];
}

export const LANGUAGE_NAMES: Record<DocLang, string> = {
  EN: "English",
  TR: "Türkçe",
  AR: "العربية",
};

/** Intl locale per language. Arabic keeps Latin digits and the Gregorian calendar. */
export function intlLocale(lang: DocLang): string {
  return lang === "AR" ? "ar-u-nu-latn-ca-gregory" : lang === "TR" ? "tr-TR" : "en-GB";
}

export function isRtl(lang: DocLang) {
  return lang === "AR";
}

const DATE_OPTS: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
};

export function formatDocDate(value: DateLike, lang: DocLang): string {
  const d = toUtcDate(value);
  if (!d) return "";
  return new Intl.DateTimeFormat(intlLocale(lang), DATE_OPTS).format(d);
}

export function formatDocDateRange(from: DateLike, to: DateLike, lang: DocLang): string {
  const a = toUtcDate(from);
  const b = toUtcDate(to);
  if (a && b) {
    try {
      return new Intl.DateTimeFormat(intlLocale(lang), DATE_OPTS).formatRange(a, b);
    } catch {
      return `${formatDocDate(a, lang)} – ${formatDocDate(b, lang)}`;
    }
  }
  return formatDocDate(a ?? b, lang);
}

/** Amount without a currency symbol: "30,000", "1.250,50" (TR), "75". */
export function formatDocAmount(minor: number, currency: string, lang: DocLang): string {
  const factor = minorUnitFactor(currency);
  const major = minor / factor;
  const whole = Number.isInteger(major);
  const numberLocale = lang === "TR" ? "tr-TR" : "en-US";
  return new Intl.NumberFormat(numberLocale, {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: factor === 1 ? 0 : 2,
  }).format(major);
}

export function formatPct(value: number, lang: DocLang): string {
  const n = new Intl.NumberFormat(lang === "TR" ? "tr-TR" : "en-US", {
    maximumFractionDigits: 2,
  }).format(value);
  return lang === "TR" ? `%${n}` : `${n}%`;
}

export function formatQuantity(value: number, lang: DocLang): string {
  return new Intl.NumberFormat(lang === "TR" ? "tr-TR" : "en-US", {
    maximumFractionDigits: 3,
  }).format(value);
}

// ── currencies ───────────────────────────────────────────────────────────────

interface CurrencyWords {
  /** Short label for column headers, e.g. "SAR", "TL", "ر.س". */
  short: Record<DocLang, string>;
  /** Name for "All prices are in …". Arabic includes the article (الريال…). */
  name: Record<DocLang, string>;
}

const CURRENCIES: Record<string, CurrencyWords> = {
  SAR: {
    short: { EN: "SAR", TR: "SAR", AR: "ر.س" },
    name: { EN: "Saudi riyals", TR: "Suudi riyali", AR: "الريال السعودي" },
  },
  TRY: {
    short: { EN: "TRY", TR: "TL", AR: "ل.ت" },
    name: { EN: "Turkish lira", TR: "Türk lirası", AR: "الليرة التركية" },
  },
  USD: {
    short: { EN: "USD", TR: "USD", AR: "دولار" },
    name: { EN: "US dollars", TR: "ABD doları", AR: "الدولار الأمريكي" },
  },
  EUR: {
    short: { EN: "EUR", TR: "EUR", AR: "يورو" },
    name: { EN: "euros", TR: "Euro", AR: "اليورو" },
  },
  GBP: {
    short: { EN: "GBP", TR: "GBP", AR: "ج.إ" },
    name: { EN: "pounds sterling", TR: "İngiliz sterlini", AR: "الجنيه الإسترليني" },
  },
  AED: {
    short: { EN: "AED", TR: "AED", AR: "د.إ" },
    name: { EN: "UAE dirhams", TR: "BAE dirhemi", AR: "الدرهم الإماراتي" },
  },
  QAR: {
    short: { EN: "QAR", TR: "QAR", AR: "ر.ق" },
    name: { EN: "Qatari riyals", TR: "Katar riyali", AR: "الريال القطري" },
  },
  KWD: {
    short: { EN: "KWD", TR: "KWD", AR: "د.ك" },
    name: { EN: "Kuwaiti dinars", TR: "Kuveyt dinarı", AR: "الدينار الكويتي" },
  },
  EGP: {
    short: { EN: "EGP", TR: "EGP", AR: "ج.م" },
    name: { EN: "Egyptian pounds", TR: "Mısır lirası", AR: "الجنيه المصري" },
  },
};

export function currencyShort(code: string, lang: DocLang): string {
  return CURRENCIES[code.toUpperCase()]?.short[lang] ?? code.toUpperCase();
}

export function allPricesNote(code: string, lang: DocLang): string {
  const words = CURRENCIES[code.toUpperCase()];
  if (lang === "AR") {
    return words ? `جميع الأسعار ب${words.name.AR}.` : `جميع الأسعار بعملة ${code}.`;
  }
  if (lang === "TR") {
    return `Tüm fiyatlar ${words?.name.TR ?? code} cinsindendir.`;
  }
  return `All prices are in ${words?.name.EN ?? code}.`;
}

// ── billing cycles ───────────────────────────────────────────────────────────

function arabicMonths(n: number): string {
  if (n === 1) return "كل شهر";
  if (n === 2) return "كل شهرين";
  if (n <= 10) return `كل ${n} أشهر`;
  return `كل ${n} شهراً`;
}

/** "Monthly", "Every 6 months", "One-time payment"… */
export function cycleLabel(cycle: BillingCycle, intervalCount: number, lang: DocLang): string {
  const n = Math.max(1, intervalCount || 1);
  const table: Record<DocLang, Record<Exclude<BillingCycle, "EVERY_N_MONTHS">, string>> = {
    EN: {
      ONE_TIME: "One-time payment",
      DAILY: "Daily",
      WEEKLY: "Weekly",
      MONTHLY: "Monthly",
      QUARTERLY: "Every 3 months",
      SEMI_ANNUAL: "Every 6 months",
      YEARLY: "Yearly",
      ON_DEMAND: "On demand",
    },
    TR: {
      ONE_TIME: "Tek seferlik ödeme",
      DAILY: "Günlük",
      WEEKLY: "Haftalık",
      MONTHLY: "Aylık",
      QUARTERLY: "3 ayda bir",
      SEMI_ANNUAL: "6 ayda bir",
      YEARLY: "Yıllık",
      ON_DEMAND: "Talep üzerine",
    },
    AR: {
      ONE_TIME: "دفعة واحدة",
      DAILY: "يومياً",
      WEEKLY: "أسبوعياً",
      MONTHLY: "شهرياً",
      QUARTERLY: "كل 3 أشهر",
      SEMI_ANNUAL: "كل 6 أشهر",
      YEARLY: "سنوياً",
      ON_DEMAND: "حسب الطلب",
    },
  };
  if (cycle === "EVERY_N_MONTHS") {
    if (lang === "AR") return arabicMonths(n);
    if (lang === "TR") return `${n} ayda bir`;
    return n === 1 ? "Monthly" : `Every ${n} months`;
  }
  return table[lang][cycle];
}

/** ", starting 1 January 2028" in the right word order. */
export function startingFrom(dateText: string, lang: DocLang): string {
  if (lang === "AR") return `ابتداءً من ${dateText}`;
  if (lang === "TR") return `${dateText} tarihinden itibaren`;
  return `starting ${dateText}`;
}

/** Suffix after a recurring price: "/ month", "/ hour"… (empty when none). */
export function priceSuffix(
  cycle: BillingCycle,
  unit: string | null | undefined,
  lang: DocLang,
): string {
  const words: Record<DocLang, Partial<Record<BillingCycle, string>>> = {
    EN: { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" },
    TR: { DAILY: "gün", WEEKLY: "hafta", MONTHLY: "ay", YEARLY: "yıl" },
    AR: { DAILY: "يوم", WEEKLY: "أسبوع", MONTHLY: "شهر", YEARLY: "سنة" },
  };
  if (cycle === "ON_DEMAND" && unit) return `/ ${unit}`;
  const word = words[lang][cycle];
  return word ? `/ ${word}` : "";
}

/** "5 branches", "5 şube", "5 فروع" (Arabic plural rules). */
export function branchCountText(count: number, lang: DocLang): string {
  if (lang === "TR") return `${count} şube`;
  if (lang === "AR") {
    if (count === 1) return "فرع واحد";
    if (count === 2) return "فرعان";
    if (count >= 3 && count <= 10) return `${count} فروع`;
    return `${count} فرعًا`;
  }
  return `${count} ${count === 1 ? "branch" : "branches"}`;
}

/** Option markers for optional sections: a, b, c… or أ، ب، ج… */
export function optionMarker(index: number, lang: DocLang): string {
  if (lang === "AR") {
    const abjad = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح", "ط", "ي", "ك", "ل", "م", "ن"];
    return abjad[index] ?? String(index + 1);
  }
  return String.fromCharCode(97 + (index % 26));
}
