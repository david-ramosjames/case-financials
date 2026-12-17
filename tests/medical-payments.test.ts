// Run with npx tsx --test tests/medical-payments.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMedicalProviderSummary, deriveLineAmounts } from "../src/lib/medical-provider-summary";
import { buildMedicalLedger } from "../src/lib/medical-ledger";
import { buildMedicalTrackerPdf } from "../src/lib/medical-tracker-pdf";
import type { MedicalExpense } from "../src/lib/types";

const item = {id:"record",providerName:"Clinic",patientName:"Test",documentType:"medical_bill",
  originalCharges:100,currentBalance:20,healthInsurancePaid:60,patientPaid:10,
  paymentStatus:"unpaid"} as MedicalExpense;

test("separate payer amounts are counted once and do not also become adjustments",()=>{
 const x=deriveLineAmounts(item);
 assert.deepEqual([x.charge,x.adjusted,x.healthInsurancePaid,x.patientPaid,x.outstanding,x.paid],[100,10,60,10,20,70]);
 assert.equal(deriveLineAmounts({...item,currentBalance:null,adjustmentAmount:5}).outstanding,25);
 assert.equal(deriveLineAmounts({...item,patientPaid:null}).patientPaid,0);
 const first=buildMedicalLedger([item]).providers[0];
 const next=buildMedicalLedger([{...item,patientPaid:15}]).providers[0];
 assert.notEqual(first.fingerprint,next.fingerprint);
 assert.equal(first.rollup.patientPaid,10);
 assert.equal(buildMedicalProviderSummary([item,item]).totals.patientPaid,20);
});
test("new PDFs show patient payments while reprints preserve older payer labels",()=>{
 const summary=buildMedicalProviderSummary([item]);
 const pdf=()=>buildMedicalTrackerPdf({scope:"medical",statements:[],reviewerName:"Test",attestedAt:Date.now(),pdfVersion:1,trackerVersion:1,
 snapshot:{case:{caseNumber:"Test",displayName:"Test"},medical:{summary}}} as unknown as Parameters<typeof buildMedicalTrackerPdf>[0]).output();
 const current=pdf();
 assert.match(current,/Patient Paid/);
 assert.doesNotMatch(current,/Ins\. Paid on Bills/);
 for(const row of [...summary.providers,summary.totals]){
   Object.assign(row,{insurancePaid:12});
   Reflect.deleteProperty(row,"patientPaid");
 }
 const old=pdf();
 assert.doesNotMatch(old,/Patient Paid/);
 assert.match(old,/Ins\. Paid on Bills/);
});
