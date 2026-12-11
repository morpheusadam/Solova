import {
  type BusinessProfile,
  type ContractDocInput,
  type DocSection,
  type DocumentKind,
  type DocumentInput,
  type SalesDocInput,
} from "./types";

/**
 * Example documents for the designer's preview when no real document is
 * picked — modelled on the MexCode "Option 1" quotation, in all three
 * languages.
 */

export const SAMPLE_BUSINESS: BusinessProfile = {
  name: "MexCode",
  legalName: "MexCode Yazılım",
  logoUrl: null,
  address: "Maslak Mah. Büyükdere Cad. No: 255, Sarıyer / İstanbul",
  phone: "+90 552 895 75 41",
  email: "admin@mexcode.net",
  website: "mexcode.net",
  taxId: "1234567890",
  taxOffice: "Maslak",
  bankDetails: "IBAN: TR00 0000 0000 0000 0000 0000 00\nMexCode Yazılım",
  accentColor: "#1E5EFF",
};

const SAMPLE_CLIENT = {
  name: "Multi Technology",
  legalName: "Multi Technology Company LLC",
  address: "7721 King Abdulaziz Road, Al Sulimaniyah, Riyadh 12233",
  city: null,
  country: "Saudi Arabia",
  phone: "+966 11 254 5154",
  email: "info@multitech.com.sa",
  taxId: null,
  taxOffice: null,
  contactName: null,
};

export const SAMPLE_SECTIONS: DocSection[] = [
  {
    kind: "STANDARD",
    title: null,
    description: null,
    optionRule: "ANY",
    lines: [
      {
        description: "Development and delivery of an Odoo Community 18 system",
        details: null,
        unit: null,
        quantity: 1,
        unitPriceMinor: 3_000_000,
        discountPct: 0,
        cycle: "ONE_TIME",
        intervalCount: 1,
        isIncluded: false,
        taxEnabled: false,
        taxRatePct: 15,
        translations: {
          tr: { description: "Odoo Community 18 sisteminin geliştirilmesi ve teslimi" },
          ar: { description: "تطوير وتسليم نظام Odoo Community 18" },
        },
      },
      {
        description: "First-year warranty",
        details: "Fixing defects in the delivered modules and minor adjustments.",
        unit: null,
        quantity: 1,
        unitPriceMinor: 0,
        discountPct: 0,
        cycle: "ONE_TIME",
        intervalCount: 1,
        startDate: "2027-01-01",
        endDate: "2027-12-31",
        isIncluded: true,
        taxEnabled: false,
        taxRatePct: 15,
        translations: {
          tr: {
            description: "İlk yıl garantisi",
            details: "Teslim edilen modüllerdeki hataların giderilmesi ve küçük düzenlemeler.",
          },
          ar: {
            description: "ضمان السنة الأولى",
            details: "إصلاح الأخطاء في الوحدات المسلَّمة والتعديلات البسيطة.",
          },
        },
      },
    ],
  },
  {
    kind: "RECURRING",
    title: "Warranty renewal from the second year",
    description: null,
    optionRule: "ANY",
    translations: {
      tr: { title: "İkinci yıldan itibaren garanti yenileme" },
      ar: { title: "تجديد الضمان من السنة الثانية" },
    },
    lines: [
      {
        description: "Warranty renewal with the same coverage",
        details: null,
        unit: null,
        quantity: 1,
        unitPriceMinor: 330_000,
        discountPct: 0,
        cycle: "SEMI_ANNUAL",
        intervalCount: 6,
        startDate: "2028-01-01",
        isIncluded: false,
        taxEnabled: false,
        taxRatePct: 15,
        translations: {
          tr: { description: "Aynı kapsamla garanti yenileme" },
          ar: { description: "تجديد الضمان بالتغطية ذاتها" },
        },
      },
    ],
  },
  {
    kind: "OPTIONAL",
    title: "Optional services",
    description: null,
    optionRule: "ONE",
    translations: { tr: { title: "İsteğe bağlı hizmetler" }, ar: { title: "خدمات اختيارية" } },
    lines: [
      {
        description: "Monthly development package",
        details: "New modules and updates.",
        unit: null,
        quantity: 1,
        unitPriceMinor: 350_000,
        discountPct: 0,
        cycle: "MONTHLY",
        intervalCount: 1,
        isIncluded: false,
        taxEnabled: false,
        taxRatePct: 15,
        translations: {
          tr: { description: "Aylık geliştirme paketi", details: "Yeni modüller ve güncellemeler." },
          ar: { description: "باقة التطوير الشهرية", details: "تطوير وحدات جديدة وتحديثات." },
        },
      },
      {
        description: "Hourly development",
        details: "New modules and updates (equivalent to USD 20 per hour).",
        unit: "hour",
        quantity: 1,
        unitPriceMinor: 7_500,
        discountPct: 0,
        cycle: "ON_DEMAND",
        intervalCount: 1,
        isIncluded: false,
        taxEnabled: false,
        taxRatePct: 15,
        translations: {
          tr: {
            description: "Saatlik geliştirme",
            details: "Yeni modüller ve güncellemeler (saatlik 20 USD karşılığı).",
            unit: "saat",
          },
          ar: {
            description: "التطوير بالساعة",
            details: "تطوير وحدات جديدة وتحديثات (ما يعادل 20 دولاراً للساعة).",
            unit: "ساعة",
          },
        },
      },
    ],
  },
];

export const SAMPLE_QUOTATION: SalesDocInput = {
  kind: "QUOTATION",
  number: "MXC-Q-2612-01",
  status: "DRAFT",
  issueDate: "2026-12-11",
  validUntil: "2027-01-10",
  currencyCode: "SAR",
  taxEnabled: true,
  title: null,
  subtitle: "Option 1: one-time payment with a one-year warranty",
  subject: "Development of an Odoo Community 18 system to Saudi requirements",
  translations: {
    tr: {
      subtitle: "Seçenek 1: tek seferlik ödeme ve bir yıl garanti",
      subject: "Suudi gereksinimlerine uygun Odoo Community 18 sistemi geliştirme",
    },
    ar: {
      subtitle: "العرض الأول: دفعة واحدة مع ضمان لمدة عام",
      subject: "تطوير نظام Odoo Community 18 وفق المتطلبات السعودية",
    },
  },
  sections: SAMPLE_SECTIONS,
  client: SAMPLE_CLIENT,
};

export const SAMPLE_INVOICE: SalesDocInput = {
  ...SAMPLE_QUOTATION,
  kind: "INVOICE",
  number: "INV-0042",
  status: "SENT",
  validUntil: null,
  dueDate: "2026-12-25",
  quotationNumber: "MXC-Q-2612-01",
  subtitle: null,
  translations: {
    tr: { subject: SAMPLE_QUOTATION.translations?.tr?.subject },
    ar: { subject: SAMPLE_QUOTATION.translations?.ar?.subject },
  },
  sections: [
    {
      ...SAMPLE_SECTIONS[0]!,
      lines: SAMPLE_SECTIONS[0]!.lines.map((l) => ({ ...l, taxEnabled: true })),
    },
  ],
  paidMinor: 1_000_000,
};

export const SAMPLE_CONTRACT: ContractDocInput = {
  kind: "CONTRACT",
  number: "C-2612-01",
  title: "Service Agreement",
  status: "DRAFT",
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  valueMinor: 3_000_000,
  monthlyAmountMinor: null,
  billingPeriod: "ONE_TIME",
  currencyCode: "SAR",
  body: "## 1. Scope\nThe provider develops and delivers the system described above.\n\n## 2. Payment\nFees are paid as listed in the scope and fees table.",
  translations: {
    tr: {
      title: "Hizmet Sözleşmesi",
      body: "## 1. Kapsam\nHizmet sağlayıcı yukarıda tanımlanan sistemi geliştirir ve teslim eder.\n\n## 2. Ödeme\nÜcretler kapsam ve ücretler tablosundaki gibi ödenir.",
    },
    ar: {
      title: "عقد تقديم خدمات",
      body: "## 1. النطاق\nيقوم مقدم الخدمة بتطوير النظام الموضح أعلاه وتسليمه.\n\n## 2. الدفع\nتُدفع الرسوم كما هو موضح في جدول النطاق والرسوم.",
    },
  },
  client: SAMPLE_CLIENT,
  quotation: { number: "MXC-Q-2612-01", taxEnabled: false, sections: SAMPLE_SECTIONS.slice(0, 1) },
};

export function sampleFor(kind: DocumentKind): DocumentInput {
  return kind === "QUOTATION" ? SAMPLE_QUOTATION : kind === "INVOICE" ? SAMPLE_INVOICE : SAMPLE_CONTRACT;
}
