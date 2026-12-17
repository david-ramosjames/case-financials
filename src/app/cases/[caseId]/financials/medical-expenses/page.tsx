"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getBrowserSupabase } from "@/lib/supabase/singleton";
import {
  subscribeCase,
  subscribeMedicalExpensesForCase,
  subscribeMedicalProviderReviews,
  subscribeMedicalTrackerForCase,
  subscribeLearnedProviderAliases,
  subscribeProviderAliases,
} from "@/lib/supabase/repo";
import {
  applyProviderAliases,
  learnedAliasRenames,
  type LearnedProviderAlias,
  type ProviderAlias,
} from "@/lib/provider-aliases";
import type { MedicalTrackerAttestation } from "@/lib/medical-attestation";
import { buildReviewProgress, certifiedProviderKeys } from "@/lib/medical-review";
import { MedicalReviewWorkflow } from "@/components/MedicalReviewWorkflow";
import { caseDisplayName } from "@/lib/case-display";
import { needsMedicalReview } from "@/lib/expense-review";
import { buildMedicalProviderSummary } from "@/lib/medical-provider-summary";
import { buildMedicalLedger } from "@/lib/medical-ledger";
import { isMedicalImportConfigured } from "@/lib/medical-import-api";
import type { Case, MedicalExpense, MedicalProviderReview, MedicalTrackerProvider } from "@/lib/types";
import { PageSkeleton } from "@/components/PageSkeleton";
import { ManualMedicalExpenseForm } from "@/components/ManualExpenseForm";
import { MedicalProviderSummary } from "@/components/MedicalProviderSummary";
import { MedicalTracker, type MedicalTrackerHandle } from "@/components/MedicalTracker";
import { MedicalFolderImport } from "@/components/MedicalFolderImport";
import { MedicalInvoicesByProvider } from "@/components/MedicalInvoicesByProvider";
import { CaseFinancialHero } from "@/components/CaseFinancialHero";
import { FinancialSection } from "@/components/FinancialSection";
import { CaseExpensesSection } from "@/components/CaseExpensesSection";
import { ImportExcludedFilesSection } from "@/components/ImportExcludedFilesSection";
import { MedicalTrackerCertification } from "@/components/MedicalTrackerCertification";
import { useHydrated } from "@/hooks/useHydrated";
import { Button, EmptyState, PageWrapper } from "@/components/ui";

export default function MedicalExpensesPage() {
  const params = useParams();
  const router = useRouter();
  const caseId = params.caseId as string;
  const hydrated = useHydrated();
  const { user, loading, supabaseReady } = useAuth();

  const [caseRecord, setCaseRecord] = useState<Case | null>(null);
  const [expenses, setExpenses] = useState<MedicalExpense[]>([]);
  const [trackedProviders, setTrackedProviders] = useState<MedicalTrackerProvider[]>([]);
  const [providerReviews, setProviderReviews] = useState<MedicalProviderReview[]>([]);
  const [aliases, setAliases] = useState<ProviderAlias[]>([]);
  const [learnedAliases, setLearnedAliases] = useState<LearnedProviderAlias[]>([]);
  const [certification, setCertification] = useState<MedicalTrackerAttestation | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const review = url.searchParams.get("review");
    if (!review) return;
    if (review === "import") setImportOpen(true);
    const destination = review === "pdf" ? "certified-pdf" : "import-preview";
    const go = () => {
      const el = document.getElementById(destination);
      if (!el) return false;
      url.searchParams.delete("review");
      window.history.replaceState(window.history.state, "", url.pathname+url.search);
      el.scrollIntoView({block:"start"});
      return true;
    };
    if (go()) return;
    const observer = new MutationObserver(()=>{ if(go()) observer.disconnect(); });
    observer.observe(document.body,{subtree:true,childList:true});
    return ()=>observer.disconnect();
  }, [caseId]);
  const [caseReady, setCaseReady] = useState(false);
  const trackerRef = useRef<MedicalTrackerHandle>(null);

  useEffect(() => {
    if (!supabaseReady || loading || !user || !caseId) return;
    setCaseReady(false);
    const supabase = getBrowserSupabase();
    const unsubCase = subscribeCase(supabase, caseId, (c) => {
      setCaseRecord(c);
      setCaseReady(true);
    });
    const unsubExpenses = subscribeMedicalExpensesForCase(supabase, caseId, setExpenses);
    const unsubTracker = subscribeMedicalTrackerForCase(supabase, caseId, setTrackedProviders);
    const unsubReviews = subscribeMedicalProviderReviews(supabase, caseId, setProviderReviews);
    const unsubAliases = subscribeProviderAliases(supabase, caseId, setAliases);
    const unsubLearned = subscribeLearnedProviderAliases(supabase, setLearnedAliases);
    return () => {
      unsubCase();
      unsubExpenses();
      unsubTracker();
      unsubReviews();
      unsubAliases();
      unsubLearned();
    };
  }, [user, loading, supabaseReady, caseId]);

  useEffect(() => {
    if (!loading && supabaseReady && !user) router.replace("/login");
  }, [user, loading, supabaseReady, router]);

  const aliasedExpenses = useMemo(
    () => applyProviderAliases(expenses, aliases, learnedAliases),
    [expenses, aliases, learnedAliases]
  );
  const aliasedTracked = useMemo(
    () => applyProviderAliases(trackedProviders, aliases, learnedAliases),
    [trackedProviders, aliases, learnedAliases]
  );
  const learnedRenames = useMemo(
    () => learnedAliasRenames(expenses, aliases, learnedAliases),
    [expenses, aliases, learnedAliases]
  );
  const ledger = useMemo(() => buildMedicalLedger(aliasedExpenses), [aliasedExpenses]);
  const counted = ledger.counted;
  const progress = useMemo(
    () => buildReviewProgress(ledger, providerReviews, certifiedProviderKeys(certification, ledger)),
    [ledger, providerReviews, certification]
  );

  const needsReview = useMemo(() => counted.filter(needsMedicalReview).length, [counted]);

  const summary = useMemo(() => buildMedicalProviderSummary(counted), [counted]);

  const lopProviders = useMemo(
    () => trackedProviders.filter((p) => p.hasLop === true).length,
    [trackedProviders]
  );

  if (!hydrated || loading || (user && !caseReady)) {
    return <PageSkeleton label="Loading case financials…" />;
  }

  if (!isSupabaseConfigured()) {
    return (
      <PageWrapper>
        <EmptyState title="Supabase not configured" description="Medical Expenses requires database access." />
      </PageWrapper>
    );
  }

  const caseTitle = caseRecord ? caseDisplayName(caseRecord) : "Case";

  return (
    <PageWrapper>
      <nav className="mb-8 text-[13px] text-text-muted">
        <Link href="/" className="hover:text-accent">
          ← Cases
        </Link>
        <span className="mx-2 text-text-dim">/</span>
        <span className="text-text-secondary">{caseTitle}</span>
        <span className="mx-2 text-text-dim">/</span>
        <span className="text-text">Financials</span>
      </nav>

      <div className="space-y-14">
          <section className="rounded-xl border border-border p-5 text-sm" aria-label="Financial evidence">
            <h2 className="mb-2 font-semibold">Financial evidence for case review</h2>
            <p>{certification?.snapshot.medical
              ? "Current medical certification available for summaries and drafts."
              : "Medical totals need a current certification before the assistant can cite them."}</p>
            <p className="mt-2 text-text-secondary">
              {progress.needsReview} providers awaiting review · {counted.filter(e => !e.dropboxFileId && !e.dropboxFilePath).length} counted entries without a Dropbox source · {ledger.providers.flatMap(p => p.entries).filter(e => e.status === "excluded").length} excluded entries
            </p>
            <button className="mt-3 text-accent" onClick={() => document.getElementById("certified-pdf")?.scrollIntoView({behavior:"smooth"})}>Review certification ↓</button>
          </section>
          {caseRecord && (
            <CaseFinancialHero
              caseRecord={caseRecord}
              outstanding={summary.totals.outstanding}
              total={summary.totals.charge}
              paid={summary.totals.paid}
              providerCount={summary.providers.length || trackedProviders.length}
              needsReview={needsReview}
              lopProviders={lopProviders}
              importConfigured={isMedicalImportConfigured() && Boolean(caseRecord.caseNumber)}
              onImport={() => setImportOpen(true)}
              onCertify={() =>
                document.getElementById("certified-pdf")?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              onAddProvider={
                caseRecord.caseNumber
                  ? () => {
                      document.getElementById("medical-tracker")?.scrollIntoView({ behavior: "smooth", block: "start" });
                      trackerRef.current?.beginAdd();
                    }
                  : undefined
              }
            />
          )}

          <MedicalReviewWorkflow
            suggestions={ledger.suggestions.length}
            progress={progress}
            certification={certification}
          />

          {caseRecord?.caseNumber && (
            <MedicalFolderImport
              caseId={caseId}
              caseNumber={caseRecord.caseNumber}
              open={importOpen}
              onOpenChange={setImportOpen}
              hideTrigger
            />
          )}

          <FinancialSection
            id="medical-tracker"
            level={2}
            title="Medical Tracker"
            description="Track provider progression from LOP → treatment → final bill."
          >
            {caseRecord?.caseNumber ? (
              <div className="-mx-6 -mb-5 lg:-mx-8 lg:-mb-6">
                <MedicalTracker
                  ref={trackerRef}
                  caseId={caseId}
                  caseNumber={caseRecord.caseNumber}
                  trackedProviders={aliasedTracked}
                  expenses={counted}
                  hideChrome
                />
              </div>
            ) : (
              <p className="text-[15px] text-warning">Add a case number before using the Medical Tracker.</p>
            )}
          </FinancialSection>

          <FinancialSection
            id="financial-summary"
            level={3}
            title="Financial Summary"
            description="Current balance by patient and provider. Duplicates and older statements are left out."
          >
            <MedicalProviderSummary expenses={counted} needsReview={needsReview} />
          </FinancialSection>

          <FinancialSection
            id="invoices"
            level={4}
            title="Invoices"
            description="Each provider's current balance, with every document underneath. Exclude duplicates or older statements instead of deleting them."
            actions={
              <Button size="sm" variant="secondary" onClick={() => setShowAddForm((v) => !v)}>
                {showAddForm ? "Cancel" : "Upload Invoice"}
              </Button>
            }
          >
            {showAddForm && caseRecord?.caseNumber && (
              <div className="mb-6">
                <ManualMedicalExpenseForm
                  caseId={caseId}
                  caseNumber={caseRecord.caseNumber}
                  onClose={() => setShowAddForm(false)}
                />
              </div>
            )}
            {showAddForm && !caseRecord?.caseNumber && (
              <p className="mb-6 text-sm text-danger">This case has no case number — cannot upload yet.</p>
            )}
            <MedicalInvoicesByProvider
              caseId={caseId}
              ledger={ledger}
              progress={progress}
              trackedProviders={trackedProviders}
              learnedRenames={learnedRenames}
              learnedAliases={learnedAliases}
            />
          </FinancialSection>

          <CaseExpensesSection caseId={caseId} caseNumber={caseRecord?.caseNumber ?? null} />

          {caseRecord && (
            <MedicalTrackerCertification
              caseRecord={caseRecord}
              trackedProviders={aliasedTracked}
              expenses={aliasedExpenses}
              providersNeedingReview={progress.needsReview}
              onCurrentMedicalCertification={setCertification}
            />
          )}

          <ImportExcludedFilesSection caseId={caseId} />
      </div>
    </PageWrapper>
  );
}
