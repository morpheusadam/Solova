import { type DocLang } from "./types";

/**
 * Standard service-agreement clauses (Markdown) used to start a new
 * contract. They are a starting point to edit, not legal advice.
 */
export const DEFAULT_CLAUSES: Record<DocLang, string> = {
  EN: `## 1. Subject
The Service Provider will deliver the services described in the "Scope & fees" section of this agreement to the Client.

## 2. Term
This agreement takes effect on the effective date stated above and remains in force until the services are delivered or until the end date, unless terminated earlier under clause 8.

## 3. Fees and payment
1. The Client pays the fees listed in this agreement. Recurring fees are invoiced at the start of each billing period.
2. Invoices are payable within 14 days of the invoice date.
3. Prices exclude VAT unless stated otherwise; VAT is added at the applicable rate.

## 4. Client responsibilities
The Client provides timely access, information and feedback needed to deliver the services. Delays caused by the Client extend delivery dates accordingly.

## 5. Acceptance and warranty
Deliverables are deemed accepted 10 business days after delivery unless the Client reports defects in writing. Defects reported during the warranty period are fixed free of charge.

## 6. Intellectual property
On full payment, the Client owns the deliverables created specifically for it. The Service Provider keeps its pre-existing tools, libraries and know-how.

## 7. Confidentiality
Each party keeps the other party's confidential information secret and uses it only to perform this agreement, during the term and for two years after it ends.

## 8. Termination
Either party may terminate this agreement with 30 days' written notice. The Client pays for work performed up to the termination date.

## 9. Liability
Neither party is liable for indirect or consequential damages. The Service Provider's total liability is limited to the fees paid under this agreement in the 12 months before the claim.

## 10. Governing law
This agreement is governed by the laws of the Republic of Türkiye. Disputes are settled by the courts of Istanbul.`,

  TR: `## 1. Konu
Hizmet Sağlayıcı, bu sözleşmenin "Kapsam ve ücretler" bölümünde tanımlanan hizmetleri Müşteri'ye sunar.

## 2. Süre
Bu sözleşme yukarıda belirtilen yürürlük tarihinde yürürlüğe girer ve 8. madde uyarınca daha önce feshedilmedikçe hizmetler teslim edilene ya da bitiş tarihine kadar geçerli kalır.

## 3. Ücretler ve ödeme
1. Müşteri, bu sözleşmede belirtilen ücretleri öder. Tekrarlayan ücretler her fatura döneminin başında faturalandırılır.
2. Faturalar fatura tarihinden itibaren 14 gün içinde ödenir.
3. Aksi belirtilmedikçe fiyatlara KDV dahil değildir; KDV yürürlükteki oran üzerinden eklenir.

## 4. Müşterinin yükümlülükleri
Müşteri, hizmetlerin sunulması için gereken erişimi, bilgiyi ve geri bildirimi zamanında sağlar. Müşteri kaynaklı gecikmeler teslim tarihlerini aynı ölçüde uzatır.

## 5. Kabul ve garanti
Teslim edilen işler, Müşteri teslimden sonraki 10 iş günü içinde yazılı olarak hata bildirmediği takdirde kabul edilmiş sayılır. Garanti süresi içinde bildirilen hatalar ücretsiz olarak giderilir.

## 6. Fikri mülkiyet
Ücretin tamamı ödendiğinde, Müşteri'ye özel olarak geliştirilen işlerin mülkiyeti Müşteri'ye geçer. Hizmet Sağlayıcı'nın önceden var olan araçları, kütüphaneleri ve bilgi birikimi kendisinde kalır.

## 7. Gizlilik
Taraflar, birbirlerinin gizli bilgilerini sözleşme süresince ve sona ermesinden sonraki iki yıl boyunca gizli tutar ve yalnızca bu sözleşmenin ifası için kullanır.

## 8. Fesih
Taraflardan her biri 30 gün önceden yazılı bildirimde bulunarak sözleşmeyi feshedebilir. Müşteri, fesih tarihine kadar yapılan işlerin bedelini öder.

## 9. Sorumluluk
Taraflar dolaylı zararlardan sorumlu değildir. Hizmet Sağlayıcı'nın toplam sorumluluğu, talepten önceki 12 ayda bu sözleşme kapsamında ödenen ücretlerle sınırlıdır.

## 10. Uygulanacak hukuk
Bu sözleşme Türkiye Cumhuriyeti hukukuna tabidir. Uyuşmazlıklarda İstanbul mahkemeleri ve icra daireleri yetkilidir.`,

  AR: `## 1. موضوع العقد
يلتزم مقدم الخدمة بتقديم الخدمات الموضحة في قسم "النطاق والرسوم" من هذا العقد إلى العميل.

## 2. مدة العقد
يسري هذا العقد اعتباراً من تاريخ السريان المذكور أعلاه، ويظل نافذاً حتى تسليم الخدمات أو حتى تاريخ الانتهاء، ما لم يُنهَ قبل ذلك وفقاً للبند 8.

## 3. الرسوم والدفع
1. يدفع العميل الرسوم المحددة في هذا العقد، وتُصدر فواتير الرسوم المتكررة في بداية كل فترة فوترة.
2. تُستحق الفواتير خلال 14 يوماً من تاريخ إصدارها.
3. الأسعار لا تشمل ضريبة القيمة المضافة ما لم يُذكر خلاف ذلك، وتُضاف الضريبة بالنسبة المعمول بها.

## 4. التزامات العميل
يوفّر العميل في الوقت المناسب الصلاحيات والمعلومات والملاحظات اللازمة لتقديم الخدمات، وتُمدَّد مواعيد التسليم بقدر أي تأخير يتسبب فيه العميل.

## 5. القبول والضمان
تُعدّ المخرجات مقبولة بعد 10 أيام عمل من تسليمها ما لم يُبلغ العميل كتابياً عن أخطاء فيها، وتُصلح الأخطاء المبلَّغ عنها خلال فترة الضمان دون مقابل.

## 6. الملكية الفكرية
عند سداد كامل الرسوم، تنتقل إلى العميل ملكية المخرجات المطوَّرة له خصيصاً، ويحتفظ مقدم الخدمة بأدواته ومكتباته وخبراته السابقة.

## 7. السرية
يلتزم كل طرف بالحفاظ على سرية المعلومات الخاصة بالطرف الآخر وعدم استخدامها إلا لتنفيذ هذا العقد، طوال مدته ولمدة سنتين بعد انتهائه.

## 8. إنهاء العقد
يجوز لأي من الطرفين إنهاء هذا العقد بإشعار كتابي قبل 30 يوماً، ويدفع العميل مقابل الأعمال المنجزة حتى تاريخ الإنهاء.

## 9. المسؤولية
لا يتحمل أي من الطرفين المسؤولية عن الأضرار غير المباشرة، وتقتصر المسؤولية الإجمالية لمقدم الخدمة على الرسوم المدفوعة بموجب هذا العقد خلال الأشهر الاثني عشر السابقة للمطالبة.

## 10. القانون الواجب التطبيق
يخضع هذا العقد لقوانين الجمهورية التركية، وتختص محاكم إسطنبول بالنظر في أي نزاع ينشأ عنه.`,
};
