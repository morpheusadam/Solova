"use client";

import { FileSignature, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CONTRACT_BADGE } from "~/components/documents/status";
import { Field } from "~/components/shared/field";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "~/components/ui/dialog";
import { EmptyState } from "~/components/ui/empty-state";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { toast } from "~/components/ui/toast";
import { api } from "~/trpc/react";

export function NewContractDialog({
  open,
  onOpenChange,
  companyId: presetCompanyId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId?: string;
}) {
  const router = useRouter();
  const utils = api.useUtils();
  const { data: companies } = api.company.list.useQuery({});
  const [companyId, setCompanyId] = useState(presetCompanyId ?? "");
  const [title, setTitle] = useState("Service agreement");
  const create = api.contract.create.useMutation();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!companyId) return toast.error("Pick a company.");
    try {
      const c = await create.mutateAsync({ companyId, title, status: "DRAFT" });
      await utils.contract.invalidate();
      onOpenChange(false);
      router.push(`/accounting/contracts/${c.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the contract");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New contract" description="Starts with the standard clauses in your document language.">
        <form onSubmit={onSubmit} className="grid gap-4">
          {!presetCompanyId ? (
            <Field id="ncCompany" label="Company" required>
              <Select value={companyId} onValueChange={setCompanyId}>
                <SelectTrigger id="ncCompany">
                  <SelectValue placeholder="Select…" />
                </SelectTrigger>
                <SelectContent>
                  {companies?.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          <Field id="ncTitle" label="Title" required>
            <Input id="ncTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </Field>
          <DialogFooter>
            <Button variant="subtle" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create and open
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ContractsTab() {
  const router = useRouter();
  const { data: rows, isLoading } = api.contract.list.useQuery();
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <>
      <div className="mb-3 flex justify-end">
        <Button onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden />
          New contract
        </Button>
      </div>

      {isLoading ? (
        <Skeleton className="h-96" />
      ) : !rows?.length ? (
        <EmptyState
          icon={FileSignature}
          title="No contracts"
          description="Create one here, or tick “create a draft contract” when accepting a quotation."
        />
      ) : (
        <div className="glass-card overflow-x-auto">
          <table className="w-full min-w-[640px] text-md">
            <thead>
              <tr className="border-b border-line text-sm text-ink-subtle">
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Number</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Title</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Company</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Quotation</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Starts</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr
                  key={c.id}
                  className="cursor-pointer border-b border-line-glass-subtle hover:bg-surface-hover"
                  onClick={() => router.push(`/accounting/contracts/${c.id}`)}
                >
                  <td className="px-4 py-2.5 font-medium text-ink">
                    <Link href={`/accounting/contracts/${c.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                      {c.number ?? "—"}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-ink">{c.title}</td>
                  <td className="px-4 py-2.5 text-ink-secondary">{c.company.name}</td>
                  <td className="px-4 py-2.5 text-ink-secondary">{c.quotation?.number ?? "—"}</td>
                  <td className="px-4 py-2.5 text-ink-secondary">
                    {c.startDate ? new Date(c.startDate).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={CONTRACT_BADGE[c.status] ?? "neutral"}>{c.status.toLowerCase()}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <NewContractDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}
