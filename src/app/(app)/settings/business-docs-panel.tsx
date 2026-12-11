"use client";

import { ImageUp, Palette, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Field } from "~/components/shared/field";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { toast } from "~/components/ui/toast";
import { LANGUAGE_NAMES } from "~/lib/documents/i18n";
import { previewNumber } from "~/lib/documents/numbering";
import { api, type RouterOutputs } from "~/trpc/react";

type Settings = RouterOutputs["settings"]["get"];

const TOKEN_HELP = "Tokens: {YYYY} {YY} {MM} {DD} {SEQ:n}. The counter restarts whenever the text around it changes.";

function safePreview(format: string) {
  try {
    return previewNumber(format);
  } catch {
    return "—";
  }
}

/** Business profile printed on quotations, invoices and contracts. */
export function BusinessDocsPanel({ settings }: { settings: Settings }) {
  const utils = api.useUtils();
  const update = api.settings.update.useMutation({
    onSuccess: async () => {
      toast.success("Document settings saved");
      await Promise.all([utils.settings.invalidate(), utils.document.invalidate()]);
    },
    onError: (e) => toast.error(e.message),
  });

  const [form, setForm] = useState(() => fromSettings(settings));
  useEffect(() => setForm(fromSettings(settings)), [settings]);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function uploadLogo(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Pick an image (PNG, JPG, SVG or WebP).");
    if (file.size > 2 * 1024 * 1024) return toast.error("Keep the logo under 2 MB.");
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body });
      if (!res.ok) throw new Error("Upload failed");
      const json = (await res.json()) as { url: string };
      update.mutate({ docLogoUrl: json.url });
      set({ docLogoUrl: json.url });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const rate = parseFloat(form.defaultTaxRatePct);
    update.mutate({
      bizLegalName: form.bizLegalName.trim() || null,
      bizAddress: form.bizAddress.trim() || null,
      bizPhone: form.bizPhone.trim() || null,
      bizWebsite: form.bizWebsite.trim() || null,
      bizTaxOffice: form.bizTaxOffice.trim() || null,
      bizTaxId: form.bizTaxId.trim() || null,
      bizBankDetails: form.bizBankDetails.trim() || null,
      docAccentColor: form.docAccentColor,
      docDefaultLanguage: form.docDefaultLanguage,
      taxEnabledByDefault: form.taxEnabledByDefault,
      defaultTaxRatePct: Number.isFinite(rate) ? rate : 20,
      quotationNumberFormat: form.quotationNumberFormat.trim(),
      invoiceNumberFormat: form.invoiceNumberFormat.trim(),
      contractNumberFormat: form.contractNumberFormat.trim(),
      quotationValidityDays: parseInt(form.quotationValidityDays) || 0,
      invoiceDueDays: parseInt(form.invoiceDueDays) || 0,
    });
  }

  return (
    <section className="glass-card p-5 lg:col-span-2" aria-label="Business profile and documents">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-ink">Business profile &amp; documents</h3>
          <p className="text-sm text-ink-subtle">
            Printed on quotations, invoices and contracts. The company name and email come from “Company &amp; locale”.
          </p>
        </div>
        <Button asChild variant="secondary" size="sm">
          <Link href="/accounting/designer">
            <Palette aria-hidden />
            Edit layouts
          </Link>
        </Button>
      </div>

      <form onSubmit={save} className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* logo + brand */}
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-md font-medium text-ink">Document logo</p>
            <div className="flex h-28 items-center justify-center rounded-sm border border-dashed border-line bg-white p-3">
              {form.docLogoUrl ? (
                <img src={form.docLogoUrl} alt="Document logo" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="text-sm text-neutral-500">No logo — the company name is printed instead</span>
              )}
            </div>
            <div className="mt-2 flex gap-2">
              <Button type="button" variant="secondary" size="sm" loading={uploading} onClick={() => fileRef.current?.click()}>
                <ImageUp aria-hidden />
                {form.docLogoUrl ? "Replace" : "Upload logo"}
              </Button>
              {form.docLogoUrl ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    set({ docLogoUrl: "" });
                    update.mutate({ docLogoUrl: null });
                  }}
                >
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              ) : null}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadLogo(file);
                  e.target.value = "";
                }}
              />
            </div>
            <p className="mt-1 text-sm text-ink-subtle">A wide PNG or SVG with a transparent background prints best.</p>
          </div>

          <Field id="docAccent" label="Accent color">
            <div className="flex items-center gap-2">
              <input
                id="docAccent"
                type="color"
                value={form.docAccentColor}
                onChange={(e) => set({ docAccentColor: e.target.value.toUpperCase() })}
                className="size-9 cursor-pointer rounded-sm border border-line bg-transparent"
              />
              <Input
                aria-label="Accent color hex"
                value={form.docAccentColor}
                onChange={(e) => set({ docAccentColor: e.target.value })}
                className="w-28 font-mono"
              />
            </div>
          </Field>

          <Field id="docLang" label="Default document language">
            <Select value={form.docDefaultLanguage} onValueChange={(v) => set({ docDefaultLanguage: v as "EN" | "TR" | "AR" })}>
              <SelectTrigger id="docLang">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["EN", "TR", "AR"] as const).map((l) => (
                  <SelectItem key={l} value={l}>
                    {LANGUAGE_NAMES[l]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid content-start gap-4 sm:grid-cols-2">
          <Field id="bizLegal" label="Legal name" hint="Printed instead of the company name when set.">
            <Input id="bizLegal" value={form.bizLegalName} onChange={(e) => set({ bizLegalName: e.target.value })} />
          </Field>
          <Field id="bizPhone" label="Phone">
            <Input id="bizPhone" value={form.bizPhone} onChange={(e) => set({ bizPhone: e.target.value })} />
          </Field>
          <Field id="bizWebsite" label="Website">
            <Input id="bizWebsite" value={form.bizWebsite} onChange={(e) => set({ bizWebsite: e.target.value })} placeholder="example.com" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="bizTaxOffice" label="Tax office (Vergi dairesi)">
              <Input id="bizTaxOffice" value={form.bizTaxOffice} onChange={(e) => set({ bizTaxOffice: e.target.value })} />
            </Field>
            <Field id="bizTaxId" label="Tax ID (VKN)">
              <Input id="bizTaxId" value={form.bizTaxId} onChange={(e) => set({ bizTaxId: e.target.value })} />
            </Field>
          </div>
          <Field id="bizAddress" label="Address">
            <Textarea id="bizAddress" rows={3} value={form.bizAddress} onChange={(e) => set({ bizAddress: e.target.value })} />
          </Field>
          <Field id="bizBank" label="Payment details" hint="Bank, IBAN… printed on invoices.">
            <Textarea id="bizBank" rows={3} value={form.bizBankDetails} onChange={(e) => set({ bizBankDetails: e.target.value })} />
          </Field>

          <div className="sm:col-span-2">
            <h4 className="mb-2 text-sm font-semibold text-ink-secondary">KDV</h4>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-md text-ink">
                <Switch checked={form.taxEnabledByDefault} onCheckedChange={(v) => set({ taxEnabledByDefault: v })} />
                New documents charge KDV
              </label>
              <label className="flex items-center gap-2 text-md text-ink">
                Default rate
                <Input
                  aria-label="Default KDV rate"
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={form.defaultTaxRatePct}
                  onChange={(e) => set({ defaultTaxRatePct: e.target.value })}
                  className="w-20"
                />
                %
              </label>
            </div>
          </div>

          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
            <h4 className="text-sm font-semibold text-ink-secondary sm:col-span-3">Numbering</h4>
            <Field id="fmtQ" label="Quotations" hint={`Next: ${safePreview(form.quotationNumberFormat)}`}>
              <Input id="fmtQ" value={form.quotationNumberFormat} onChange={(e) => set({ quotationNumberFormat: e.target.value })} className="font-mono" />
            </Field>
            <Field id="fmtI" label="Invoices" hint={`e.g. ${safePreview(form.invoiceNumberFormat)}`}>
              <Input id="fmtI" value={form.invoiceNumberFormat} onChange={(e) => set({ invoiceNumberFormat: e.target.value })} className="font-mono" />
            </Field>
            <Field id="fmtC" label="Contracts" hint={`e.g. ${safePreview(form.contractNumberFormat)}`}>
              <Input id="fmtC" value={form.contractNumberFormat} onChange={(e) => set({ contractNumberFormat: e.target.value })} className="font-mono" />
            </Field>
            <p className="-mt-2 text-sm text-ink-subtle sm:col-span-3">{TOKEN_HELP}</p>
            <Field id="validDays" label="Quotations valid for (days)">
              <Input id="validDays" type="number" min={0} value={form.quotationValidityDays} onChange={(e) => set({ quotationValidityDays: e.target.value })} />
            </Field>
            <Field id="dueDays" label="Invoices due after (days)">
              <Input id="dueDays" type="number" min={0} value={form.invoiceDueDays} onChange={(e) => set({ invoiceDueDays: e.target.value })} />
            </Field>
            <div className="flex items-end">
              <Button type="submit" loading={update.isPending}>
                Save document settings
              </Button>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}

function fromSettings(s: Settings) {
  return {
    docLogoUrl: s.docLogoUrl ?? "",
    bizLegalName: s.bizLegalName ?? "",
    bizAddress: s.bizAddress ?? "",
    bizPhone: s.bizPhone ?? "",
    bizWebsite: s.bizWebsite ?? "",
    bizTaxOffice: s.bizTaxOffice ?? "",
    bizTaxId: s.bizTaxId ?? "",
    bizBankDetails: s.bizBankDetails ?? "",
    docAccentColor: s.docAccentColor,
    docDefaultLanguage: s.docDefaultLanguage as "EN" | "TR" | "AR",
    taxEnabledByDefault: s.taxEnabledByDefault,
    defaultTaxRatePct: String(s.defaultTaxRatePct),
    quotationNumberFormat: s.quotationNumberFormat,
    invoiceNumberFormat: s.invoiceNumberFormat,
    contractNumberFormat: s.contractNumberFormat,
    quotationValidityDays: String(s.quotationValidityDays),
    invoiceDueDays: String(s.invoiceDueDays),
  };
}
