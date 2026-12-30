import {pendingAppointmentType,reserveAppointmentType,finishAppointmentType} from "./src/admin-appointment-type.mjs";
import {dispatchVisitFeedback, feedbackFollowupEnabled, feedbackFollowupInternal} from "./src/visit-feedback-dispatch.mjs";
import { isVisitFeedbackPath, visitFeedback } from "./src/public-visit-feedback.mjs";
import {adminCalendarRsvpCheck} from "./src/admin-calendar-rsvp-check.mjs";
import { approvedBookingGuest, inviteBookingGuest } from "./src/booking-calendar-invite.mjs";
import {inviteCatchupUrl,catchUpCalendarInvites} from "./src/calendar-invite-catchup.mjs";
import {paidBookingIntakeCookie,paidBookingThanks,paidBookingThanksPath} from "./src/paid-booking-intake.mjs";
import {bookingEmailCopyId,saveBookingEmailCopy,readBookingEmailCopy} from "./src/booking-email-preview.mjs";
import {bookingPublishableKey, embeddedBookingKeyFor, makeEmbeddedCheckout, embeddedCheckoutReply, embeddedStripeVersion} from "./src/embedded-booking-checkout.mjs";
import {promoReminderConsentVersion,reminderScope,remindersInternalUrl,remindersInternalOrigin,remindersInternalPath,remindersEnabled,readReminder,saveReminder,renderReminderEditor,reminderNavigation,reminderPreviewScript,reminderHref,runAppointmentReminders} from "./src/appointment-reminders.mjs";
import {appointmentPaymentFlow,appointmentCheckoutEnabled,readAppointmentCheckout,readAppointmentCheckouts,giftCoveredVisits,appointmentCheckoutForm,beginAppointmentCheckout,acceptAppointmentCheckout,recordAppointmentRefund,appointmentCheckoutStatus,closeUnpaidAppointmentCheckout,stripeCheckoutUrl,isCashPayment,cashPaymentScope,cashUndoScope,cashPaymentForm,recordCashPayment,undoCashPayment,readCashPayments} from "./src/admin-appointment-checkout.mjs";
import {resendConfirmationScope,confirmationResendForm,resendAppointmentConfirmation,confirmationResendStatus,confirmationResendCss,confirmationResendScript} from "./src/admin-resend-confirmation.mjs";
import {clientsWithFullIntake,fullIntakePublic,readFullIntakes,renderFullIntakes} from "./src/public-full-intake.mjs";
import {parsePromoFit,savePromoFit,readPromoFits,promoFitHtml} from "./src/promo-fit.mjs";
import {planOfCarePage} from "./src/plan-of-care-page.mjs";
import {slidesClient} from "./src/plan-of-care-slides.mjs";
import {timeBlockControl,timeBlockStyles,saveTimeBlock,removeTimeBlock,timeBlockList,wallTime} from "./src/admin-calendar-blocks.mjs";
import {conflictCalendarPath,conflictCalendarSettings,configuredConflictCalendar,googleBusyWindows,conflictCalendarEvents,subtractWindows} from "./src/booking-conflict-calendar.mjs";
import {bookingHorizonPath,bookingHorizonSettings,readBookingHorizon,extendedAvailabilityRequest,DEFAULT_BOOKING_HORIZON_DAYS} from "./src/booking-horizon.mjs";
import {joinWaitlist,waitlistPath} from "./src/course-waitlist.mjs";
import {discoveryCallPath,callAvailability,bookCall,discoveryCallEvents} from "./src/discovery-call.mjs";
import {dailyCapacityWindows,capacityWindow,capacityBlocks} from "./src/booking-daily-capacity.mjs";
import {revenueActionsPath,revenueActionsApi} from "./src/admin-revenue-actions.mjs";
import { adminIntake, adminIntakePath, adminIntakeCss, adminIntakeScript } from "./src/admin-intake.mjs";
import { enableBookingTextRollout, bookingTextReady, bookingSmsFields, readBookingText, saveBookingText, sendBookingText, sendPromoBookingText, sendManualBookingText, renderBookingText } from "./src/appointment-confirmation-sms.mjs";
import {leadMagnetsPath,publicMagnetPrefix,leadMagnetsAdmin,leadMagnetPublic} from "./src/admin-lead-magnets.mjs";
import {campaignsAdmin,campaignsPath,runCampaigns,unsubscribe,unsubscribePath} from "./src/admin-campaigns.mjs";
import {emailTrackingConfigured,readEmailTracking,resendTrackingWebhook} from "./src/admin-email-tracking.mjs";
import {renderEmailTracking,trackingViewCss} from "./src/admin-email-tracking-view.mjs";
import {kanbanDashboardCss,kanbanDashboardMarkup,kanbanDashboardScript,kanbanDashboardPath,revenueActionsScript} from "./src/admin-kanban-dashboard.mjs";
import {readAnnualDashboardCash,readDashboardGifts,readDashboardWeek} from "./src/admin-dashboard-data.mjs";
import {gmailPush,gmailPushPath} from "./src/gmail-push.mjs";
import {gmailAdminPath,gmailOwnerPage,syncBusinessGmail} from "./src/admin-gmail-oauth.mjs";
import {attachIncomingVoiceUi} from "./src/admin-incoming-ui.mjs";
import {inboundVoicePaths,inboundVoiceMediaPath,inboundVoiceCallback,inboundVoiceMedia,inboundVoiceTokenPath,inboundVoiceReady,inboundVoiceLogPath,renderInboundVoiceLog} from "./src/admin-inbound-voice.mjs";
import {adminResumeScript,clientResumeScript} from "./src/admin-resume.mjs";
import {leadTableScript} from "./src/lead-table.mjs";
import {INVITE_PLANS,invitePlan,validInviteSession,prepareInviteStripe} from "./src/invite-stripe.mjs";
import {SHORT_PRICES,SHORT_CENTS,SHORT_TERMS,shortPlan,singlePlan,serviceMinutes,shortPackageId,enableShortPackageLedger} from "./src/short-booking.mjs";
import {readInviteCash,manualVisitMinutes,inviteCashDue,inviteCashLabel} from "./src/invite-cash.mjs";
import {ensureCommunicationSchema,contactLink,dialPhone,loadContact,clientAppointmentTextConsent,appointmentTextConsentScript,incomingActivity,contactView,communicationAction,communicationHistory,renderCommunications,twilioCallback,verifyTwilio,twilioIncomingToken,unassignedInboundSmsView} from "./src/admin-communications.mjs";
import {clientDrawerMarkup,clientDrawerCss,clientDrawerScript,clientProfileEmbedCss,appointmentCheckoutCss} from "./src/admin-client-drawer.mjs";
import {contactScript,contactCss,fullContactDrawerCss,voiceSdkUrl,voiceSdkIntegrity} from "./src/admin-contact-ui.mjs";
import {PRACTICE_OPEN,PRACTICE_CLOSE,PRACTICE_DAYS} from "./src/practice-hours.mjs";
import {OFFER_ID,DISCOUNT_CENTS,SHORT_OFFER_ID,SHORT_DISCOUNT_CENTS,offerEnabled,codeMatches,reserveOffer,bindOffer,clearOffer,pricedBooking,validPaidOffer,WELCOME_ID,WELCOME_CENTS,welcomeReady,welcomeEmail,welcomeMatch,knownOffer,requestWelcome} from "./src/first-visit-offer.mjs";
import {reconcileGiftRefunds,reserveGiftRedemption,finishGiftRedemption} from "./src/gift-card-ledger.mjs";
import {GIFT_FLOW,HOLIDAY_ENDS_AT,giftSku,giftLineItem,giftOffer,giftPrices,giftPriceCents,giftPaidCents,verifiedGift,issuePaidGift} from "./src/gift-card-cart.mjs";
import {clientPortal,portalPath} from "./src/client-portal.mjs";
import {planCheckoutFlow,planCheckoutLookup,planCheckoutReturn,planCheckoutEnabled,planCheckoutPanel,lookupPlanCheckout,planCheckoutAction,acceptPlanSession,planInstallmentSale,planOption,planLabel,planCheckoutCss,planCheckoutScript} from "./src/plan-checkout.mjs";
import {visitEditScope,visitEditFields,saveVisitDetails,visitRows,visitBlock,visitDay,visitDate,visitHours,visitBarCss,visitDrawerCss,visitDrawerScript} from "./src/admin-visit-drawer.mjs";
import {visitNotesPath,readVisitNotes,saveVisitNote,visitNotesView,visitNotesCss,visitNotesScript} from "./src/admin-visit-notes.mjs";
import {saveBookingCard} from "./src/save-booking-card.mjs";
import {TOPUP_FLOW,NO_EXPIRY,fulfillTopup,mailTopup,refreshTopup,topupBookingId,topupName,topupsForClient} from "./src/credit-topup.mjs";
import {selfPackagesReady,selfPackageProof,readSelfPackageProof,eligiblePackage,selfOperationId,pacificDate,availableForPackage,goodPackagePayment,claimRecovery,packageRecoveryKey,legacyRecoveryPackages} from "./src/package-self-booking.mjs";
import { importB2BLeads } from "./src/b2b-lead-import.mjs";
import { exportB2BLeads,markB2BContacted } from "./src/b2b-lead-export.mjs";
import { coffeeDraft,coffeeStatuses } from "./src/coffee-invite.mjs";
import { instagramPage, instagramApi, addInstagramLeads } from "./src/instagram-leads.mjs";
import { leadsApi } from "./src/leads-api.mjs";
import { contentPage } from "./src/job-records.mjs";
import { coursePage, coursePath } from "./src/course-page.mjs";
import { isProgramPortal, programPortal } from "./src/client-program-portal.mjs";
import { portalTick } from "./src/portal-nudge.mjs";
import { courseTick } from "./src/course-media.mjs";
import { leadLogApi } from "./src/lead-log.mjs";
import { segmentOf,viewOf,leadUrl,parseBusinessLead,addBusinessLead,businessLeads,pipelineRows,movePipelineLead,renderPipelines,pipelineScript,draftCopyScript,leadPage,NEW_LABEL,facebookUrl,FACEBOOK_SOURCES,groupConsumerLeads,isFacebookLead,isInstagramLead } from "./src/admin-lead-pipelines.mjs";
import {allLeadsPage} from "./src/admin-all-leads.mjs";
import {leadImportPage,leadImportPath,leadImportScript} from "./src/admin-lead-import.mjs";
import {reschedulePicker,reschedulePickerCSS,reschedulePickerScript} from "./src/admin-reschedule-picker.mjs";
import {leadPriorityPath,leadPriorityApi,leadPriorityScript,leadPriorityMarkup,leadPriorityDialogMarkup,leadPriorityStyles} from "./src/admin-lead-priority.mjs";
import {leadCardsFromBoard} from "./src/practice-events.mjs";
import {archiveLeadLink,leadArchiveBoard,leadArchivePage,leadArchivePath,leadArchiveScript} from "./src/admin-lead-archive.mjs";
import { referralCode,parseReferrer,registerReferrer,validReferralFor,recordReferral,visitForOwner,fullyPaidUnrefunded,awardReferral,useReferralReward,referralDashboard,claimReferralInvite,finishReferralInvite } from "./src/practice-referrals.mjs";
import {renderSequenceEditor,sequenceEditorCss,sequenceEditorScript} from "./src/admin-sequence-editor.mjs";
import {sequenceId,parseSequenceDraft,listSequenceDrafts,loadSequenceDraft,saveSequenceDraft} from "./src/admin-sequence-drafts.mjs";
import {findQuickLeads,loadQuickLead} from "./src/admin-lead-picker.mjs";
import {renderAdminPayments,paymentsUnavailable} from "./src/admin-payments.mjs";
import {renderAdminClientDirectory} from "./src/admin-client-directory.mjs";
import {legacyClientPath,legacyClientAdmin,legacyCreditsForClient} from "./src/admin-legacy-credits.mjs";
import {clientPhonePath,clientPhoneAdmin,clientPhoneCss,clientPhoneScript,clientPhoneOverride,formatEditablePhone} from "./src/admin-client-phone.mjs";
import {ADMIN_LEAD_SOURCES,adminSourceLabel,parseAdminLead} from "./src/admin-social-leads.mjs";
import {saveLeadClicks,leadClicksPath,leadClicksHtml} from "./src/lead-clicks.mjs";
import {leadGateEnabled,entryOption,parseBookingNames,parseBookingLead,insertBookingLead,chooseBookingLead,linkBookingLead} from "./src/booking-lead-gate.mjs";
import {leadCaptureReady,saveCheckoutLead,attachCheckoutLead,checkoutLeads} from "./src/checkout-leads.mjs";
import { quickDialogMarkup, quickDialogScript } from "./src/admin-quick-dialog.mjs";
import {installmentPlan,installmentCheckout,installmentDisclosure,ensureInstallmentSchedule,TERMS_VERSION,NEW_TERMS,TWELVE_TERMS,STRIPE_SCHEDULE_API_VERSION} from "./src/fixed-installments.mjs";
import {quickBookingEnabled,quickRange,loadQuickCalendarRange,quickBookingCalendar,quickBookingCalendarCss,findQuickClients,prepareQuickClient,quickPackages,manualBlockedWindows,confirmQuickBooking,quickChangesEnabled,loadManualVisit,manualEventMatches,manualChangesForAdmin,canMoveManualVisit,changeManualVisit} from "./src/admin-quick-booking.mjs";
import { intakeReady, createIntakeToken, verifyIntakeToken, saveIntake } from "./src/booking-intake.mjs";
import { actionEmailSettings, dispatchActionEmail, reconcileRefundEmail } from "./src/admin-action-emails.mjs";
import { ownerForm, confirmForm, safeAdminPost, signAdminForm, usdToCents, verifyAdminForm } from "./src/admin-action-forms.mjs";
import { applySchedulingAction } from "./src/admin-scheduling.mjs";
import { prepareAdminRefund, confirmAdminRefund } from "./src/admin-refunds.mjs";
import { confirmationTabs, confirmationTab, confirmationTabUrl, confirmationTabsCss, confirmationTabsScript, clearConfirmationDraftScript, bookingTextUrl, confirmationChannelCss, bookingTextPreviewScript } from "./src/admin-confirmation-tabs.mjs";
import { EmailTemplateError, emailTemplateFields, bookingEmailIntakeUrl, hasBookingEmailIntake, bookingAppointment, bookingOpening, getEmailTemplate, listEmailTemplates, saveEmailTemplate, resetEmailTemplate, previewEmailTemplate, renderEmailTemplate, renderGiftCardConfirmationPreview } from "./src/admin-templates.mjs";
const zone = "America/Los_Angeles";
const calendar = "c_a46c051f3318a9c412dc4146b015d7b554b7957708f9e76133aa2635244e87a1@group.calendar.google.com";
const ADDRESS = "1311 SE Miller St, Portland, OR 97202";
const SLOT = 1800000, LENGTH = 5400000, BUFFER = 1800000, DAYS = 30, HOLD_SECONDS = 1920;
const bookingHorizonDays=async env=>(await readBookingHorizon(env.PRACTICE_DB)).days;

// One entry per Stripe price. installments > 1 means a monthly plan that stops after that many payments.
// price null means the sandbox price is not created yet.
const PLANS = {
  "invite-60": {name:"Private invitation · 60-minute massage",sessions:1,label:"Paid online: $75",amount:"$75",installments:1},
  "invite-90": {name:"Private invitation · 90-minute massage",sessions:1,label:"Paid online: $150",amount:"$150",installments:1},
  "short-single": {name:"60-minute massage",sessions:1,label:"Pay once",amount:"$175",note:"",installments:1},
  "short-6-full": {name:"Six 60-minute massages",sessions:6,label:"Pay in full and save",amount:"$950",note:"Save $100",installments:1},
  "short-6-3": {name:"Six 60-minute massages",sessions:6,label:"Pay in 3 monthly payments",amount:"$350",total:"$1,050",note:"3 monthly payments of $350",installments:3},
  "single": { price: "price_1Uk9Du1iTSsvutijll9W4woO", name: "Single session", sessions: 1, label: "Pay once", amount: "$250", note: "", installments: 1 },
  "3-full": { price: null, name: "3 sessions", sessions: 3, label: "Pay in full", amount: "$720", note: "$240 a session", installments: 1 },
  "6-full": { price: "price_1Uk9EC1iTSsvutijDOQpHPXI", name: "6 sessions", sessions: 6, label: "Pay in full", amount: "$1,200", note: "$200 a session", installments: 1 },
  "6-2": { price: "price_1Uk9EI1iTSsvutijsL4UAaDS", name: "6 sessions", sessions: 6, label: "2 monthly payments", amount: "$645", note: "$215 a session", installments: 2 },
  "6-3": { price: "price_1Uk9EN1iTSsvutijSmWBzKut", name: "6 sessions", sessions: 6, label: "3 monthly payments", amount: "$450", note: "$225 a session", installments: 3 },
  "12-full": { price: "price_1Uk9EW1iTSsvutijCCBwL6mI", name: "12 sessions", sessions: 12, label: "Pay in full", amount: "$2,280", note: "$190 a session", installments: 1 },
  "12-2": { price: "price_1Uk9Eb1iTSsvutijiOuoAsnI", name: "12 sessions", sessions: 12, label: "2 monthly payments", amount: "$1,230", note: "$205 a session", installments: 2 },
  "12-3": { price: "price_1Uk9Eg1iTSsvutijKLVosQUg", name: "12 sessions", sessions: 12, label: "3 monthly payments", amount: "$860", note: "$215 a session", installments: 3 },
};

const BOOKING_FLOW = "masonpalmer-co-massage-v1";
const EXPECTED_CENTS = {
  single: 25000, "3-full": 72000, "6-full": 120000, "6-2": 64500, "6-3": 45000,
  "12-full": 228000, "12-2": 123000, "12-3": 86000,
};
const PLAN_PRICING_V2="care-plan-v2";
const PLAN_PRICING_CURRENT="care-plan-v3";
const TWELVE_V2_PRICE="price_1UkctI1iTSsvutijY01Ds5Gc";
const paymentTerms=(id,version)=>id==="short-6-3"?SHORT_TERMS:version===PLAN_PRICING_CURRENT&&id==="12-3"?TWELVE_TERMS:
  version===PLAN_PRICING_CURRENT||version===PLAN_PRICING_V2?NEW_TERMS:TERMS_VERSION;
const NEW_CENTS={"3-full":75000,"6-full":135000,"6-3":50000,"12-full":240000,"12-3":100000};
const NEW_OFFERS={
 "3-full":{amount:"$750",note:"$250 per session"},
 "6-full":{amount:"$1,350",note:"$225 per session · Save $150",label:"Pay in full and save"},
 "6-3":{amount:"$500",total:"$1,500",note:"3 payments of $500",label:"Pay in 3 monthly payments"},
 "12-full":{amount:"$2,400",note:"$200 per session · Save $600 vs. installments",label:"Pay in full and save"},
 "12-3":{amount:"$1,000",total:"$3,000",note:"3 payments of $1,000",label:"Pay in 3 monthly payments"},
};
const NEW_PRICES={
 "3-full":"price_1UkclV1iTSsvutijanmrYhJq",
 "6-full":"price_1Ukckd1iTSsvutijwExhdEdz",
 "6-3":"price_1Ukcss1iTSsvutijPA2vxEHN",
 "12-full":"price_1Ukckw1iTSsvutijtukOFwjm",
 "12-3":"price_1Ukcxe1iTSsvutijSXRNfvpI",
};
const offer=(id,version)=>version===PLAN_PRICING_CURRENT&&NEW_OFFERS[id]?{...PLANS[id],...NEW_OFFERS[id]}:PLANS[id];
const expectedCents=(id,version)=>{
  if(invitePlan(id))return INVITE_PLANS[id].cents;
  if(shortPlan(id))return SHORT_CENTS[id];
  if(id==="single")return EXPECTED_CENTS.single;
  if(version===PLAN_PRICING_CURRENT)return NEW_CENTS[id];
  if(version===PLAN_PRICING_V2)return id==="12-3"?85000:NEW_CENTS[id];
  return EXPECTED_CENTS[id];
};
const LIVE_ORIGIN = "https://masonpalmer.co";
const LIVE_SINGLE = "price_1UkEOK1iTSsvutijxtyYEIht";
const PREPAID_PACKAGE_PRICES=Object.freeze({
  "3-full":"price_1UkEQz1iTSsvutijmR6ANVz7",
  "6-full":"price_1UkEOz1iTSsvutij3Lg40g22",
  "12-full":"price_1UkEPd1iTSsvutijXVfry8aM",
});
const prepaidPlan=id=>id==="short-6-full"||Object.hasOwn(PREPAID_PACKAGE_PRICES,id||"");
const packagePlan=id=>prepaidPlan(id)||installmentPlan(id);
const installmentsReady=async env=>{
  if(!env.PRACTICE_DB)return false;
  try{return Boolean((await env.PRACTICE_DB.prepare("SELECT 1 AS ready FROM sqlite_schema WHERE type='table' AND name='practice_fixed_installments'").bind().first())?.ready);}
  catch{return false;}
};
const LIVE_INSTALLMENT_PRICES=Object.freeze({
  "6-2":"price_1UkEPA1iTSsvutijzTV2Sze5",
  "6-3":"price_1UkEPM1iTSsvutij1fPoLKOz",
  "12-2":"price_1UkEQ51iTSsvutijoOPFIuql",
  "12-3":"price_1UkEQT1iTSsvutijCRjrCCPm",
});
function installmentPrice(env,plan){
  if(!installmentPlan(plan))return null;
  const id=env["STRIPE_PRICE_"+plan.toUpperCase().replace("-","_")]??LIVE_INSTALLMENT_PRICES[plan];
  return /^price_[A-Za-z0-9]+$/.test(id||"")?id:null;
}

async function prepaidLedgerReady(env){
  if(!env.PRACTICE_DB)return false;
  try{
    const result=await env.PRACTICE_DB.prepare(`SELECT COUNT(DISTINCT name) AS ready FROM sqlite_schema
      WHERE type='table' AND name IN ('session_ledger','clients','purchases','practice_bookings','practice_payments')`).bind().first();
    return result?.ready===5;
  }catch{return false;}
}

const isLiveKey = key => /^(?:sk|rk)_live_\S+$/.test(key || "");
const resendReady = key => /^re_[A-Za-z0-9_-]+$/.test(key || "");
const liveServices = env => Boolean(env.BOOKING_LOCK && env.GOOGLE_SERVICE_ACCOUNT_JSON
  && (env.GOOGLE_CALENDAR_ID || calendar) === calendar && isLiveKey(env.STRIPE_SECRET_KEY)
  && /^whsec_\S+$/.test(env.STRIPE_WEBHOOK_SECRET || "") && resendReady(env.RESEND_API_KEY));
function checkoutConfig(env) {
  if (env.STRIPE_BOOKING_MODE !== "live" || !liveServices(env)) return null;
  const priceIds={single:LIVE_SINGLE};
  if(env.PRACTICE_DB){
    if((env.PRACTICE_PREPAID_MODE||"verified")==="verified"){
      for(const id of String(env.PRACTICE_PREPAID_PLANS??"6-full,12-full").split(",").map(s=>s.trim())){
        if(id==="6-full"||id==="12-full")priceIds[id]=NEW_PRICES[id];
      }
    }
    if((env.PRACTICE_INSTALLMENT_MODE||"provider_verified")==="provider_verified"){
      for(const id of ["6-3","12-3"]){
        priceIds[id]=NEW_PRICES[id];
      }
    }
    if(env.PRACTICE_SHORT_BOOKING==="enabled")Object.assign(priceIds,SHORT_PRICES);
    return {live:true,priceIds,version:PLAN_PRICING_CURRENT};
  }
  return {live:true,priceIds};
}

function validStripePrice(price, planId, config) {
  const recurring = PLANS[planId].installments !== 1;
  return price?.active === true && price.livemode === config.live && price.currency === "usd"
    && price.unit_amount === expectedCents(planId,config.version)
    && (recurring ? price.type === "recurring" && price.recurring?.interval === "month" && price.recurring.interval_count === 1
      : price.type === "one_time" && !price.recurring);
}

async function shortReady(env,config=checkoutConfig(env)){
  if(!config?.priceIds["short-single"]||!selfLive(env))return false;
  try{
    if(!await prepaidLedgerReady(env)||!await installmentsReady(env))return false;
    const prices=await Promise.all(Object.entries(SHORT_PRICES).map(async ([id,price])=>validStripePrice(await stripe(env,"prices/"+price),id,config)));
    return prices.every(Boolean)&&await enableShortPackageLedger(env.PRACTICE_DB);
  }catch{return false;}
}

function installmentStop(anchor, count) {
  const date = new Date(anchor * 1000);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  const monthEnd = new Date(date);
  monthEnd.setUTCMonth(date.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, monthEnd.getUTCDate()));
  return Math.floor(date / 1000) - 3600;
}

const b64 = x => btoa(String.fromCharCode(...new Uint8Array(x))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const enc = x => b64(new TextEncoder().encode(JSON.stringify(x)));
const reply = (x, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "no-store" } });
class Fail extends Error { constructor(code, status = 500) { super(code); this.status = status; } }

async function googleToken(env, scope = "https://www.googleapis.com/auth/calendar", sub, signal) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Fail("missing_secret");
  let s; try { s = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON); } catch { throw new Fail("invalid_secret_json"); }
  if (!s.client_email || !s.private_key) throw new Fail("missing_service_account_fields");
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: s.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 300, ...(sub ? { sub } : {}) };
  const msg = enc({ alg: "RS256", typ: "JWT" }) + "." + enc(claims);
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(s.private_key.replace(/-----[^-]+-----|\s/g, "")), c => c.charCodeAt(0)), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const assertion = msg + "." + b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(msg)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!r.ok) throw new Fail("google_auth_" + r.status);
  return (await r.json()).access_token;
}

// Shown to the owner so they know which address to share the deck template with.
const googleAccount=env=>{try{return JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON).client_email||"";}catch{return "";}};
const deckSlides=env=>slidesClient((scope,signal)=>googleToken(env,scope,undefined,signal));

async function gcal(env, path, method = "GET", body, {ifMatch, asInviteOrganizer, signal} = {}) {
  const id = encodeURIComponent(env.GOOGLE_CALENDAR_ID || calendar);
  const organizer = asInviteOrganizer ? env.GOOGLE_BOOKING_INVITE_ORGANIZER : undefined;
  if(asInviteOrganizer && !organizer) throw new Fail("calendar_invite_organizer_missing");
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${id}/events${path}`, {
    method, signal, headers: { Authorization: "Bearer " + await googleToken(env, organizer ? "https://www.googleapis.com/auth/calendar.events" : undefined, organizer, signal), "Content-Type": "application/json", ...(ifMatch?{"If-Match":ifMatch}:{}) }, body: body && JSON.stringify(body),
  });
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Fail("calendar_write_" + r.status);
  return r.status === 204 ? {} : r.json();
}

// The booking calendar is authoritative for automated messages. A deletion,
// cancellation, time mismatch, or failed lookup must never send a stale message.
async function verifyAppointmentCalendar(env, {id,starts_at}) {
  try {
    const event=await gcal(env,"/"+encodeURIComponent(id)+"?fields=id,status,start(dateTime)","GET",undefined,{signal:AbortSignal.timeout(4000)});
    const starts=Date.parse(starts_at);
    return event?.id===id && event.status==="confirmed" && Number.isFinite(starts) && Date.parse(event.start?.dateTime)===starts;
  } catch {
    console.warn("Appointment message skipped: calendar verification unavailable");
    return false;
  }
}

async function movingAppointmentWindow(db,id){
  if(!db||!id)return null;
  try{
    const manual=await db.prepare("SELECT * FROM practice_manual_visits WHERE id=? AND state='confirmed'").bind(id).first();
    if(manual?.starts_at){const start=Date.parse(manual.starts_at);return Number.isFinite(start)?[start,start+manualVisitMinutes(manual)*60000]:null;}
  }catch{}
  try{
    const paid=await db.prepare("SELECT b.starts_at,p.plan FROM practice_bookings b JOIN purchases p ON p.id=b.purchase_id WHERE b.id=? AND b.calendar_status='confirmed'").bind(id).first();
    if(paid?.starts_at){const start=Date.parse(paid.starts_at);return Number.isFinite(start)?[start,start+serviceMinutes(paid.plan)*60000]:null;}
  }catch{}
  return null;
}
async function busyTimes(env, from, to, options={}) {
  const id=env.GOOGLE_CALENDAR_ID||calendar,extra=await configuredConflictCalendar(env.PRACTICE_DB);
  const [busy,capacity]=await Promise.all([
    googleBusyWindows(env,googleToken,extra?[id,extra]:[id],from,to,{privateRead:Boolean(extra)}),
    options.capacity===false?[]:dailyCapacityWindows(env,from,to,gcal,options),
  ]);
  // Free/busy includes this appointment's own calendar event. A move has to ignore that window.
  const own=options.excludeId?await movingAppointmentWindow(env.PRACTICE_DB,options.excludeId):null;
  return (own?subtractWindows(busy,[own]):busy).concat(capacity);
}

const partsFmt = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function slotOk(t, busy, now, days=DAYS, duration=LENGTH) {
  if (t % SLOT || t < now + LENGTH / 2 || t + duration > now + days * 86400000) return false;
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  const m = Number(p.hour) * 60 + Number(p.minute);
  // Start every two hours at opening: 90 minutes of massage and a 30-minute reset.
  if (!PRACTICE_DAYS.includes(p.weekday) || m < PRACTICE_OPEN || (m - PRACTICE_OPEN) % ((LENGTH + BUFFER) / 60000) || m + (duration + BUFFER) / 60000 > PRACTICE_CLOSE) return false;
  return !busy.some(r=>capacityWindow(r)?capacityBlocks(r,t):r[0]<t+duration+BUFFER&&r[1]>t);
}

const ONLINE_BOOKING_NOTICE=24*60*60*1000;
// Temporary online-only closure. Future openings remain bookable and this
// stops applying automatically; existing reservations and staff are unaffected.
const ONLINE_CLOSURE_START=Date.parse("2026-12-10T17:28:00Z");
const ONLINE_CLOSURE_END=Date.parse("2026-12-21T08:00:00Z");
// One public exception to the December closure: Tuesday, December 15, Pacific.
const TUESDAY_WINDOW_START=Date.parse("2026-12-15T19:30:00Z");
const TUESDAY_WINDOW_END=Date.parse("2026-12-16T02:00:00Z");
const inTuesdayWindow=(start,duration)=>start>=TUESDAY_WINDOW_START&&start+duration<=TUESDAY_WINDOW_END;
const onlineClosure=(start,now,duration=LENGTH)=>now>=ONLINE_CLOSURE_START&&start>=ONLINE_CLOSURE_START&&start<ONLINE_CLOSURE_END&&!inTuesdayWindow(start,duration);
// Mason opened only the 3–6 p.m. Pacific part of this date on short notice.
const TUESDAY_SHORT_NOTICE_START=Date.parse("2026-12-15T23:00:00Z");
const tuesdayShortNotice=(start,duration)=>start>=TUESDAY_SHORT_NOTICE_START&&inTuesdayWindow(start,duration);
const onlineNoticeOk=(start,now,duration=LENGTH)=>
 (start>=now+ONLINE_BOOKING_NOTICE||(tuesdayShortNotice(start,duration)&&start>=now+LENGTH/2))&&!onlineClosure(start,now,duration);
const onlineSlotOk=(t,busy,now,days=DAYS,duration=LENGTH)=>onlineNoticeOk(t,now,duration)&&
 (now>=ONLINE_CLOSURE_START&&inTuesdayWindow(t,duration)
  ?t+duration<=now+days*86400000&&adminFlexibleSlot(t,busy,now,duration,days)
  :slotOk(t,busy,now,days,duration));
const onlineFlexibleSlot=(t,busy,now,duration=LENGTH,days=DEFAULT_BOOKING_HORIZON_DAYS)=>onlineNoticeOk(t,now,duration)&&adminFlexibleSlot(t,busy,now,duration,days);
const onlineNoticeError=(start,now,duration=LENGTH)=>onlineClosure(start,now,duration)
  ?"Online appointments are unavailable for these dates. Choose a later time."
  :"Online bookings need at least 24 hours’ notice. Choose a later time.";

function adminFlexibleSlot(t,busy,now,duration=LENGTH,days=DEFAULT_BOOKING_HORIZON_DAYS) {
  if(![30*60000,60*60000,LENGTH].includes(duration)||t%SLOT||t<now+LENGTH/2||t+duration>now+days*86400000)return false;
  const p=Object.fromEntries(partsFmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));
  const m=Number(p.hour)*60+Number(p.minute);
  return PRACTICE_DAYS.includes(p.weekday)&&m>=PRACTICE_OPEN&&m+(duration+BUFFER)/60000<=PRACTICE_CLOSE
    &&!busy.some(r=>capacityWindow(r)?capacityBlocks(r,t):r[0]<t+duration+BUFFER&&r[1]>t-BUFFER);
}
// Staff may choose any future minute, outside public hours and notice rules.
function staffSlotOk(t,busy,now,duration=LENGTH,days=DEFAULT_BOOKING_HORIZON_DAYS){
  return Number.isSafeInteger(t)&&t%60000===0&&t>now&&t+duration<=now+days*86400000&&
    !busy.some(r=>capacityWindow(r)?capacityBlocks(r,t):r[0]<t+duration+BUFFER&&r[1]>t-BUFFER);
}
const staffSchedulingSlot=(t,busy,now,days,duration)=>staffSlotOk(t,busy,now,duration,days);
const customTimeFields=(day="")=>'<label>Date (Pacific) <input type="date" name="customDay"'+(day?' value="'+esc(day)+'"':'')+' required></label> '
  +'<label>Start time (Pacific) <input type="time" name="customTime" required></label>';
const customTimeSelected=f=>f.has("customDay")||f.has("customTime");
const customStart=f=>wallTime(f.get("customDay"),f.get("customTime"));
async function invitePaidWindows(db,from,to){
  try{
    const {results=[]}=await db.prepare(`SELECT COALESCE(b.starts_at,r.starts_at) AS start,r.plan FROM practice_invite_checkout r
      LEFT JOIN practice_bookings b ON b.id=r.event_id WHERE b.cancelled_at IS NULL AND COALESCE(b.starts_at,r.starts_at) BETWEEN ? AND ?`)
      .bind(new Date(from-LENGTH-BUFFER).toISOString(),new Date(to).toISOString()).all();
    return results.map(x=>[Date.parse(x.start),Date.parse(x.start)+serviceMinutes(x.plan)*60000]);
  }catch(e){if(/no such table.*practice_invite_checkout/i.test(e?.message||""))return [];throw e;}
}
async function publicManualProtection(env,from,to,{moves=false}={}){
  if(!quickBookingEnabled(env))return [];
  const intervals=await manualBlockedWindows(env.PRACTICE_DB,from,to,{includeMoves:moves&&quickChangesEnabled(env)});
  return [...intervals,...await invitePaidWindows(env.PRACTICE_DB,from,to)].map(([s,e])=>[s,e+BUFFER]);
}
async function adminOccupied(env,from,to,excludeVisit=null,opts={}) {
  const [calendar,manual]=await Promise.all([busyTimes(env,from,to,{excludeId:excludeVisit,...opts}),
    manualBlockedWindows(env.PRACTICE_DB,from,to,{excludeVisit,includeMoves:quickChangesEnabled(env)})]);
  return [...calendar,...manual];
}

async function stripe(env, path, params, method = params ? "POST" : "GET", idempotencyKey, apiVersion) {
  if (!env.STRIPE_SECRET_KEY) throw new Fail("missing_stripe_key");
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method, headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded", ...(idempotencyKey?{"Idempotency-Key":idempotencyKey}:{}), ...(apiVersion?{"Stripe-Version":apiVersion}:{}) },
    body: params && new URLSearchParams(params),
  });
  const data = await r.json();
  if (!r.ok) { console.error("Stripe error", path.split("/")[0], data.error?.code || r.status); throw new Fail("stripe_" + r.status); }
  return data;
}

const clean = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const whenFmt = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

function eventBody(m, status) {
  const plan = PLANS[m.plan] || PLANS.single, start = Date.parse(m.start);
  return {
    summary: status === "confirmed" ? `Massage · ${m.name}` : `HOLD · ${m.name} (awaiting payment)`,
    status, visibility: "private", location: ADDRESS,
    description: [`${plan.name} · ${plan.label}`, `Email: ${m.email}`, m.phone && `Phone: ${m.phone}`].filter(Boolean).join("\n"),
    start: { dateTime: new Date(start).toISOString(), timeZone: zone },
    end: { dateTime: new Date(start + serviceMinutes(m.plan)*60000).toISOString(), timeZone: zone },
    extendedProperties: { private: { booking: status === "confirmed" ? "paid" : "hold", stripe: m.session || "" } },
  };
}


const SENDER = "hello@masonpalmer.co";
const RESEND_SENDER = "Mason Palmer <hello@bookings.masonpalmer.co>";
const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const firstName = n => String(n || "").trim().split(/\s+/)[0] || "there";

function icsFor(m) {
  const s = new Date(m.start), e = new Date(s.getTime() + ([30,60,90].includes(m.durationMinutes)?m.durationMinutes*60000:serviceMinutes(m.plan)*60000)), z = d => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mason Palmer//Booking//EN", "METHOD:REQUEST", "BEGIN:VEVENT",
    `UID:${m.event}@masonpalmer.co`, `DTSTAMP:${z(new Date(m.createdAt || m.start))}`, `DTSTART:${z(s)}`, `DTEND:${z(e)}`,
    "SUMMARY:Massage with Mason Palmer", `LOCATION:${ADDRESS}`, `ORGANIZER;CN=Mason Palmer:mailto:${SENDER}`,
    `ATTENDEE;CN=${m.name.replace(/[;:,]/g, " ")};RSVP=FALSE:mailto:${m.email}`, "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
}

const ownerCopySince = (env, stamp) => {
  const cutoff=Date.parse(env.PRACTICE_OWNER_CC_SINCE||"");
  return Number.isFinite(cutoff)&&Number.isFinite(stamp)&&stamp>=cutoff;
};
const CRM_REPLY_TO = /^hello\+c-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@masonpalmer\.co$/;
async function sendMail(env, idempotency, { to, subject, text, html, ics, ccOwner, replyTo, headers }) {
  if (!resendReady(env.RESEND_API_KEY)) throw new Fail("resend_key_not_configured");
  const payload = { from: RESEND_SENDER, to: [to], reply_to: typeof replyTo==="string"&&CRM_REPLY_TO.test(replyTo) ? replyTo : SENDER, subject, text, ...(ccOwner===true && to.toLowerCase()!==SENDER ? {cc:[SENDER]} : {}), ...(html ? { html } : {}), ...(headers ? { headers } : {}),
    ...(ics ? { attachments: [{ filename: "invite.ics", content: btoa(String.fromCharCode(...new TextEncoder().encode(ics))) }] } : {}) };
  let r;
  try {
    r = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(6000),
      headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json",
        "Idempotency-Key": idempotency },
      body: JSON.stringify(payload)
    });
  } catch { throw new Fail("resend_request_failed"); }
  if (!r.ok) throw new Fail("resend_send_" + r.status);
  const receipt = await r.json().catch(() => null);
  if (!receipt?.id) throw new Fail("resend_receipt_missing");
  const copyId=bookingEmailCopyId(idempotency);
  if(copyId)await saveBookingEmailCopy(env.PRACTICE_DB,copyId,payload,receipt.id).catch(()=>console.error("Booking email preview could not be stored"));
  return receipt.id;
}

const SMS_DISCLOSURE_VERSION = "booking-sms-v2";

async function giftLedgerReady(env){
  if(!env.PRACTICE_DB||!isLiveKey(env.STRIPE_SECRET_KEY)||!resendReady(env.RESEND_API_KEY))return false;
  try{return (await env.PRACTICE_DB.prepare("SELECT count(*) AS ready FROM sqlite_schema WHERE name IN ('practice_gift_cards','practice_gift_redemptions') AND type='table'").first())?.ready===2;}
  catch{return false;}
}
// Gift card sales ended December 26, 2026. Cards already sold still redeem.
const giftCheckoutReady=async env=>env.PRACTICE_GIFT_SALES==="enabled"&&/^whsec_\S+$/.test(env.STRIPE_WEBHOOK_SECRET||"")&&await giftLedgerReady(env);
const giftRedemptionReady=async env=>env.PRACTICE_GIFT_REDEMPTION==="enabled"&&Boolean(env.BOOKING_LOCK)&&await giftLedgerReady(env);
async function fulfillGift(env,session,serviceCents=0){
  const gift=verifiedGift(session,{live:true,serviceCents});
  if(!gift)throw new Fail("paid_gift_mismatch");
  await issuePaidGift(env.PRACTICE_DB,session,gift,(key,message)=>sendMail(env,key,{...message,ccOwner:ownerCopySince(env,session.created*1000)}));
}
// Stripe sends renewal receipts itself. Send the owner a separate copy of
// the transaction details, only for this site's known installment purchases.
async function notifyInstallmentOwner(env,invoice,created){
  if(!ownerCopySince(env,created*1000)||!env.PRACTICE_DB||
    !providerId(invoice?.id,"in_")||invoice.livemode!==true||invoice.status!=="paid"||
    invoice.currency!=="usd"||!Number.isSafeInteger(invoice.amount_paid)||invoice.amount_paid<1)return;
  const details=invoice.parent?.subscription_details||invoice.subscription_details;
  const source=details?.metadata?.booking_checkout_session;
  if(!providerId(source,"cs_live_")&&!providerId(source,"pi_"))return;
  const db=env.PRACTICE_DB;
  const row=await db.prepare(`SELECT f.stripe_customer_id,p.plan,c.name
    FROM practice_fixed_installments f JOIN practice_bookings b ON b.id=f.booking_id
    JOIN purchases p ON p.id=b.purchase_id JOIN clients c ON c.id=p.client_id
    WHERE f.checkout_session_id=? AND f.state='scheduled' AND p.stripe_session_id=f.checkout_session_id`).bind(source).first();
  const sale=row?null:await planInstallmentSale(db,source);
  if(sale?sale.stripe_customer_id!==invoice.customer:!row||!installmentPlan(row.plan)||row.stripe_customer_id!==invoice.customer||row.plan!==details.metadata.booking_installment_plan)return;
  await db.prepare("CREATE TABLE IF NOT EXISTS practice_installment_owner_notices (id TEXT PRIMARY KEY, receipt TEXT NOT NULL)").run();
  if(await db.prepare("SELECT 1 FROM practice_installment_owner_notices WHERE id=?").bind(invoice.id).first())return;
  const amount=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(invoice.amount_paid/100);
  const mail=await sendMail(env,"installment-owner/"+invoice.id,{to:SENDER,subject:"Massage installment paid: "+amount,
    text:(sale||row).name+" paid "+amount+" toward "+(sale?planLabel(planOption(sale.plan)):PLANS[row.plan].name)+". View the payment in Stripe: https://dashboard.stripe.com/invoices/"+invoice.id});
  await db.prepare("INSERT OR IGNORE INTO practice_installment_owner_notices(id,receipt) VALUES (?,?)").bind(invoice.id,mail).run();
}
const giftCodePattern=/^MP-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/;
const providerId=(x,prefix)=>typeof x==="string"&&x.startsWith(prefix)&&/^[A-Za-z0-9_]+$/.test(x)?x:null;
async function freshGiftRefundState(env,intent){
  if(!providerId(intent,"pi_"))throw new Fail("gift_refund_source_invalid");
  const pi=await stripe(env,"payment_intents/"+intent);
  const chargeId=providerId(typeof pi.latest_charge==="string"?pi.latest_charge:pi.latest_charge?.id,"ch_");
  if(pi.id!==intent||pi.livemode!==true||!chargeId)throw new Fail("gift_refund_source_invalid");
  const charge=await stripe(env,"charges/"+chargeId), refunds=[];
  let cursor;
  for(let i=0;i<5;i++){
    const params=new URLSearchParams({charge:chargeId,limit:"100",...(cursor?{starting_after:cursor}:{})});
    const page=await stripe(env,"refunds?"+params);
    if(!Array.isArray(page.data)||typeof page.has_more!=="boolean")throw new Fail("gift_refund_source_invalid");
    refunds.push(...page.data);
    if(!page.has_more)return reconcileGiftRefunds(env.PRACTICE_DB,charge,refunds,{live:true});
    cursor=providerId(page.data.at(-1)?.id,"re_");
    if(!cursor)break;
  }
  throw new Fail("gift_refund_source_invalid");
}
const manualConfirmationText=(env,visit,now)=>sendManualBookingText(env,{visit,location:ADDRESS,origin:LIVE_ORIGIN},now);
async function giftRedemption(req,env,u){
  const unavailable=(status=409)=>reply({error:"This gift card can’t be used for that time. Check the code or try another time."},status);
  if(!await giftRedemptionReady(env))return reply({error:"Gift-card redemption is not available."},404);
  const a=await selfPayload(req,u),now=Date.now(),db=env.PRACTICE_DB;
  const code=typeof a?.code==="string"?a.code.trim().toUpperCase():"";
  const t=Date.parse(a?.slot||"");
  if(!giftCodePattern.test(code)||!Number.isFinite(t)||new Date(t).toISOString()!==a.slot||
    typeof a.operation!=="string"||!/^[-a-f0-9]{36}$/.test(a.operation))return unavailable(400);
  const client=await prepareQuickClient(db,{name:a.name,email:a.email});
  if(!client)return reply({error:"Enter a name and email for the booking."},400);
  const card=await db.prepare("SELECT stripe_intent_id FROM practice_gift_cards WHERE code=?").bind(code).first();
  if(!card)return unavailable();
  const slot=a.slot;
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode([a.operation,code,client.email,slot].join("|")));
  const operationId=Array.from(new Uint8Array(hash).slice(0,16),x=>x.toString(16).padStart(2,"0")).join("");
  const funds=await freshGiftRefundState(env,card.stripe_intent_id);
  if(funds.status!=="allocated")return unavailable();
  const horizon=await bookingHorizonDays(env);
  const giftSlot=(when,busy,checked)=>onlineSlotOk(when,busy,checked,horizon);
  const busyGuard=async(e,from,to)=>{
    const [calendar,manual]=await Promise.all([busyTimes(e,from,to),manualBlockedWindows(db,from,to,{excludeVisit:operationId,includeMoves:true})]);
    return [...calendar,...[...manual,...await invitePaidWindows(db,from,to)].map(([start,end])=>[start,end+BUFFER])];
  };
  const existing=await loadManualVisit(db,operationId);
  if(!existing&&!giftSlot(t,await busyGuard(env,t-LENGTH-BUFFER,t+LENGTH+BUFFER),now))return unavailable();
  const identity={operationId,bookingRef:operationId};
  const credit=await reserveGiftRedemption(db,{...identity,code,amountCents:EXPECTED_CENTS.single});
  if(!["reserved","redeemed"].includes(credit.status))return unavailable();
  try{
    const visit=await confirmQuickBooking({db,env,gcal,busyTimes:busyGuard,slotOk:giftSlot,length:LENGTH,buffer:BUFFER,now,sendConfirmationText:manualConfirmationText,
      async sendMail(e,key,message){
        if((await finishGiftRedemption(db,{...identity,outcome:"redeemed"})).status!=="redeemed")return null;
        return sendMail(e,key,message);
      },
      eventFactory(v){return {id:v.id,summary:"Massage · "+v.name,visibility:"private",status:"confirmed",location:ADDRESS,
        description:"Gift card · 90-minute massage",start:{dateTime:v.starts_at,timeZone:zone},
        end:{dateTime:new Date(Date.parse(v.starts_at)+LENGTH).toISOString(),timeZone:zone},extendedProperties:{private:{manualBooking:v.id}}};},
      emailFactory(v){
        const when=whenFmt.format(new Date(v.starts_at))+" Pacific";
        return manualVisitMessage(env,v, {to:v.email,subject:"You’re booked: "+when,text:bookingOpening(bookingAppointment(90))+" Your gift card covered this booking. No card was charged.\n\nWhen: "+when+"\nWhere: "+ADDRESS,
          ics:icsFor({event:v.id,start:v.starts_at,name:v.name,email:v.email,createdAt:v.created_at})},{appointment:bookingAppointment(90),notes:"Your gift card covered this booking. No card was charged."});
      }
    },{operationId,slot,clientId:client.id,reviewedEmail:client.email,reviewedName:client.name,name:client.name,email:client.email,selectedPackage:null});
    if((await finishGiftRedemption(db,{...identity,outcome:"redeemed"})).status!=="redeemed")
      return reply({error:"We need to verify that booking. Tap Check again before choosing another time.",retry:true},503);
    return reply({ok:true,start:visit.starts_at,emailAccepted:visit.mail_state==="accepted"});
  }catch(e){
    if(["slot_changed","client_changed"].includes(e?.code)){
      const visit=await loadManualVisit(db,operationId);
      if(!visit||visit.state==="released"){
        await finishGiftRedemption(db,{...identity,outcome:"released"});
        return unavailable();
      }
    }
    return reply({error:"We couldn’t verify the booking. Tap Check again before choosing another time.",retry:true},503);
  }
}
function smsOptInEnabled(env, config) {
  return env.PRACTICE_SMS_OPT_IN === "enabled" && Boolean(env.PRACTICE_DB && config?.priceIds.single);
}

function smsPhone(value) {
  if (typeof value !== "string" || value.length > 30 || !/^[+0-9(). -]+$/.test(value)) return null;
  const input = value.trim();
  const number = input.replace(/[(). -]/g, "");
  const national = number.replace(/^(?:\+1|1)(?=[0-9]{10}$)/, "");
  return /^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(national) ? "+1" + national : null;
}

function bookingPhone(value) {
  const us=smsPhone(value);
  if(us)return us;
  if(typeof value!=="string"||value.length>30||!/^\+[0-9(). -]+$/.test(value.trim()))return null;
  const compact=value.replace(/[(). -]/g,"");
  return /^\+(?!1)[2-9]\d{7,14}$/.test(compact)?compact:null;
}

function heldSmsConsent(state, createdAt) {
  if (!["booking-sms-v1",SMS_DISCLOSURE_VERSION,promoReminderConsentVersion].includes(state?.smsVersion) || !state.smsPhone || smsPhone(state.smsPhone) !== state.smsPhone) return null;
  const when = Date.parse(state.smsAt);
  // Stripe Checkout's creation timestamp is rounded down to seconds.
  if (!Number.isFinite(when) || new Date(when).toISOString() !== state.smsAt || when > createdAt + 999) return null;
  return { phone: state.smsPhone, version: state.smsVersion, at: state.smsAt };
}

// Reconcile one verified paid checkout without storing intake notes or card details.
async function recordSingleBooking(db, session, m, status, consent = null) {
  if (!db || (!singlePlan(m.plan)&&!packagePlan(m.plan)&&!invitePlan(m.plan))) return;
  const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  const email = String(m.email || "").trim().toLowerCase();
  if (!/^pi_[A-Za-z0-9]+$/.test(pi || "") || !email || !Number.isFinite(m.createdAt) || m.createdAt <= 0
      || !Number.isFinite(Date.parse(m.start))) throw new Fail("practice_record_missing_source");
  const paidAt = new Date(m.createdAt).toISOString(), start = new Date(m.start).toISOString();
  const plan=m.plan, sessions=PLANS[plan].sessions, booking=m.event, purchaseId=plan+":"+session.id;
  await db.batch([
    db.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING").bind(crypto.randomUUID(),email,m.name),
    db.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) SELECT ?,id,?,?,? FROM clients WHERE email=? ON CONFLICT(stripe_session_id) DO NOTHING").bind(purchaseId,session.id,plan,sessions,email),
    db.prepare(`INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status)
      SELECT ?,client_id,id,?,? FROM purchases WHERE stripe_session_id=? AND plan=? AND sessions=? AND client_id=(SELECT id FROM clients WHERE email=?)
      ON CONFLICT(id) DO UPDATE SET calendar_status=excluded.calendar_status, updated_at=CURRENT_TIMESTAMP
      WHERE practice_bookings.purchase_id=excluded.purchase_id AND practice_bookings.calendar_status='pending'
        AND excluded.calendar_status='confirmed'`).bind(booking,start,status,session.id,plan,sessions,email),
    // Do not silently accept mismatched stable identifiers on replay.
    db.prepare(`INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES(?,?,?,?,?)
      ON CONFLICT(stripe_intent_id) DO UPDATE SET booking_id=CASE WHEN booking_id=excluded.booking_id
      AND amount_cents=excluded.amount_cents AND currency=excluded.currency THEN booking_id ELSE NULL END`).bind(pi,booking,session.amount_total,session.currency,paidAt),
    ...(packagePlan(plan)?[db.prepare(`INSERT INTO session_ledger(id,purchase_id,event_id,delta)
      SELECT ?,b.purchase_id,b.id,-1 FROM practice_bookings b JOIN practice_payments p ON p.booking_id=b.id
      WHERE b.id=? AND b.purchase_id=? AND p.stripe_intent_id=?
      ON CONFLICT(purchase_id,event_id,delta) DO NOTHING`).bind(purchaseId+":first",booking,purchaseId,pi)]:[]),
  ]);
  if(!consent) return true;
  // Text consent is optional. A problem saving it must never undo a paid booking.
  try {
    await db.batch([db.prepare(`INSERT INTO practice_booking_sms_consent(booking_id,phone_e164,disclosure_version,consented_at)
      SELECT b.id,?,?,? FROM practice_bookings b
      JOIN purchases p ON p.id=b.purchase_id JOIN practice_payments pp ON pp.booking_id=b.id
      WHERE b.id=? AND p.stripe_session_id=? AND pp.stripe_intent_id=?
      ON CONFLICT(booking_id) DO NOTHING`).bind(consent.phone,consent.version,consent.at,booking,session.id,pi)]);
    return true;
  } catch { console.error("Booking text consent write failed"); return false; }
}

async function recordConfirmation(db, booking, key, status, providerId = null) {
  if (!db) return;
  const template = key === "clientSent" ? "booking_confirmation" : "owner_booking_notice";
  await db.prepare(`INSERT INTO email_attempts(id,booking_id,template_id,status,provider_message_id) VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status,provider_message_id=COALESCE(excluded.provider_message_id,email_attempts.provider_message_id)
    WHERE email_attempts.status<>'accepted' OR excluded.status='accepted'`)
    .bind(booking + ":" + key,booking,template,status,providerId).run();
}

const fullIntakeUrl=bookingEmailIntakeUrl;
function appendVisitLinks(env,message,{paid}={}){
  const policy=LIVE_ORIGIN+"/massage-therapy-portland-oregon/#cancellation";
  const referral=referralsOn(env)?LIVE_ORIGIN+"/refer/":null;
  const notice=paid?"Cancel or reschedule at least 24 hours ahead. Late cancellations and no-shows are charged in full.":"If you need to cancel or reschedule, please give at least 24 hours’ notice.";
  const extra=[
    ...(hasBookingEmailIntake(message.text)?[]:[{label:"Complete your intake before your visit",url:fullIntakeUrl}]),
    {label:"Cancellation and refund policy",url:policy,notice},
    ...(referral?[{label:"Refer a friend",url:referral}]:[]),
  ];
  let text=message.text;
  let html=message.html||"<p>"+esc(text).replace(/\n/g,"<br>")+"</p>";
  for(const x of extra){
    text+="\n\n"+(x.notice?x.notice+"\n":"")+x.label+": "+x.url;
    html+="<p>"+(x.notice?esc(x.notice)+"<br>":"")+'<a href="'+esc(x.url)+'">'+esc(x.label)+"</a></p>";
  }
  return {...message,text,html};
}
async function ownerConfirmationCopy(env,visit,kind){
  const manual=kind==="manual",minutes=manual?manualVisitMinutes(visit):serviceMinutes(visit.plan);
  const appointment=bookingAppointment(minutes,{complimentary:manual&&minutes===30});
  const when=adminWhen(visit.starts_at);
  const vars={first_name:firstName(visit.name),appointment,appointment_date:when,location:ADDRESS,support_email:SENDER};
  const template=await getEmailTemplate(env.PRACTICE_DB,"booking_confirmation");
  const copy=previewEmailTemplate("booking_confirmation",template,vars);
  return {...copy,to:visit.email,ccOwner:true};
}
async function manualVisitMessage(env,visit,message,{appointment,notes=""}={}){
  if(ownerCopySince(env,Date.parse(visit.created_at)))message={...message,ccOwner:true};
  // Keep any earlier retry on its original provider payload.
  const fallback=visit.mail_attempted_at?message:appendVisitLinks(env,message,{paid:false});
  const db=env.PRACTICE_DB;
  if(!db)return fallback;
  try{
    const get=()=>db.prepare("SELECT payload FROM practice_manual_confirmation_copy WHERE visit_id=?").bind(visit.id).first();
    let previous=await get();
    if(!previous){
      // Pre-rollout retries must keep their original provider payload.
      if(visit.mail_attempted_at)return message;
      const override=appointment?await renderEmailTemplate(db,"booking_confirmation",{first_name:firstName(visit.name),appointment,appointment_date:adminWhen(visit.starts_at),location:ADDRESS,support_email:SENDER}):null;
      const payload=override?{...message,...override,text:override.text+(notes?"\n\n"+notes:""),html:override.html+(notes?'<p>'+esc(notes).replace(/\n/g,"<br>")+"</p>":"")}:message;
      const enriched=appendVisitLinks(env,payload,{paid:false});
      await db.prepare("INSERT INTO practice_manual_confirmation_copy(visit_id,payload) VALUES(?,?) ON CONFLICT(visit_id) DO NOTHING").bind(visit.id,JSON.stringify(enriched)).run();
      previous=await get();
    }
    const saved=JSON.parse(previous?.payload||"null");
    return saved?.to===message.to&&typeof saved.text==="string"&&typeof saved.html==="string"&&typeof saved.ics==="string"?saved:fallback;
  }catch{return fallback;}
}

async function clientMessageForDelivery(env,m,when,fallback,packageNote="") {
  const reschedule = await rescheduleLink(env,m).catch(()=>null);
  const packageLink=packagePlan(m.plan)?await selfPackageLink(env,m.event,m.createdAt).catch(()=>null):null;
  const withIntake = message => {
    let {text,html}=message;
    if(reschedule){
      text=text.replace(/Need to change your time\?[^\n]*/gi,"")+
        "\n\nReschedule your appointment: "+reschedule+"\nPick an available time. Your current booking stays in place until the change is confirmed.";
      html=html.replace(/(?: · )?Need to change your time\?[^<]*/gi,"")+
        `<p><a href="${esc(reschedule)}">Reschedule your appointment</a><br>Pick an available time. Your current booking stays in place until the change is confirmed.</p>`;
    }
    if(packageLink){
      text+="\n\nBook your next session using a package credit: "+packageLink;
      html+=`<p><a href="${esc(packageLink)}">Book your next session</a> using a package credit. No payment needed.</p>`;
    }
    return appendVisitLinks(env,{...message,text,html},{paid:true});
  };
  const db=env.PRACTICE_DB;
  if(!actionsEnabled(env)||!db)return withIntake(fallback);
  try {
    const read=()=>db.prepare("SELECT payload FROM practice_confirmation_copy WHERE booking_id=?").bind(m.event).first();
    let row=await read();
    if(!row){
      const override=await renderEmailTemplate(db,"booking_confirmation",{first_name:firstName(m.name),appointment:bookingAppointment(serviceMinutes(m.plan)),appointment_date:when,location:ADDRESS,support_email:SENDER});
      if(override&&packageNote){override.text+="\n\n"+packageNote;override.html+="<p>"+esc(packageNote)+"</p>";}
      // Preserve the body, subject, and calendar invite under the same provider idempotency key on retries.
      const message=withIntake(override?{...fallback,...override}:fallback);
      await db.prepare("INSERT INTO practice_confirmation_copy(booking_id,payload) VALUES(?,?) ON CONFLICT(booking_id) DO NOTHING").bind(m.event,JSON.stringify(message)).run();
      row=await read();
    }
    const saved=JSON.parse(row?.payload||"null");
    if(saved?.to===fallback.to&&typeof saved.subject==="string"&&typeof saved.text==="string"&&typeof saved.html==="string"&&typeof saved.ics==="string")return saved;
  } catch { console.error("Confirmation copy could not be saved; using standard confirmation"); }
  // If a snapshot could not be read, use stable standard copy as before.
  return withIntake(fallback);
}
async function intakeLink(env,m) {
  const proof=await createIntakeToken(env,m.event,m.createdAt);
  return proof ? LIVE_ORIGIN + "/book/intake/#" + proof : null;
}

function selfLive(env){
  return selfPackagesReady(env)&&isLiveKey(env.STRIPE_SECRET_KEY)&&resendReady(env.RESEND_API_KEY)&&Boolean(env.BOOKING_LOCK);
}
async function selfPayload(req,u){
  if(u.origin!==LIVE_ORIGIN||req.headers.get("Origin")!==LIVE_ORIGIN||
    ["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")||"")||
    !/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||"")||!req.body)return null;
  const reader=req.body.getReader(), decoder=new TextDecoder();let b="",n=0;
  for(;;){
    const {value,done}=await reader.read();if(done)break;
    n+=value.length;if(n>2048){await reader.cancel();return null;}
    b+=decoder.decode(value,{stream:true});
  }
  try{const a=JSON.parse(b+decoder.decode());return a&&typeof a==="object"&&!Array.isArray(a)?a:null;}catch{return null;}
}

// One complimentary appointment. Only the invitation digest is deployed.
const compedInviteDigest="fa40db8b51414cd9ed6a356d62a90cad94005bae93bb0e36f2e4f0f32efa24bc";
const compedInviteExpires=Date.parse("2027-01-09T08:00:00Z");
async function compedInviteId(proof,now) {
  if (typeof proof!=="string" || !/^[0-9a-f]{64}$/.test(proof) || now>=compedInviteExpires) return null;
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(proof))),b=>b.toString(16).padStart(2,"0")).join("");
  return digest===compedInviteDigest ? digest.slice(0,32) : null;
}

const promoEnabled=env=>env.PRACTICE_MASSAGE_PROMO==="enabled";
// The free 30-minute offer closes at the end of January 31, 2027 (Pacific).
const PROMO_ENDS_AT=Date.parse("2027-02-01T08:00:00Z");
const promoRoot="/promo";
async function preparePromoAccess(db){
  await db.prepare(`CREATE TABLE IF NOT EXISTS practice_massage_promo_access (
    event_id TEXT PRIMARY KEY, access_digest TEXT NOT NULL UNIQUE
  )`).run();
}

async function confirmInviteVisit(env,options){
  const {operationId,start,client,phone,minutes,cashTerms,now,customer=false,promo=false}=options;
  const length=minutes*60000, cash=readInviteCash({invite_cash_terms:cashTerms}), horizon=await bookingHorizonDays(env);
  const desc=cash?inviteCashDue(cash.cents):"Complimentary · no payment due";
  const service=cash?`${minutes}-minute massage`:"complimentary 30-minute massage";
  return confirmQuickBooking({db:env.PRACTICE_DB,env,gcal,
    busyTimes:(e,from,to)=>adminOccupied(e,from,to,operationId),
    slotOk:(t,busy,when)=>(customer?onlineFlexibleSlot:adminFlexibleSlot)(t,busy,when,length,horizon),length,buffer:BUFFER,now,sendMail,sendConfirmationText:promo?undefined:manualConfirmationText,
    eventFactory(v){return {id:v.id,summary:service+" · "+v.name,visibility:"private",status:"confirmed",
      location:ADDRESS,description:(promo?"Massage promotion · ":"Private invitation · ")+desc,
      start:{dateTime:v.starts_at,timeZone:zone},end:{dateTime:new Date(Date.parse(v.starts_at)+length).toISOString(),timeZone:zone},
      extendedProperties:{private:{manualBooking:v.id}}};},
    emailFactory(v){
      const when=whenFmt.format(new Date(v.starts_at))+" Pacific";
      return manualVisitMessage(env,v,{to:v.email,subject:"You’re booked: "+when,
        text:bookingOpening(bookingAppointment(minutes,{complimentary:!cash}))+"\n\nWhen: "+when+"\nWhere: "+ADDRESS+
          "\n"+desc+". No online payment was taken.\n\nReply to this email if you need to change your appointment.",
        ics:icsFor({event:v.id,start:v.starts_at,name:v.name,email:v.email,createdAt:v.created_at,durationMinutes:minutes})},{appointment:bookingAppointment(minutes,{complimentary:!cash}),notes:desc+". No online payment was taken."});
    }
  },{operationId,slot:start,clientId:client.id||null,name:client.name,email:client.email,
     reviewedName:client.name,reviewedEmail:client.email,durationMinutes:minutes,phone,
     inviteCashTerms:cashTerms,selectedPackage:null,creditsBefore:null});
}
const inviteStripeOn=env=>env.PRACTICE_INVITE_STRIPE==="enabled"&&Boolean(checkoutConfig(env)&&env.PRACTICE_DB);
async function clearInviteCheckout(env,claim){
  await gcal(env,"/"+claim.event_id,"DELETE");
  const db=env.PRACTICE_DB;
  const del=db.prepare("DELETE FROM practice_invite_checkout WHERE invite_id=? AND event_id=?").bind(claim.invite_id,claim.event_id);
  // Before the promo table exists, expiration of older private checkouts must still work.
  const access=await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name='practice_massage_promo_access'").bind().first();
  if(access)await db.batch([db.prepare("DELETE FROM practice_massage_promo_access WHERE event_id=?").bind(claim.event_id),del]);
  else await del.run();
}
async function newInviteCheckout(env,invite,plan,m,now,accessDigest=null,consent=null,embeddedKey=null){
  const offer=INVITE_PLANS[plan], db=env.PRACTICE_DB, start=Date.parse(m.start);
  const price=await stripe(env,"prices/"+offer.price);
  if(price?.id!==offer.price||!validStripePrice(price,plan,{live:true}))throw new Fail("private_upgrade_price_unavailable");
  const busy=await adminOccupied(env,start-LENGTH-BUFFER,start+2*LENGTH);
  if(!onlineFlexibleSlot(start,busy,now,offer.minutes*60000,await bookingHorizonDays(env)))return reply({error:"That time is no longer free. Choose another."},409);
  const holdRow=db.prepare("INSERT INTO practice_invite_checkout(invite_id,event_id,plan,starts_at) VALUES(?,?,?,?)").bind(invite,m.event,plan,m.start);
  if(accessDigest)await db.batch([holdRow,db.prepare("INSERT INTO practice_massage_promo_access(event_id,access_digest) VALUES(?,?)").bind(m.event,accessDigest)]);
  else await holdRow.run();
  const claim={invite_id:invite,event_id:m.event};
  let session, creating=false;
  try{
    const hold=eventBody(m,"tentative");
    hold.extendedProperties.private.invite=invite;
    if(consent)Object.assign(hold.extendedProperties.private,consent);
    const saved=await gcal(env,"","POST",{id:m.event,...hold});
    if(saved?.id!==m.event)throw new Fail("calendar_hold_not_created");
    let params={
      mode:"payment",customer_creation:"always",customer_email:m.email,"payment_method_types[0]":"card",
      "line_items[0][price]":offer.price,"line_items[0][quantity]":"1",
      "metadata[flow]":BOOKING_FLOW,"metadata[invite]":invite,
      "payment_intent_data[description]":PLANS[plan].name,
      "custom_text[submit][message]":whenFmt.format(start)+" Pacific · "+ADDRESS,
      expires_at:String(Math.floor(Date.now()/1000)+HOLD_SECONDS),
      success_url:LIVE_ORIGIN+"/book/?session_id={CHECKOUT_SESSION_ID}",
      cancel_url:LIVE_ORIGIN+(accessDigest?promoRoot:"/book/invite/")+"?returned=1",
    };
    for(const k of ["plan","start","name","email","event"])params["metadata["+k+"]"]=m[k];
    params=saveBookingCard(params);
    creating=true;
    session=await stripe(env,"checkout/sessions",embeddedKey?makeEmbeddedCheckout(params):params,"POST","private-upgrade-"+m.event,embeddedKey?embeddedStripeVersion:undefined);
    const inline=embeddedCheckoutReply(session,embeddedKey);
    if(!validInviteSession({...claim,session_id:session.id,plan,starts_at:m.start},session)
      ||session.status!=="open"||session.payment_status!=="unpaid"||(embeddedKey?!inline:!/^https:\/\/checkout\.stripe\.com\//.test(session.url||"")))
      throw new Fail("private_checkout_mismatch");
    const linked=await gcal(env,"/"+m.event,"PATCH",{extendedProperties:{private:{booking:"hold",stripe:session.id,invite,...(consent||{})}}});
    if(!linked)throw new Fail("calendar_hold_missing");
    await db.prepare("UPDATE practice_invite_checkout SET session_id=? WHERE invite_id=? AND event_id=?").bind(session.id,invite,m.event).run();
    return reply(inline||{url:session.url});
  }catch(e){
    if(!creating || (!session && /^stripe_4\d\d$/.test(e?.message||"")))await clearInviteCheckout(env,claim);
    else if(providerId(session?.id,"cs_live_")){
      const expired=await stripe(env,"checkout/sessions/"+session.id+"/expire",{}).catch(()=>null);
      if(expired?.status==="expired"&&expired.payment_status==="unpaid")await clearInviteCheckout(env,claim);
    }
    throw e;
  }
}
const promoVisitId=async email=>(await hexSha("promo-visit-v1:"+email)).slice(0,32);
const retryPromoEmailUrl="https://booking-lock.invalid/retry-promo-email";
async function retryPromoConfirmations(env,now=Date.now()){
  const db=env.PRACTICE_DB;
  if(!promoEnabled(env)||!db||!resendReady(env.RESEND_API_KEY))return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS practice_promo_mail_retries (
    visit_id TEXT PRIMARY KEY REFERENCES practice_manual_visits(id) ON DELETE CASCADE,
    attempts INTEGER NOT NULL, last_at INTEGER NOT NULL)`).run();
  const resends=await db.prepare("SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name='practice_confirmation_resends'").bind().first();
  // Do not send again outside Resend's idempotency window. Only retry
  // confirmed free promo bookings that already have the exact original payload.
  const {results=[]}=await db.prepare(`SELECT v.id,v.starts_at,c.email,m.payload FROM practice_manual_visits v
    JOIN clients c ON c.id=v.client_id JOIN practice_manual_confirmation_copy m ON m.visit_id=v.id
    LEFT JOIN practice_promo_mail_retries r ON r.visit_id=v.id
    WHERE v.state='confirmed' AND v.cancelled_at IS NULL AND v.mail_state='pending'
      AND v.duration_minutes=30 AND v.last_change_id IS NULL AND v.package_id IS NULL AND v.mail_attempted_at>?
      AND v.mail_attempted_at<=? AND datetime(v.starts_at)>datetime(?)
      AND (r.visit_id IS NULL OR (r.attempts<3 AND r.last_at<=?))
      ${resends?.present?"AND NOT EXISTS(SELECT 1 FROM practice_confirmation_resends x WHERE x.booking_kind='manual' AND x.visit_id=v.id AND x.client_id=v.client_id AND x.starts_at=v.starts_at AND x.email_state IN ('pending','accepted','review'))":""}
      ORDER BY v.mail_attempted_at LIMIT 30`)
    .bind(now-20*3600000,now-5*60000,new Date(now).toISOString(),now-15*60000).all();
  let checked=0;
  for(const row of results){
    if(await promoVisitId(row.email)!==row.id)continue;
    let message;
    try{message=JSON.parse(row.payload);}catch{continue;}
    const calendarStart=new Date(row.starts_at).toISOString().replace(/[-:]|\.\d{3}/g,"");
    if(message?.to!==row.email||typeof message.subject!=="string"||typeof message.text!=="string"||
      typeof message.html!=="string"||typeof message.ics!=="string"||!message.ics.split("\r\n").includes("DTSTART:"+calendarStart))continue;
    if(++checked>3)break;
    if(!await verifyAppointmentCalendar(env,row)){
      // Back off unchecked or removed events without spending a send attempt.
      await db.prepare(`INSERT INTO practice_promo_mail_retries(visit_id,attempts,last_at) VALUES(?,0,?)
        ON CONFLICT(visit_id) DO UPDATE SET last_at=excluded.last_at WHERE last_at<=?`)
        .bind(row.id,now,now-15*60000).run();
      continue;
    }
    const claim=await db.prepare(`INSERT INTO practice_promo_mail_retries(visit_id,attempts,last_at) VALUES(?,1,?)
      ON CONFLICT(visit_id) DO UPDATE SET attempts=attempts+1,last_at=excluded.last_at WHERE attempts<3 AND last_at<=?`)
      .bind(row.id,now,now-15*60000).run();
    if(claim.meta?.changes!==1)continue;
    const receipt=await sendMail(env,"quick-booking/"+row.id,message).catch(()=>null);
    if(receipt)await db.prepare("UPDATE practice_manual_visits SET mail_state='accepted' WHERE id=? AND state='confirmed' AND cancelled_at IS NULL AND mail_state='pending'").bind(row.id).run();
  }
}
async function compedInviteRequest(req,env,u) {
  const promo=u.pathname==="/api/booking/promo";
  const unavailable=()=>reply({error:promo?"This promotion isn’t available.":"This invitation isn’t available."},404);
  if ((promo&&!promoEnabled(env))||!quickBookingEnabled(env)||!resendReady(env.RESEND_API_KEY)||!env.GOOGLE_SERVICE_ACCOUNT_JSON) return unavailable();
  const a=await selfPayload(req,u),now=Date.now(),db=env.PRACTICE_DB;
  if(!a||!["view","book","cancel"].includes(a.action))return unavailable();
  if(promo&&a.action!=="cancel"&&now>=PROMO_ENDS_AT)return reply({error:"This limited-time offer has ended. You can still book at masonpalmer.co/book."},410);
  const time=Date.parse(a.start),name=promo?parseBookingNames(a)?.name:clean(a.name,80),email=clean(a.email,120).toLowerCase(),phone=bookingPhone(a.phone);
  if(promo&&a.action==="book"&&!name)return reply({error:"Enter your first and last name to book."},400);
  if(a.action==="book"&&(!name||!/^[-a-z0-9.!#$%&'*+/=?^_`{|}~]+@[-a-z0-9]+(?:\.[-a-z0-9]+)+$/i.test(email)||!phone||!Number.isFinite(time)||new Date(time).toISOString()!==a.start))
    return reply({error:"Choose a time and enter your name, email, and phone."},400);
  if(promo)await enableBookingTextRollout(env,now).catch(()=>{});
  const optInEnabled=promo&&bookingTextReady(env)&&Boolean((await readBookingText(db).catch(()=>null))?.enabledAt);
  const wantsText=promo&&a.action==="book"&&a.smsOptIn===true;
  if(wantsText&&!smsPhone(a.phone))return reply({error:"Enter a valid US phone number for texts, or uncheck text updates."},400);
  const promoConsent=wantsText&&optInEnabled?{smsPhone:smsPhone(a.phone),smsVersion:a.smsConsentVersion===promoReminderConsentVersion?promoReminderConsentVersion:SMS_DISCLOSURE_VERSION,smsAt:new Date(now).toISOString()}:null;
  let accessDigest=null, operationId=null;
  if(promo){
    if(typeof a.access==="string"&&/^[0-9a-f]{64}$/.test(a.access))accessDigest=await hexSha("promo-browser-v1:"+a.access);
    if(a.action==="book"&&!accessDigest)return reply({error:"Reload this page and try again."},400);
    if(a.action==="book")operationId=await promoVisitId(email);
  }else{
    operationId=await compedInviteId(a.proof,now);
    if(!operationId)return unavailable();
  }
  await prepareInviteStripe(db);
  if(promo)await preparePromoAccess(db);
  const used=()=>reply({error:promo?"This email has already been used for this promotion. Check your inbox for your booking.":"This invitation has already been used."},409);
  const visit=operationId?await loadManualVisit(db,operationId):null;
  if (visit&&(visit.cancelled_at||visit.state==="released"||visit.state==="confirmed"))return used();
  if(visit&&readInviteCash(visit))return reply({error:"Contact Mason about your existing appointment."},409);
  let resetAccess=false;
  const authorizedClaim=promo&&accessDigest?await db.prepare(`SELECT c.* FROM practice_invite_checkout c JOIN practice_massage_promo_access a
    ON a.event_id=c.event_id WHERE a.access_digest=?`).bind(accessDigest).first():null;
  const emailClaim=operationId?await db.prepare("SELECT * FROM practice_invite_checkout WHERE invite_id=?").bind(operationId).first():null;
  if(promo&&a.action==="book"&&authorizedClaim&&authorizedClaim.invite_id!==operationId)
    return reply({error:"Finish or cancel your open checkout before choosing another appointment."},409);
  const claim=authorizedClaim||emailClaim;
  if(claim){
    if(!claim.session_id)return reply({error:"Checkout is being reconciled. Please contact Mason if this persists."},503);
    let session=await stripe(env,"checkout/sessions/"+claim.session_id);
    if(!validInviteSession(claim,session))throw new Fail("private_checkout_mismatch");
    const canManage=!promo||authorizedClaim?.event_id===claim.event_id;
    if(a.action==="cancel"&&canManage&&session.status==="open"&&session.payment_status==="unpaid")
      session=await stripe(env,"checkout/sessions/"+claim.session_id+"/expire",{});
    if(session.status==="expired"&&session.payment_status==="unpaid")await clearInviteCheckout(env,claim);
    else if(session.status==="open"&&session.payment_status==="unpaid"){
      if(!canManage)return reply({error:"A checkout is already open for those details. Use the original browser tab or try again when it expires."},409);
      const inline=promo?embeddedCheckoutReply(session,bookingPublishableKey(env,u.origin,LIVE_ORIGIN)):null;
      if(inline)return reply({pending:true,...inline});
      if(/^https:\/\/checkout\.stripe\.com\//.test(session.url||""))return reply({pending:true,url:session.url});
      return reply({error:"Cancel the unpaid checkout before trying again."},409);
    }
    else if(session.payment_status==="paid"){
      if(promo&&a.action!=="book")resetAccess=true;
      else return used();
    }else return reply({error:"Checkout is being verified. Please check again shortly."},409);
  }
  // The older one-person link and any payment made on it are deliberately left untouched.
  const upgrades=inviteStripeOn(env)?await Promise.all(Object.entries(INVITE_PLANS).filter(([plan])=>promo||plan!=="invite-60").map(async ([plan,o])=>{
    try{const p=await stripe(env,"prices/"+o.price);return p.id===o.price&&validStripePrice(p,plan,{live:true})?o:null;}
    catch{return null;}
  })):[];
  const offers=[{minutes:30,cents:0},...(!visit?upgrades.filter(Boolean).map(({minutes,cents})=>({minutes,cents})):[])];
  const minutes=a.minutes??30,chosen=offers.find(x=>x.minutes===minutes);
  if(!chosen)return reply({error:"Choose one of the session lengths shown."},400);
  const length=minutes*60000;
  if(a.action==="view"||a.action==="cancel"){
    const horizon=await bookingHorizonDays(env), stop=now+horizon*86400000;
    const busy=await adminOccupied(env,now,stop+BUFFER,operationId),slots=[];
    if(visit)slots.push(visit.starts_at);
    else for(let t=Math.ceil(now/SLOT)*SLOT;t+length<=stop;t+=SLOT)
      if(onlineFlexibleSlot(t,busy,now,length,horizon))slots.push(new Date(t).toISOString());
    return reply({slots,timeZone:zone,offers,minutes,...(promo?{smsOptInEnabled:optInEnabled}:{}),...(resetAccess?{resetAccess:true}:{})});
  }
  // Paid upgrades skip the questions; the free visit needs them.
  const fit=promo&&!chosen.cents?parsePromoFit(a.fit):null;
  if(promo&&!chosen.cents&&!visit&&!fit)return reply({error:"Reload this page and answer the quick questions to book your free visit."},400);
  if(!visit&&!onlineNoticeOk(time,now,length))return reply({error:onlineNoticeError(time,now,length)},409);
  const client=await prepareQuickClient(db,{name,email});
  if(!client)return reply({error:"Check your contact details and try again."},400);
  if(chosen.cents)return newInviteCheckout(env,operationId,"invite-"+minutes,{
    plan:"invite-"+minutes,start:a.start,name,email:client.email,phone,event:crypto.randomUUID().replaceAll("-","")
  },now,accessDigest,promoConsent,promo&&a.embedded===true?bookingPublishableKey(env,u.origin,LIVE_ORIGIN):null);
  if(fit)try{await savePromoFit(db,operationId,fit);}catch{console.error("Promo answers could not be saved");}
  try {
    const booked=await confirmInviteVisit(env,{operationId,start:a.start,client,phone,minutes:30,cashTerms:null,now,customer:true,promo});
    if(promoConsent&&booked.phone_e164===promoConsent.smsPhone){
      await sendPromoBookingText(env,{bookingId:booked.id,createdAt:now,start:booked.starts_at,location:ADDRESS,origin:LIVE_ORIGIN,phone:promoConsent.smsPhone,disclosureVersion:promoConsent.smsVersion})
        .catch(()=>console.error("Promo confirmation text could not be processed"));
    }
    return reply({ok:true,start:booked.starts_at,address:ADDRESS,minutes:30,emailAccepted:booked.mail_state==="accepted"});
  }catch(e){
    if(e?.code==="slot_changed")return reply({error:"That time is no longer free. Reload and choose another time."},409);
    if(e?.code==="invalid"||e?.code==="client_changed")return reply({error:"Check your details. If you already submitted, check your inbox."},409);
    return reply({error:"We couldn’t confirm the appointment yet. Retry with the same details."},503);
  }
}

async function selfPackageLink(env,event,issued){
  if(!selfLive(env))return null;
  const proof=await selfPackageProof(env,event,issued);
  return proof?LIVE_ORIGIN+"/book/package/#"+proof:null;
}
async function packageRequest(req,env,u){
  if(!selfLive(env))return reply({error:"Package booking is unavailable."},404);
  const a=await selfPayload(req,u),now=Date.now(),db=env.PRACTICE_DB;
  const bookingId=a&&await readSelfPackageProof(env,a.proof,now);
  if(!bookingId)return reply({error:"This link is unavailable. Request a fresh link below."},404);
  const pkg=await eligiblePackage(db,bookingId);
  if(!pkg)return reply({error:"No eligible package was found for this link."},404);
  const minutes=serviceMinutes(pkg.plan), length=minutes*60000;
  const horizon=await bookingHorizonDays(env);
  const fits=(t,busy,when)=>onlineSlotOk(t,busy,when,horizon,length);
  const operationId=req.method==="POST"&&a.action==="book"?await selfOperationId(pkg.id,a.operation):null;
  const replay=operationId?await db.prepare(`SELECT v.* FROM practice_manual_visits v JOIN practice_self_package_ops o ON o.id=v.id
    WHERE v.id=? AND v.client_id=? AND v.package_id=? AND v.starts_at=?`).bind(operationId,pkg.client_id,pkg.id,a.slot).first():null;
  if(!replay&&!pkg.legacy&&!await goodPackagePayment((path)=>stripe(env,path,null,"GET",undefined,STRIPE_SCHEDULE_API_VERSION),pkg,now,{
    async mixedBookingAmount(p){
      const card=await db.prepare("SELECT * FROM practice_gift_cards WHERE stripe_intent_id=?").bind(pkg.stripe_intent_id).first();
      if(!card||giftPaidCents(card)+card.booking_cents!==p.amount_received)return null;
      const a=await freshGiftRefundState(env,pkg.stripe_intent_id);
      return a.status==="allocated"&&a.bookingCents===0?card.booking_cents:null;
    }
  }))return reply({error:"Online booking is paused until your package payments are current."},409);
  const busyGuard=async(e,from,to)=>{
    const [calendar,manual]=await Promise.all([busyTimes(e,from,to),manualBlockedWindows(db,from,to,
      {excludeVisit:operationId,includeMoves:true})]);
    return [...calendar,...[...manual,...await invitePaidWindows(db,from,to)].map(([s,end])=>[s,end+BUFFER])];
  };
  if(a.action==="view"){
    // The first screen shows 30 days; the full calendar asks for the whole booking window.
    const windowDays=extendedAvailabilityRequest(String(a.days??""),horizon)?horizon:DAYS;
    const end=now+windowDays*86400000;
    const busy=await busyGuard(env,now,end),slots=[];
    for(let t=Math.ceil(now/SLOT)*SLOT;t+length<=end;t+=SLOT){
      const iso=new Date(t).toISOString();
      if(fits(t,busy,now)&&availableForPackage(pkg,iso))slots.push(iso);
    }
    return reply({remaining:Math.max(0,pkg.remaining),expires:pkg.expires_on===NO_EXPIRY?null:pkg.expires_on,slots,horizonDays:horizon,...(minutes===60?{durationMinutes:minutes}:{})});
  }
  const time=Date.parse(a?.slot||"");
  if(!operationId||!Number.isFinite(time)||new Date(time).toISOString()!==a.slot)return reply({error:"Choose an available time first."},400);
  if(!replay&&(!availableForPackage(pkg,a.slot)||!fits(time,[],now)))return reply({error:"That time can’t be booked with this package. Refresh the available times."},409);
  const writtenAt=new Date(now).toISOString();
  const nextLink=await selfPackageLink(env,bookingId,Date.parse(replay?.created_at||writtenAt));
  try{
    if(!replay){
      // Reserve the operation identity before inserting the visit. A stale unspent claim
      // cannot by itself hold a slot, move a booking or deduct a credit.
      await db.prepare(`INSERT INTO practice_self_package_ops(id,package_id,starts_at,created_at) VALUES(?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET created_at=excluded.created_at
        WHERE package_id=excluded.package_id AND starts_at=excluded.starts_at
        AND NOT EXISTS (SELECT 1 FROM practice_manual_visits WHERE id=excluded.id)`).bind(operationId,pkg.id,a.slot,writtenAt).run();
    }
    const visit=await confirmQuickBooking({db,env,gcal,busyTimes:busyGuard,slotOk:fits,length,buffer:BUFFER,now,sendMail,sendConfirmationText:manualConfirmationText,
      packagesForSlot:async(_db,client,slot)=>{
        const current=await eligiblePackage(db,bookingId);
        return current?.client_id===client&&availableForPackage(current,slot)?[current]:[];
      },
      eventFactory(v){return {id:v.id,summary:"Massage · "+v.name,visibility:"private",status:"confirmed",location:ADDRESS,
        description:"Self-booked · package session",start:{dateTime:v.starts_at,timeZone:zone},
        end:{dateTime:new Date(Date.parse(v.starts_at)+length).toISOString(),timeZone:zone},extendedProperties:{private:{manualBooking:v.id}}};},
      emailFactory(v){
        const when=whenFmt.format(new Date(v.starts_at))+" Pacific";
        return manualVisitMessage(env,v, {to:v.email,subject:"You’re booked: "+when,
          text:bookingOpening(bookingAppointment(minutes))+" One package session was used. No card was charged.\n\nWhen: "+when+
            "\nWhere: "+ADDRESS+"\n\nBook another session: "+(nextLink||LIVE_ORIGIN+"/book/package/"),
          ics:icsFor({event:v.id,start:v.starts_at,name:v.name,email:v.email,createdAt:v.created_at,durationMinutes:minutes})},{appointment:bookingAppointment(minutes),notes:"One package session was used. No card was charged.\n\nBook another session: "+(nextLink||LIVE_ORIGIN+"/book/package/")});
      }
    },{operationId,slot:a.slot,clientId:pkg.client_id,reviewedEmail:pkg.email,reviewedName:pkg.name,
      durationMinutes:minutes,selectedPackage:pkg.id,creditsBefore:replay?.credits_before??pkg.remaining});
    const fresh=await eligiblePackage(db,bookingId);
    return reply({ok:true,start:visit.starts_at,remaining:Math.max(0,fresh?.remaining??pkg.remaining-1),emailAccepted:visit.mail_state==="accepted"});
  }catch(e){
    if(["slot_changed","package_changed","invalid"].includes(e?.code))return reply({error:"That time or package balance changed. Refresh and try again."},409);
    return reply({error:"We couldn’t confirm your booking yet. Tap Check again before choosing another time.",retry:true},503);
  }
}
async function sendPackageRecovery(db,env,email,now){
  if(!await claimRecovery(db,"global",now,60000,20))return;
  const hash=await packageRecoveryKey(env,email);
  if(!await claimRecovery(db,hash,now,15*60000,1))return;
  const {results=[]}=await db.prepare(`SELECT q.booking_id,q.sessions,c.email FROM practice_self_book_packages q
    JOIN clients c ON c.id=q.client_id WHERE c.email=? AND q.remaining>0 AND q.expires_on>? ORDER BY q.expires_on LIMIT 8`)
    .bind(email,pacificDate(now)).all();
  const options=[...results,...await legacyRecoveryPackages(db,email)].slice(0,8);
  if(!options.length)return;
  const links=await Promise.all(options.map(async r=>(r.remaining!=null?r.remaining+" remaining credits":r.sessions+"-session package")+": "+await selfPackageLink(env,r.booking_id,now)));
  await sendMail(env,"pkg-link/"+hash+"/"+Math.floor(now/(15*60000)),{to:options[0].email,
    subject:"Book your next massage with Mason",text:"Choose the private link for your massage package. It expires in 14 days.\n\n"+links.join("\n\n")});
}
async function packageRecovery(req,env,u,ctx){
  const a=selfLive(env)?await selfPayload(req,u):null;
  const raw=typeof a?.email==="string"?a.email.trim().toLowerCase():"";
  if(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(raw)||raw.length>120)return reply({error:"Enter a valid email address."},400);
  if(ctx?.waitUntil)ctx.waitUntil(sendPackageRecovery(env.PRACTICE_DB,env,raw,Date.now()).catch(()=>{}));
  return reply({ok:true});
}

const rescheduleReady=env=>env.PRACTICE_SELF_RESCHEDULE!=="disabled"&&intakeReady(env)&&actionsEnabled(env)&&actionEmailSettings(env)?.mode==="live";
async function rescheduleLink(env,m){
  if((shortPlan(m.plan)&&!singlePlan(m.plan))||!rescheduleReady(env))return null;
  const proof=await createIntakeToken(env,m.event,m.createdAt,Date.now(),"reschedule");
  return proof ? LIVE_ORIGIN+"/book/reschedule/#"+proof:null;
}
async function rescheduleRequest(req,env,u){
  if(!rescheduleReady(env)||u.origin!==LIVE_ORIGIN||req.headers.get("Origin")!==LIVE_ORIGIN||
    ["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")||"")||
    !/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||""))
    return reply({error:"Reschedule link unavailable."},404);
  const requestSize=Number(req.headers.get("Content-Length")||0);
  if(requestSize>2048||!req.body)return reply({error:"Invalid request."},400);
  const reader=req.body.getReader(), decoder=new TextDecoder();let size=0,text="";
  for(;;){
    const {value,done}=await reader.read();if(done)break;
    size+=value.length;if(size>2048){await reader.cancel();return reply({error:"Invalid request."},413);}
    text+=decoder.decode(value,{stream:true});
  }
  let a;try{a=JSON.parse(text+decoder.decode());}catch{return reply({error:"Invalid request."},400);}
  const id=await verifyIntakeToken(env,a?.proof,Date.now(),"reschedule");
  if(!id)return reply({error:"Reschedule link unavailable."},404);
  const db=env.PRACTICE_DB,now=Date.now();
  const b=await db.prepare(`SELECT b.starts_at,b.calendar_status,b.cancelled_at,p.plan
    FROM practice_bookings b JOIN practice_payments pay ON pay.booking_id=b.id JOIN purchases p ON p.id=b.purchase_id
    WHERE b.id=? AND p.plan IN ('single','short-single','invite-60','invite-90')`).bind(id).first();
  if(!b||b.cancelled_at||b.calendar_status!=="confirmed")return reply({error:"This booking can’t be changed online."},409);
  const length=serviceMinutes(b.plan)*60000;
  if(a.action==="view"){
    if(Date.parse(b.starts_at)<now+LENGTH/2)return reply({error:"This appointment is too close to change online."},409);
    const horizon=await bookingHorizonDays(env), end=now+horizon*86400000;
    const busy=[...await busyTimes(env,now,end+BUFFER,{excludeId:id,exemptStart:b.starts_at}),...await publicManualProtection(env,now,end+BUFFER,{moves:true})],slots=[];
    for(let t=Math.ceil(now/SLOT)*SLOT;t+length<=end;t+=SLOT)if(onlineSlotOk(t,busy,now,horizon,length))slots.push(new Date(t).toISOString());
    return reply({current:b.starts_at,slots});
  }
  if(a.action!=="change"||!a.expected||!a.target||!a.operation||typeof a.operation!=="string"||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(a.operation))
    return reply({error:"Select a new time to continue."},400);
  const replay=await db.prepare("SELECT status FROM practice_schedule_actions WHERE id=? AND booking_id=? AND kind='reschedule' AND expected_start=? AND target_start=?").bind(a.operation,id,a.expected,a.target).first();
  if(replay?.status==="completed"&&b.starts_at!==a.target)return reply({error:"This appointment has changed again. Open the link to see the current time."},409);
  if(!replay&&(b.starts_at!==a.expected||Date.parse(b.starts_at)<now+LENGTH/2))
    return reply({error:"This appointment changed or is too close to reschedule online. Refresh your link."},409);
  try{
    const protectedBusy=async(e,from,to)=>[...await busyTimes(e,from,to,{excludeId:id,exemptStart:a.expected}),...await publicManualProtection(e,from,to,{moves:true})];
    const horizon=await bookingHorizonDays(env);
    const result=await applySchedulingAction({db,env:{...env,PRACTICE_SCHEDULING_MODE:"enabled"},gcal,busyTimes:protectedBusy,slotOk:(t,busy,when,_days,duration)=>onlineSlotOk(t,busy,when,horizon,duration??length),now,length},
        {actionId:a.operation,action:"reschedule",bookingId:id,expectedStart:a.expected,nextStart:a.target});
    if(result.status!=="completed")return reply({error:"The change isn’t confirmed yet. Try again shortly."},409);
    const mail=await actionEmail(env,"reschedule",a.operation);
    return reply({ok:true,start:result.startsAt,emailAccepted:mail==="accepted"});
  }catch(e){
    const status=e?.message==="target_slot_unavailable"?409:503;
    return reply({error:status===409?"That time is no longer available. Choose another.":"We couldn’t verify the change. Please try again."},status);
  }
}

// Only transaction details leave the booking app for email. Never send intake notes to Resend.
async function notify(env, m, event) {
  const when = `${whenFmt.format(new Date(m.start))} Pacific`;
  const plan = PLANS[m.plan];
  const opening=bookingOpening(bookingAppointment(serviceMinutes(m.plan)));
  const map = "https://maps.apple.com/?q=" + encodeURIComponent(ADDRESS);
  const text = [
    `Hi ${firstName(m.name)},`, "",
    opening, "",
    `When: ${when}`, `Where: ${ADDRESS}`, `Map: ${map}`, `Plan: ${plan.name}, ${plan.label.toLowerCase()}`, "",
    "Need to change your time? Just reply to this email.", "", "See you soon,", "Mason",
  ].join("\n");
  const html = `<div style="font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1d1d1f">
<p>Hi ${esc(firstName(m.name))},</p><p>${esc(opening)}</p>
<p><b>When:</b> ${esc(when)}<br><b>Where:</b> ${esc(ADDRESS)}<br><b>Plan:</b> ${esc(plan.name + ", " + plan.label.toLowerCase())}</p>
<p><a href="${map}">Open directions</a> · Need to change your time? Just reply to this email.</p><p>See you soon,<br>Mason</p></div>`;
  const ics = icsFor(m);
  const state = { ...event.extendedProperties?.private };
  const packageNote=packagePlan(m.plan)?`This is the first appointment in your ${plan.sessions}-session package. You have ${plan.sessions-1} session credits after this appointment. ${selfLive(env)?"Use the private link below to book the rest.":"Reply to arrange the rest."} Your package expires six months after your first visit.${installmentPlan(m.plan)?" "+installmentDisclosure(m.plan,paymentTerms(m.plan,m.care_pricing)).replace("Pay the first installment today and authorize","The first payment was received. You authorized"):""}`:"";
  const defaultClient = { to: m.email, subject: `You're booked: ${when}`,
    text:text+(packageNote?"\n\n"+packageNote:""), html:html+(packageNote?`<p>${esc(packageNote)}</p>`:""), ics };
  const copied=ownerCopySince(env,m.createdAt);
  const client = state.clientSent === "yes" ? defaultClient : await clientMessageForDelivery(env, m, when, defaultClient,packageNote);
  let failed = false;
  const messages = [
    ["clientSent", {...client,ccOwner:copied}],
    ...(!copied ? [["ownerSent", { to: SENDER, subject: `New paid booking: ${when}`,
      text: `${plan.name} booked for ${when}. This appointment uses ${packagePlan(m.plan)?"one session from the package":"the single session"}. Open your private booking calendar for the details.` }]] : []),
  ];
  for (const [key, message] of messages) {
    try {
      if (state[key] === "yes") {
        await recordConfirmation(env.PRACTICE_DB, m.event, key, "accepted", state[key + "Id"] || null);
        continue;
      }
      await recordConfirmation(env.PRACTICE_DB, m.event, key, "pending").catch(() => console.error("Practice email ledger unavailable"));
      const receipt = await sendMail(env, `live-booking/${m.event}/${key}`, message);
      state[key] = "yes";
      state[key + "Id"] = receipt;
      const saved = await gcal(env, "/" + m.event, "PATCH", { extendedProperties: { private: state } });
      if (!saved) throw new Fail("calendar_notification_state_missing");
      await recordConfirmation(env.PRACTICE_DB, m.event, key, "accepted", receipt);
    } catch (e) {
      failed = true;
      if (state[key] !== "yes") await recordConfirmation(env.PRACTICE_DB, m.event, key, "failed").catch(() => {});
      console.error("Booking notification failed:", key, e instanceof Fail ? e.message : "unknown");
    }
  }
  return failed;
}

// Only a paid, correctly priced live session can convert its own Calendar hold.
async function confirm(env, session, { notifyClient = true } = {}) {
  if (session.metadata?.flow !== BOOKING_FLOW || session.livemode !== true
      || !/^cs_live_[A-Za-z0-9]+$/.test(session.id || "")) return { status: "not_found" };
  if (session.status !== "complete" || session.payment_status !== "paid") return { status: "pending" };
  const m = { ...session.metadata, session: session.id, createdAt: Number(session.created) * 1000 };
  const serviceCents=pricedBooking(session,expectedCents(m.plan,m.care_pricing));
  const mixedGift=m.gift_sku?verifiedGift(session,{live:true,serviceCents}):null;
  if ((!singlePlan(m.plan)&&!packagePlan(m.plan)&&!invitePlan(m.plan)) || (m.gift_sku&&!mixedGift) || session.mode !== "payment" || session.amount_total !== serviceCents+(mixedGift?.paidCents||0) || (m.care_pricing && m.care_pricing!==PLAN_PRICING_V2 && m.care_pricing!==PLAN_PRICING_CURRENT) || session.currency !== "usd"
      || !/^[0-9a-f]{32}$/.test(m.event || "")) throw new Fail("paid_session_mismatch");
  if(m.booking_offer&&!await validPaidOffer(env.PRACTICE_DB,session))throw new Fail("paid_offer_mismatch");
  if(invitePlan(m.plan)){
    const claim=await env.PRACTICE_DB.prepare("SELECT * FROM practice_invite_checkout WHERE event_id=?").bind(m.event).first();
    if(!validInviteSession(claim,session))throw new Fail("paid_invite_mismatch");
  }
  if(actionsEnabled(env)){
    const state=await env.PRACTICE_DB.prepare(`SELECT b.cancelled_at,b.starts_at, p.stripe_session_id
      FROM practice_bookings b JOIN purchases p ON p.id=b.purchase_id WHERE b.id=?`).bind(m.event).first().catch(()=>null);
    if(state?.stripe_session_id===session.id && state.cancelled_at) return {status:"cancelled"};
  }
  if(packagePlan(m.plan)&&!await prepaidLedgerReady(env))throw new Fail("prepaid_package_ledger_unavailable");
  if(installmentPlan(m.plan)){
    const priceId=m.plan==="short-6-3"?SHORT_PRICES[m.plan]:m.care_pricing===PLAN_PRICING_CURRENT?NEW_PRICES[m.plan]:
      m.care_pricing===PLAN_PRICING_V2?(m.plan==="12-3"?TWELVE_V2_PRICE:NEW_PRICES[m.plan]):installmentPrice(env,m.plan);
    if(!await installmentsReady(env)||!priceId)throw new Fail("installment_ledger_unavailable");
    const held=await gcal(env,"/"+m.event);
    if(!held||held.status==="cancelled"||held.extendedProperties?.private?.stripe!==session.id)throw new Fail("paid_calendar_hold_missing");
    // Do not tell the client they're confirmed until receipt and schedule are recorded.
    // A failed schedule attempt is visible as a pending paid booking for owner review.
    try{
      await recordSingleBooking(env.PRACTICE_DB,session,m,"pending");
      await ensureInstallmentSchedule({db:env.PRACTICE_DB,transport:(...args)=>stripe(env,...args),
        session,bookingId:m.event,plan:m.plan,priceId,terms:paymentTerms(m.plan,m.care_pricing),live:true,extraCents:mixedGift?.paidCents||0});
    }catch{throw new Fail("installment_schedule_pending");}
  }
  let event, consent;
  try {
    event = await gcal(env, "/" + m.event);
    const state = event?.extendedProperties?.private;
    if (!event || event.status === "cancelled" || state?.stripe !== session.id || (invitePlan(m.plan)&&state.invite!==m.invite) ||
      ((shortPlan(m.plan)||invitePlan(m.plan))&&Date.parse(event.end?.dateTime)-Date.parse(event.start?.dateTime)!==serviceMinutes(m.plan)*60000)) throw new Fail("paid_calendar_hold_missing");
    consent = heldSmsConsent(state, m.createdAt);
    if (state.booking !== "paid") {
      // Keep the existing Calendar description when confirming the hold.
      event = await gcal(env, "/" + m.event, "PATCH", { status: "confirmed", summary: `Massage · ${m.name}`,
        extendedProperties: { private: { ...state, booking: "paid" } } });
      if (!event) throw new Fail("calendar_confirmation_missing");
    }
    if(Number.isFinite(Date.parse(event?.start?.dateTime))) m.start=new Date(event.start.dateTime).toISOString();
  } catch (e) {
    if (notifyClient) await recordSingleBooking(env.PRACTICE_DB, session, m, "pending", consent).catch(() => console.error("Practice ledger write failed"));
    throw e;
  }
  // Stripe retries signed webhooks if persistence fails. The public success page
  // can still confirm the Calendar appointment during a database outage.
  let ledgerError, consentSaved=true;
  if (notifyClient||packagePlan(m.plan)||invitePlan(m.plan)) {
    try { consentSaved=await recordSingleBooking(env.PRACTICE_DB, session, m, "confirmed", consent)!==false; }
    catch (e) { ledgerError = e; console.error("Practice ledger write failed"); }
    if(!ledgerError&&notifyClient&&referralsOn(env)&&referralCode(m.referral)){
      try{await recordReferral(env.PRACTICE_DB,m.referral,m.event);}
      catch{ledgerError=new Fail("referral_ledger_write_pending");console.error("Referral attribution pending");}
    }
    // The invite depends only on the verified Calendar event, not on the ledger.
    if(notifyClient&&env.GOOGLE_BOOKING_INVITE_ORGANIZER &&
       m.createdAt >= Date.parse(env.GOOGLE_BOOKING_INVITES_SINCE||"")){
      await inviteBookingGuest(env,gcal,m.event,m.email,e=>e.extendedProperties?.private?.stripe===session.id &&
        e.extendedProperties.private.booking==="paid" && Date.parse(e.start.dateTime)===Date.parse(m.start));
    }
    const emailPending=notifyClient&&await notify(env,m,event);
    if(notifyClient&&!ledgerError&&consent&&(singlePlan(m.plan)||invitePlan(m.plan))){
      try {
        await sendBookingText(env,{bookingId:m.event,sessionId:session.id,createdAt:m.createdAt,start:m.start,location:ADDRESS,origin:LIVE_ORIGIN});
      }
      catch { console.error("Booking text could not be processed"); }
    }
    if(emailPending)throw new Fail("booking_confirmation_email_pending");
    if (ledgerError) throw new Fail("practice_ledger_write_pending");
    // The booking is complete; only the webhook fails, so Stripe retries the consent.
    if (notifyClient&&!consentSaved) throw new Fail("booking_text_consent_pending");
  }
  const intake = !notifyClient ? await intakeLink(env,m).catch(()=>null) : null;
  return { status: "confirmed", start: m.start, name: m.name, plan: m.plan, address: ADDRESS, ...(intake ? {intake} : {}) };
}

// Free a held time when checkout is abandoned.
async function release(env, eventId) {
  const ev = await gcal(env, "/" + eventId);
  const p = ev?.extendedProperties?.private;
  if (!ev || p?.booking !== "hold" || p.invite) return;
  if (p.stripe) {
    const s = await stripe(env, "checkout/sessions/" + p.stripe);
    if (s.status === "complete") return confirm(env, s, { notifyClient: false });
    const expired=s.status==="open"?await stripe(env, `checkout/sessions/${s.id}/expire`, {}):s;
    if(expired.status==="expired"&&expired.payment_status==="unpaid"&&knownOffer(s.metadata?.booking_offer))await clearOffer(env.PRACTICE_DB,eventId,s.id);
  }
  await gcal(env, "/" + eventId, "DELETE");
}

async function verifyWebhook(req, env) {
  const raw = await req.text(), sig = req.headers.get("stripe-signature") || "";
  if (!env.STRIPE_WEBHOOK_SECRET) throw new Fail("missing_webhook_secret");
  const parts = Object.fromEntries(sig.split(",").map(x => x.split("=")));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) throw new Fail("bad_signature", 400);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(t + "." + raw)))].map(b => b.toString(16).padStart(2, "0")).join("");
  const given = sig.split(",").filter(x => x.startsWith("v1=")).map(x => x.slice(3));
  if (!given.some(g => g.length === mac.length && [...g].reduce((d, c, i) => d | (c.charCodeAt(0) ^ mac.charCodeAt(i)), 0) === 0)) throw new Fail("bad_signature", 400);
  return JSON.parse(raw);
}

const hexSha = async value => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
  n => n.toString(16).padStart(2, "0")).join("");
async function launchCheck(req, env, u) {
  // Temporary owner-approved operational check. Off unless explicitly configured, and always disabled once checkout opens.
  const expected = env.BOOKING_PREFLIGHT_SHA256 || "";
  const proof = req.headers.get("Authorization") || "";
  if (env.STRIPE_BOOKING_MODE === "live" || u.origin !== LIVE_ORIGIN || !/^[0-9a-f]{64}$/.test(expected)
      || !/^Bearer [0-9a-f]{64}$/.test(proof)) return reply({ error: "Not found" }, 404);
  const hash = await hexSha(proof.slice(7));
  if ([...hash].reduce((diff, c, i) => diff | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0)) return reply({ error: "Not found" }, 404);
  if (!liveServices(env)) return reply({ error: "production_credentials_missing" }, 503);
  const checks = {};
  try {
    const price = await stripe(env, "prices/" + LIVE_SINGLE);
    checks.stripePrice = validStripePrice(price, "single", { live: true });
  } catch (e) { checks.stripePrice = e instanceof Fail ? e.message : "failed"; }
  if (checks.stripePrice === true) {
    try {
      const checkout = await stripe(env, "checkout/sessions", { mode: "payment", "payment_method_types[0]": "card",
        "line_items[0][price]": LIVE_SINGLE, "line_items[0][quantity]": "1",
        success_url: LIVE_ORIGIN + "/book/", cancel_url: LIVE_ORIGIN + "/book/" });
      if (checkout?.livemode !== true || !/^cs_live_[A-Za-z0-9]+$/.test(checkout.id || "") || checkout.payment_status !== "unpaid")
        throw new Fail("stripe_live_session_mismatch");
      const expired = await stripe(env, "checkout/sessions/" + checkout.id + "/expire", {});
      checks.stripeCheckout = expired.status === "expired" && expired.payment_status === "unpaid";
    } catch (e) { checks.stripeCheckout = e instanceof Fail ? e.message : "failed"; }
  }
  const id = crypto.randomUUID().replaceAll("-", ""), start = Date.now() + 60 * 86400000;
  try {
    const created = await gcal(env, "", "POST", { id, summary: "Booking launch check (no appointment)", visibility: "private",
      transparency: "transparent", start: { dateTime: new Date(start).toISOString() }, end: { dateTime: new Date(start + 60000).toISOString() } });
    if (created?.id !== id) throw new Fail("calendar_probe_create_failed");
    const patched = await gcal(env, "/" + id, "PATCH", { summary: "Booking launch check verified (no appointment)" });
    checks.calendarWrite = patched?.id === id && patched.transparency === "transparent";
  } catch (e) { checks.calendarWrite = e instanceof Fail ? e.message : "failed"; }
  finally {
    try {
      await gcal(env, "/" + id, "DELETE");
      const removed = await gcal(env, "/" + id);
      checks.calendarCleanup = !removed || removed.status === "cancelled";
    } catch (e) { checks.calendarCleanup = e instanceof Fail ? e.message : "failed"; }
  }
  try {
    await sendMail(env, "production-launch/" + hash.slice(0, 32), { to: SENDER,
      subject: "[Test] Production booking email check",
      text: "The production booking worker can send through Resend. No appointment or payment was made." });
    checks.resendAccepted = true;
  } catch (e) { checks.resendAccepted = e instanceof Fail ? e.message : "failed"; }
  const ok = ["stripePrice", "stripeCheckout", "calendarWrite", "calendarCleanup", "resendAccepted"].every(key => checks[key] === true);
  return reply({ ok, checks }, ok ? 200 : 503);
}

const referralsOn=env=>env.PRACTICE_REFERRALS==="enabled"&&Boolean(env.PRACTICE_DB);
const callOccupied=(env,from,to)=>adminOccupied(env,from,to,null,{capacity:false});
const routes = {
  ["GET "+discoveryCallPath]:async(_req,env)=>callAvailability(env,{occupied:callOccupied,reply}),
  ["POST "+discoveryCallPath]:async(req,env,u)=>{
    const input=await selfPayload(req,u);
    if(!input)return reply({error:"Open the booking page and try again."},403);
    const ip=req.headers.get("CF-Connecting-IP");
    if(env.FULL_INTAKE_RATE&&ip&&!(await env.FULL_INTAKE_RATE.limit({key:"discovery-call:"+ip})).success)
      return reply({error:"Too many tries. Please wait a minute and try again."},429);
    return bookCall(env,input,{occupied:callOccupied,gcal,sendMail,sender:SENDER,parsePhone:bookingPhone,reply});
  },
  ["POST "+waitlistPath]:async(req,env,u)=>{
    const input=await selfPayload(req,u);
    if(!input)return reply({error:"Open the waitlist page and try again."},403);
    const ip=req.headers.get("CF-Connecting-IP");
    if(env.FULL_INTAKE_RATE&&ip&&!(await env.FULL_INTAKE_RATE.limit({key:"waitlist:"+ip})).success)
      return reply({error:"Too many tries. Please wait a minute and try again."},429);
    try{return await joinWaitlist(env,input,{sendMail,reply,origin:LIVE_ORIGIN});}
    catch{return reply({error:"That didn’t go through. Please try again in a minute."},503);}
  },
  "POST /api/booking/invite":compedInviteRequest,
  "POST /api/booking/promo":compedInviteRequest,
  "POST /api/booking/package":packageRequest,
  "GET /api/booking/package": async (_req,env,u)=>reply({enabled:u.origin===LIVE_ORIGIN&&selfLive(env)}),
  "GET /api/referrals/status": async(_req,env,u)=>reply({enabled:u.origin===LIVE_ORIGIN&&referralsOn(env)}),
  "POST /api/referrals/register": async(req,env,u)=>{
    if(u.origin!==LIVE_ORIGIN||!referralsOn(env))return reply({error:"Referrals aren’t available yet."},503);
    if(req.headers.get("Origin")!==LIVE_ORIGIN||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")||"")||!/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||""))return reply({error:"Open the referral page and try again."},403);
    if(Number(req.headers.get("Content-Length")||0)>1000)return reply({error:"Please check your details."},400);
    const raw=await req.text();if(raw.length>1000)return reply({error:"Please check your details."},400);
    let data;try{data=parseReferrer(JSON.parse(raw));}catch{}
    if(!data)return reply({error:"Please enter your name and email."},400);
    const code=await registerReferrer(env.PRACTICE_DB,data).catch(()=>undefined);
    return code?reply({code},201):reply({error:code===null?"If you’ve already joined, use your original link or email Mason for help.":"Couldn’t create a link. Please try again."},code===null?409:503);
  },
  "GET /api/booking/lead-entry": async (_req,env,u) => {
    if(u.origin!==LIVE_ORIGIN)return reply({enabled:false},404);
    const config=checkoutConfig(env);
    await enableBookingTextRollout(env).catch(()=>{});
    return reply({enabled:leadGateEnabled(env),smsOptInEnabled:smsOptInEnabled(env,config),...(await shortReady(env,config)?{shortAvailable:true}:{})});
  },
  "POST /api/booking/lead-entry": async (req,env,u) => {
    if(u.origin!==LIVE_ORIGIN||!leadGateEnabled(env))return reply({error:"Contact capture is unavailable."},503);
    if(req.headers.get("Origin")!==LIVE_ORIGIN||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")||""))return reply({error:"Open the booking page and try again."},403);
    const raw=await req.text();
    if(raw.length>2048)return reply({error:"Please check your contact details."},400);
    let input;try{input=JSON.parse(raw);}catch{return reply({error:"Please check your contact details."},400);}
    const lead=parseBookingLead(input,bookingPhone);
    if(!lead)return reply({error:"Please enter your first and last name, email, and a valid phone number."},400);
    try{
      if(!await insertBookingLead(env.PRACTICE_DB,lead))return reply({error:"Could not save details. Please reload and try again."},409);
      // The lead matters more than its clicks.
      if(!lead.source.startsWith("gift-"))try{await saveLeadClicks(env.PRACTICE_DB,lead,input);}catch{console.error("Lead clicks unavailable");}
      return reply({saved:true});
    }
    catch{console.error("Booking contact capture unavailable");return reply({error:"Could not save details. Please try again."},503);}
  },
  "POST /api/booking/reschedule": rescheduleRequest,
  "POST /api/booking/launch-check": launchCheck,
  "GET /api/booking/availability": async (req, env, u) => {
    const configured=await bookingHorizonDays(env), extended=extendedAvailabilityRequest(u.searchParams.get("days"),configured), horizonDays=extended?configured:DAYS;
    const config=checkoutConfig(env);
    const shortAvailable=!extended||u.searchParams.get("minutes")==="60"?await shortReady(env,config):false;
    const duration=shortAvailable&&u.searchParams.get("minutes")==="60"?60:90;
    const length=duration*60000;
    const now = Date.now(), end = now + horizonDays * 86400000;
    const [busy,protectedTimes]=await Promise.all([busyTimes(env,now,end+BUFFER),publicManualProtection(env,now,end+BUFFER,{moves:true})]);
    busy.push(...protectedTimes);
    const slots=[];
    for (let t = Math.ceil(now / SLOT) * SLOT; t + length <= end; t += SLOT) if (onlineSlotOk(t, busy, now,horizonDays,length)) slots.push(new Date(t).toISOString());
    if(extended)return reply({slots,timeZone:zone,horizonDays,durationMinutes:duration,windowStart:new Date(now).toISOString(),windowEnd:new Date(end).toISOString()});
    const packages=Object.keys(config?.priceIds||{}).filter(id=>packagePlan(id)&&!shortPlan(id));
    const validPackages=new Set();
    if(packages.length&&await prepaidLedgerReady(env)){
      const allowInstallments=packages.some(installmentPlan)&&await installmentsReady(env);
      await Promise.all(packages.map(async id=>{
        if(installmentPlan(id)&&!allowInstallments)return;
        try{const price=await stripe(env,"prices/"+config.priceIds[id]);if(validStripePrice(price,id,config))validPackages.add(id);}catch{}
      }));
    }
    const version=config?.version;
    const plans=Object.keys(PLANS).filter(id=>!invitePlan(id)&&id!=="3-full"&&(shortPlan(id)?shortAvailable:(version!==PLAN_PRICING_CURRENT||id==="single"||Object.hasOwn(NEW_OFFERS,id)))).map(id=>{
      const p=offer(id,version);
      return {id,name:p.name,label:p.label,amount:p.amount,note:p.note,total:p.total,installments:p.installments,
       ...(p.total?{terms:paymentTerms(id,version),disclosure:installmentDisclosure(id,paymentTerms(id,version))}:{}),
       available:shortPlan(id)?shortAvailable:id==="single"?Boolean(config?.priceIds[id]):validPackages.has(id)};
    });
    return reply({ slots, timeZone: zone, durationMinutes: duration, shortAvailable, address: ADDRESS, plans, bookingEnabled: Boolean(config), ...(bookingPublishableKey(env,u.origin,LIVE_ORIGIN)?{embeddedBooking:true,embeddedInstallments:env.PRACTICE_EMBEDDED_INSTALLMENTS==="enabled"}:{}), pricingVersion: version, smsOptInEnabled: smsOptInEnabled(env, config), firstVisitOffer:Boolean(config)&&(offerEnabled(env)||welcomeReady(env)), giftPurchaseEnabled: Boolean(config)&&await giftCheckoutReady(env), giftPrices:giftPrices(giftOffer(Date.now())) });
  },

  "GET /api/booking/welcome": async (_req,env,u)=>reply({enabled:u.origin===LIVE_ORIGIN&&Boolean(checkoutConfig(env))&&welcomeReady(env)}),
  "POST /api/booking/welcome": async (req,env,u)=>{
    if(u.origin!==LIVE_ORIGIN||req.headers.get("Origin")!==LIVE_ORIGIN||!welcomeReady(env)||!checkoutConfig(env))return reply({error:"The offer isn’t available right now."},400);
    if(Number(req.headers.get("Content-Length")||0)>600||!req.body)return reply({error:"Please enter a valid email address."},400);
    const reader=req.body.getReader(), decoder=new TextDecoder();let raw="",size=0;
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>600){await reader.cancel();return reply({error:"Please enter a valid email address."},400);}
      raw+=decoder.decode(value,{stream:true});
    }
    raw+=decoder.decode();
    let data;try{data=JSON.parse(raw);}catch{}
    const email=welcomeEmail(data?.email), ip=req.headers.get("CF-Connecting-IP");
    if(!email||!ip)return reply({error:"Please enter a valid email address."},400);
    try{
      const status=await requestWelcome(env,email,ip,Date.now(),(key,message)=>sendMail(env,key,message));
      return status==="limited"?reply({error:"Too many requests. Try again tomorrow."},429):reply({ok:true});
    }catch{return reply({error:"Couldn’t send the email. Please try again."},503);}
  },
  "POST /api/booking/offer": async (req,env,u)=>{
    if(u.origin!==LIVE_ORIGIN||req.headers.get("Origin")!==LIVE_ORIGIN||(!offerEnabled(env)&&!welcomeReady(env))||!checkoutConfig(env))
      return reply({error:"Discount codes are unavailable."},400);
    if(Number(req.headers.get("Content-Length")||0)>512)return reply({error:"Invalid code."},400);
    const b=await req.json().catch(()=>null);
    const short=b?.plan==="short-single";
    if(short&&!await shortReady(env))return reply({error:"This option is unavailable."},400);
    const discount=codeMatches(env,b?.code)?(short?SHORT_DISCOUNT_CENTS:DISCOUNT_CENTS):(!short&&await welcomeMatch(env,b?.code)?WELCOME_CENTS:0);
    return discount?reply({discount}):reply({error:"That discount code isn’t valid."},400);
  },
  "POST /api/booking/checkout": async (req, env, u, staffAttempt = null) => {
    const b = await req.json().catch(() => null) || {};
    const plan = typeof b.plan === "string" && Object.hasOwn(PLANS, b.plan) && offer(b.plan,PLAN_PRICING_CURRENT);
    const start = Date.parse(b.start), now = Date.now(), name = staffAttempt ? clean(b.name,80) : parseBookingNames(b)?.name, email = clean(b.email, 120);
    if(!staffAttempt&&!name)return reply({error:"Enter your first and last name to book."},400);
    if (!plan || invitePlan(b.plan) || !name || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) || !Number.isFinite(start)) return reply({ error: "Please check your details." }, 400);
    const phoneNumber=bookingPhone(b.phone);
    if(!phoneNumber)return reply({error:"Enter a valid phone number. For international numbers, include the country code."},400);
    const config = checkoutConfig(env);
    if (!config || u.origin !== LIVE_ORIGIN) throw new Fail("checkout_not_configured");
    if(!staffAttempt&&!onlineNoticeOk(start,now,serviceMinutes(b.plan)*60000))return reply({error:onlineNoticeError(start,now,serviceMinutes(b.plan)*60000),reason:"minimum_notice"},409);
    if(shortPlan(b.plan)&&(staffAttempt||!await shortReady(env,config)))return reply({error:"This option is unavailable. Please pick another."},400);
    const version=config.version;
    const discounted=b.offerCode!=null&&b.offerCode!=="";
    const allowedOffer=discounted&&singlePlan(b.plan)&&!staffAttempt&&req.headers.get("Origin")===LIVE_ORIGIN;
    const discountId=allowedOffer?(offerEnabled(env)&&codeMatches(env,b.offerCode)?(b.plan==="short-single"?SHORT_OFFER_ID:OFFER_ID):b.plan==="single"&&await welcomeMatch(env,b.offerCode,email)?WELCOME_ID:null):null;
    const discountCents=discountId===WELCOME_ID?WELCOME_CENTS:discountId===SHORT_OFFER_ID?SHORT_DISCOUNT_CENTS:DISCOUNT_CENTS;
    if(discounted&&!discountId)
      return reply({error:"This discount code can’t be used for that booking."},400);
    const gift=giftSku(b.giftSku);
    if(b.giftSku!=null&&(!gift||staffAttempt||!await giftCheckoutReady(env)||req.headers.get("Origin")!==LIVE_ORIGIN))
      return reply({error:"This gift card is not available. Remove it to continue booking."},400);
    const giftDeal=gift?giftOffer(now):null;
    if(gift&&b.giftCents!=null&&b.giftCents!==giftPriceCents(gift,giftDeal))return reply({error:"The gift card price changed. Refresh to see the current price."},409);
    if(!staffAttempt&&b.plan!=="single"&&version!==b.pricingVersion)
      return reply({error:"The plan prices changed. Refresh to review the current prices."},409);
    const embeddedKey=embeddedBookingKeyFor(env,u.origin,LIVE_ORIGIN,{plan:b.plan,requested:b.embedded,staff:Boolean(staffAttempt)});
    const terms=paymentTerms(b.plan,version);
    const priceId = config.priceIds[b.plan];
    if (!priceId) return reply({ error: "This option opens soon. Please pick another." }, 400);
    let consent;
    if (singlePlan(b.plan) && b.smsOptIn === true && smsOptInEnabled(env, config)) {
      const phone = smsPhone(b.phone);
      // Texts go to US numbers only; an international number books without SMS consent.
      if (phone) consent = { smsPhone: phone, smsVersion: SMS_DISCLOSURE_VERSION, smsAt: new Date(now).toISOString() };
    }
    if(packagePlan(b.plan)&&!await prepaidLedgerReady(env))throw new Fail("prepaid_package_ledger_unavailable");
    if(installmentPlan(b.plan)){
      if(b.installmentTerms!==terms)return reply({error:"Review and accept the fixed payment terms first."},400);
      if(!await installmentsReady(env))throw new Fail("installment_ledger_unavailable");
    }
    const price = await stripe(env, "prices/" + priceId);
    if (!validStripePrice(price, b.plan, config)) throw new Fail("stripe_price_mismatch");
    const m = { plan: b.plan, start: new Date(start).toISOString(), name, email, phone: phoneNumber,
      event: staffAttempt || [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("") };
    const gate=!staffAttempt&&Object.hasOwn(b,"leadId")&&b.leadId!==null&&leadGateEnabled(env);
    if(gate && !await chooseBookingLead(env.PRACTICE_DB,b.leadId,m))
      return reply({error:"Please reload and enter your contact details before booking."},400);
    let captured=false;
    if (!gate && !staffAttempt && leadCaptureReady(env) && req.headers.get("Origin") === LIVE_ORIGIN
        && !["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site") || "")) {
      try { await saveCheckoutLead(env.PRACTICE_DB,m); captured=true; }
      catch { console.error("Checkout lead capture unavailable"); }
    }
    if(staffAttempt){
      const prior=await gcal(env,"/"+staffAttempt);
      if(prior){
        const heldPayment=prior.extendedProperties?.private?.stripe;
        if(!heldPayment)return reply({error:"That checkout is being reconciled."},409);
        const previous=await stripe(env,"checkout/sessions/"+heldPayment);
        return previous.status==="open"&&previous.metadata?.flow===BOOKING_FLOW&&previous.metadata?.event===staffAttempt
          &&previous.metadata?.plan===b.plan&&previous.metadata?.email===email
          ?reply({url:previous.url}):reply({error:"That checkout is no longer open."},409);
      }
    }
    const checkoutBusy=staffAttempt
      ?await adminOccupied(env,start-LENGTH-BUFFER,start+2*LENGTH,staffAttempt)
      :await busyTimes(env,start-LENGTH,start+2*LENGTH);
    if(!staffAttempt)checkoutBusy.push(...await publicManualProtection(env,start-LENGTH,start+2*LENGTH,{moves:true}));
    const horizon=await bookingHorizonDays(env);
    if (!(staffAttempt?staffSlotOk(start,checkoutBusy,now,LENGTH,horizon):onlineSlotOk(start,checkoutBusy,now,horizon,serviceMinutes(b.plan)*60000))) return reply({ error: "taken" }, 409);

    if(discounted&&!await reserveOffer(env.PRACTICE_DB,email.toLowerCase(),m.event,now,id=>stripe(env,"checkout/sessions/"+id)))
      return reply({error:"This code is for a first visit only. If you have another checkout open, close it before trying again."},400);
    let held, session, offerBound=false;
    try {
      held = await gcal(env, "", "POST", { id: m.event, ...eventBody(m, "tentative") });
      if (held?.id !== m.event) throw new Fail("calendar_hold_not_created");
      const recurring=installmentPlan(b.plan);
      let params = {
        mode:"payment",
        "payment_method_types[0]": "card",
        "line_items[0][price]": priceId, "line_items[0][quantity]": "1",
        customer_email: m.email,
        expires_at: String(Math.floor(Date.now() / 1000) + HOLD_SECONDS),
        success_url: `${u.origin}/book/?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${u.origin}/book/?release=${m.event}&plan=${shortPlan(b.plan)?(singlePlan(b.plan)?"single":"6")+"&minutes=60":b.plan}`,
        "custom_text[submit][message]": `${whenFmt.format(start)} Pacific · ${ADDRESS}. Your time is held for about 30 minutes.`,
      };
      params["metadata[flow]"] = BOOKING_FLOW;
      if(version&&b.plan!=="single")params["metadata[care_pricing]"]=version;
      if(!staffAttempt&&referralsOn(env)&&req.headers.get("Origin")===LIVE_ORIGIN&&referralCode(b.referral)){
        const code=await validReferralFor(env.PRACTICE_DB,b.referral,m.email).catch(()=>null);
        if(code)params["metadata[referral]"]=code;
      }
      for (const k of ["plan", "start", "name", "email", "event"]) params[`metadata[${k}]`] = m[k];
      params["payment_intent_data[description]"] = `${plan.name} · ${plan.label} · ${whenFmt.format(start)} Pacific`;
      params.customer_creation="always";
      if(recurring){
        delete params["line_items[0][price]"];
        Object.assign(params,installmentCheckout({plan:b.plan,price,terms}));
        params["custom_text[submit][message]"]=installmentDisclosure(b.plan,terms);
      }
      if(discounted){
        delete params["line_items[0][price]"];
        Object.assign(params,{
          "line_items[0][price_data][currency]":"usd",
          "line_items[0][price_data][product_data][name]":`Single ${serviceMinutes(b.plan)}-minute massage`,
          "line_items[0][price_data][product_data][description]":discountId===WELCOME_ID?"Includes 10% off your first massage":`Includes a ${discountCents/100} dollar friends and family discount`,
          "line_items[0][price_data][unit_amount]":String(price.unit_amount-discountCents),
          "metadata[booking_offer]":discountId,
        });
      }
      if(gift){
        Object.assign(params,giftLineItem(gift,1,giftDeal));
        params["payment_intent_data[description]"]+=" · Massage gift card";
        params["payment_intent_data[metadata][practice_mixed_gift]"]="yes";
        params["custom_text[submit][message]"]+=` A $${gift.sku} gift card is paid in full today.`;
      }
      params=saveBookingCard(params);
      session = await stripe(env, "checkout/sessions", embeddedKey?makeEmbeddedCheckout(params):params,"POST",staffAttempt?"admin-checkout-"+staffAttempt:undefined,embeddedKey?embeddedStripeVersion:undefined);
      const inline=embeddedCheckoutReply(session,embeddedKey);
      try {
        if(embeddedKey&&!inline)throw new Fail("embedded_checkout_mismatch");
        if(discounted){await bindOffer(env.PRACTICE_DB,m.event,session.id);offerBound=true;}
        const updated = await gcal(env, "/" + m.event, "PATCH", { extendedProperties: { private: { booking: "hold", stripe: session.id, ...consent } } });
        if (!updated) throw new Fail("calendar_hold_missing");
      } catch (e) {
        const ended=await stripe(env, "checkout/sessions/" + session.id + "/expire", {}).catch(() => null);
        if(discounted&&ended?.status==="expired"&&ended.payment_status==="unpaid")
          await clearOffer(env.PRACTICE_DB,m.event,offerBound?session.id:null).catch(()=>{});
        throw e;
      }
      if (captured || gate) {
        try {
          if(gate) await linkBookingLead(env.PRACTICE_DB,b.leadId,session.id);
          else await attachCheckoutLead(env.PRACTICE_DB,m.event,session.id);
        }
        catch { console.error("Checkout lead linking unavailable"); }
      }
      return reply(inline?{...inline,event:m.event}:{ url: session.url });
    } catch (e) {
      if(held?.id===m.event)await gcal(env, "/" + m.event, "DELETE").catch(() => {});
      if(discounted&&!session)await clearOffer(env.PRACTICE_DB,m.event).catch(()=>{});
      throw e;
    }
  },

  "GET /api/booking/confirm": async (req, env, u) => {
    const id = u.searchParams.get("session_id") || "";
    if (!/^cs_live_[A-Za-z0-9]+$/.test(id)) return reply({ error: "Not found" }, 404);
    const result=await confirm(env,await stripe(env,"checkout/sessions/"+id),{notifyClient:false});
    if(result.status==="confirmed"&&u.searchParams.get("intake_handoff")==="thank-you-v2"&&u.origin===LIVE_ORIGIN){
      const cookie=await paidBookingIntakeCookie(env.STRIPE_WEBHOOK_SECRET).catch(()=>null);
      if(cookie)return Response.json({status:"confirmed",next:paidBookingThanksPath},{headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","Set-Cookie":cookie}});
    }
    return reply(result);
  },

  "POST /api/booking/intake": async (req, env, u) => {
    if(!intakeReady(env)||u.origin!==LIVE_ORIGIN||req.headers.get("Origin")!==LIVE_ORIGIN||
      ["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")||"")||
      !/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||""))
      return reply({error:"Intake unavailable"},404);
    if (!req.body) return reply({error:"Invalid intake"},400);
    const reader=req.body.getReader(), decoder=new TextDecoder();
    let size=0, text="";
    try{
      for(;;){
        const {value,done}=await reader.read();
        if(done) break;
        size+=value.length;
        if(size>2048){await reader.cancel();return reply({error:"Invalid intake"},413);}
        text+=decoder.decode(value,{stream:true});
      }
      text+=decoder.decode();
    }catch{return reply({error:"Invalid intake"},400);}
    let b;
    try{b=JSON.parse(text);}catch{return reply({error:"Invalid intake"},400);}
    const result=await saveIntake(env,b?.proof,b?.answers);
    if(result==="saved"||result==="already_saved")return reply({ok:true});
    if(result==="invalid_answers")return reply({error:"Invalid intake"},400);
    if(result==="unavailable")return reply({error:"Intake not available for this booking"},409);
    return reply({error:"Intake unavailable"},404);
  },

  "POST /api/booking/release": async (req, env) => {
    const { event } = await req.json().catch(() => ({}));
    if (/^[0-9a-f]{32}$/.test(event || "")) await release(env, event);
    return reply({ ok: true });
  },

  "GET /api/gift-card": async (_req,env,u) => {
    if(u.origin!==LIVE_ORIGIN)return reply({enabled:false},404);
    const offer=giftOffer(Date.now());
    return reply({enabled:await giftCheckoutReady(env),redemptionEnabled:await giftRedemptionReady(env),prices:giftPrices(offer),holiday:Boolean(offer),...(offer?{holidayEndsAt:HOLIDAY_ENDS_AT}:{})});
  },
  "POST /api/gift-card": async (req,env,u) => {
    if(u.origin!==LIVE_ORIGIN||req.headers.get("Origin")!==LIVE_ORIGIN||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")||"")
        ||!/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||"")||!await giftCheckoutReady(env))return reply({error:"Gift card checkout is unavailable."},404);
    const b=await selfPayload(req,u),gift=giftSku(b?.sku),attempt=b?.attempt;
    if(!gift||!/^[-a-f0-9]{36}$/.test(attempt||""))return reply({error:"Choose a gift card amount."},400);
    const offer=giftOffer(Date.now());
    // Never charge a different price from the one on the page.
    if(b.priceCents!=null&&b.priceCents!==giftPriceCents(gift,offer))return reply({error:"The gift card price changed. Refresh to see the current price."},409);
    const params={mode:"payment","payment_method_types[0]":"card",customer_creation:"always",
      ...giftLineItem(gift,0,offer),"metadata[flow]":GIFT_FLOW,
      success_url:LIVE_ORIGIN+"/book/gift/?paid=1",cancel_url:LIVE_ORIGIN+"/book/gift/?amount="+gift.sku};
    const session=await stripe(env,"checkout/sessions",params,"POST","gift-checkout:"+gift.sku+":"+(offer?offer+":":"")+attempt);
    return reply({url:session.url});
  },
  "POST /api/gift-card/redeem":giftRedemption,
  "POST /api/stripe/webhook": async (req, env) => {
    const evt = await verifyWebhook(req, env), s = evt.data?.object;
    if(evt.livemode===true&&s?.livemode===true&&s.metadata?.flow===appointmentPaymentFlow){
      if(["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(evt.type)&&s.payment_status==="paid"&&
        !await acceptAppointmentCheckout(env.PRACTICE_DB,s))throw new Fail("appointment_checkout_reconciliation_pending");
      return reply({received:true});
    }
    // Refund events keep flowing to the credit and appointment handlers below.
    if(evt.livemode===true&&evt.type.startsWith("checkout.session.")&&s?.metadata?.flow===planCheckoutFlow){
      const result=await acceptPlanSession(env,s,planDeps(env));
      if(s.payment_status==="paid"&&(!result?.paid||result.pending))throw new Fail("plan_checkout_pending");
      return reply({received:true});
    }
    if(evt.livemode===true&&evt.type==="invoice.payment_succeeded"){
      await notifyInstallmentOwner(env,s,evt.created);
      return reply({received:true});
    }
    if(evt.livemode===true&&s?.livemode===true&&s.metadata?.flow===GIFT_FLOW){
      if(["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(evt.type)&&s.payment_status==="paid")
        await fulfillGift(env,s);
      return reply({received:true});
    }
    if(evt.livemode===true&&s?.livemode===true&&s.metadata?.flow===TOPUP_FLOW){
      if(["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(evt.type)&&s.payment_status==="paid"){
        const added=await fulfillTopup(env.PRACTICE_DB,s,path=>stripe(env,path));
        if(added?.row){
          await mailTopup(env.PRACTICE_DB,added.row,{origin:LIVE_ORIGIN,link:await selfPackageLink(env,topupBookingId(added.row.purchase_id)),send:(key,message)=>sendMail(env,key,message)});
          // Referral credit is tied to a paid first visit, so Mason confirms package-first referrals by hand.
          const code=referralsOn(env)&&await validReferralFor(env.PRACTICE_DB,s.metadata.referral,added.row.email).catch(()=>null);
          const friend=code&&await env.PRACTICE_DB.prepare("SELECT name,email FROM practice_referrers WHERE code=?").bind(code).first();
          if(friend)await sendMail(env,"topup-referral/"+added.row.purchase_id,{to:SENDER,subject:"Referral to review: "+added.row.name,
            text:added.row.name+" ("+added.row.email+") bought a "+added.sessions+"-session package through "+friend.name+"’s referral link ("+friend.email+").\n\nPackages bought before scheduling are not credited automatically. If this is their first purchase, add the referral reward yourself."});
        }
      }
      return reply({received:true});
    }
    if(evt.livemode===true&&evt.type==="charge.refunded")await recordAppointmentRefund(env.PRACTICE_DB,s);
    if(["refund.created","refund.updated","charge.refunded","charge.dispute.created"].includes(evt.type)&&evt.livemode===true
      &&providerId(typeof s?.payment_intent==="string"?s.payment_intent:s?.payment_intent?.id,"pi_")&&env.PRACTICE_DB){
      const intent=typeof s.payment_intent==="string"?s.payment_intent:s.payment_intent.id;
      let tracked;
      try{tracked=await env.PRACTICE_DB.prepare("SELECT 1 FROM practice_gift_cards WHERE stripe_intent_id=?").bind(intent).first();}
      catch(e){if(!/no such table.*practice_gift_cards/i.test(e?.message||""))throw e;}
      if(tracked)await freshGiftRefundState(env,intent);
      await refreshTopup(env.PRACTICE_DB,intent,path=>stripe(env,path));
    }
    if (["refund.created","refund.updated"].includes(evt.type) && evt.livemode === true && s?.livemode === true && actionEmailSettings(env)?.mode==="live") {
      const id=await reconcileRefundEmail(env.PRACTICE_DB,path=>stripe(env,path),s);
      if(id && ["failed","queued","unavailable"].includes(await actionEmail(env,"refund",id))) throw new Fail("refund_email_not_accepted");
      return reply({ received: true });
    }
    if (evt.livemode !== true || s?.livemode !== true || s?.metadata?.flow !== BOOKING_FLOW) return reply({ received: true });
    if (evt.type === "checkout.session.completed" || evt.type === "checkout.session.async_payment_succeeded"){
      if(s.metadata?.gift_sku&&s.payment_status==="paid"){
        const expected=pricedBooking(s,expectedCents(s.metadata.plan,s.metadata.care_pricing));
        if(!Number.isSafeInteger(expected)||expected<=0)throw new Fail("paid_gift_mismatch");
        if(s.metadata.booking_offer&&!await validPaidOffer(env.PRACTICE_DB,s))throw new Fail("paid_offer_mismatch");
        await Promise.all([confirm(env,s),fulfillGift(env,s,expected)]);
      }else await confirm(env,s);
    }
    if (evt.type === "checkout.session.expired" && s.metadata?.event) {
      if(invitePlan(s.metadata.plan)){
        const claim=await env.PRACTICE_DB.prepare("SELECT * FROM practice_invite_checkout WHERE event_id=?").bind(s.metadata.event).first();
        if(validInviteSession(claim,s)&&s.status==="expired"&&s.payment_status==="unpaid")await clearInviteCheckout(env,claim);
        return reply({received:true});
      }
      if(s.status==="expired"&&s.payment_status==="unpaid"&&knownOffer(s.metadata.booking_offer))
        await clearOffer(env.PRACTICE_DB,s.metadata.event,s.id);
      await release(env, s.metadata.event);
    }
    return reply({ received: true });
  },
};

// One coordinator per Worker environment serializes availability checks and holds
// for the dedicated booking calendar, including overlapping start times.
const planSettleUrl="https://booking-lock.invalid/settle-plan";
export class BookingLock {
  constructor(_state, env) {
    this.env = env;
    this.tail = Promise.resolve();
  }
  fetch(req) {
    const u = new URL(req.url);
    const route = req.method==="POST"&&req.url===inviteCatchupUrl
      ? async()=>{await catchUpCalendarInvites(this.env,{gcal,matchesManual:(event,visit)=>manualEventMatches(event,visit,LENGTH)});return new Response(null,{status:204});}
      : req.method==="POST"&&req.url===retryPromoEmailUrl ? async()=>{await retryPromoConfirmations(this.env);return new Response(null,{status:204});}
      : req.method==="POST"&&u.origin===remindersInternalOrigin&&u.pathname===remindersInternalPath
      ? async()=>{await runAppointmentReminders(this.env,Number(u.searchParams.get("at")),{
        describe:visit=>{const manual=visit.kind==="manual",minutes=manual?manualVisitMinutes(visit):serviceMinutes(visit.plan);return bookingAppointment(minutes,{complimentary:manual&&minutes===30});},
        verifyCalendar:visit=>verifyAppointmentCalendar(this.env,visit),
        sendMail:resendReady(this.env.RESEND_API_KEY)?sendMail:null,when:adminWhen,location:ADDRESS,origin:LIVE_ORIGIN});return new Response(null,{status:204});}
      : req.method==="POST"&&u.origin+u.pathname===planSettleUrl
      ? async()=>{
        const session=await stripe(this.env,"checkout/sessions/"+u.searchParams.get("session_id"));
        const {sale,...result}=await acceptPlanSession(this.env,session,planDeps(this.env))||{};
        return reply(result);}
      : req.method==="POST"&&u.origin+u.pathname===feedbackFollowupInternal
      ? async()=>{await dispatchVisitFeedback(this.env,Number(u.searchParams.get("at")),{
        sendMail:resendReady(this.env.RESEND_API_KEY)?sendMail:null,
        calendar:visit=>gcal(this.env,"/"+encodeURIComponent(visit.id)+"?fields=id,status,summary,start(dateTime),end(dateTime),extendedProperties/private","GET",undefined,{signal:AbortSignal.timeout(4000)}),
        origin:LIVE_ORIGIN});return new Response(null,{status:204});}
      : u.pathname.startsWith("/admin/actions/") ? adminAction : routes[`${req.method} ${u.pathname}`];
    if (!route) return reply({ error: "Not found" }, 404);
    const task = this.tail.then(() => route(req, this.env, u));
    this.tail = task.then(() => undefined, () => undefined);
    return task.catch(e => bookingError(e, u.pathname));
  }
}

function bookingError(e, path) {
  const code = e instanceof Fail ? e.message : "unexpected_error";
  console.error("Booking failed", path, code);
  return reply({ error: "Something went wrong. Please try again." }, e instanceof Fail && e.status < 500 ? e.status : 503);
}


async function adminIdentity(req, env) {
  const issuer = env.ADMIN_ACCESS_ISSUER, audience = env.ADMIN_ACCESS_AUD;
  if (!issuer || !audience || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) return false;
  try {
    const token = req.headers.get("Cf-Access-Jwt-Assertion") || "";
    const [h,p,sig,...rest] = token.split(".");
    if (!sig || rest.length) return false;
    const decode = x => Uint8Array.from(atob(x.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(x.length/4)*4,"=")), c=>c.charCodeAt(0));
    const header = JSON.parse(new TextDecoder().decode(decode(h))), claims = JSON.parse(new TextDecoder().decode(decode(p)));
    const now = Date.now()/1000;
    if (header.alg !== "RS256" || claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience) || !(claims.exp > now) || (claims.nbf && claims.nbf > now) || claims.email !== SENDER) return false;
    const keys = await (await fetch(issuer + "/cdn-cgi/access/certs")).json();
    const jwk = keys.keys.find(k => k.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decode(sig),new TextEncoder().encode(h+"."+p));
  } catch { return false; }
}
const adminHeaders = {
  "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
};

const dialDrawerCss = `
#dialer-drawer{position:fixed;inset:0 0 0 auto;margin:0;width:min(100%,440px);height:100%;height:100dvh;max-width:none;max-height:none;border:0;border-left:1px solid #ded7ca;padding:0;background:#f8f5ef;color:#292723;box-shadow:-12px 0 40px #29241f22}
#dialer-drawer[open]{display:flex;flex-direction:column}
#dialer-drawer::backdrop{background:#29241f42}
.dialer-drawer-bar{display:flex;align-items:center;justify-content:space-between;padding:.8rem 1.1rem;border-bottom:1px solid #ded7ca;background:#fffdf8}
.dialer-drawer-bar button{min-width:44px;min-height:44px;border:1px solid #ded7ca;border-radius:6px;background:#fffdf8;color:inherit;cursor:pointer;font:inherit}
#dialer-drawer iframe{width:100%;flex:1;min-height:0;border:0}
#dialer-drawer-note{margin:.5rem 1.1rem;font-size:.875rem;color:#654c36}
`;
// Phones keep a strip of the page visible beside each drawer, so there is somewhere to tap to close it.
const drawerEdgeCss=`@media(max-width:680px){dialog#client-workspace,dialog#dialer-drawer,dialog.kd-drawer,dialog.lead-priority-dialog,dialog.lead-drawer{width:calc(100vw - 48px)!important;border-radius:14px 0 0 14px!important}}`;
const dialDrawerMarkup='<dialog id="dialer-drawer" aria-labelledby="dialer-drawer-title"><div class="dialer-drawer-bar"><strong id="dialer-drawer-title">Contact</strong><button type="button" id="dialer-drawer-close" autofocus>Close</button></div><p id="dialer-drawer-note" role="status" hidden></p><iframe title="Contact tools" allow="microphone \'self\'"></iframe></dialog>';
const dialDrawerScript = `
(()=>{
  const drawer=document.getElementById("dialer-drawer"), frame=drawer.querySelector("iframe"), note=document.getElementById("dialer-drawer-note");
  let trigger=null, restoreDraft=false;
  const drafts=new Map();
  const onCall=()=>frame.contentDocument?.getElementById("dial-end")?.matches(":enabled");
  const close=()=>{
    if(onCall()){
      note.textContent="Hang up before closing the dialer.";note.hidden=false;return;
    }
    if(frame.contentDocument?.getElementById("contact-send")?.disabled||frame.contentDocument?.querySelector("[data-contact-sending]")){note.textContent="Wait for the message to finish sending.";note.hidden=false;return;}
    drawer.close();
  };
  document.getElementById("dialer-drawer-close").onclick=close;
  drawer.addEventListener("cancel",event=>{event.preventDefault();close();});
  drawer.addEventListener("close",()=>{frame.removeAttribute("src");note.hidden=true;drafts.clear();restoreDraft=false;trigger?.focus();trigger=null;});
  frame.addEventListener("load",()=>{
    const doc=frame.contentDocument;
    if(!doc)return;
    note.hidden=true;
    if(restoreDraft){
      const form=doc.querySelector("#contact-email,#contact-sms");
      const draft=form&&drafts.get(form.id);
      if(draft){if(form.elements.subject)form.elements.subject.value=draft.subject;form.elements.body.value=draft.body;drafts.delete(form.id);}
      restoreDraft=false;
    }
    doc.addEventListener("keydown",event=>{if(event.key==="Escape"&&!doc.querySelector("dialog[open]")){event.preventDefault();close();}});
    doc.querySelector(".profile-nav")?.addEventListener("click",event=>{
      const link=event.target.closest?.("a[href]");
      if(!link||event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.shiftKey||event.metaKey)return;
      const dest=new URL(link.href);
      if(dest.origin!==location.origin||dest.pathname!=="/admin/contact")return;
      event.preventDefault();
      if(link.getAttribute("aria-current")==="page")return;
      if(onCall()){note.textContent="Hang up before switching tabs.";note.hidden=false;return;}
      if(doc.getElementById("contact-send")?.disabled||doc.querySelector("[data-contact-sending]")){note.textContent="Wait for the message to finish sending.";note.hidden=false;return;}
      const form=doc.querySelector("#contact-email,#contact-sms");
      if(form)drafts.set(form.id,{subject:form.elements.subject?.value||"",body:form.elements.body.value});
      restoreDraft=true;
      dest.searchParams.set("panel","dialer");frame.src=dest.href;
    });
  });
  document.addEventListener("click",event=>{
    if(event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.shiftKey||event.metaKey)return;
    const link=event.target.closest?.('a[href^="/admin/contact?"]');
    if(!link)return;
    const dest=new URL(link.href);
    if(dest.origin!==location.origin||dest.pathname!=="/admin/contact"||dest.searchParams.get("kind")==="client")return;
    const tab=dest.searchParams.get("tab");
    if(tab!=="email"&&(tab!==null||link.textContent.replace(/[^0-9]/g,"").length<10))return;
    event.preventDefault();trigger=link;dest.searchParams.set("panel","dialer");frame.src=dest.href;drawer.showModal();
  });
})();
`;
function practiceHtml(body, status = 200, active = "", datePicker = "", extra = {}) {
  if(active.startsWith("leads-")&&(body.includes("data-archive-ref=")||body.includes("data-lead-move-ref=")))
    extra={...extra,script:(extra.script||"")+"\n"+leadArchiveScript};
  const leadBoardPattern=/<div class="pipe-board[^"]*"[^>]*\sdata-crm-lead-board(?=[\s=>])/;
  const leadBoard=active.startsWith("leads-")&&!extra.embedded&&leadBoardPattern.test(body);
  if(leadBoard){
    body=body.replace(leadBoardPattern,match=>kanbanDashboardMarkup+match);
    extra={...extra,css:(extra.css||"")+kanbanDashboardCss,script:(extra.script||"")+"\n"+kanbanDashboardScript+"\n"+revenueActionsScript};
  }
  const picker=body.includes('aria-label="Quick booking"');
  // One shared workspace for all owner screens, never another workspace inside its iframe.
  const workspace=!extra.embedded;
  const workspaceMarkup=workspace?clientDrawerMarkup.replace('<dialog ','<dialog data-communications="'+(extra.clientCommunications?"enabled":"disabled")+'" '):"";
  const dialer=!extra.embedded&&!extra.leadTools&&body.includes('href="/admin/contact?');
  const nonce=!extra.embedded||picker||extra.script||dialer?crypto.randomUUID().replaceAll("-",""):"";
  const policy=(extra.embedded?adminHeaders["Content-Security-Policy"].replace("frame-ancestors 'none'","frame-ancestors 'self'"):adminHeaders["Content-Security-Policy"])
    .replace("img-src 'self'",extra.stream?"img-src 'self' https://*.cloudflarestream.com https://i.ytimg.com":"img-src 'self'");
  const headers=nonce?{...adminHeaders,"Content-Security-Policy":policy+(workspace||dialer||extra.leadTools||leadBoard?"; frame-src 'self'"+(extra.youtube?" https://www.youtube-nocookie.com":"")+(extra.stream?" https://*.cloudflarestream.com":""):"")+`; script-src 'nonce-${nonce}'; connect-src 'self'${extra.stream?" https://upload.videodelivery.net https://*.cloudflarestream.com":""}${extra.voice?" wss://*.twilio.com https://*.twilio.com; media-src 'self' blob:":extra.voicemail?"; media-src 'self'":""}`}:{...adminHeaders,"Content-Security-Policy":policy};

  const navigation=[["today","Calendar"],["clients","Clients"],["intake-form","Intake form"],["payments","Payments"],["leads","Leads"],["campaigns","Campaigns"],["content","Content"],["course","Course portal"],["referrals","Referrals"]].map(([key,label])=>
    `<a href="${key==="leads"||key==="campaigns"||key==="clients"||key==="intake-form"||key==="referrals"||key==="payments"||key==="content"||key==="course"?"/admin/"+key:key==="today"?"/admin":"/admin#"+key}"${active===key?' aria-current="page"':''}${key==="today"?' data-resume-calendar':""}>${label}</a>`).join("")+
    `<details class="nav-group"${active.startsWith("automations")?" open":""}><summary>Automations</summary>${
     [["templates","Templates"],["confirmations","Confirmations"],["sequences","Sequences"],["email-tracking","Email tracking"],["lead-magnets","Lead Magnets"]].map(([part,label])=>
     `<a href="/admin/automations/${part}"${active==="automations-"+part?' aria-current="page"':''}>${label}</a>`).join("")}</details>`;
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Practice admin</title>
<style>
*{box-sizing:border-box}body{background:#f8f5ef;color:#292723;font:16px/1.55 system-ui;margin:0}main{min-width:0;margin-left:200px;padding:clamp(12px,2vw,24px)}section{background:#fffdf8;padding:clamp(14px,2vw,24px);margin:20px 0;border:1px solid #ded7ca;border-radius:12px}
h1,h2,h3{line-height:1.25}.client-name{font-family:Georgia,serif}h1{font-size:clamp(2rem,5vw,3rem);margin:.3em 0}h2{margin-top:0}p{overflow-wrap:anywhere}table{width:100%;text-align:left;border-collapse:collapse;overflow-wrap:anywhere}td,th{padding:10px 8px;border-bottom:1px solid #ded7ca;vertical-align:top}
a{color:#69452e;text-underline-offset:.25em}a:focus-visible,button:focus-visible,input:focus-visible,summary:focus-visible,.table-scroll:focus-visible{outline:2px solid #755134;outline-offset:3px}input,button{padding:8px;max-width:100%}.side{position:fixed;inset:0 auto 0 0;width:200px;background:#f0ebe2;border-right:1px solid #ded7ca;padding:28px 16px;overflow:auto}.side strong{display:block;font:1.4rem Georgia,serif;padding:0 12px 24px}.side-mark{width:44px;height:42px;border-radius:50%;object-fit:contain;vertical-align:middle}.side strong small{font:12px system-ui;display:block;margin-top:4px}.side a,.profile-nav a{display:block;text-decoration:none;padding:10px 12px;min-height:44px}.side a:hover,.profile-nav a:hover,.side a[aria-current],.profile-nav a[aria-current]{background:#ebe1d4;border-radius:6px}.profile-nav{display:flex;gap:5px;flex-wrap:wrap;border-bottom:1px solid #ded7ca;padding-bottom:8px;margin:22px 0}.profile-nav a[aria-current]{font-weight:700;background:none;border-radius:0;border-bottom:2px solid #755134}.client-section{background:none;border:0;border-top:1px solid #ded7ca;border-radius:0;margin:0;padding:20px 0}.record-list{padding:0;list-style:none}.record-list li{padding:12px 0;border-bottom:1px solid #ded7ca}.record-list summary{cursor:pointer;padding:6px 0}.primary{display:inline-block;background:#69452e;color:#fffdf8;border-radius:6px;padding:10px 16px;margin:0 8px 4px 0;text-decoration:none}.mobile-nav{display:none}.money{white-space:nowrap}.muted{color:#655d51}.tag{display:inline-block;background:#eee8de;padding:3px 9px;border-radius:20px;font-size:.85rem}.table-scroll{overflow:auto}.intake-list dt{font-weight:650;padding-top:14px}.intake-list dd{margin:4px 0 14px}.skip-link{position:fixed;z-index:2;left:12px;top:-4rem;background:#fffdf8;padding:8px}.skip-link:focus{top:8px}
@media(max-width:680px){.side{position:static;width:auto;padding:8px 14px;border-right:0;border-bottom:1px solid #ded7ca}.side strong{padding:4px 12px}.side .desktop-nav{display:none}.mobile-nav{display:block}.mobile-nav summary{cursor:pointer;padding:8px 12px;font-weight:650}.mobile-nav nav{display:flex;flex-wrap:wrap}main{margin:0;padding-top:20px}.profile-nav a{padding:10px 7px}.table-scroll table{min-width:440px}}
.booking-records td[data-label="Payment"],.booking-records td[data-label="Intake"]{white-space:nowrap}.booking-records form{display:flex;flex-wrap:wrap;gap:.3rem}.booking-records td[data-label="Actions"]{min-width:9rem}
@media(max-width:760px){.booking-records,.booking-records tbody,.booking-records tr,.booking-records td{display:block;width:100%}.booking-records thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.booking-records tr{border-bottom:1px solid #ded7ca;padding:10px 0}.booking-records td{border:0;min-width:0;padding:5px 0;white-space:normal!important}.booking-records td::before{content:attr(data-label) " · ";font-weight:650}}
.quick-nav{display:flex;flex-wrap:wrap;gap:.65rem;margin:0 0 1rem}.quick-nav a[aria-current]{font-weight:700}.quick-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:.45rem}.quick-day{background:#f2ece2;border-radius:7px;padding:.5rem;min-height:4.4rem}.quick-day button{display:block;margin-top:.35rem;width:100%;min-height:40px;border:1px solid #695a48;border-radius:6px;background:#fffdf8;color:#4e3828}.quick-day small{display:block;margin-top:.4rem}
.quick-layout{display:grid;grid-template-columns:185px minmax(0,1fr);gap:1.15rem}.quick-mini{background:#f2ede4;border:1px solid #e6ddce;border-radius:10px;padding:12px;height:max-content}.mini-nav{display:flex;align-items:center;gap:8px;margin-bottom:8px}.mini-nav b{margin-right:auto}.mini-nav a,.quick-nav a{padding:5px 9px;background:#f0ebe1;border-radius:6px;text-decoration:none}.mini-dates{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));justify-items:stretch;align-items:center;text-align:center;font-size:.78rem;gap:1px}.mini-dates>*{min-width:0;max-width:100%;text-align:center}.mini-dates a{padding:5px 0;text-align:center;border-radius:6px;text-decoration:none;white-space:nowrap}.mini-dates a[aria-current=date],.quick-nav a[aria-current=true]{background:#523e2d;color:#fff8ed}.mini-off,.mini-label{color:#787168}.mini-label{font-size:.68rem;font-weight:700}.quick-scroll{overflow-x:auto}.quick-time th,.quick-time td{font-size:.81rem;border:1px solid #e4dbce;padding:5px 6px;min-width:71px}.quick-time thead th{white-space:nowrap;color:#57504a;background:#f4efe6}.quick-time .selected-date{background:#e9e0d1}.quick-time th:first-child{min-width:62px}.quick-time td.unavailable{text-align:center;color:#71695e;background:#f4f0eb}.quick-time td button{width:100%;background:#edeee2;border:1px solid #d5dbbd;border-radius:6px;color:#334020;cursor:pointer;white-space:nowrap;min-height:38px}.quick-time td button:hover{background:#d9e3c8}.quick-month{display:grid;grid-template-columns:repeat(7,minmax(59px,1fr));gap:1px;background:#e4dbce;border:1px solid #e4dbce;min-width:420px}.quick-month>*{background:#fffdf8;padding:7px;min-height:38px}.quick-month>a{display:block;min-height:62px;text-decoration:none}.quick-month>a:hover{background:#edeee2}.quick-month>span{min-height:62px;background:#f5f0e9}.quick-month small{display:block;font-size:.69rem}.quick-title{font-size:1.12rem;margin:.16rem 0 .65rem}@media(max-width:700px){.quick-layout{grid-template-columns:1fr}.quick-mini{max-width:300px}.mini-dates a{padding:7px 0}.quick-time th,.quick-time td{min-width:78px}}
.quick-layout-sidebar{grid-template-columns:minmax(0,1fr)}.side .quick-mini{margin:0 0 18px;padding:7px}.nav-group summary{cursor:pointer;padding:10px 12px;color:#69452e}.side .nav-group>a{margin-left:16px}.side .nav-group summary a{display:inline;padding:0;background:none}.mobile-nav nav .nav-group{flex-basis:100%}.side .quick-mini a{padding:3px 0;text-align:center;min-height:29px}.side .mini-nav a{min-width:23px}.side .mini-nav{font-size:.79rem}@media(max-width:680px){.side .quick-mini{margin:8px 10px 4px}}
#quick-picker{width:min(29rem,calc(100% - 1.4rem));border:1px solid #d9cebf;border-radius:14px;padding:15px 20px 18px;background:#fffdf8;color:#292723;box-shadow:0 15px 45px #29241f35;max-height:85vh;margin:8vh auto auto}#quick-picker::backdrop{background:#2f261d50}.quick-picker-bar{display:flex;justify-content:space-between;gap:12px;align-items:center;border-bottom:1px solid #ded7ca;padding-bottom:6px}.quick-picker-bar button{border:0;background:transparent;border-radius:6px;cursor:pointer;min-width:42px;min-height:42px;font-size:1.2rem}#quick-picker-body h1,#quick-picker-body h2{font-size:1.32rem;margin:.8rem 0}#quick-picker-body input[type=search]{width:min(100%,20rem);min-height:42px;font-size:16px}#quick-picker-body form[action$=quick-client]{display:flex;gap:.4rem;align-items:center;flex-wrap:wrap}#quick-picker-body form[action$=quick-client] label{flex-basis:100%;font-weight:650}#quick-client-results .record-list li{padding:6px 0}#quick-client-results button{min-height:38px;border:1px solid #d0c3b1;background:#f5efe6;border-radius:6px;cursor:pointer}#quick-picker-status{color:#655d51}
.quick-search-label,.quick-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
#quick-picker .quick-picker-fallback{display:none}
#quick-picker-body form[action$=quick-client]{flex-wrap:nowrap}
#quick-picker-body form[action$=quick-client] input{min-width:0;flex:1;width:auto}
#quick-picker-body form[action$=quick-client] button{min-height:42px}
#quick-picker-body details{margin-top:12px}
#quick-picker-body summary{cursor:pointer;padding:6px 0}
#quick-picker-body .quick-selected-time{margin:.5rem 0}
${quickBookingCalendarCss}
.quick-page-header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0}.quick-page-header h2{margin:0}.admin-client-lookup{display:flex;gap:6px;align-items:center;min-width:0}.admin-client-lookup input{width:clamp(12rem,25vw,22rem);min-width:0;border:1px solid #d3c8b9;border-radius:7px;padding:9px 11px;background:#fffdf8;font:inherit}.admin-client-lookup button{border:1px solid #c8b8a3;border-radius:7px;background:#efe8dd;color:#493524;cursor:pointer;padding:9px 12px;font:inherit}@media(max-width:580px){.quick-page-header{align-items:stretch;flex-direction:column}.admin-client-lookup input{flex:1}}
.confirmation-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,25rem),1fr));gap:1rem}.confirmation-editor{margin:0;min-width:0}.confirmation-editor textarea,.confirmation-editor input:not([type=checkbox]){width:100%;font:inherit}.confirmation-editor textarea{resize:vertical}
${extra.css||""}${workspace?leadPriorityStyles:""}${workspace?clientDrawerCss+visitBarCss+appointmentCheckoutCss+planCheckoutCss:""}${dialer?dialDrawerCss:""}${drawerEdgeCss}
</style>
${extra.embedded?"":`<a class="skip-link" href="#admin-content">Skip to main content</a><aside class="side"><div class="side-head"><strong><img class="side-mark" src="/images/mp-monogram.webp" alt="Mason Palmer" width="44" height="42"><small>Practice Admin</small></strong>${leadPriorityMarkup}</div>${datePicker}<nav class="desktop-nav" aria-label="Admin sections">${navigation}</nav><details class="mobile-nav"><summary>Practice menu</summary><nav aria-label="Admin sections">${navigation}</nav></details></aside>`}<main id="admin-content">${body}</main>${workspaceMarkup}${workspace?leadPriorityDialogMarkup:""}${nonce?`<script nonce="${nonce}" src="/outside-close.js" data-confirm-close></script>`:""}${workspace?`<script nonce="${nonce}">${planCheckoutScript}${clientDrawerScript}</script>`:""}${dialer?dialDrawerMarkup+`<script nonce="${nonce}">${dialDrawerScript}</script>`:""}${picker?quickDialogMarkup+`<script nonce="${nonce}">${quickDialogScript}</script>`:""}${extra.voice?`<script nonce="${nonce}" src="${voiceSdkUrl}" crossorigin="anonymous" integrity="${voiceSdkIntegrity}"></script>`:""}${extra.script?`<script nonce="${nonce}">${extra.script}</script>`:""}${workspace?`<script nonce="${nonce}">${leadPriorityScript}</script>`:""}${!extra.embedded?`<script nonce="${nonce}">${adminResumeScript}${active==="clients"?clientResumeScript:""}</script>`:""}</html>`, { status, headers });
}
function adminWhen(iso) {
  const date = new Date(iso);
  return Number.isFinite(+date) ? whenFmt.format(date) + " Pacific" : "Unknown";
}
const actionsEnabled = env => env.PRACTICE_ADMIN_ACTIONS === "enabled" && Boolean(env.PRACTICE_DB);
const bookingFormat = /^[0-9a-f]{32}$/;
const ownerFailure = (message,status=400) => practiceHtml(`<p>${esc(message)}</p><a href="/admin">Back to Practice Admin</a>`,status);
async function actionEmail(env,kind,id,options) {
  try {
    return await dispatchActionEmail({db:env.PRACTICE_DB,env,sendMail:(key,message)=>sendMail(env,key,message)},kind,id,options);
  } catch { console.error("Practice action email unavailable"); return "unavailable"; }
}
const actionEmailLabel = status => ({
  accepted:"Client email accepted by Resend.",queued:"Client email queued.",failed:"Client email needs a retry.",
  disabled:"Automatic client email is off.",no_recipient:"No valid client email address.",
  stale:"Email no longer reflects the current booking. Contact the client manually.",
  not_applicable:"This action is not eligible for automatic email.",
  expired:"Automatic retry expired. Check Resend before notifying the client manually.",
  unavailable:"Email status unavailable. Check the Email section before notifying the client manually.",
})[status] || "No email was sent.";
async function actionEmailOutcome(req,status,kind,id){
  const retry= status==="queued" || status==="failed" ?
    ownerForm("notice-retry",await signAdminForm(req,{action:"notice-retry",kind,id}),'<button>Retry client email</button>') : "";
  return `<p>${esc(actionEmailLabel(status))}</p>${retry}`;
}
async function visibleCalendarAppointments(db,range){
  const start=new Date(range.from-LENGTH).toISOString(),end=new Date(range.to).toISOString();
  // The owner-only admin view gets display names from practice records. Conflict
  // calendar event names are added separately, for this owner-only view.
  const [paid,manual]=await Promise.all([
    db.prepare(`SELECT b.id,b.starts_at,b.calendar_status AS state,c.id AS client_id,c.name,p.plan
      FROM practice_bookings b JOIN clients c ON c.id=b.client_id JOIN purchases p ON p.id=b.purchase_id
      WHERE b.starts_at>=? AND b.starts_at<? AND b.cancelled_at IS NULL
      ORDER BY b.starts_at LIMIT 180`).bind(start,end).run(),
    db.prepare(`SELECT v.*,c.id AS client_id,c.name
      FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id
      WHERE v.starts_at>=? AND v.starts_at<? AND v.state IN ('confirmed','pending')
      ORDER BY v.starts_at LIMIT 180`).bind(start,end).run(),
  ]);
  return [...(paid.results||[]),...(manual.results||[])].flatMap(r=>{
    const t=Date.parse(r.starts_at);
    if(!Number.isFinite(t)||!clientProfileId.test(r.client_id||""))return [];
    return [{start:new Date(t).toISOString(),end:new Date(t+(r.plan?serviceMinutes(r.plan):manualVisitMinutes(r))*60000).toISOString(),
      href:visitAdminUrl(r.client_id,r.id),appointmentId:r.id,clientName:r.name,
      name:String(r.name||"").slice(0,100)+(inviteCashLabel(r)?" · "+inviteCashLabel(r):!r.plan&&manualVisitMinutes(r)===30?" · Complimentary":""),status:r.state==="confirmed"?"confirmed":"pending"}];
  });
}
async function formatQuickCalendar(req,env){
  if(!quickBookingEnabled(env))return "";
  const query=new URL(req.url).searchParams,now=Date.now();
  try{
    const horizon=await bookingHorizonDays(env);
    const {range,appointments}=await loadQuickCalendarRange(now,query.get("quickDate"),query.get("quickView"),r=>visibleCalendarAppointments(env.PRACTICE_DB,r),horizon);
    const conflictId=range.mode==="month"?"":await configuredConflictCalendar(env.PRACTICE_DB);
    const [busy,conflict,manual]=await Promise.all([
      busyTimes(env,range.from-LENGTH-BUFFER,range.to+BUFFER),
      conflictId?conflictCalendarEvents(env,googleToken,conflictId,range.from,range.to):null,
      manualBlockedWindows(env.PRACTICE_DB,range.from,range.to,{includeMoves:quickChangesEnabled(env)}),
    ]);
    const unavailable=[...busy,...manual],open=[];
    for(let t=Math.ceil(range.from/SLOT)*SLOT;t<range.to;t+=SLOT)
      if(adminFlexibleSlot(t,unavailable,now,30*60000,horizon))open.push(new Date(t).toISOString());
    const reserved=appointments.map(a=>[Date.parse(a.start),Date.parse(a.end)]);
    // An appointment that was also invited to the conflict calendar is drawn once.
    const booked=new Set(appointments.flatMap(a=>[a.appointmentId,a.appointmentId+"@google.com"]));
    const calls=await discoveryCallEvents(env.PRACTICE_DB,range.from,range.to,busy);
    const events=[...calls,...(conflict?.events||[]).filter(e=>!booked.has(e.id)&&!booked.has(e.uid))];
    const external=subtractWindows(busy.filter(r=>!capacityWindow(r)),[...reserved,...events.filter(e=>e.blocks).map(e=>[e.start,e.end])]);
    const blockResult=query.get("block"),notice=blockResult==="saved"?'<p role="status">Time blocked.</p>':blockResult==="removed"?'<p role="status">Block removed.</p>':"";
    const blockControl=actionsEnabled(env)?'<style>'+timeBlockStyles+'</style>'+notice+await timeBlockControl(req,range):"";
    const customForm=actionsEnabled(env)?'<details class="quick-time-block"><summary>Book a custom time</summary>'+
      ownerForm("quick-client",await signAdminForm(req,{action:"quick-client"}),customTimeFields(range.first)+'<button>Choose client</button><p>Staff only. Existing bookings and blocks still apply.</p>')+'</details>':"";
    const view=quickBookingCalendar(range,open,await signAdminForm(req,{action:"quick-client"}),true,{appointments,busy:external,events,blockControl,customForm,now});
    if(blockControl&&range.mode==="day")view.calendar+=await timeBlockList(req,env,gcal,range.first).catch(()=>"");
    view.calendar+=await dayBlockControls(req,env,range).catch(()=>"");
    view.calendar+='<p><a href="'+conflictCalendarPath+'">Conflict calendar</a> · <a href="'+bookingHorizonPath+'">Booking horizon</a>'+(conflict?.access==="busy"?' · Showing busy times only. Open it to show event names.':conflict?.access==="unavailable"?' · Event names couldn’t load. Busy times still block bookings.':"")+'</p>';
    return view;
  }catch{return '<section id="quick-booking"><h2>Book a client</h2><p>Availability isn’t ready. <a href="/admin#quick-booking">Try again</a> or <a href="'+conflictCalendarPath+'">check the conflict calendar</a>.</p></section>';}
}
// Day off: an all-day, busy Google Calendar event. Every booking path reads
// Google free/busy, so the whole day stops offering times everywhere.
const nextDay=d=>new Date(Date.parse(d+"T12:00:00Z")+86400000).toISOString().slice(0,10);
async function dayBlocks(env,day){
  const q=new URLSearchParams({privateExtendedProperty:"dayBlock=1",singleEvents:"true",timeMin:new Date(Date.parse(day+"T00:00:00Z")-86400000).toISOString(),timeMax:new Date(Date.parse(day+"T00:00:00Z")+2*86400000).toISOString()});
  return ((await gcal(env,"?"+q))?.items||[]).filter(e=>e.status!=="cancelled"&&e.start?.date===day);
}
async function dayBlockControls(req,env,range){
  if(range.mode!=="day"||range.first<range.today||range.first>range.max)return "";
  const day=range.first,blocks=await dayBlocks(env,day);
  return blocks.length
    ?'<p class="muted">This day is blocked off — clients can’t book it.</p>'+ownerForm("day-unblock",await signAdminForm(req,{action:"day-unblock",day}),'<button>Unblock this day</button>')
    :"";
}
async function dayBlockAction(env,scope,a){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(a.day||""))return ownerFailure("Choose a day first.",400);
  const blocks=await dayBlocks(env,a.day);
  if(scope==="day-block"&&!blocks.length)await gcal(env,"","POST",{summary:"Day off – no bookings",start:{date:a.day},end:{date:nextDay(a.day)},transparency:"opaque",extendedProperties:{private:{dayBlock:"1"}}});
  if(scope==="day-unblock")for(const e of blocks)await gcal(env,"/"+encodeURIComponent(e.id),"DELETE");
  return new Response(null,{status:303,headers:{Location:"/admin?quickDate="+a.day+"&quickView=day#quick-booking"}});
}
function quickReturn(){return '<a href="/admin#quick-booking">Back to calendar</a>';}
const quickPayOptions=env=>env.PRACTICE_ADMIN_HOSTED_CHECKOUT==="enabled"
  ?Object.keys(checkoutConfig(env)?.priceIds||{}).filter(plan=>!installmentPlan(plan)&&!shortPlan(plan)):[];
const quickPurchaseSelect=env=>{
  const options=quickPayOptions(env);
  return options.length?'<p><label>Product <select name="plan"><option value="">Appointment only · no charge</option>'+
    options.map(id=>'<option value="'+esc(id)+'">'+esc(PLANS[id].name+' · '+PLANS[id].amount)+'</option>').join("")+'</select></label></p>':"";
};
async function quickClientPanel(req,env,slot,q,durations,custom=false){
  const quickDurationSelect='<p><label>Session <select name="durationMinutes">'+
    (durations.includes(90)?'<option value="90">90-minute massage</option>':'')+
    (durations.includes(60)?'<option value="60">60-minute massage</option>':'')+
    (durations.includes(30)?'<option value="30">Complimentary 30-minute massage</option>':'')+'</select></label></p>';
  const [clients,leads]=q?await Promise.all([
    findQuickClients(env.PRACTICE_DB,q),findQuickLeads(env.PRACTICE_DB,q)
  ]):[[],[]];
  const knownEmails=new Set(clients.map(c=>c.email.toLowerCase()));
  const rows=[...clients.map(c=>({...c,kind:"Client"})),...leads.filter(l=>!knownEmails.has(l.email.toLowerCase()))].slice(0,12);
  const search=ownerForm("quick-client",await signAdminForm(req,{action:"quick-client",slot,custom}),
   '<label class="quick-search-label" for="quick-search">Search clients and leads</label> <input id="quick-search" placeholder="Search clients and leads" required name="q" maxlength="100" type="search" value="'+esc(q)+'"> <button>Search</button>');
  const choose=rows.length?ownerForm("quick-review",await signAdminForm(req,{action:"quick-review",slot,custom}),
   quickDurationSelect+'<p><label>Phone (optional) <input type="tel" name="phone" maxlength="30" autocomplete="off"></label></p><ul class="record-list">'+rows.map(c=>'<li><button name="'+(c.kind==="Lead"?"leadId":"clientId")+'" value="'+esc(c.id)+'">'+esc(c.name)+'</button> <small class="muted">'+esc(c.kind)+' · '+esc(c.email)+'</small></li>').join("")+'</ul>'):(q?"<p>No matching clients or leads.</p>":"");
  const create=ownerForm("quick-review",await signAdminForm(req,{action:"quick-review",slot,custom}),
   '<p><label>Name <input required name="name" maxlength="100" autocomplete="off"></label></p><p><label>Email <input required name="email" maxlength="254" type="email" autocomplete="off"></label></p><p><label>Phone (optional) <input type="tel" name="phone" maxlength="30" autocomplete="off"></label></p>'+
   quickDurationSelect+(durations.includes(90)?quickPurchaseSelect(env):"")+'<button>Review booking</button>');
  return practiceHtml('<h1 class="quick-picker-fallback">Choose a client</h1><p class="muted">'+esc(adminWhen(slot))+'</p>'+search+'<div id="quick-client-results" aria-live="polite">'+choose+'</div><details><summary>Add a client</summary>'+create+'</details><p class="quick-picker-fallback">'+quickReturn()+'</p>',200,"today");
}
async function quickChangeAction(req,env,scope,f,a){
  if(!quickChangesEnabled(env)||!resendReady(env.RESEND_API_KEY))return ownerFailure("Staff-booking changes are not available.",404);
  const db=env.PRACTICE_DB,now=Date.now();
  if(scope==="quick-change-retry"){
    if(!bookingFormat.test(a.operationId||""))return ownerFailure("Booking change not found.",404);
    const action=await db.prepare("SELECT * FROM practice_manual_schedule_actions WHERE id=? AND state!='rejected'").bind(a.operationId).first();
    if(!action)return ownerFailure("Booking change not found.",404);
    a={operationId:action.id,visitId:action.visit_id,kind:action.kind,expectedStart:action.expected_start,targetStart:action.target_start,newMinutes:action.new_minutes??undefined};
  }
  if(!bookingFormat.test(a.visitId||""))return ownerFailure("Booking not found.",404);
  const visit=await loadManualVisit(db,a.visitId);
  if(!visit)return ownerFailure("Booking not found.",404);
  if(await pendingAppointmentType(db,visit.id))return ownerFailure("Finish the appointment type change before rescheduling or canceling.",409);
  const duration=manualVisitMinutes(visit)*60000;
  const horizon=await bookingHorizonDays(env);
  const moveSlotOk=(time,busy,now,length=duration)=>staffSlotOk(time,busy,now,length,horizon);
  const context={db,env,gcal,busyTimes:(e,from,to)=>busyTimes(e,from,to,{excludeId:visit.id,exemptStart:visit.starts_at}),slotOk:moveSlotOk,length:LENGTH,buffer:BUFFER,now};
  const format=iso=>esc(adminWhen(iso));
  if(scope==="quick-edit"||scope==="quick-change-review"){
    if(visit.state!=="confirmed"||visit.starts_at!==a.expectedStart||Date.parse(visit.starts_at)<=now)return ownerFailure("That booking changed. Reopen it and review again.",409);
    const kind=scope==="quick-edit"?f.get("kind"):a.kind;
    if(kind!=="move"&&kind!=="cancel")return ownerFailure("Choose an appointment action.",400);
    if(scope==="quick-edit"&&kind==="move"){
      const currentMinutes=manualVisitMinutes(visit),requested=Number(f.get("durationMinutes")||currentMinutes);
      if(![30,60,90].includes(requested))return ownerFailure("Choose a valid session duration.",400);
      const typeChange=requested!==currentMinutes;
      if(typeChange&&!await staffVisitTypeChangeOk(db,visit))return ownerFailure("This appointment type can’t be changed while a package credit, gift card, or cash terms stay attached.",409);
      const moveMinutes=typeChange?requested:currentMinutes,moveDuration=moveMinutes*60000;
      const from=now,end=now+horizon*86400000;
      const blocked=await adminOccupied(env,from-LENGTH-BUFFER,end,visit.id,{exemptStart:visit.starts_at}),open=[];
      let pkg=null;
      if(visit.package_id){
        pkg=await db.prepare("SELECT first_visit,expires_on FROM practice_quick_book_packages WHERE id=? AND client_id=?").bind(visit.package_id,visit.client_id).first();
        if(!pkg)return ownerFailure("This package needs review before its appointment can move.",409);
      }
      for(let t=Math.ceil(from/SLOT)*SLOT;t<end;t+=SLOT){
        const iso=new Date(t).toISOString();
        if(iso!==visit.starts_at&&adminFlexibleSlot(t,blocked,now,moveDuration,horizon)&&(!pkg||iso>pkg.first_visit&&iso.slice(0,10)<pkg.expires_on))open.push(iso);
      }
      const signed=await signAdminForm(req,{action:"quick-change-review",visitId:visit.id,expectedStart:visit.starts_at,kind,listedMinutes:moveMinutes});
      const refresh=await signAdminForm(req,{action:"quick-edit",visitId:visit.id,expectedStart:visit.starts_at});
      const sessionSelect=minutes=>'<label>Session <select name="durationMinutes">'+
          [90,60,30].map(m=>'<option value="'+m+'"'+(m===minutes?" selected":"")+'>'+(m===30?"Complimentary 30-minute massage":m+"-minute massage")+'</option>').join("")+
          '</select></label>';
      const typeField=await staffVisitTypeChangeOk(db,visit)
        ?ownerForm("quick-edit",refresh,'<input type="hidden" name="kind" value="move"><p>'+sessionSelect(moveMinutes)+' <button>Show times for this length</button></p><p class="muted">Keeping the current type is the default. If you change the length, show times for that length before choosing a time. Review uses the session selected with the time.</p>')
        :'<p>'+esc(moveMinutes===30?"Complimentary 30-minute massage":moveMinutes+"-minute massage")+'</p>';
      const durationField=await staffVisitTypeChangeOk(db,visit)?'<p>'+sessionSelect(moveMinutes)+'</p>':'<input type="hidden" name="durationMinutes" value="'+moveMinutes+'">';
      return practiceHtml('<h1>Move a staff booking</h1><p>'+esc(visit.name)+' · currently '+format(visit.starts_at)+' · '+(currentMinutes===30?"complimentary 30 minutes":currentMinutes+" minutes")+'</p>'+typeField+
        (open.length?ownerForm("quick-change-review",signed,durationField+reschedulePicker(open,"target",visit.starts_at)):reschedulePicker(open,"target",visit.starts_at))+
        '<details class="reschedule-custom"'+(open.length?'':' open')+'><summary>Enter a custom date and time</summary>'+ownerForm("quick-change-review",signed,durationField+customTimeFields()+'<button>Review custom time</button>')+'</details><p>'+quickReturn()+'</p>',200,"today","",{css:reschedulePickerCSS,script:reschedulePickerScript});
    }
    const currentMinutes=manualVisitMinutes(visit),requested=kind==="move"?Number(f.get("durationMinutes")||a.newMinutes||""):currentMinutes;
    if(kind==="move"&&![30,60,90].includes(requested))return ownerFailure("Choose a valid session duration.",400);
    if(kind==="move"&&a.listedMinutes&&requested!==Number(a.listedMinutes))return ownerFailure("These times are for a different length. Show times for the selected length, then choose a time.",409);
    if(kind==="move"&&requested!==currentMinutes&&!await staffVisitTypeChangeOk(db,visit))return ownerFailure("This appointment type can’t be changed while a package credit, gift card, or cash terms stay attached.",409);
    const target=kind==="move"?(customTimeSelected(f)?customStart(f):f.get("target")):null;
    if(kind==="move"&&!target)return ownerFailure("Enter a valid Pacific date and time.",400);
    if(kind==="move"&&!await canMoveManualVisit(context,visit.id,target,null,requested))return ownerFailure("That time is no longer available to this booking.",409);
    const operationId=[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,"0")).join("");
    const signed=await signAdminForm(req,{action:"quick-change-apply",operationId,visitId:visit.id,expectedStart:visit.starts_at,kind,targetStart:target,reviewedEmail:visit.email,reviewedName:visit.name,newMinutes:kind==="move"?requested:undefined});
    const credit=kind==="cancel"&&visit.package_id?" One package credit will be restored.":kind==="move"&&visit.package_id?" The same package credit stays attached.":"";
    const typeNote=kind==="move"&&requested!==currentMinutes?' Type changes from '+(currentMinutes===30?"complimentary 30-minute massage":currentMinutes+"-minute massage")+' to '+(requested===30?"complimentary 30-minute massage":requested+"-minute massage")+'.':'';
    const owed=kind==="move"?' '+await staffVisitOwedAfter(db,visit,requested):'';
    return practiceHtml('<h1>Review '+(kind==="cancel"?"cancellation":"new time")+'</h1><p>'+esc(visit.name)+' · '+format(visit.starts_at)+(target?' → '+format(target):'')+
      (kind==="move"?' · '+(requested===30?"complimentary 30 minutes":requested+" minutes"):'')+
      '</p><p>No payment is taken or refunded.'+credit+typeNote+owed+' Confirmation will be sent to '+esc(visit.email)+' with a copy to '+esc(SENDER)+' after Calendar updates.</p>'+
      ownerForm("quick-change-apply",signed,'<button>'+ (kind==="cancel"?"Cancel visit and send notice":"Move visit and send notice")+'</button> <a href="/admin#quick-booking">Go back</a>'),200,"today");
  }
  const notice=(v,action)=>{
    const when=adminWhen(action.kind==="move"?action.target_start:action.expected_start);
    const actionName=action.kind==="move"?"rescheduled":"canceled";
    const time=action.kind==="move"?action.target_start:action.expected_start;
    const seq=Math.floor(Date.parse(action.started_at)/1000);
    let ics=icsFor({event:v.id,start:time,name:v.name,email:v.email,createdAt:action.started_at,durationMinutes:manualVisitMinutes(v)})
       .replace("END:VEVENT","SEQUENCE:"+seq+"\r\nEND:VEVENT");
    if(action.kind==="cancel")ics=ics.replace("METHOD:REQUEST","METHOD:CANCEL").replace("STATUS:CONFIRMED","STATUS:CANCELLED");
    const prior=action.kind==="move"?" Previous time: "+adminWhen(action.expected_start)+".":"";
    const cash=readInviteCash(v);
    return {to:v.email,subject:"Your massage appointment was "+actionName,text:"Your "+(manualVisitMinutes(v)===30?"complimentary 30-minute massage":"session")+" with Mason on "+when+" was "+actionName+"."+prior+
      (action.kind==="move"?" Location: "+ADDRESS+"."+(cash?" "+inviteCashDue(cash.cents)+".":""):"")+" Reply to this email if you need help.",ics};
  };
  try{
    if(scope==="quick-change-apply"&&!await closeUnpaidAppointmentCheckout(env,visit.id,stripe))
      return ownerFailure("This appointment has an unfinished Stripe checkout. Verify it in Stripe before changing the appointment.",409);
    const outcome=await changeManualVisit({...context,sendMail,emailFactory:notice,ownerCopies:true},a);
    const mail=outcome.stale?"A newer change exists. No old notice was sent.":outcome.action.mail_state==="accepted"?"The confirmation was accepted by Resend.":"The notice needs review; the Calendar change is saved.";
    const credit=a.kind==="cancel"&&outcome.visit.package_id?" One package credit was restored.":"";
    const owed=a.kind==="move"?" "+await staffVisitOwedAfter(db,outcome.visit,manualVisitMinutes(outcome.visit)):"";
    return practiceHtml('<h1>Appointment '+(a.kind==="cancel"?"canceled":"rescheduled")+'</h1><p>No card was charged or refunded.'+
      esc(credit)+esc(owed)+' '+esc(mail)+'</p><p>'+quickReturn()+'</p>',200,"today");
  }catch(e){
    const known={slot_changed:"That time is unavailable. Choose another.",visit_changed:"That visit changed. Reopen it and review again.",
      change_pending:"A change is already pending. Use its Check change control before starting another.",client_changed:"The client’s contact details changed. Review the booking before retrying."};
    if(known[e?.code])return ownerFailure(known[e.code],409);
    const retry=ownerForm(scope,f.get("proof"),"<button>Check this change again</button>");
    return practiceHtml('<h1>Calendar change needs review</h1><p>Do not repeat this as a new change. No card was charged or refunded.</p>'+retry,503,"today");
  }
}
async function quickAction(req,env,scope,f,a){
  if(!quickBookingEnabled(env)||!resendReady(env.RESEND_API_KEY))return ownerFailure("Quick booking is not available.",404);
  const now=Date.now(),db=env.PRACTICE_DB;
  if(scope==="quick-retry"){
    if(!bookingFormat.test(a.operationId||""))return ownerFailure("Booking not found.",404);
    const visit=await db.prepare(`SELECT v.*,c.name,c.email
      FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id WHERE v.id=? AND v.state!='released'`).bind(a.operationId).first();
    if(!visit)return ownerFailure("Booking not found.",404);
    const inviteCash=readInviteCash(visit);
    if(inviteCash){
      try{
        const result=await confirmInviteVisit(env,{operationId:visit.id,start:visit.starts_at,
          client:{id:visit.client_id,name:visit.name,email:visit.email},phone:visit.phone_e164,
          minutes:inviteCash.minutes,cashTerms:visit.invite_cash_terms,now});
        return practiceHtml("<h1>Appointment confirmed</h1><p>"+esc(inviteCashLabel(visit))+". "+(result.mail_state==="accepted"?"Confirmation accepted.":"Email needs review.")+"</p>",200,"today");
      }catch{return ownerFailure("Appointment or confirmation still needs review. No payment was taken.",503);}
    }
    a={...a,slot:visit.starts_at,clientId:visit.client_id,reviewedEmail:visit.email,reviewedName:visit.name,durationMinutes:manualVisitMinutes(visit),phone:visit.phone_e164??null,
      packages:visit.package_id?[{id:visit.package_id,remaining:visit.credits_before}]:[]};
    f.set("package",visit.package_id||"none");
  }
  const custom=a.custom===true||scope==="quick-retry"||scope==="quick-client"&&!a.slot&&customTimeSelected(f);
  const horizon=await bookingHorizonDays(env);
  const checkSlot=custom?(t,busy,when,duration)=>staffSlotOk(t,busy,when,duration,horizon):(t,busy,when,duration)=>adminFlexibleSlot(t,busy,when,duration,horizon);
  const slot=a.slot||(scope==="quick-client"&&custom?customStart(f):f.get("slot")),t=Date.parse(slot||"");
  if(!Number.isFinite(t)||new Date(t).toISOString()!==slot)return ownerFailure("Choose an available appointment time.",400);
  if(scope==="quick-client"){
    if(!checkSlot(t,[],now,30*60000))return ownerFailure("That appointment time is no longer available.",409);
    const occupied=await adminOccupied(env,t-LENGTH-BUFFER,t+LENGTH+BUFFER);
    const durations=[90,60,30].filter(n=>checkSlot(t,occupied,now,n*60000));
    if(!durations.length)return ownerFailure("That appointment time is no longer available.",409);
    return quickClientPanel(req,env,slot,clean(f.get("q"),100),durations,custom);
  }
  if(scope==="quick-pay"){
    if(!quickPayOptions(env).includes(a.plan)||!bookingFormat.test(a.operationId||""))return ownerFailure("That product is not available for admin checkout.",409);
    let result;
    try{
      result=await routes["POST /api/booking/checkout"](new Request(LIVE_ORIGIN+"/api/booking/checkout",{
        method:"POST",headers:{"Content-Type":"application/json","Origin":LIVE_ORIGIN},
        body:JSON.stringify({plan:a.plan,start:slot,name:a.name,email:a.email,phone:a.phone})
      }),env,new URL(LIVE_ORIGIN),a.operationId);
    }catch{
      return practiceHtml('<h1>Check checkout status</h1><p>Don’t start a second checkout until you’ve checked Calendar and Stripe.</p>'+
        ownerForm("quick-pay",f.get("proof"),'<button>Check again</button>'),503,"today");
    }
    const outcome=await result.json();
    const checkoutUrl=stripeCheckoutUrl(outcome.url);
    if(!result.ok||!checkoutUrl)return ownerFailure("Checkout could not be opened. Check calendar and Stripe before starting a new checkout.",409);
    return practiceHtml('<h1>Ready for payment</h1><p>No payment has been taken. The time is held while the customer checks out.</p><p><a class="primary" target="_blank" rel="noopener noreferrer" href="'+esc(checkoutUrl)+'">Open secure card checkout</a></p><p>Stripe collects the card. Nothing was sent automatically.</p>',200,"today");
  }
  if(scope==="quick-review"){
    const rawDuration=f.get("durationMinutes")??"90";
    if(!["30","60","90"].includes(rawDuration))return ownerFailure("Choose a valid session duration.",400);
    const durationMinutes=Number(rawDuration),comped=durationMinutes===30;
    if(durationMinutes!==90&&f.get("plan"))return ownerFailure("This session type cannot include a purchase.",400);
    if(!checkSlot(t,await adminOccupied(env,t-LENGTH-BUFFER,t+LENGTH+BUFFER),now,durationMinutes*60000))return ownerFailure("That time was taken. Choose another.",409);
    const leadId=f.get("leadId"),clientId=f.get("clientId");
    if(leadId&&(clientId||f.get("name")||f.get("email")||f.get("plan")))
      return ownerFailure("Choose one client or lead from the search results.",400);
    const lead=leadId?await loadQuickLead(db,leadId):null;
    if(leadId&&!lead)return ownerFailure("That lead is no longer available. Search again.",404);
    const client=await prepareQuickClient(db,lead||{clientId,name:f.get("name"),email:f.get("email")});
    if(!client)return ownerFailure("Choose a client or enter a valid name and email.",400);
    const plan=String(f.get("plan")||""), phoneRaw=String(f.get("phone")||"").trim(), phone=bookingPhone(phoneRaw||lead?.phone);
    if((phoneRaw||plan)&&!phone)return ownerFailure("Enter a valid phone number.",400);
    if(plan){
      if(f.get("clientId")||!quickPayOptions(env).includes(plan)||!phone||client.name.length>80||client.email.length>120)
        return ownerFailure("Check the product and contact information and try again.",400);
      const proof=await signAdminForm(req,{action:"quick-pay",operationId:crypto.randomUUID().replaceAll("-",""),
        slot,plan,name:client.name,email:client.email,phone});
      return practiceHtml('<h1>Review appointment and purchase</h1><p><strong>'+esc(client.name)+'</strong> · '+esc(client.email)+
        '<br>'+esc(phone)+'<br>'+esc(adminWhen(slot))+' · 90 minutes</p><p>'+esc(PLANS[plan].name+' · '+PLANS[plan].amount)+
        '</p><p>This holds the appointment and opens Stripe for the customer to enter a card. It does not charge a saved card.</p>'+
        ownerForm("quick-pay",proof,'<button>Prepare Stripe checkout</button>'),200,"today");
    }
    const packages=comped?[]:await quickPackages(db,client.id,slot,durationMinutes);
    const op=[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,"0")).join("");
    const proof=await signAdminForm(req,{action:"quick-confirm",operationId:op,slot,clientId:client.id||null,name:client.name,email:client.email,
      reviewedName:client.name,reviewedEmail:client.email,durationMinutes,custom,phone:phone||null,packages:packages.slice(0,20).map(p=>({id:p.id,remaining:p.remaining}))});
    const imported=p=>p.plan==="legacy-90"||p.plan==="legacy-60";
    const auto=packages.find(p=>!imported(p));
    const choice=packages.slice(0,20).map(p=>'<p><label><input type="radio" name="package" value="'+esc(p.id)+'"'+(auto&&p.id===auto.id?" checked":"")+
      '> '+(imported(p)?'Use an imported '+serviceMinutes(p.plan)+'-minute credit':'Use a '+esc(p.sessions)+'-session package credit')+' · '+esc(p.remaining)+' → '+esc(p.remaining-1)+' available <small>'+(imported(p)?'(imported '+serviceMinutes(p.plan)+'-minute credit)':p.expires_on===NO_EXPIRY?'(expires 6 months after first use)':'(expires '+esc(p.expires_on)+')')+'</small></label></p>').join("");
    return practiceHtml('<h1>Review appointment</h1>'+(lead&&!client.id?'<p>This lead is not a client yet. Confirming will start a booking without taking a payment or using a package credit.</p>':'')+'<p><strong>'+esc(client.name)+'</strong> · '+esc(client.email)+(phone?' · '+esc(phone):'')+'<br>'+esc(adminWhen(slot))+(comped?' · Complimentary 30 minutes':' · '+durationMinutes+' minutes')+'</p>'+
      ownerForm("quick-confirm",proof,(comped?'<input type="hidden" name="package" value="none">':'<fieldset><legend>How to reserve it</legend>'+choice+'<p><label><input type="radio" name="package" value="none"'+(auto?"":" checked")+'> Book without a package credit</label></p></fieldset>')+'<p>No card will be charged. A confirmation email will be sent to '+esc(client.email)+
      ' after the Calendar appointment is verified.</p><button>Book and send confirmation</button> <a href="/admin#quick-booking">Cancel</a>'),200,"today");
  }
  const durationMinutes=a.durationMinutes??90,comped=durationMinutes===30;
  const picked=f.get("package"),p=a.packages?.find(x=>x.id===picked);
  if(![30,60,90].includes(durationMinutes)||(comped&&picked!=="none")||(durationMinutes===60&&picked!=="none"&&!(shortPackageId(picked)&&(scope==="quick-retry"||picked.startsWith("legacy-60:"))))||(durationMinutes!==60&&shortPackageId(picked)))return ownerFailure(comped?"Complimentary 30-minute visits cannot use a package or payment.":"Choose a package shown in the review or book without a package.",400);
  if(picked!=="none"&&!p)return ownerFailure("Choose a package shown in the review or book without a package.",400);
  const guardedBusy=(e,from,to)=>adminOccupied(e,from,to,a.operationId);
  const attempt=()=>confirmQuickBooking({
    db,env,gcal,busyTimes:guardedBusy,slotOk:(time,busy,when)=>checkSlot(time,busy,when,durationMinutes*60000),length:LENGTH,buffer:BUFFER,sendMail,now,sendConfirmationText:manualConfirmationText,
    eventFactory(visit){return {id:visit.id,summary:(comped?"Complimentary 30-minute massage · ":"Massage · ")+visit.name,visibility:"private",status:"confirmed",location:ADDRESS,
      description:comped?"Booked by Practice Admin · complimentary 30-minute session":visit.package_id?"Booked by Practice Admin · package session":"Booked by Practice Admin · no online charge",
      start:{dateTime:visit.starts_at,timeZone:zone},end:{dateTime:new Date(Date.parse(visit.starts_at)+durationMinutes*60000).toISOString(),timeZone:zone},
      extendedProperties:{private:{manualBooking:visit.id}}};},
    emailFactory(visit){
      const when=adminWhen(visit.starts_at),body=bookingOpening(bookingAppointment(durationMinutes,{complimentary:comped}))+(comped?" This is a complimentary 30-minute massage.":"")+"\nWhen: "+when+"\nWhere: "+ADDRESS+
        "\nReply to this email if you need to change your appointment.";
      return manualVisitMessage(env,visit, {to:visit.email,subject:"You’re booked: "+when,text:body,ics:icsFor({event:visit.id,start:visit.starts_at,name:visit.name,email:visit.email,createdAt:visit.created_at,durationMinutes})},{appointment:bookingAppointment(durationMinutes,{complimentary:comped}),notes:comped?"This is a complimentary 30-minute massage.":""});
    }
  },{...a,selectedPackage:p?.id||null,creditsBefore:p?.remaining||null});
  try{
    const visit=await attempt();
    const credit=visit.package_id?" One package session reserved.":" No package credit used.";
    const mail=visit.mail_state==="accepted"?"Confirmation accepted by Resend.":"Email has not been confirmed; check the booking before sending another message.";
    return practiceHtml('<h1>Appointment confirmed</h1><p>'+esc(visit.name)+' · '+esc(adminWhen(visit.starts_at))+(comped?' · Complimentary 30 minutes':'')+'</p><p>No card charged.'+
      esc(credit)+' '+esc(mail)+'</p><p>'+quickReturn()+'</p>',200,"today");
  }catch(e){
    const known={slot_changed:"That slot is no longer free. No new credit was consumed.",client_changed:"The client details changed. Review again.",
      package_changed:"The package balance changed. Review again."};
    if(known[e?.code])return ownerFailure(known[e.code],409);
    // Reissue the same signed proof for a retry; do not start a new operation if Calendar is uncertain.
    return practiceHtml('<h1>Check booking status</h1><p>Calendar could not be confirmed yet. Don’t book this client again. No card was charged.</p>'+
      ownerForm(scope==="quick-retry"?"quick-retry":"quick-confirm",f.get("proof"),'<input type="hidden" name="package" value="'+esc(picked)+'"><button>Check again</button>'),503,"today");
  }
}
const confirmationTemplateScopes=new Set(["template-preview","template-save","template-reset","booking-sms-save"]);
function confirmationEmailFields({subject,body,placeholders}){
  return `<details class="confirmation-help"><summary>Message fields</summary><p>${esc(placeholders.map(x=>"{{"+x+"}}").join(" · "))}</p></details>
    <label>Subject <input name="subject" maxlength="160" required value="${esc(subject)}"></label>
    <p><label>Body<br><textarea rows="8" cols="60" maxlength="4000" name="body" required>
${esc(body)}</textarea></label></p><button>Preview changes</button>`;
}
function confirmationSmsFields({body,ready,enabled}){
  return `<label class="confirmation-message">Message<textarea id="booking-sms-body" name="body" maxlength="360" rows="5" required>
${esc(body)}</textarea></label>
    <details class="confirmation-help"><summary>Message fields</summary><p>${bookingSmsFields.map(key=>"<code>{{"+esc(key)+"}}</code>").join(" · ")}<br>Appointment time is required. The opt-out line is added automatically.</p></details>
    <details class="confirmation-help"><summary>Preview text</summary><p class="confirmation-text-example" id="booking-sms-preview">${esc(renderBookingText(body)||"")}</p></details>
    <p><label><input type="checkbox" name="enabled" value="yes"${enabled&&ready?" checked":""}${ready?"":" disabled"}> Send booking texts automatically</label><br><small>Only new online bookings where the client opted in.</small></p>
    <button class="confirmation-primary">Save text confirmation</button>`;
}
async function confirmationEditorError(req,env,scope,a,f,message,status){
  const sms=scope==="booking-sms-save", id=confirmationTab(a.templateId), action=sms?"booking-sms-save":"template-preview";
  const fields=sms?confirmationSmsFields({body:f.get("body")||"",ready:bookingTextReady(env),enabled:f.get("enabled")==="yes"}):
    confirmationEmailFields({subject:(scope==="template-save"?a.subject:f.get("subject"))||"",body:(scope==="template-save"?a.body:f.get("body"))||"",placeholders:emailTemplateFields(id)});
  const proof=await signAdminForm(req,sms?{action}:{action,templateId:id});
  return practiceHtml(`<h1>Confirmations</h1><section class="confirmation-editor"><h2>${sms?"Edit booking text":"Edit confirmation email"}</h2><p role="alert">${esc(message)}</p>${ownerForm(action,proof,fields)} <a href="${sms?bookingTextUrl:confirmationTabUrl(id)}">Back to editor</a></section>`,status,"automations-confirmations","",{css:confirmationChannelCss,script:sms?bookingTextPreviewScript:""});
}
function templateErrorMessage(error,id){
  return ({
    invalid_subject:"Enter a subject on one line, up to 160 characters.",
    invalid_body:"Enter an email body up to 4,000 characters. Remove any unsupported control characters.",
    missing_appointment_details:id==="booking_confirmation"?"Put {{appointment_date}} and {{location}} in the email body so clients know when and where to arrive.":"Put {{appointment_date}} in the email body so clients know the new time.",
    missing_refund_amount:"Put {{refund_amount}} in the email body so the client can see the amount.",
    unknown_placeholder:"One of your message fields isn’t supported here. Open Message fields to see what you can use.",
    invalid_placeholder:"Check the spelling and braces around your message fields. Use the examples under Message fields.",
    invalid_rendered_subject:"Shorten the subject so it fits after the message fields are filled in.",
  })[error.code]||"The confirmation editor couldn’t save or preview your wording. Your draft is below so you can retry.";
}
// Monthly plans reuse the recurring Stripe prices behind online booking.
const PLAN_RECURRING={"90-6-3":"6-3","90-12-3":"12-3","60-6-3":"short-6-3"};
const planInstallments=env=>(env.PRACTICE_INSTALLMENT_MODE||"provider_verified")==="provider_verified";
const planDeps=env=>({
  stripe:(...args)=>stripe(env,...args),origin:LIVE_ORIGIN,installments:planInstallments(env),
  async recurring(option){
    const plan=PLAN_RECURRING[option.id],priceId=NEW_PRICES[plan]||SHORT_PRICES[plan];
    const price=await stripe(env,"prices/"+priceId);
    if(price.id!==priceId||price.unit_amount!==option.cents||!validStripePrice(price,plan,{live:true,version:PLAN_PRICING_CURRENT}))throw new Fail("plan_price_mismatch");
    return {plan,priceId,terms:paymentTerms(plan,PLAN_PRICING_CURRENT)};
  },
  send:(key,message)=>sendMail(env,key,message),
  link:async purchase=>await selfPackageLink(env,topupBookingId(purchase))||LIVE_ORIGIN+"/book/package/",
});
async function adminAction(req,env,u){
  if (!actionsEnabled(env)||!safeAdminPost(req,LIVE_ORIGIN)||!await adminIdentity(req,env)) return ownerFailure("Admin access required.",403);
  const scope=u.pathname.slice("/admin/actions/".length);
  if(!["plan-checkout","appointment-checkout",cashPaymentScope,cashUndoScope,"prepare","confirm","template-preview","template-save","template-reset","booking-sms-save","notice-retry","quick-client","quick-review","quick-pay","quick-confirm","quick-retry","quick-edit","quick-change-review","quick-change-apply","quick-change-retry",visitEditScope,"appointment-type-apply","day-block","day-unblock","time-block","time-unblock",resendConfirmationScope,reminderScope].includes(scope)) return ownerFailure("Action not found.",404);
  const appointmentType=scope===visitEditScope||scope==="appointment-type-apply";
  const fail=(message,status)=>appointmentType?visitTypeFailure(req,null,message,status):ownerFailure(message,status);
  const postLimit=scope==="template-preview"?40000:22500;
  if(Number(req.headers.get("Content-Length")||0)>postLimit) return fail("This form is too long.",413);
  const raw=await req.text();
  if(raw.length>postLimit) return fail("This form is too long.",413);
  const f=new URLSearchParams(raw), a=await verifyAdminForm(req,f.get("proof"),scope);
  if(!a) return fail("This form expired. Reopen the dashboard and try again.",400);
  if(scope===reminderScope){
    const id=a.reminder;
    if(!await readReminder(env.PRACTICE_DB,id))return ownerFailure("Reminder not found.",404);
    const input={minutes:f.get("minutes"),subject:f.get("subject"),email:f.get("email_body"),sms:f.get("sms_body"),
      sendEmail:f.get("send_email")==="yes",sendSms:f.get("send_sms")==="yes"};
    try{
      const error=await saveReminder(env.PRACTICE_DB,id,input);
      if(error){
        const draft={id,minutes:input.minutes,email_subject:input.subject,email_body:input.email,sms_body:input.sms,send_email:input.sendEmail,send_sms:input.sendSms};
        return practiceHtml('<h1>Confirmations</h1>'+reminderNavigation(id)+await renderReminderEditor(req,draft,{canEdit:true,smsReady:bookingTextReady(env),enabled:remindersEnabled(env),error}),400,"automations-confirmations","",{css:confirmationChannelCss,script:reminderPreviewScript});
      }
      return new Response(null,{status:303,headers:{Location:reminderHref(id)+"&saved=1","Cache-Control":"private, no-store"}});
    }catch{return ownerFailure("Couldn’t save reminder settings. Try again.",503);}
  }
  if(appointmentType){
    try{return await (scope===visitEditScope?visitEditAction(req,env,f,a):visitTypeAction(req,env,scope,f,a));}
    catch{console.error("Appointment type change requires verification");return visitTypeFailure(req,a,"Couldn’t verify the change. Reopen this appointment before retrying.",503);}
  }
  if(scope==="plan-checkout"){
    let result;
    try{result=await planCheckoutAction(env,a,Object.fromEntries(f),planDeps(env));}
    catch{console.error("Plan checkout could not be verified");result={ok:false,status:503,reload:true,error:"Couldn’t confirm the checkout with Stripe."};}
    const {status=200,ok,sale,...body}=result;
    return reply(body,status);
  }
  if(scope===cashPaymentScope||scope===cashUndoScope){
    try{
      const result=scope===cashPaymentScope?await recordCashPayment(env,a,f.get("amount"),{stripe}):await undoCashPayment(env.PRACTICE_DB,a);
      if(!result.ok)return visitTypeFailure(req,a,result.error,result.status,"Cash payment");
      return new Response(null,{status:303,headers:{Location:visitAdminUrl(a.clientId,a.visitId)+visitTypePanelSuffix(isEmbeddedClient(req))+"&cash="+(scope===cashPaymentScope?"saved":"removed"),"Cache-Control":"no-store"}});
    }catch{
      console.error("Cash payment could not be recorded");
      return visitTypeFailure(req,a,"Couldn’t save the change. Reopen this appointment to check before trying again.",503,"Cash payment");
    }
  }
  if(scope==="appointment-checkout"){
    try{
      if(f.get("do")==="restart"){
        if(!await closeUnpaidAppointmentCheckout(env,a.visitId,stripe))return ownerFailure("Couldn’t close that checkout. Check Stripe before trying again.",409);
        return new Response(null,{status:303,headers:{Location:visitAdminUrl(a.clientId,a.visitId),"Cache-Control":"no-store"}});
      }
      const result=await beginAppointmentCheckout(env,a,f.get("amount"),{stripe,origin:LIVE_ORIGIN,offer:f.get("offer")});
      if(result.url)return practiceHtml('<h1>Ready for payment</h1><p><strong>'+esc(profileMoney(result.amountCents,"usd"))+'</strong>'+(result.upgradeMinutes?' · '+esc(result.upgradeMinutes)+'-minute session. The free appointment stays unchanged.':'')+'</p><p>No payment has been taken. The client can use an eligible saved card or enter a new one in Stripe.</p><p><a class="primary" href="'+esc(result.url)+'">Continue in Stripe</a></p><p><a href="'+esc(visitAdminUrl(a.clientId,a.visitId))+'">Back to appointment</a></p>',200,"today");
      return ownerFailure(result.error,result.status);
    }catch{
      console.error("Appointment checkout could not be verified");
      return ownerFailure("Couldn’t verify Stripe checkout. Check Stripe before trying again.",503);
    }
  }
  if(scope===resendConfirmationScope){
    const json=req.headers.get("Accept")==="application/json";
    try{
      const result=await resendAppointmentConfirmation(env,a,{compose:(v,k)=>ownerConfirmationCopy(env,v,k),
        sendMail:resendReady(env.RESEND_API_KEY)?sendMail:null,origin:LIVE_ORIGIN,location:ADDRESS,when:adminWhen});
      const message=result.error||confirmationResendStatus(result);
      if(json)return reply(result.error?{error:message}:{message},result.status);
      const back=clientProfileId.test(a.clientId||"")?profileUrl("/admin/clients/"+encodeURIComponent(a.clientId),"appointments"):"/admin/clients";
      return practiceHtml('<h1>Resend confirmation</h1><p role="status">'+esc(message)+'</p><p><a href="'+esc(back)+'">Back to appointments</a></p>',result.status,"clients");
    }catch{
      const message="Confirmation could not be verified. Check Activity before trying again.";
      return json?reply({error:message},503):practiceHtml('<h1>Resend confirmation</h1><p>'+esc(message)+'</p>',503,"clients");
    }
  }
  if(scope==="time-block"||scope==="time-unblock"){
    try{
      const day=scope==="time-block"?await saveTimeBlock(env,gcal,f,a.id,Date.now(),await bookingHorizonDays(env)):a.day;
      if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return ownerFailure("Choose a valid date and an end time after the start.",400);
      if(scope==="time-unblock"&&!await removeTimeBlock(env,gcal,a.id))return ownerFailure("Couldn’t remove that calendar block.",409);
      return new Response(null,{status:303,headers:{Location:"/admin?quickDate="+day+"&quickView=day&block="+(scope==="time-block"?"saved":"removed")+"#quick-booking","Cache-Control":"no-store"}});
    }catch{console.error("Calendar block unavailable");return ownerFailure("The calendar block couldn’t be confirmed. Check Calendar before trying again.",503);}
  }
  if(scope==="day-block"||scope==="day-unblock"){
    try{return await dayBlockAction(env,scope,a);}
    catch{console.error("Day block unavailable");return ownerFailure("Calendar couldn’t be updated. Try again.",503);}
  }
  if(scope.startsWith("quick-")){
    try{return (scope==="quick-edit"||scope.startsWith("quick-change-"))?await quickChangeAction(req,env,scope,f,a):await quickAction(req,env,scope,f,a);}
    catch{console.error("Quick booking unavailable");return ownerFailure("Quick booking is temporarily unavailable.",503);}
  }
  const db=env.PRACTICE_DB, actor=SENDER;
  const refundEnabled = env.PRACTICE_ADMIN_REFUNDS === "enabled" && isLiveKey(env.STRIPE_SECRET_KEY);
  const refundStripe = (path,options={})=>stripe(env,path,options.body,options.method||"GET",options.idempotencyKey);
  try {
    const noticeMode=actionEmailSettings(env)?.mode;
    const discloseEmail=noticeMode==="live" ? "After this succeeds, the client will be emailed." :
      noticeMode==="sandbox" ? "Any test email goes only to your configured test address." : "Automatic client email is off.";
    if(scope==="notice-retry"){
      const status=await actionEmail(env,a.kind,a.id,{retry:true});
      return practiceHtml(`<h2>Client email</h2>${await actionEmailOutcome(req,status,a.kind,a.id)}<a href="/admin/automations/confirmations">Back to Confirmations</a>`);
    }
    if(scope==="booking-sms-save"){
      const body=f.get("body"), enabled=f.get("enabled")==="yes";
      if(!renderBookingText(body))return confirmationEditorError(req,env,scope,a,f,"Include {{appointment_date}}, use only the listed message fields, and keep the text within 360 characters including the intake link.",400);
      if(!await saveBookingText(env,{body,enabled}))return confirmationEditorError(req,env,scope,a,f,"Turn on booking opt-in and connect texting before enabling automatic texts.",409);
      return new Response(null,{status:303,headers:{Location:bookingTextUrl+"&saved=1","Cache-Control":"no-store"}});
    }
    if(scope==="template-preview"){
      const subject=String(f.get("subject")||"").trim(), body=String(f.get("body")||"").trim();
      const templateId=a.templateId||"booking_confirmation";
      const draft=await previewEmailTemplate(templateId,{subject,body});
      const proof=await signAdminForm(req,{action:"template-save",templateId,subject,body});
      const outgoingPreview=templateId==="booking_confirmation"?appendVisitLinks(env,draft,{paid:true}):draft;
      const messagePreview=templateId==="gift_card_confirmation"?renderGiftCardConfirmationPreview(draft):`<p><b>${esc(outgoingPreview.subject)}</b></p><pre>${esc(outgoingPreview.text)}</pre>`;
      return practiceHtml(`<h2>Confirmation email preview</h2>${messagePreview}<p>${templateId==="gift_card_confirmation"?"Gift card checkout is not live. This copy is a draft.":"Saving updates future notices of this type."} Nothing will be sent now.</p>${ownerForm("template-save",proof,'<button>Save confirmation template</button>')} <a href="${confirmationTabUrl(templateId)}">Back to editor</a>`,200,"automations-confirmations");
    }
    if(scope==="template-reset"){
      if(f.get("restore")!=="yes") return ownerFailure("Confirm the reset before submitting.");
      await resetEmailTemplate(db,a.templateId||"booking_confirmation");
      return practiceHtml(`<p>Default template restored. No email was sent.</p><a href="${confirmationTabUrl(a.templateId)}">Back to editor</a>`,200,"automations-confirmations","",{script:clearConfirmationDraftScript(a.templateId)});
    }
    if(scope==="template-save"){
      await saveEmailTemplate(db,a.templateId||"booking_confirmation",{subject:a.subject,body:a.body});
      return practiceHtml(`<p>Template saved. No email was sent.</p><a href="${confirmationTabUrl(a.templateId)}">Back to editor</a>`,200,"automations-confirmations","",{script:clearConfirmationDraftScript(a.templateId)});
    }
    if(scope==="confirm"){
      if(f.get("confirm")!=="yes") return ownerFailure("Confirm the action before submitting.");
      if(a.kind==="refund"){
        if(!refundEnabled)return ownerFailure("Refunds are not enabled in this dashboard.",403);
        const result=await confirmAdminRefund({db,stripe:refundStripe,live:true,operationId:a.operationId,actor});
        const mail=result.status==="succeeded"
          ? await actionEmailOutcome(req,await actionEmail(env,"refund",a.operationId),"refund",a.operationId)
          : "<p>No client email was sent. Automatic refund email requires Stripe to confirm success.</p>";
        return practiceHtml(`<h2>Refund</h2><p>Stripe status: ${esc(result.status||"Check Stripe for the current status")}.</p><p>The appointment was not canceled.</p>${mail}<a href="/admin/payments">Back to Payments</a>`);
      }
      if(a.kind==="cancel"||a.kind==="reschedule"){
        const horizon=await bookingHorizonDays(env);
        const result=await applySchedulingAction({db,env:{...env,PRACTICE_SCHEDULING_MODE:"enabled"},gcal,busyTimes:(e,from,to)=>adminOccupied(e,from,to,a.bookingId,{exemptStart:a.expectedStart}),slotOk:(t,busy,now,_days,duration)=>staffSchedulingSlot(t,busy,now,horizon,duration??LENGTH),now:Date.now(),length:LENGTH},{
          actionId:a.actionId,action:a.kind,bookingId:a.bookingId,expectedStart:a.expectedStart,nextStart:a.nextStart,actor});
        if(result?.status!=="completed") return ownerFailure(result?.status==="pending"?"Calendar change is pending. Check the result before retrying.":"The appointment was not changed. Check the booking and choose an available time.",409);
        const mail=await actionEmailOutcome(req,await actionEmail(env,a.kind,a.actionId),a.kind,a.actionId);
        return practiceHtml(`<h2>Appointment ${a.kind==="cancel"?"canceled":"rescheduled"}</h2><p>No refund was issued.</p>${mail}<a href="/admin/appointments#today">Back to appointments</a>`);
      }
      return ownerFailure("Action not found.",404);
    }
    if(!bookingFormat.test(a.bookingId||""))return ownerFailure("Booking not found.",404);
    const book=await db.prepare(`SELECT b.id,b.starts_at,b.calendar_status,b.cancelled_at,c.name,p.plan
        FROM practice_bookings b JOIN clients c ON c.id=b.client_id JOIN purchases p ON p.id=b.purchase_id WHERE b.id=?`).bind(a.bookingId).first();
    if(!book)return ownerFailure("Booking not found.",404);
    const kind=f.get("kind");
    if(kind==="refund"){
      if(installmentPlan(book.plan))return ownerFailure("Open Stripe to review remaining installments before refunding this package.",409);
      const rawAmount=f.get("amount");
      const amountCents=rawAmount===null||String(rawAmount).trim()===""?null:usdToCents(rawAmount);
      if(amountCents===null&&rawAmount!==null&&String(rawAmount).trim()!=="")return ownerFailure("Enter a positive USD amount with up to two decimal places, or leave it blank to refund the remaining amount.");
      if(!refundEnabled)return ownerFailure("Refunds are not enabled in this dashboard.",403);
      const result=await prepareAdminRefund({db,stripe:refundStripe,live:true,bookingId:book.id,amountCents,actor});
      const cents=result.amountCents;
      if(!Number.isSafeInteger(cents)||cents<=0)return ownerFailure("There is no verified refundable balance.",409);
      const proof=await signAdminForm(req,{action:"confirm",kind,operationId:result.operationId});
      return practiceHtml(`<h2>Review refund</h2><p>Refund <b>$${(cents/100).toFixed(2)}</b> to the original payment for ${esc(book.name)}.</p><p>The appointment will stay booked unless you cancel it separately. ${discloseEmail}</p>${confirmForm(proof,"Issue refund")}`);
    }
    if(book.cancelled_at||book.calendar_status!=="confirmed"||book.starts_at!==a.expectedStart)return ownerFailure("This appointment changed. Refresh before taking action.",409);
    if(Date.parse(book.starts_at)<=Date.now())return ownerFailure("Only upcoming appointments can be changed here.",409);
    if(kind==="cancel"){
      const proof=await signAdminForm(req,{action:"confirm",kind,bookingId:book.id,actionId:crypto.randomUUID(),expectedStart:book.starts_at});
      return practiceHtml(`<h2>Review cancellation</h2><p>Cancel ${esc(book.name)}’s appointment on ${esc(adminWhen(book.starts_at))}.</p><p>This releases the time without issuing a refund. ${discloseEmail}${noticeMode==="live"?" A copy will be sent to "+esc(SENDER)+".":""}</p>${confirmForm(proof,"Cancel appointment")}`);
    }
    if(kind==="reschedule"){
      if(!f.get("nextStart")&&!customTimeSelected(f)){
        const now=Date.now(), horizon=await bookingHorizonDays(env), end=now+horizon*86400000, busy=await busyTimes(env,now,end,{excludeId:book.id,exemptStart:book.starts_at}), options=[];
        for(let t=Math.ceil(now/SLOT)*SLOT;t+LENGTH<=end;t+=SLOT)if(slotOk(t,busy,now,horizon,serviceMinutes(book.plan)*60000))options.push(new Date(t).toISOString());
        return practiceHtml(`<h2>Choose a new time</h2><p>Currently ${esc(adminWhen(book.starts_at))}.</p>${options.length?ownerForm("prepare",f.get("proof"),'<input name="kind" type="hidden" value="reschedule">'+reschedulePicker(options,"nextStart",book.starts_at)):reschedulePicker(options,"nextStart",book.starts_at)}<details class="reschedule-custom"${options.length?"":" open"}><summary>Enter a custom date and time</summary>${ownerForm("prepare",f.get("proof"),'<input name="kind" type="hidden" value="reschedule">'+customTimeFields()+' <button>Review custom time</button>')}</details>`,200,"today","",{css:reschedulePickerCSS,script:reschedulePickerScript});
      }
      const time=Date.parse(customTimeSelected(f)?customStart(f):f.get("nextStart")), now=Date.now(),duration=serviceMinutes(book.plan)*60000;
      const horizon=await bookingHorizonDays(env);
      if(!staffSlotOk(time,[],now,duration,horizon))return ownerFailure("Choose a valid future Pacific date and time.",400);
      if(!staffSlotOk(time,await adminOccupied(env,time-duration-BUFFER,time+duration+BUFFER,book.id,{exemptStart:book.starts_at}),now,duration,horizon))return ownerFailure("That day is full or the time overlaps an appointment or calendar block.",409);
      const nextStart=new Date(time).toISOString(), proof=await signAdminForm(req,{action:"confirm",kind,bookingId:book.id,actionId:crypto.randomUUID(),expectedStart:book.starts_at,nextStart});
      return practiceHtml(`<h2>Review reschedule</h2><p>Move ${esc(book.name)} from ${esc(adminWhen(book.starts_at))} to <b>${esc(adminWhen(nextStart))}</b>.</p><p>The original payment stays with this appointment. ${discloseEmail}${noticeMode==="live"?" A copy will be sent to "+esc(SENDER)+".":""}</p>${confirmForm(proof,"Reschedule appointment")}`);
    }
    return ownerFailure("Action not found.",404);
  } catch(e){
    console.error("Private admin action did not complete",scope,e?.code||e?.name||"unknown");
    if(confirmationTemplateScopes.has(scope)){
      const status=e instanceof EmailTemplateError&&e.status===400?400:503;
      const message=templateErrorMessage(e||{},confirmationTab(a.templateId));
      if(scope==="template-reset")return practiceHtml(`<h1>Confirmations</h1><p role="alert">Couldn’t restore the default template. Try again from the editor.</p><a href="${confirmationTabUrl(a.templateId)}">Back to editor</a>`,503,"automations-confirmations");
      return confirmationEditorError(req,env,scope,a,f,message,status);
    }
    return ownerFailure("I couldn’t verify the action. Check the appointment or payment status before retrying.",e?.status>=400&&e.status<500?e.status:503);
  }
}
async function sequenceAdmin(req,db){
  const active="automations-sequences",path="/admin/automations/sequences",url=new URL(req.url);
  const jsonRequested=req.method==="POST"&&/\bapplication\/json\b/i.test(req.headers.get("Accept")||"");
  const autosaveReply=(body,status=200)=>Response.json(body,{status,headers:{...adminHeaders,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
  if(!db&&jsonRequested)return autosaveReply({error:"unavailable"},503);
  if(!db)return practiceHtml("<h1>Sequences</h1><p>Draft storage is unavailable.</p>",503,active);
  async function show(draft,notice="",status=200){
    const proof=await signAdminForm(req,{action:"sequence-save",id:draft.id,revision:draft.revision});
    return practiceHtml(renderSequenceEditor({draft,proof,notice}),status,active,"",{css:sequenceEditorCss,script:sequenceEditorScript});
  }
  if(req.method==="GET"||req.method==="HEAD"){
    const id=url.searchParams.get("id");
    if(req.method==="GET"&&url.searchParams.get("refreshProof")==="1"){
      if(["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site"))||
        !/\bapplication\/json\b/i.test(req.headers.get("Accept")||""))return autosaveReply({error:"forbidden"},403);
      const rawRevision=url.searchParams.get("revision")||"";
      if(!sequenceId.test(id||"")||!/^\d{1,15}$/.test(rawRevision))return autosaveReply({error:"invalid"},400);
      const revision=Number(rawRevision),saved=await loadSequenceDraft(db,id);
      if((saved?.revision??0)!==revision)return autosaveReply({error:"conflict"},409);
      return autosaveReply({id,revision,proof:await signAdminForm(req,{action:"sequence-save",id,revision})});
    }
    if(id){
      const draft=sequenceId.test(id)?await loadSequenceDraft(db,id):null;
      if(!draft)return practiceHtml('<h1>Draft not found</h1><p><a href="/admin/automations/sequences">Back to Sequences</a></p>',404,active);
      return show(draft,url.searchParams.get("saved")==="1"?"Draft saved.":"");
    }
    if(url.searchParams.get("new")==="1")return show({id:crypto.randomUUID(),revision:0,name:"",trigger:"",steps:[]});
    const drafts=await listSequenceDrafts(db);
    return practiceHtml(renderSequenceEditor({drafts}),200,active,"",{css:sequenceEditorCss});
  }
  if(!safeAdminPost(req,LIVE_ORIGIN))return jsonRequested?autosaveReply({error:"forbidden"},403):practiceHtml("<h1>Sequence form not available</h1>",403,active);
  const tooLong=()=>jsonRequested?autosaveReply({error:"too_long"},413):practiceHtml("<h1>Sequence is too long</h1>",413,active);
  if(Number(req.headers.get("Content-Length")||0)>150000)return tooLong();
  const text=await req.text();
  if(text.length>150000)return tooLong();
  const f=new URLSearchParams(text), autosave=f.get("autosave")==="1";
  if(autosave){
    if(["autosave","draft","proof"].some(k=>f.getAll(k).length!==1))return autosaveReply({error:"invalid"},400);
    if((f.get("draft")||"").length>30000||new TextEncoder().encode(f.get("draft")||"").byteLength>30000)return autosaveReply({error:"too_long"},413);
    const incoming=parseSequenceDraft(f.get("draft"),{partial:true});
    if(!incoming||!Number.isSafeInteger(incoming.revision+1))return autosaveReply({error:"invalid"},400);
    const proof=await verifyAdminForm(req,f.get("proof"),"sequence-save");
    if(!proof||proof.id!==incoming.id||proof.revision!==incoming.revision)return autosaveReply({error:"invalid_proof"},400);
    try{
      const revision=incoming.revision+1;
      const nextProof=await signAdminForm(req,{action:"sequence-save",id:incoming.id,revision});
      if(!await saveSequenceDraft(db,incoming,{partial:true}))return autosaveReply({error:"conflict"},409);
      return autosaveReply({id:incoming.id,revision,proof:nextProof});
    }catch{return autosaveReply({error:"unavailable"},503);}
  }
  const incoming=parseSequenceDraft(f.get("draft"));
  const proof=await verifyAdminForm(req,f.get("proof"),"sequence-save");
  if(!proof||!incoming||proof.id!==incoming.id||proof.revision!==incoming.revision)
    return practiceHtml('<h1>Draft not saved</h1><p>The form expired or a field was invalid. Use Back to keep editing, or <a href="/admin/automations/sequences">return to Sequences</a>.</p>',400,active);
  if(!await saveSequenceDraft(db,incoming))return show({...incoming,id:crypto.randomUUID(),revision:0},
    "This draft changed in another tab. Your edits are below. Saving from here creates a new copy.",409);
  return new Response(null,{status:303,headers:{...adminHeaders,Location:path+"?id="+encodeURIComponent(incoming.id)+"&saved=1"}});
}
async function adminAutomations(req, db, env, view) {
  const active="automations-"+view;
  if(!["GET","HEAD"].includes(req.method))return practiceHtml("<h1>Method not allowed</h1>",405,active);
  if(!db)return practiceHtml("<h1>Automations</h1><p>Practice records are unavailable.</p>",503,active);
  const editing=actionsEnabled(env);
  if(view==="templates")return practiceHtml('<h1>Templates</h1><section><h2>No reusable templates yet</h2><p>The booking confirmation has its own editor in <a href="/admin/automations/confirmations">Confirmations</a>.</p></section>',200,active);
  const query=new URL(req.url).searchParams,current=confirmationTab(query.get("template"));
  const reminderId=query.get("reminder"),reminder=reminderId?await readReminder(db,reminderId):null;
  if(reminder)return practiceHtml('<h1>Confirmations</h1><p><a href="'+confirmationTabUrl("booking_confirmation")+'">← Booking confirmation</a></p>'+reminderNavigation(reminderId)+
    await renderReminderEditor(req,reminder,{canEdit:editing,smsReady:bookingTextReady(env),enabled:remindersEnabled(env),saved:query.get("saved")==="1"}),200,active,"",
    {css:confirmationTabsCss+confirmationChannelCss,script:reminderPreviewScript});
  const smsView=current==="booking_confirmation"&&query.get("channel")==="sms";
  const channel=(sms=false)=>`<nav class="confirmation-channel" aria-label="Booking confirmation channel"><a href="${confirmationTabUrl("booking_confirmation")}"${sms?"":' aria-current="page"'}>Email</a><a href="${bookingTextUrl}"${sms?' aria-current="page"':""}>Text</a></nav>`;
  const tabs=confirmationTabs.map(([id,label])=>{
    const selected=id===current;
    const href=smsView&&id==="booking_confirmation"?bookingTextUrl:confirmationTabUrl(id);
    return smsView?`<a href="${href}"${selected?' aria-current="page"':""}>${label}</a>`:
      `<a role="tab" id="confirmation-tab-${id}" data-template="${id}" href="${href}" aria-controls="confirmation-panel-${id}" aria-selected="${selected}" tabindex="${selected?0:-1}">${label}</a>`;
  }).join("");
  const tabBar=`<nav class="confirmation-tabs" ${smsView?'aria-label="Confirmation types"':'role="tablist" aria-label="Confirmation templates" data-confirmation-tabs'}>${tabs}</nav>${reminderNavigation()}`;
  if(editing&&smsView){
    const sms=await readBookingText(db), ready=bookingTextReady(env), on=sms.enabledAt!==null;
    const status=on&&ready?"On · Opted-in online bookings only":ready?"Off · Email still sends as usual":"Unavailable · Booking opt-in or texting is off";
    const proof=await signAdminForm(req,{action:"booking-sms-save"});
    const form=ownerForm("booking-sms-save",proof,confirmationSmsFields({body:sms.body,ready,enabled:on}));
    let history="<p>No booking texts recorded yet.</p>";
    try {
      const {results}=await db.prepare(`SELECT p.created_at,p.status,c.name FROM practice_communications p JOIN clients c ON c.id=p.contact_id
       WHERE p.kind='client' AND p.channel='sms' AND p.subject='Booking confirmation' ORDER BY p.created_at DESC LIMIT 30`).bind().run();
      if(results?.length)history=`<ul class="record-list">${results.map(r=>`<li>${esc(adminWhen(r.created_at))} · ${esc(r.name)} · ${esc(({accepted:"Accepted by Twilio",sent:"Sent",delivered:"Delivered",undelivered:"Undelivered",failed:"Failed",dispatching:"Pending",review:"Check delivery"})[r.status]||"Unknown")}</li>`).join("")}</ul>`;
    }catch{history="<p>Text history isn’t available yet.</p>";}
    return practiceHtml(`<h1>Confirmations</h1>${tabBar}<section class="confirmation-editor" aria-label="Booking text confirmation">${channel(true)}<p class="confirmation-ready">${esc(status)}</p>${query.get("saved")==="1"?'<p role="status">Text confirmation saved.</p>':""}${form}</section><details class="confirmation-history"><summary>Text history</summary>${history}</details>`,200,active,"",{css:confirmationTabsCss+confirmationChannelCss,script:bookingTextPreviewScript});
  }
  let emailEditor="";
  if(editing){
    const templates=await listEmailTemplates(db);
    emailEditor=tabBar+(await Promise.all(templates.map(async template=>{
      const editor=ownerForm("template-preview",await signAdminForm(req,{action:"template-preview",templateId:template.id}),
        confirmationEmailFields(template));
      const reset=!template.isDefault?ownerForm("template-reset",await signAdminForm(req,{action:"template-reset",templateId:template.id}),
        '<p><label><input type="checkbox" name="restore" value="yes" required> Restore the default wording</label> <button>Restore default</button></p>'):"";
      return `<section class="confirmation-editor" id="confirmation-panel-${esc(template.id)}" role="tabpanel" aria-labelledby="confirmation-tab-${esc(template.id)}"${template.id===current?"":" hidden"}><h2>${esc(template.name)}</h2>${template.id==="booking_confirmation"?channel():""}${template.draftOnly?'<p class="muted">Draft only · No gift card messages send yet.</p>':""}<div data-confirmation-preview>${editor}</div>${reset}</section>`;
    }))).join("");
  }
  const table=(headers,rows,empty)=>rows?`<div class="table-scroll"><table><thead><tr>${headers.map(x=>`<th scope="col">${x}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`:`<p>${empty}</p>`;
  let confirmations="",actionEmails="";
  try{
    const found=await db.prepare(`SELECT e.created_at,e.status,c.name,
      CASE WHEN substr(e.id,-11)=':clientSent' THEN 'Client' ELSE 'Practice owner' END AS audience
      FROM email_attempts e JOIN practice_bookings b ON b.id=e.booking_id JOIN clients c ON c.id=b.client_id
      WHERE substr(e.id,-11)=':clientSent' OR substr(e.id,-10)=':ownerSent'
      ORDER BY e.created_at DESC,e.id DESC LIMIT 50`).bind().run();
    confirmations=table(["Recorded","Client","Recipient","Status"],(found.results||[]).map(n=>
      `<tr><td>${esc(adminWhen(n.created_at.replace(" ","T")+"Z"))}</td><td>${esc(n.name)}</td><td>${esc(n.audience)}</td><td>${esc(({accepted:"Accepted by Resend",pending:"Pending",failed:"Failed"})[n.status]||"Not available")}</td></tr>`).join(""),"No booking confirmations recorded yet.");
  }catch{confirmations="<p>Booking confirmation history is temporarily unavailable.</p>";}
  if(editing && actionEmailSettings(env)){
    try {
      const notices=await db.prepare("SELECT kind,operation_id,subject,status,created_ms FROM practice_action_emails ORDER BY created_ms DESC LIMIT 50").bind().run();
      const rows=(await Promise.all((notices.results||[]).map(async n=>`<tr><td>${esc(adminWhen(n.created_ms))}</td><td>${esc(n.subject)}</td><td>${await actionEmailOutcome(req,n.status,n.kind,n.operation_id)}</td></tr>`))).join("");
      actionEmails=`<section><h2>Appointment and refund notices</h2>${table(["Created","Email","Status"],rows,"No appointment or refund notices recorded yet.")}</section>`;
    } catch { actionEmails="<p>Appointment and refund email history unavailable.</p>"; }
  }
  return practiceHtml(`<h1>Confirmations</h1>${emailEditor||"<p>The confirmation editor is unavailable.</p>"}<details class="confirmation-history"><summary>Email history</summary><section><h2>Booking emails</h2><p class="muted">Accepted means Resend accepted the send, not verified inbox delivery.</p>${confirmations}</section>${actionEmails}</details>`,200,active,"",{css:confirmationTabsCss+confirmationChannelCss,script:editing?confirmationTabsScript:""});
}
async function ledgerAdmin(req, db, env) {
  const editing=actionsEnabled(env);
  const showIntake=intakeReady(env);
  const view=new URL(req.url).pathname.replace(/[/]$/,'');
  const appointmentsOnly=view==="/admin/appointments";
  if(!["GET","HEAD"].includes(req.method))return practiceHtml("<p>Method not allowed.</p>",405);
  if(!appointmentsOnly){
    const quickCalendar=await formatQuickCalendar(req,env);
    const calendar=quickCalendar?.calendar||quickCalendar;
    return practiceHtml(`${calendar}<p class="muted"><a href="/admin/appointments">Appointment records</a> · Pacific time</p>`,200,"today",quickCalendar?.datePicker||"",{clientCommunications:communicationsOn(env)});
  }
  const dateFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
  const today = dateFormatter.format(new Date());
  const now = new Date(), window = new Date(now.getTime() - 86400000).toISOString();
  const query=db.prepare(`SELECT b.id,b.starts_at,b.calendar_status,${editing?"b.cancelled_at,":""}c.id AS client_id,c.name,e.status AS email_status,
      ${showIntake?"EXISTS(SELECT 1 FROM practice_booking_intake i WHERE i.booking_id=b.id)":"0"} AS intake_submitted
      FROM practice_bookings b JOIN clients c ON c.id=b.client_id
      LEFT JOIN email_attempts e ON e.id=b.id || ':clientSent'
      WHERE b.starts_at>=? OR b.calendar_status='pending' ORDER BY b.starts_at LIMIT 100`).bind(window);
  const [[bookingList],fullIntakes]=await Promise.all([db.batch([query]),fullIntakeClients(db)]);
  const byDay = (bookingList.results || []).filter(x => dateFormatter.format(new Date(x.starts_at)) === today);
  const upcoming = (bookingList.results || []).filter(x => { const day=dateFormatter.format(new Date(x.starts_at)); return day>today || (day!==today&&x.calendar_status==="pending"); });
  const status = x => ({accepted:"Accepted by Resend", failed:"Needs retry", pending:"Queued"})[x] || "Not sent";
  const bookingRows = async a => (await Promise.all(a.map(async x=>{
    const hasActions=editing && !x.cancelled_at && x.calendar_status==="confirmed" && Date.parse(x.starts_at)>Date.now();
    const buttons=hasActions?ownerForm("prepare",await signAdminForm(req,{action:"prepare",bookingId:x.id,expectedStart:x.starts_at}),
      '<button name="kind" value="reschedule">Reschedule</button> <button name="kind" value="cancel">Cancel</button>'):"";
    const clientPath="/admin/clients/"+encodeURIComponent(x.client_id);
    const intake=x.intake_submitted
      ? `<a href="${esc(clientPath+"/intake/"+encodeURIComponent(x.id)+"?from=today")}" data-client-name="${esc(x.name)}" aria-label="View intake for ${esc(x.name)} on ${esc(adminWhen(x.starts_at))}">View intake</a>`
      : fullIntakes.has(x.client_id)?`<a href="${esc(profileUrl(clientPath,"intake"))}" data-client-name="${esc(x.name)}" aria-label="View intake for ${esc(x.name)}">View intake</a>`
      : (!x.cancelled_at&&x.calendar_status==="confirmed"?"Intake pending":"—");
    return `<tr id="booking-${esc(x.id)}"><td>${esc(adminWhen(x.starts_at))}</td><td><a href="${esc(visitAdminUrl(x.client_id,x.id))}" data-client-name="${esc(x.name)}" data-client-appointment="${esc(x.id)}">${esc(x.name)}</a></td>${showIntake?`<td>${intake}</td>`:""}<td>${x.cancelled_at?"Canceled":x.calendar_status==="confirmed"?"Confirmed":"Needs calendar review"}</td><td>${esc(status(x.email_status))}</td>${editing?`<td>${buttons}</td>`:""}</tr>`;
  }))).join("");
  const table = (headers, rows, empty) => rows ? `<table><thead><tr>${headers.map(x=>`<th scope="col">${x}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>` : `<p>${empty}</p>`;
  const bookingHeaders = ["Appointment","Client",...(showIntake?["Intake"]:[]),"Calendar","Confirmation email",...(editing?["Actions"]:[])];
  let manual="";
  if(quickBookingEnabled(env)){
    try{
      const mayChange=quickChangesEnabled(env);
      const {results=[]}=await db.prepare(`SELECT v.*,c.name
       FROM practice_manual_visits v JOIN clients c ON c.id=v.client_id
       WHERE (v.state!='released'${mayChange?" OR v.cancelled_at IS NOT NULL":""}) AND (v.starts_at>=? OR v.state='pending')
       ORDER BY v.starts_at LIMIT 100`).bind(window).all();
      const changes=mayChange?await manualChangesForAdmin(db,window):[];
      const rows=(await Promise.all(results.map(async v=>{
        const change=changes.find(x=>x.visit_id===v.id);
        const changeRetry=change?ownerForm("quick-change-retry",await signAdminForm(req,{action:"quick-change-retry",operationId:change.id}),
          `<button>${change.state==="pending"?"Check change":"Retry change notice"}</button>`):"";
        const sendRetry=(!change&&!v.last_change_id&&(v.state==="pending"||v.state==="confirmed"&&(v.mail_state==="pending"||v.mail_state==="unsent")))?
          ownerForm("quick-retry",await signAdminForm(req,{action:"quick-retry",operationId:v.id}),
            `<button>${v.state==="pending"?"Check this booking":"Retry confirmation"}</button>`):"";
        const managing=mayChange&&!change&&v.state==="confirmed"&&Date.parse(v.starts_at)>Date.now()?
          ownerForm("quick-edit",await signAdminForm(req,{action:"quick-edit",visitId:v.id,expectedStart:v.starts_at}),
            '<button name="kind" value="move">Reschedule</button> <button name="kind" value="cancel">Cancel</button>'):"";
        return '<tr><td>'+esc(adminWhen(v.starts_at))+(inviteCashLabel(v)?'<br>'+esc(inviteCashLabel(v)):manualVisitMinutes(v)===30?'<br>Complimentary 30 minutes':'')+'</td><td><a href="'+esc(visitAdminUrl(v.client_id,v.id))+'" data-client-name="'+esc(v.name)+'" data-client-appointment="'+esc(v.id)+'">'+esc(v.name)+'</a></td><td>'+
         (v.cancelled_at?"Canceled":v.state==="confirmed"?"Confirmed":"Needs Calendar review")+'</td><td>'+
         (v.package_id?(v.cancelled_at?"Package credit restored":"Package credit"):inviteCashLabel(v)?"Cash at visit, not collected online":"No online charge")+'</td><td>'+
         (v.cancelled_at?"Open Calendar for visit history":v.mail_state==="accepted"?"Accepted by Resend":v.state==="confirmed"?"Needs email review":"Not sent")+
         changeRetry+sendRetry+managing+'</td></tr>';
      }))).join("");
      manual=results.length?'<h3>Staff-booked appointments</h3>'+table(["Appointment","Client","Calendar","Payment","Confirmation and actions"],rows,""):"";
    }catch{manual="<p>Staff booking records are temporarily unavailable.</p>";}
  }
  return practiceHtml(`<p><a href="/admin#quick-booking">← Calendar</a></p><h1>Appointment records</h1><p class="muted">Pacific time</p>
<section id="today"><h2>Today</h2>${table(bookingHeaders,await bookingRows(byDay),"No bookings today.")}
<h3>Upcoming and calendar exceptions</h3>${table(bookingHeaders,await bookingRows(upcoming),"No upcoming bookings or calendar exceptions.")}${manual}</section>`,200,"today","",{clientCommunications:communicationsOn(env)});
}
const clientProfileId = /^[A-Za-z0-9_-]{1,128}$/;
// Immutable form v1 copy; keep historical wording when a newer form ships.
const intakeV1=[
  ["visit","Have you booked with Mason before?",{skip:"Prefer not to say",first:"No, this is my first visit",returning:"Yes, I’m returning"}],
  ["focus","What would you like to get out of this session?",{discuss:"Discuss in person",relaxation:"Relaxation",movement:"Move more comfortably","body-awareness":"Build body awareness"}],
  ["pressure","What pressure do you usually prefer?",{discuss:"Decide together during the session",light:"Light",medium:"Medium",firm:"Firm"}],
];
const profileTabs={overview:"Overview",appointments:"Appointments",intake:"Intake",plan:"Plan of Care",billing:"Billing",activity:"Activity"};
const profileTab=req=>{
  const tab=new URL(req.url).searchParams.get("tab");
  return Object.hasOwn(profileTabs,tab)?tab:"overview";
};
const profileUrl=(base,tab)=>base+(tab==="overview"?"":"?tab="+tab);
// The intake page saves one full form per client, apart from the short per-visit answers.
const fullIntakeClients=db=>clientsWithFullIntake(db).catch(()=>new Set());
const intakeHref=(base,id,from)=>base+"/intake/"+encodeURIComponent(id)+"?from="+from;
const clientNotFound=()=>practiceHtml('<h1>Record not found</h1><p><a href="/admin/clients">Back to clients</a></p>',404,"clients");
const clientReadOnly=req=>req.method==="GET"||req.method==="HEAD";
const emailProfileStatus = {accepted:"Accepted by Resend (inbox delivery not verified)",queued:"Queued",pending:"Pending",failed:"Failed"};
const profileEmailKind = { booking_confirmation:"Booking confirmation",owner_booking_notice:"Owner booking notice",
  cancel:"Cancellation notice",reschedule:"Reschedule notice",refund:"Refund notice" };
function profileMoney(cents, currency) {
  if (!Number.isSafeInteger(cents) || !/^[a-z]{3}$/i.test(currency || "")) return "Unknown";
  try { return new Intl.NumberFormat("en-US",{style:"currency",currency:currency.toUpperCase()}).format(cents/100); }
  catch { return "Unknown"; }
}
const profileTime = value => {
  // D1 datetime() is UTC without an explicit timezone. Never interpret it using browser-local time.
  const d = typeof value==="string"&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? value.replace(" ","T")+"Z" : value;
  return d ? adminWhen(d) : "Not recorded";
};
const visitAdminUrl=(client,visit)=>"/admin/clients/"+encodeURIComponent(client)+"?appointment="+encodeURIComponent(visit);
const visitTypePanelSuffix=panel=>panel?"&panel=client":"";
const visitTypeForm=(action,proof,content,panel)=>ownerForm(action+(panel?"?panel=client":""),proof,content);
const visitTypePage=(panel,body,status=200)=>practiceHtml(body,status,"today","",panel?{embedded:true,css:clientProfileEmbedCss}:{});
function visitTypeFailure(req,a,message,status,title="Edit appointment"){
  const panel=isEmbeddedClient(req);
  const back=a&&clientProfileId.test(a.clientId||"")&&bookingFormat.test(a.visitId||"")
    ?'<p><a href="'+esc(visitAdminUrl(a.clientId,a.visitId)+visitTypePanelSuffix(panel))+'">Back to appointment</a></p>'
    :panel?'<p>Close the drawer and reopen this appointment to try again.</p>':'<p><a href="/admin#quick-booking">Back to Calendar</a></p>';
  return visitTypePage(panel,'<h1>'+title+'</h1><p role="alert">'+esc(message)+'</p>'+back,status);
}
const editableVisitType=(v,payment,gift)=>v?.state==="confirmed"&&!v.cancelled_at&&!v.package_id&&!readInviteCash(v)
  &&!gift&&(!payment||payment.status==="expired");
async function staffVisitTypeChangeOk(db,visit){
  if(!visit||visit.package_id||readInviteCash(visit))return false;
  return !(await giftCoveredVisits(db,visit.client_id)).has(visit.id);
}
async function staffVisitOwedAfter(db,visit,minutes){
  if(visit.package_id)return "Nothing owed. The package credit stays attached.";
  if((await giftCoveredVisits(db,visit.client_id)).has(visit.id))return "Nothing owed. This visit stays covered by a gift card.";
  if(minutes===30)return "Nothing owed. This is a complimentary visit.";
  const payment=await readAppointmentCheckout(db,visit.id,visit.client_id);
  const price=planOption(minutes+"-1")?.cents??0,money=cents=>profileMoney(cents,"usd");
  if(payment?.status==="paid"){
    if(payment.amount_cents>price)return "The recorded "+money(payment.amount_cents)+" payment stays unchanged. The new visit price is "+money(price)+". No refund is issued.";
    if(payment.amount_cents===price)return "Nothing more is owed. The recorded "+money(payment.amount_cents)+" payment stays unchanged.";
    return money(price-payment.amount_cents)+" still owed after the recorded "+money(payment.amount_cents)+" payment. No charge or refund is made.";
  }
  return money(price)+" owed. No payment is taken or refunded.";
}
const typeOption=m=>m===30?"Complimentary 30-minute massage":m+"-minute massage";
const typeBlockedMessage="Types on paid appointments, package credits, gift cards, cash bookings, and unfinished checkouts can’t be changed here.";
async function visitEditAction(req,env,f,a){
  if(!bookingFormat.test(a.visitId||"")||!clientProfileId.test(a.clientId||""))return visitTypeFailure(req,a,"Appointment not found.",404);
  const minutes=f.has("minutes")?Number(f.get("minutes")):a.minutes;
  if(minutes!==a.minutes&&(!a.types||![30,60,90].includes(minutes)))return visitTypeFailure(req,a,"Choose a different appointment type.",400);
  const saved=await saveVisitDetails(env.PRACTICE_DB,a,f,dialPhone);
  if(!saved.ok)return visitTypeFailure(req,a,saved.error,saved.status);
  if(minutes!==a.minutes)return visitTypeAction(req,env,"appointment-type-review",f,a);
  return new Response(null,{status:303,headers:{Location:visitAdminUrl(a.clientId,a.visitId)+visitTypePanelSuffix(isEmbeddedClient(req))+"&saved=1","Cache-Control":"no-store"}});
}
async function visitTypeAction(req,env,scope,f,a){
  const db=env.PRACTICE_DB,now=Date.now(),panel=isEmbeddedClient(req);
  const fail=(message,status)=>visitTypeFailure(req,a,message,status);
  if(!quickChangesEnabled(env)||!bookingFormat.test(a.visitId||"")||!clientProfileId.test(a.clientId||""))return fail("Appointment not found.",404);
  const v=await loadManualVisit(db,a.visitId),start=Date.parse(a.startsAt);
  const before=a.minutes,minutes=scope==="appointment-type-review"?Number(f.get("minutes")):a.newMinutes;
  if(![30,60,90].includes(before)||![30,60,90].includes(minutes)||before===minutes)
    return fail("Choose a different appointment type.",400);
  if(!v||v.client_id!==a.clientId||a.startsAt!==v.starts_at||!(start>now))return fail("That appointment changed. Reopen it before trying again.",409);
  const [payment,gifts,pending]=await Promise.all([readAppointmentCheckout(db,v.id,v.client_id),giftCoveredVisits(db,v.client_id),
    db.prepare("SELECT 1 AS present FROM practice_manual_schedule_actions WHERE visit_id=? AND state='pending'").bind(v.id).first()]);
  if(!editableVisitType(v,payment,gifts.has(v.id))||pending)return fail(pending?"Finish the pending appointment change first.":typeBlockedMessage,409);
  const path=visitAdminUrl(v.client_id,v.id)+visitTypePanelSuffix(panel);
  const saved=()=>new Response(null,{status:303,headers:{Location:path+"&typeSaved=1","Cache-Control":"no-store"}});
  if(scope==="appointment-type-review"){
    if(manualVisitMinutes(v)!==before)return fail("The appointment type changed. Reopen it before trying again.",409);
    if(await pendingAppointmentType(db,v.id))return fail("A type change is pending. Use Check type change on the appointment.",409);
    const current=await gcal(env,"/"+v.id);
    if(current?.id!==v.id||typeof current.etag!=="string"||current.etag.length>160
      ||current.status!=="confirmed"||current.extendedProperties?.private?.manualBooking!==v.id
      ||Date.parse(current.start?.dateTime)!==start||Date.parse(current.end?.dateTime)!==start+before*60000)
      return fail("The calendar doesn’t match this appointment. Verify it before editing the type.",409);
    const operation=crypto.randomUUID();
    return visitTypePage(panel,'<h1>Review appointment type</h1><p>'+esc(v.name)+' · '+esc(adminWhen(v.starts_at))+'</p><p>'+
      esc(typeOption(before))+' → <strong>'+esc(typeOption(minutes))+'</strong>. The start time stays the same.</p>'+
      '<p>No card will be charged and no credits will change. An existing Google Calendar guest may receive an updated invitation.</p>'+
      visitTypeForm("appointment-type-apply",await signAdminForm(req,{action:"appointment-type-apply",visitId:v.id,clientId:v.client_id,startsAt:v.starts_at,minutes:before,newMinutes:minutes,operation,etag:current.etag}),
         '<button>Save appointment type</button> <a href="'+esc(path)+'">Go back without changes</a>',panel));
  }
  if(!/^[a-f0-9-]{36}$/.test(a.operation||""))return fail("This request expired. Reopen the appointment.",400);
  const operationRow=await pendingAppointmentType(db,v.id);
  if(operationRow&&operationRow.operation!==a.operation)return fail("A different type change is pending. Reopen the appointment to continue it.",409);
  let ev=await gcal(env,"/"+v.id);
  const matches=(event,length)=>event?.id===v.id&&event.status==="confirmed"
    &&event.extendedProperties?.private?.manualBooking===v.id
    &&Date.parse(event.start?.dateTime)===start&&Date.parse(event.end?.dateTime)===start+length*60000;
  const applied=event=>matches(event,minutes)&&event.extendedProperties.private.appointmentTypeEdit===a.operation;
  if(manualVisitMinutes(v)!==before){
    if(manualVisitMinutes(v)===minutes&&applied(ev))return saved();
    return fail("The appointment type changed. Reopen it before trying again.",409);
  }
  if(!applied(ev)){
    if(!matches(ev,before)||!ev.etag||ev.etag!==a.etag||ev.attendeesOmitted||(ev.attendees?.length&&!approvedBookingGuest(ev)))return fail("This calendar event changed or has other guests. Verify it in Google Calendar before editing.",409);
    if(minutes>before){
      const previousEnd=start+before*60000, nextEnd=start+minutes*60000;
      // The existing event ends exactly at the lower bound; only the extension
      // and its reset buffer are added to the already reserved time.
      const busy=await adminOccupied(env,previousEnd,nextEnd+BUFFER,v.id,{capacity:false});
      if(busy.some(([from,to])=>from<nextEnd+BUFFER&&to>previousEnd))return fail("The longer appointment conflicts with another event or a time block.",409);
    }
  }
  const schema=(await db.prepare("PRAGMA table_info(practice_manual_visits)").all()).results||[];
  if(!schema.some(x=>x.name==="appointment_duration_override"))
    await db.prepare("ALTER TABLE practice_manual_visits ADD COLUMN appointment_duration_override INTEGER CHECK(appointment_duration_override IS NULL OR (appointment_duration_override=60 AND duration_minutes=90 AND package_id IS NULL))").run();
  const reserved=await reserveAppointmentType(db,a);
  if(reserved?.operation!==a.operation)return fail("A different type change is already pending.",409);
  if(!applied(ev)){
    const rsvp=approvedBookingGuest(ev);
    const calPath="/"+v.id+(rsvp?"?sendUpdates=all":"");
    const patch={end:{timeZone:zone,dateTime:new Date(start+minutes*60000).toISOString()},
      summary:typeOption(minutes)+" · "+v.name,
      extendedProperties:{private:{...ev.extendedProperties.private,appointmentTypeEdit:a.operation}}};
    try{ev=await gcal(env,calPath,"PATCH",patch,{ifMatch:ev.etag,...(rsvp?{asInviteOrganizer:true}:{})});}catch{ev=null;}
    if(!applied(ev))ev=await gcal(env,"/"+v.id);
    if(!applied(ev))return fail("The calendar didn’t confirm the change. Reopen the appointment and use Check type change.",409);
  }
  if(!await finishAppointmentType(db,a))return fail("Calendar changed but the CRM did not confirm the new type. Reopen the appointment and use Check type change.",409);
  return saved();
}
async function renderSelectedAppointment(req,env,client,id,has,hasCancellation,run){
  const db=env.PRACTICE_DB, panel=isEmbeddedClient(req);
  const [paid,manual]=await Promise.all([
    run(`SELECT b.id,b.starts_at,b.calendar_status,b.updated_at,${hasCancellation?"b.cancelled_at":"NULL AS cancelled_at"},p.plan
      FROM practice_bookings b JOIN purchases p ON p.id=b.purchase_id WHERE b.client_id=? AND b.id=?`,client.id,id),
    quickBookingEnabled(env)?run(`SELECT v.*,v.state AS calendar_status FROM practice_manual_visits v WHERE v.client_id=? AND v.id=?`,client.id,id).catch(()=>[]):[],
  ]);
  if(paid.length+manual.length!==1)return clientNotFound();
  const v=paid[0]||{...manual[0],manual:true};
  const payment=v.manual
    ? await readAppointmentCheckout(db,id,client.id)
    : (await run("SELECT amount_cents,currency FROM practice_payments WHERE booking_id=?",id))[0];
  const length=v.manual?manualVisitMinutes(v):serviceMinutes(v.plan);
  const service=v.manual?(inviteCashLabel(v)||(length===30?"Complimentary 30-minute massage":length+"-minute massage")):PLANS[v.plan]?.name||length+"-minute massage";
  const canceled=Boolean(v.cancelled_at||v.calendar_status==="released");
  const state=canceled?"Canceled":v.calendar_status==="confirmed"?"Confirmed":"Needs calendar review";
  const upcoming=!canceled&&v.calendar_status==="confirmed"&&Date.parse(v.starts_at)>Date.now();
  const intakeTable=v.manual?"practice_manual_visit_intake":"practice_booking_intake";
  const intakeIdCol=v.manual?"visit_id":"booking_id";
  const submitted=has.has(intakeTable)&&(await run("SELECT 1 FROM "+intakeTable+" WHERE "+intakeIdCol+"=?",id)).length>0;
  const intake= submitted?`<a href="${intakeHref("/admin/clients/"+encodeURIComponent(client.id),id,"appointments")}">View intake</a>`:(await fullIntakeClients(db)).has(client.id)?`<a href="${profileUrl("/admin/clients/"+encodeURIComponent(client.id),"intake")}" data-client-name="${esc(client.name)}">View intake</a>`:has.has(intakeTable)?"Intake pending":"Not collected";
  let manage="",resend="",checkout="",cashForm="",edit="",pendingType="";
  const [contact,gifts]=await Promise.all([loadContact(db,"client",client.id).catch(()=>null),v.manual?giftCoveredVisits(db,client.id).catch(()=>null):null]);
  const typeInProgress=v.manual?await pendingAppointmentType(db,v.id):null;
  if(actionsEnabled(env)&&typeInProgress){
    const proof=await signAdminForm(req,{action:"appointment-type-apply",visitId:v.id,clientId:v.client_id,startsAt:typeInProgress.starts_at,
      minutes:typeInProgress.old_minutes,newMinutes:typeInProgress.new_minutes,operation:typeInProgress.operation,etag:typeInProgress.calendar_etag});
    pendingType='<p>Checking the change to '+esc(typeOption(typeInProgress.new_minutes))+'. Other actions are paused until it is confirmed.</p>'+
      visitTypeForm("appointment-type-apply",proof,'<button>Check type change</button>',panel);
  }else if(actionsEnabled(env)){
    resend=await confirmationResendForm(req,client,v,contact);
    if(upcoming&&(!v.manual||quickChangesEnabled(env))){
      const form=v.manual?await signAdminForm(req,{action:"quick-edit",visitId:id,expectedStart:v.starts_at}):await signAdminForm(req,{action:"prepare",bookingId:id,expectedStart:v.starts_at});
      manage=ownerForm(v.manual?"quick-edit":"prepare",form,'<button name="kind" value="'+(v.manual?"move":"reschedule")+'">Reschedule</button><button class="visit-cancel" name="kind" value="cancel" aria-label="Cancel appointment">Cancel</button>').replace("<form ","<form target=\"_top\" ");
    }
    if(v.manual&&gifts&&appointmentCheckoutEnabled(env))checkout=await appointmentCheckoutForm(req,v,payment,adminWhen,env,gifts.has(v.id));
    if(v.manual&&gifts)cashForm=await cashPaymentForm(req,v,payment,gifts.has(v.id),(action,proof,content)=>visitTypeForm(action,proof,content,panel));
    if(planCheckoutEnabled(env)){
      const plans=await planCheckoutPanel(db,client.id,v.id,{installments:planInstallments(env),fallback:checkout}).catch(()=>{console.error("Plan checkout panel unavailable");return "";});
      if(plans)checkout=plans;
    }
    const editable=v.manual&&upcoming&&quickChangesEnabled(env)&&gifts&&editableVisitType(v,payment,gifts.has(v.id));
    const proof=await signAdminForm(req,{action:visitEditScope,visitId:v.id,clientId:client.id,startsAt:v.starts_at,minutes:length,types:Boolean(editable),
      name:client.name,phone:contact?.phone||null,revision:contact?.phoneRevision||0});
    edit=visitTypeForm(visitEditScope,proof,visitEditFields({client,phone:contact?.phone,when:visitDay(v.starts_at)+", "+visitHours(v.starts_at,length),
      types:editable?{options:[30,60,90].map(m=>[m,typeOption(m),m===length])}:{current:service,note:upcoming?typeBlockedMessage:"The type of a past or canceled appointment can’t be changed."}}),panel)
      .replace("<form ",'<form id="visit-edit" data-visit-editing hidden ');
  }
  const cash=readInviteCash(v),gift=Boolean(gifts?.has(v.id)),paidUp=payment&&(!v.manual||payment.status==="paid");
  const price=paidUp?esc(profileMoney(payment.amount_cents,payment.currency||"usd")):v.package_id?"Package credit":gift?"Gift card":
    v.manual&&length===30&&!cash?"Complimentary":v.manual&&gifts?profileMoney(cash?.cents??planOption(length+"-1").cents,"usd"):null;
  const owed=paidUp?(payment.upgrade_minutes?payment.upgrade_minutes+"-minute session paid":"Paid")+(isCashPayment(payment)?" in cash":""):payment?.status==="open"?"Checkout in progress":
    v.package_id||gift||price==="Complimentary"?"Nothing owed":price?price+(cash?" cash at visit":""):"No payment recorded";
  const near=async(op,order)=>(await run(`SELECT id,starts_at FROM (
      SELECT id,starts_at FROM practice_bookings WHERE client_id=?1 AND calendar_status='confirmed'${hasCancellation?" AND cancelled_at IS NULL":""}
      ${quickBookingEnabled(env)?"UNION ALL SELECT id,starts_at FROM practice_manual_visits WHERE client_id=?1 AND state='confirmed'":""})
    WHERE id<>?2 AND datetime(starts_at)${op}datetime(?3) ORDER BY datetime(starts_at) ${order} LIMIT 1`,client.id,id,v.starts_at).catch(()=>[]))[0];
  const [previous,next,notes]=await Promise.all([near("<","DESC"),near(">","ASC"),readVisitNotes(db,client.id,id).catch(()=>{console.error("Visit notes unavailable");return null;})]);
  const visitLink=x=>x?`<a href="${esc(visitAdminUrl(client.id,x.id)+visitTypePanelSuffix(panel))}">${esc(visitDate(x.starts_at))}</a>`:"None";
  const reach=(mode,href,value,text)=>communicationsOn(env)?contactLink("client",client.id,value,mode,text).replace("<a ",`<a data-client-name="${esc(client.name)}" `):`<a href="${esc(href)}">${esc(text)}</a>`;
  const query=new URL(req.url).searchParams,started=Date.parse(v.starts_at)<=Date.now();
  // After a session the prices are already open; before one they sit behind a button.
  const collect=!checkout?"":started||checkout.includes("data-plan-resume")||!checkout.startsWith("<section")?checkout:`<details class="visit-collect"><summary>Collect payment</summary>${checkout}</details>`;
  const content=`<article class="client-section" data-selected-appointment="${esc(id)}">
    <div class="visit-bar" data-visit-bar><span data-visit-read><a href="${esc(profileUrl("/admin/clients/"+client.id,"appointments"))}" data-client-name="${esc(client.name)}">History</a>${edit?'<button type="button" data-visit-do="edit">Edit</button>':""}${manage}${started&&checkout?'<button type="button" class="visit-save" data-visit-pay>Check out</button>':""}</span>${
      edit?'<span data-visit-editing hidden><button class="visit-save" form="visit-edit">Save</button><button type="button" class="visit-plain" data-visit-do="stop">Cancel editing</button></span>':""}</div>
    ${query.get("typeSaved")==="1"?'<p role="status" data-appointment-type-saved>Appointment type saved.</p>':query.get("saved")==="1"?'<p role="status" data-appointment-type-saved>Changes saved.</p>':query.get("cash")==="saved"?'<p role="status" data-appointment-type-saved>Cash payment saved.</p>':query.get("cash")==="removed"?'<p role="status" data-appointment-type-saved>Cash payment removed.</p>':""}
    ${edit}<div data-visit-read><h1>${esc(client.name)}</h1>
    <p class="visit-when">${esc(visitDay(v.starts_at))}<br>${esc(visitHours(v.starts_at,length))}<br>${length} min</p><p class="visit-service">${esc(service)}</p>
    <span class="visit-state"${state==="Confirmed"?"":" data-off"}>${state}</span>${pendingType}
    ${visitRows([["Phone",contact?.phone?reach("phone","tel:"+contact.phone,contact.phone,formatEditablePhone(contact.phone)):"Not on file"],["Email",client.email?reach("email","mailto:"+client.email,client.email,client.email):"Not on file"],["Intake",intake]])}
    ${resend||v.booked_at?`<div class="visit-note">${v.booked_at?"Booked "+esc(adminWhen(v.booked_at)):""}${resend}</div>`:""}</div>
    ${visitBlock("Payment",visitRows([price&&["Total price",price],["Amount owed",esc(owed)]])+collect+cashForm)}
    ${notes?visitBlock("Notes",visitNotesView(client.id,id,notes)):""}
    ${visitBlock("History",visitRows([["Previous appointment",visitLink(previous)],["Next appointment",visitLink(next)]])+(quickBookingEnabled(env)?'<a class="visit-new" href="/admin#quick-booking">Schedule new appointment</a>':""))}</article>`;
  return practiceHtml((panel?"":'<p><a href="/admin#quick-booking">← Calendar</a></p>')+content,200,"today","",
    {embedded:panel,css:(panel?clientProfileEmbedCss:"")+appointmentCheckoutCss+planCheckoutCss+confirmationResendCss+visitDrawerCss+visitNotesCss,script:confirmationResendScript+visitDrawerScript+visitNotesScript});
}
const isEmbeddedClient=req=>new URL(req.url).searchParams.get("panel")==="client"&&req.headers.get("Sec-Fetch-Dest")==="iframe"&&req.headers.get("Sec-Fetch-Site")==="same-origin";
async function adminClientProfile(req, db, id, bookingId, env) {
  if (req.method!=="GET" && req.method!=="HEAD") return practiceHtml("<p>Method not allowed.</p>",405);
  const run = async (sql,...bind) => (await db.prepare(sql).bind(...bind).run()).results || [];
  const [client] = await run("SELECT id,name,email FROM clients WHERE id=?",id);
  if(!client) return clientNotFound();
  const base="/admin/clients/"+id;
  const [tables, cols] = await Promise.all([
    run(`SELECT name FROM sqlite_schema WHERE type='table' AND name IN
      ('practice_booking_intake','practice_manual_visit_intake','practice_admin_refunds','practice_schedule_actions','practice_action_emails')`),
    run("PRAGMA table_info(practice_bookings)")
  ]);
  const has = new Set(tables.map(t=>t.name));
  const selection=new URL(req.url).searchParams.get("appointment");
  if(selection!==null&&!bookingId)return bookingFormat.test(selection)?renderSelectedAppointment(req,env,client,selection,has,cols.some(c=>c.name==="cancelled_at"),run):clientNotFound();
  if (bookingId) {
    // Establish booking ownership in the same query that reads the answers.
    const [visit] = await run(`SELECT b.id,b.starts_at,${has.has("practice_booking_intake")?"i.schema_version,i.visit,i.focus,i.pressure,i.submitted_at":"NULL AS schema_version"}
      FROM practice_bookings b ${has.has("practice_booking_intake")?"LEFT JOIN practice_booking_intake i ON i.booking_id=b.id":""}
      WHERE b.client_id=? AND b.id=?`,id,bookingId);
    if (!visit && has.has("practice_manual_visit_intake")){
      const [manual]=await run(`SELECT v.id,v.starts_at,i.schema_version,i.visit,i.focus,i.pressure,i.submitted_at
        FROM practice_manual_visits v LEFT JOIN practice_manual_visit_intake i ON i.visit_id=v.id
        WHERE v.client_id=? AND v.id=?`,id,bookingId);
      if(manual)return renderIntake(req,client,manual,{base,storage:true});
    }
    if (!visit) return clientNotFound();
    return renderIntake(req,client,visit,{base,storage:has.has("practice_booking_intake")});
  }
  const hasCancellation = cols.some(c=>c.name==="cancelled_at");
  const [bookings,intake,payments,refunds,confirmationEmails,refundEmails,scheduleEmails,scheduleHistory,nextAppointment] = await Promise.all([
    run(`SELECT b.id,b.starts_at,b.calendar_status,b.updated_at,${hasCancellation?"b.cancelled_at":"NULL AS cancelled_at"},p.plan
      FROM practice_bookings b JOIN purchases p ON p.id=b.purchase_id WHERE b.client_id=? ORDER BY datetime(b.starts_at) DESC LIMIT 100`,id),
    has.has("practice_booking_intake") ? run(`SELECT b.id,b.starts_at,i.schema_version,i.visit,i.focus,i.pressure,i.submitted_at FROM practice_bookings b
      JOIN practice_booking_intake i ON i.booking_id=b.id WHERE b.client_id=? ORDER BY datetime(b.starts_at) DESC LIMIT 100`,id) : [],
    run(`SELECT b.id,a.stripe_intent_id AS payment_key,a.amount_cents,a.currency,a.paid_at,p.plan,b.starts_at FROM practice_payments a
      JOIN practice_bookings b ON b.id=a.booking_id JOIN purchases p ON p.id=b.purchase_id
      WHERE b.client_id=? ORDER BY a.paid_at DESC LIMIT 100`,id),
    has.has("practice_admin_refunds") ? run(`SELECT r.stripe_intent_id AS payment_key,r.amount_cents,r.currency,r.stripe_status,r.created_ms,r.attempted_ms,b.starts_at
      FROM practice_admin_refunds r JOIN practice_bookings b ON b.id=r.booking_id
      WHERE b.client_id=? AND r.livemode=1 ORDER BY r.created_ms DESC LIMIT 100`,id) : [],
    run(`SELECT e.template_id AS kind,e.status,e.created_at AS recorded,b.starts_at FROM email_attempts e
      JOIN practice_bookings b ON b.id=e.booking_id WHERE b.client_id=?
      AND e.template_id='booking_confirmation' ORDER BY e.created_at DESC LIMIT 100`,id),
    has.has("practice_action_emails")&&has.has("practice_admin_refunds") ? run(`SELECT e.kind,e.status,e.created_ms AS recorded,b.starts_at
      FROM practice_action_emails e JOIN practice_admin_refunds r ON e.kind='refund' AND r.id=e.operation_id AND r.livemode=1
      JOIN practice_bookings b ON b.id=r.booking_id
      WHERE b.client_id=? AND e.delivery_mode='live' ORDER BY e.created_ms DESC LIMIT 100`,id) : [],
    has.has("practice_action_emails")&&has.has("practice_schedule_actions") ? run(`SELECT e.kind,e.status,e.created_ms AS recorded,b.starts_at
      FROM practice_action_emails e JOIN practice_schedule_actions s ON s.id=e.operation_id AND e.kind=s.kind
      JOIN practice_bookings b ON b.id=s.booking_id
      WHERE b.client_id=? AND e.delivery_mode='live' ORDER BY e.created_ms DESC LIMIT 100`,id) : [],
    has.has("practice_schedule_actions") ? run(`SELECT s.kind,s.status,s.expected_start,s.target_start,s.updated_at,s.booking_id
      FROM practice_schedule_actions s JOIN practice_bookings b ON b.id=s.booking_id
      WHERE b.client_id=? ORDER BY s.updated_at DESC,s.id DESC LIMIT 100`,id) : [],
    run(`SELECT b.id,b.starts_at,p.plan,EXISTS(SELECT 1 FROM practice_payments p WHERE p.booking_id=b.id) AS has_payment
      FROM practice_bookings b JOIN purchases p ON p.id=b.purchase_id WHERE b.client_id=? AND datetime(b.starts_at)>datetime(?) AND b.calendar_status='confirmed'
      ${hasCancellation?"AND b.cancelled_at IS NULL":""} ORDER BY datetime(b.starts_at) LIMIT 1`,id,new Date().toISOString())
  ]);
  let manualVisits=[];
  if(quickBookingEnabled(env)){
    try{
      const changed=quickChangesEnabled(env);
      manualVisits=(await run(`SELECT v.*,v.state AS calendar_status
       FROM practice_manual_visits v WHERE v.client_id=? AND (v.state!='released'${changed?" OR v.cancelled_at IS NOT NULL":""}) ORDER BY v.starts_at DESC LIMIT 100`,id))
       .map(x=>({...x,manual:true,plan:inviteCashLabel(x)||(x.duration_minutes===30?"Complimentary 30-minute massage":"Staff-booked appointment")}));
    }catch{}
  }
  const next=[nextAppointment[0],...manualVisits.filter(v=>v.calendar_status==="confirmed"&&Date.parse(v.starts_at)>Date.now())]
    .filter(Boolean).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))[0];
  const allAppointments=[...bookings,...manualVisits].sort((a,b)=>Date.parse(b.starts_at)-Date.parse(a.starts_at)).slice(0,100);
  if(has.has("practice_manual_visit_intake")){
    const manualAnswers=await run(`SELECT v.id,v.starts_at,i.schema_version,i.visit,i.focus,i.pressure,i.submitted_at
      FROM practice_manual_visits v JOIN practice_manual_visit_intake i ON i.visit_id=v.id WHERE v.client_id=?
      ORDER BY v.starts_at DESC LIMIT 100`,id);
    intake.push(...manualAnswers);
  }
  let visitPayments=null;
  try{visitPayments=await readAppointmentCheckouts(db,id);}catch{}
  const visitPaymentsById=new Map((visitPayments||[]).map(x=>[x.visit_id,x]));
  const checkoutForms=new Map();
  if(visitPayments&&profileTab(req)==="appointments"&&actionsEnabled(env)&&appointmentCheckoutEnabled(env)&&manualVisits.length){
    try{
      const gifts=await giftCoveredVisits(db,id);
      await Promise.all(manualVisits.map(async v=>{
        const block=await appointmentCheckoutForm(req,v,visitPaymentsById.get(v.id),adminWhen,env,gifts.has(v.id));
        if(block)checkoutForms.set(v.id,block);
      }));
    }catch{}
  }
  const intakeByBooking=new Map(intake.map(x=>[x.id,x]));
  const nextIntake=next&&(intakeByBooking.get(next.id)||(!next.manual&&has.has("practice_booking_intake")&&
    (await run("SELECT schema_version,visit,focus,pressure,submitted_at FROM practice_booking_intake WHERE booking_id=?",next.id))[0]));
  const rowActions=new Map(),refundActions=new Map();
  if(profileTab(req)==="billing"&&actionsEnabled(env)&&env.PRACTICE_ADMIN_REFUNDS==="enabled"){
    for(const p of payments){
      const b=bookings.find(b=>b.id===p.id),refunded=refunds.filter(r=>r.payment_key===p.payment_key&&r.stripe_status==="succeeded").reduce((n,r)=>n+r.amount_cents,0);
      if(b&&bookingFormat.test(b.id)&&singlePlan(b.plan)&&p.amount_cents>refunded)
        refundActions.set(p.id,ownerForm("prepare",await signAdminForm(req,{action:"prepare",bookingId:b.id,expectedStart:b.starts_at}),
          '<label>Refund amount (optional) <input name="amount" inputmode="decimal" placeholder="Full remaining"></label> <button name="kind" value="refund">Review refund</button>'));
    }
  }
  if(profileTab(req)==="appointments"&&actionsEnabled(env)){
    const contact=await loadContact(db,"client",id);
    for(const b of allAppointments){
      const form=await confirmationResendForm(req,client,b,contact);
      if(form)rowActions.set(b.id,form);
    }
  }
  let prepaid=[];
  try{
    prepaid=await run(`SELECT p.plan,p.sessions,b.starts_at,b.cancelled_at,p.id,p.sessions+COALESCE(SUM(l.delta),0) AS remaining
      FROM purchases p JOIN practice_bookings b ON b.purchase_id=p.id JOIN practice_payments pay ON pay.booking_id=b.id
      LEFT JOIN session_ledger l ON l.purchase_id=p.id
      WHERE p.client_id=? AND p.plan IN ('3-full','6-full','12-full','short-6-full') GROUP BY p.id ORDER BY b.starts_at DESC LIMIT 30`,id);
  }catch{}
  try{prepaid.push(...await legacyCreditsForClient(db,id));}catch{}
  try{prepaid.push(...await topupsForClient(db,id));}catch{}
  let comm=null,commRows=[],textConsent="";
  if(!communicationsOn(env))client.phone=(await clientPhoneOverride(db,id))?.phone||null;
  if(communicationsOn(env)){
    try{comm=await loadContact(db,"client",id);if(comm&&profileTab(req)==="activity")commRows=await communicationHistory(db,comm);if(comm&&profileTab(req)==="overview"){await ensureCommunicationSchema(db);textConsent=await clientAppointmentTextConsent(db,comm);}}catch{}
  }
  const fullIntakeRows=["intake","plan"].includes(profileTab(req))?await readFullIntakes(db,id):[];
  const planHref=r=>base+"/plan-of-care/"+encodeURIComponent(r.id);
  const fullIntakeCopies=profileTab(req)==="intake"?renderFullIntakes(fullIntakeRows,{esc,when:profileTime,planHref,openNewest:true}):"";
  const promoFit=["overview","intake"].includes(profileTab(req))?promoFitHtml((await readPromoFits(db,id)).get(id)):"";
  const planOfCareLinks=profileTab(req)==="plan"?fullIntakeRows.map(r=>'<li><strong>Plan of Care</strong> · from intake '+esc(profileTime(r.submitted_at))+' · <a class="primary" target="_blank" rel="noopener" href="'+esc(planHref(r))+'">Open deck</a></li>').join(""):"";
  const fullIntakeOnFile=(await fullIntakeClients(db)).has(id);
  return renderClientProfile(req,client,{fullIntakeOnFile,promoFit,checkoutForms,visitPaymentsById,fullIntakeCopies,planOfCareLinks,comm,commRows,textConsent,next,nextIntake,bookings:allAppointments,intakeByBooking,base,prepaid,storage:has.has("practice_booking_intake"),
    payments,refunds,scheduleHistory,rowActions,refundActions,manualIntakeEnabled:has.has("practice_manual_visit_intake"),emails:[...confirmationEmails,...refundEmails,...scheduleEmails]});
}
const refundLabel=x=>({succeeded:"Succeeded",pending:"Pending",requires_action:"Needs Stripe review",failed:"Failed",canceled:"Canceled"})[x.stripe_status]||(x.attempted_ms?"Needs Stripe review":"Not submitted");
const scheduleLabel=x=>({completed:"Completed",pending:"Needs verification",rejected:"Rejected"})[x.status]||"Unknown";
const recordedMs=t=>typeof t==="number"?t:Date.parse(t?.replace(" ","T")+(t?.includes(" ")?"Z":""))||0;
const profileSection=(title,body)=>`<section class="client-section"><h2>${title}</h2>${body}</section>`;
function renderBilling(payments,refunds,refundActions=new Map()){
  const matched=new Set();
  const refundLine=x=>`<li><span class="money">${esc(profileMoney(x.amount_cents,x.currency))}</span> · ${esc(refundLabel(x))} · ${esc(profileTime(x.created_ms))}</li>`;
  const list=payments.map(p=>{
    const related=refunds.filter(r=>p.payment_key===r.payment_key&&p.currency===r.currency);
    related.forEach(x=>matched.add(x));
    const refunded=related.filter(r=>r.stripe_status==="succeeded").reduce((n,r)=>n+r.amount_cents,0);
    const amount=n=>`<span class="money">${esc(profileMoney(n,p.currency))}</span>`;
    return `<li><strong>${esc(PLANS[p.plan]?.name||p.plan)}</strong> · ${esc(profileTime(p.starts_at))}<br>
      Paid ${amount(p.amount_cents)}${related.length?` · Refunded ${amount(refunded)} · Net paid ${amount(p.amount_cents-refunded)}`:""}
      ${related.length?`<ul>${related.map(refundLine).join("")}</ul>`:""}${refundActions.get(p.id)||""}</li>`;
  });
  const unmatched=refunds.filter(x=>!matched.has(x));
  return profileSection("Billing",`${list.length?`<ul class="record-list">${list.join("")}</ul>`:"<p>No paid checkouts recorded.</p>"}
    ${unmatched.length?`<h3>Refunds without a matching charge in this view</h3><ul>${unmatched.map(refundLine).join("")}</ul>`:""}
    <p class="muted">Only transactions recorded here appear. Check Stripe for payments or refunds outside this portal.</p>`);
}
function renderActivity(history,emails){
  const rows=[...history.map(x=>{
    const when=profileTime(x.expected_start);
    const title=x.kind==="cancel"?"Cancellation":"Reschedule";
    return {time:x.updated_at,title:`${title} · ${when}${x.target_start?" → "+profileTime(x.target_start):""} · ${scheduleLabel(x)}`,provider:"Google Calendar scheduling record"};
  }),...emails.map(x=>({time:x.recorded,title:`${profileEmailKind[x.kind]||"Transactional notice"} · ${emailProfileStatus[x.status]||"Unknown"}`,
    provider:`Resend transactional email · Appointment: ${profileTime(x.starts_at)}`}))].sort((a,b)=>recordedMs(b.time)-recordedMs(a.time)).slice(0,100);
  return profileSection("Activity",rows.length?`<ul class="record-list">${rows.map(r=>`<li><details><summary>${esc(profileTime(r.time))} · ${esc(r.title)}</summary><p class="muted">${esc(r.provider)}<br>Recorded ${esc(profileTime(r.time))}</p></details></li>`).join("")}</ul>`:"<p>No recorded booking changes or transactional messages.</p>");
}
function renderIntake(req,client,visit,{base,storage,demo=false}){
  const from=new URL(req.url).searchParams.get("from");
  const embedded=!demo&&new URL(req.url).searchParams.get("panel")==="client"&&req.headers.get("Sec-Fetch-Dest")==="iframe"&&req.headers.get("Sec-Fetch-Site")==="same-origin";
  const today=from==="today"&&!demo&&!embedded;
  const tab=from==="overview"?"overview":"appointments";
  const back=today?"/admin/appointments#today":profileUrl(base,tab);
  const [label,heading]=today?["Today","Today"]:[profileTabs[tab],client.name];
  const answers=visit.schema_version===1
    ? `<p class="muted">Submitted ${esc(profileTime(visit.submitted_at))} · Form version 1</p><dl class="intake-list">${intakeV1.map(([key,q,labels])=>`<dt>${esc(q)}</dt><dd>${esc(Object.hasOwn(labels,visit[key])?labels[visit[key]]:"No answer provided")}</dd>`).join("")}</dl>`
    : `<p>${!storage?"Intake storage is not connected yet.":visit.schema_version?"This form version cannot be displayed here.":"Intake pending. No intake submitted for this appointment."}</p>`;
  return practiceHtml(`<p><a href="${back}">← Back to ${esc(label)}</a></p>
    ${demo?'<p class="muted">Demo record · Fictional data.</p>':""}
    <h1>Client intake</h1><p>${esc(client.name)} · ${esc(profileTime(visit.starts_at))}</p><section aria-label="Answers for ${esc(heading)}"><h2>Visit answers</h2>${answers}</section>`,200,"clients","",embedded?{embedded:true,css:clientProfileEmbedCss}:{});
}
function renderClientProfile(req,client,{next,nextIntake,bookings,intakeByBooking,base,storage,demo=false,payments,refunds,scheduleHistory,emails,prepaid=[],rowActions=new Map(),refundActions=new Map(),manualIntakeEnabled=false,comm=null,commRows=[],textConsent="",promoFit="",fullIntakeOnFile=false,fullIntakeCopies="",planOfCareLinks="",checkoutForms=new Map(),visitPaymentsById=new Map()}){
  const tab=profileTab(req);
  const embeddedClient=!demo&&new URL(req.url).searchParams.get("panel")==="client"&&req.headers.get("Sec-Fetch-Dest")==="iframe"&&req.headers.get("Sec-Fetch-Site")==="same-origin";
  const tabs=Object.entries(profileTabs).map(([key,label])=>`<a href="${profileUrl(base,key)}"${tab===key?' aria-current="page"':''}>${label}</a>`).join("");
  const notice=demo
    ? '<p class="muted">Demo record · Fictional data.</p>'
    : '<p class="muted">Shows up to 100 recent records per section. Card details and mailbox messages are not shown.</p>';
  const appointment=(x,from)=>{
    const submitted=intakeByBooking.has(x.id);
    const intakeStatus=submitted?"Intake submitted":x.manual?(manualIntakeEnabled?"Intake pending":"Not collected"):!storage?"Intake unavailable":"Intake pending";
    const state=x.cancelled_at?"Canceled":x.calendar_status==="confirmed"?"Confirmed":"Needs calendar review";
    const visitPayment=visitPaymentsById.get(x.id);
    const paid=payments.find(p=>p.id===x.id)||(visitPayment?.status==="paid"?{...visitPayment,currency:"usd"}:null), change=scheduleHistory.find(h=>h.booking_id===x.id&&h.status==="completed");
    const history=change?`<br><span class="muted">${change.kind==="cancel"?"Canceled":"Moved from "+esc(profileTime(change.expected_start))}</span>`:"";
    return `<tr id="client-appointment-${esc(x.id)}"><td data-label="Appointment"><strong>${demo?esc(profileTime(x.starts_at)):`<a href="${profileUrl(base,"appointments")}#client-appointment-${esc(x.id)}" data-client-appointment="${esc(x.id)}" data-client-name="${esc(client.name)}">${esc(profileTime(x.starts_at))}</a>`}</strong><br>${esc(visitPayment?.status==="paid"?manualVisitMinutes(x)+"-minute massage":PLANS[x.plan]?.name||x.plan||"Appointment")}</td>
      <td data-label="Status"><span class="tag">${state}</span>${history}</td>
      <td data-label="Payment">${paid?`${paid.refunded_cents===paid.amount_cents?"Refunded":"Paid"} ${esc(profileMoney(paid.amount_cents,paid.currency))}${paid.refunded_cents>0&&paid.refunded_cents<paid.amount_cents?" · Partly refunded":""}`:x.package_id?"Package credit":"No payment recorded"}</td>
      <td data-label="Intake">${submitted?`<a href="${intakeHref(base,x.id,from)}" aria-label="View intake for ${esc(profileTime(x.starts_at))}">View intake</a>`:fullIntakeOnFile?`<a href="${profileUrl(base,"intake")}">View intake</a>`:esc(intakeStatus)}</td>
      ${demo?"":`<td data-label="Actions">${rowActions.get(x.id)||"—"}${checkoutForms.get(x.id)||""}</td>`}</tr>`;
  };
  const paidPackages=prepaid.length?profileSection("Prepaid packages",`<ul>${prepaid.map(p=>`<li>${["legacy-90","legacy-60"].includes(p.plan)?"Imported "+serviceMinutes(p.plan)+"-minute package":esc(PLANS[p.plan]?.name||topupName(p.plan)||p.plan)} · ${esc(p.remaining)} credits after recorded reservations${["legacy-90","legacy-60"].includes(p.plan)?" · Legacy credits; expiration not recorded":p.paid_at?" · Bought in the client portal "+esc(profileTime(p.paid_at))+(p.state==="active"?"":" · Paused: refunded or disputed in Stripe"):" · First appointment: "+esc(profileTime(p.starts_at))+(p.cancelled_at?" (canceled; review credits)":"")}</li>`).join("")}</ul><p class="muted">Confirm usage and any refunds before redeeming subsequent sessions.</p>`):"";
  const summary=nextIntake?.schema_version===1
    ? `<dl class="intake-list">${intakeV1.map(([key,,labels],i)=>`<dt>${["Visit type","Stated goal","Pressure preference"][i]}</dt><dd>${esc(Object.hasOwn(labels,nextIntake[key])?labels[nextIntake[key]]:"No answer provided")}</dd>`).join("")}</dl>`:"";
  const records=tab==="intake"?[...intakeByBooking.values()].sort((a,b)=>recordedMs(b.submitted_at)-recordedMs(a.submitted_at)).slice(0,100):[];
  const intakeCopies=records.map(r=>{
    const stamp=profileTime(r.starts_at||bookings.find(v=>v.id===r.id)?.starts_at);
    const answers=r.schema_version===1?'<dl class="intake-list">'+intakeV1.map(([k,q,labels])=>'<dt>'+esc(q)+'</dt><dd>'+esc(Object.hasOwn(labels,r[k])?labels[r[k]]:"No answer provided")+'</dd>').join("")+'</dl>':"<p>This form version cannot be displayed here.</p>";
    return '<li><details><summary>'+esc(stamp)+'</summary><p class="muted">Submitted '+esc(profileTime(r.submitted_at))+'</p>'+answers+'</details></li>';
  }).join("");
  const content={
    plan:profileSection("Plan of Care",planOfCareLinks?'<p class="muted">Each deck is a Google Slides file filled in from an intake form.</p><ul class="record-list">'+planOfCareLinks+'</ul>':"<p>No Plan of Care yet. One appears here when the client submits the intake form.</p>"),
    intake:(promoFit?profileSection("Promo questions",promoFit):"")+profileSection("Submitted intake forms",(fullIntakeCopies||intakeCopies)?'<ul class="record-list">'+fullIntakeCopies+intakeCopies+'</ul>':"<p>No intake forms submitted yet.</p>"),
    overview:(next?profileSection("Next appointment",`<p><strong>${esc(profileTime(next.starts_at))}</strong> · ${esc(PLANS[next.plan]?.name||next.plan||"Appointment")} · <span class="tag">Confirmed</span></p>
       <p><b>Payment:</b> ${next.has_payment?"Paid checkout recorded":next.package_id?"Package credit":"No paid checkout recorded here"}.</p>
       <p><b>Intake:</b> ${nextIntake||fullIntakeOnFile?"Submitted":!storage?"Intake storage is not connected yet":"Intake pending"}.</p>${summary}
       ${nextIntake?`<a class="primary" href="${intakeHref(base,next.id,"overview")}">View intake</a>`:fullIntakeOnFile?`<a class="primary" href="${profileUrl(base,"intake")}">View intake</a>`:""}${demo?"":next.manual?'<a href="/admin#quick-booking">Open scheduling</a>':`<a href="/admin/appointments#booking-${encodeURIComponent(next.id)}">Manage appointment</a>`}`)
       :profileSection("Next appointment","<p>No upcoming appointment.</p>"))+(promoFit?profileSection("Promo questions",promoFit):"")+(textConsent?profileSection("Text messages",textConsent):""),
    appointments:profileSection("Appointments",bookings.length?`<table class="booking-records" role="table"><thead><tr><th scope="col">Appointment</th><th scope="col">Status</th><th scope="col">Payment</th><th scope="col">Intake</th>${demo?"":'<th scope="col">Actions</th>'}</tr></thead><tbody>${bookings.map(x=>appointment(x,"appointments")).join("")}</tbody></table>`:"<p>No appointments recorded.</p>"),
    billing:renderBilling(payments,refunds,refundActions)+paidPackages+
      ([...visitPaymentsById.values()].some(p=>p.status==="paid")?profileSection("Appointment payments",'<ul class="record-list">'+[...visitPaymentsById.values()].filter(p=>p.status==="paid").map(p=>'<li><strong>'+esc(profileMoney(p.amount_cents,"usd"))+'</strong> · '+esc(profileTime(p.starts_at))+
        (/^pi_[a-zA-Z0-9]+$/.test(p.stripe_intent_id||"")?' · <a target="_blank" rel="noopener noreferrer" href="https://dashboard.stripe.com/payments/'+esc(p.stripe_intent_id)+'">View in Stripe</a>':isCashPayment(p)?" · Cash":"")+'</li>').join("")+'</ul>'):""),
    activity:(comm?profileSection("Calls, texts, and emails",renderCommunications(commRows,adminWhen).replace("<h2>Communication activity</h2>","")):"")+renderActivity(scheduleHistory,emails),
  };
  const resendUI=tab==="appointments"&&!demo?{css:confirmationResendCss,script:confirmationResendScript}:textConsent?{script:appointmentTextConsentScript}:{};
  if(embeddedClient)return practiceHtml(content[tab],200,"clients","",{...resendUI,embedded:true,css:clientProfileEmbedCss+appointmentCheckoutCss+(resendUI.css||"")});
  return practiceHtml(`<p><a href="/admin/clients" data-resume-clients>← All clients</a></p><h1 class="client-name">${esc(client.name)}</h1><p>${comm?contactLink("client",client.id,client.email,"email")+(comm.phone?" · "+contactLink("client",client.id,comm.phone):""):esc(client.email)+(client.phone?" · "+esc(client.phone):"")}</p>${notice}
    <nav class="profile-nav" aria-label="Client record">${tabs}</nav>${content[tab]}`,200,"clients","",{...resendUI,clientCommunications:Boolean(comm)});
}
function demoClientProfile(req,bookingId){
  if(!clientReadOnly(req))return practiceHtml("<p>Method not allowed.</p>",405);
  const date=(days,hour=19)=>{const x=new Date();x.setUTCDate(x.getUTCDate()+days);x.setUTCHours(hour,0,0,0);return x.toISOString();};
  const client={name:"Demo client",email:"demo@example.invalid"},base="/admin/demo-client";
  const next={id:"demo-upcoming",starts_at:date(7),plan:"single",calendar_status:"confirmed",has_payment:1};
  const past={id:"demo-prior",starts_at:date(-7),plan:"single",calendar_status:"confirmed",cancelled_at:date(-8)};
  const intake={...next,schema_version:1,visit:"first",focus:"movement",pressure:"medium",submitted_at:date(-1)};
  if(bookingId) {
    const visit=bookingId===next.id?intake:bookingId===past.id?past:null;
    return visit?renderIntake(req,client,visit,{base,storage:true,demo:true}):clientNotFound();
  }
  return renderClientProfile(req,client,{next,nextIntake:intake,bookings:[next,past],intakeByBooking:new Map([[next.id,intake]]),base,storage:true,demo:true,
    payments:[{id:next.id,payment_key:"demo",amount_cents:25000,currency:"usd",plan:"single",starts_at:past.starts_at}],
    refunds:[{payment_key:"demo",amount_cents:25000,currency:"usd",stripe_status:"succeeded",created_ms:Date.parse(date(-8)),starts_at:past.starts_at}],
    scheduleHistory:[{kind:"reschedule",status:"completed",expected_start:date(7,17),target_start:next.starts_at,updated_at:date(-1)}],
    emails:[{kind:"reschedule",status:"accepted",recorded:date(-1),starts_at:next.starts_at}]});

}

async function adminAddLead(req,env){
  if(!leadGateEnabled(env))return practiceHtml("<h1>Add lead</h1><p>Lead storage isn’t available.</p>",503,"leads");
  async function form(d={},notice="",status=200){
    const proof=await signAdminForm(req,{action:"lead-add",id:d.id||crypto.randomUUID()});
    const field=(name,label,type,max,required=true)=>`<p><label>${label} <input name="${name}" type="${type}" value="${esc(d[name]||"")}"${required?" required":""} maxlength="${max}"></label></p>`;
    const source=d.source||"admin-manual";
    const sources=`<p><label>Source <select name="source">${ADMIN_LEAD_SOURCES.map(([k,l])=>`<option value="${k}"${k===source?" selected":""}>${esc(l)}</option>`).join("")}</select></label></p>`;
    return practiceHtml(`<p><a href="/admin/leads">← Leads</a></p><h1>Add lead</h1><section><p>Save contact details only. No appointment, message, or payment will be created. Facebook and Instagram leads only need a name. Instagram leads also need their profile URL and go to the Instagram funnel, not B2C.</p>
      ${notice?`<p role="alert">${esc(notice)}</p>`:""}<form action="/admin/leads/new" method="post"><input type="hidden" name="proof" value="${esc(proof)}">
      ${sources}${field("first","First name","text",39)}${field("last","Last name","text",39)}${field("email","Email","email",120,false)}${field("phone","Phone number","tel",30,false)}${field("facebook_url","Facebook URL (optional)","url",200,false)}${field("instagram_url","Instagram URL (optional)","url",200,false)}
      <button>Save lead</button></form></section>`,status,"leads");
  }
  if(req.method==="GET"||req.method==="HEAD")return form({source:new URL(req.url).searchParams.get("source")||""});
  if(!safeAdminPost(req,LIVE_ORIGIN)||Number(req.headers.get("Content-Length")||0)>8192)return ownerFailure("Lead form not available.",403);
  const raw=await req.text();
  if(raw.length>8192)return ownerFailure("Lead form is too long.",413);
  const f=new URLSearchParams(raw),review=await verifyAdminForm(req,f.get("proof"),"lead-add");
  if(!review)return form({},"That form expired. Review the details and try again.",400);
  const d={id:review.id,source:f.get("source")||"admin-manual",first:f.get("first"),last:f.get("last"),email:f.get("email")||"",phone:f.get("phone")||"",facebook_url:f.get("facebook_url")||"",instagram_url:f.get("instagram_url")||""};
  const lead=parseAdminLead(d,bookingPhone);
  if(!lead)return form(d,d.source==="admin-manual"?"Enter a first and last name, valid email, and valid phone number. Facebook and Instagram links are optional.":"Enter a first and last name. Email, phone, Facebook and Instagram links are optional but must be valid if added.",400);
  try{
    if(["admin-instagram","admin-instagram-engaged"].includes(lead.source)){
      if(!lead.instagram_url)return form(d,"Instagram leads need the Instagram profile URL.",400);
      const done=await addInstagramLeads(env.PRACTICE_DB,[lead]);
      if(!done)return form(d,"Enter a valid Instagram profile URL.",400);
      return new Response(null,{status:303,headers:{...adminHeaders,Location:"/admin/leads/instagram?view=kanban"}});
    }
    if(!await insertBookingLead(env.PRACTICE_DB,lead))return form({},"This form was already used. Open a new lead form to add another person.",409);
    return new Response(null,{status:303,headers:{...adminHeaders,Location:pipelinesOn(env)?(FACEBOOK_SOURCES.includes(lead.source??d.source)?facebookUrl():leadUrl("b2c")):"/admin/leads"}});
  }catch{return form(d,"The lead couldn’t be saved. Try again.",503);}
}
const pipelinesOn=env=>env.PRACTICE_LEAD_PIPELINES==="enabled"&&Boolean(env.PRACTICE_DB);
const pipelinePretty={
     product:l=>{const p=Object.hasOwn(PLANS,l.plan)?PLANS[l.plan]:null;return p? p.name+" · "+p.label+" · "+p.amount+(p.installments>1?" each":""):({"browse":"Undecided","discovery-call":"Free 15-minute discovery call","course-waitlist":"Low back and hip course waitlist","6-choice":"6 sessions · payment option not selected","12-choice":"12 sessions · payment option not selected","gift-250":"$250 gift card","gift-500":"$500 gift card","gift-750":"$750 gift card"})[l.plan]||l.plan;},
     source:l=>adminSourceLabel(l.entry_cta)||entryOption(l.entry_cta)?.[0]||"Checkout form",
     time:l=>l.starts_at?adminWhen(l.starts_at):"Not selected",
     activity:l=>{const stamp=String(l.created_at||"").replace(" ","T");return stamp?adminWhen(/Z|[+-]\d\d:\d\d$/.test(stamp)?stamp:stamp+"Z"):"";},
   };

async function pipelinePage(req,env,u){
 const facebook=u.pathname.startsWith("/admin/leads/facebook");
 const segment=facebook?"b2c":segmentOf(u.searchParams.get("segment")),view=facebook&&u.searchParams.get("view")!=="list"?"kanban":viewOf(u.searchParams.get("view")), active=facebook?"leads-facebook":"leads-"+segment;
 const home=facebook?facebookUrl(view):leadUrl(segment,view), label=facebook?"Facebook":segment.toUpperCase();
 const db=env.PRACTICE_DB;
 const redirect=()=>new Response(null,{status:303,headers:{...adminHeaders,Location:home}});
 const page=(msg,status)=>practiceHtml('<h1>Leads</h1><p>'+esc(msg)+'</p><a href="'+home+'">Back to '+label+'</a>',status,active);
 async function readForm(){
   if(!safeAdminPost(req,LIVE_ORIGIN)||Number(req.headers.get("Content-Length")||0)>8192)return null;
   const raw=await req.text();
   return raw.length<=8192?new URLSearchParams(raw):null;
 }
 if(u.pathname==="/admin/leads/new"){
   if(segment==="b2c")return adminAddLead(req,env);
   const renderAdd=async(d={},notice="",status=200)=>{
     const proof=await signAdminForm(req,{action:"lead-pipeline-add",view,id:d.id||crypto.randomUUID()});
     const field=(n,label,max,type="text",required=false)=>'<p><label>'+label+' <input name="'+n+'" type="'+type+'" maxlength="'+max+'" value="'+esc(d[n]||"")+'"'+(required?" required":"")+'></label></p>';
     return practiceHtml('<p><a href="'+leadUrl(segment,view)+'">Back to B2B leads</a></p><h1>Add B2B lead</h1><section>'
       +(notice?'<p role="alert">'+esc(notice)+'</p>':'')+'<form action="/admin/leads/new?segment=b2b&amp;view='+view+'" method="post"><input type="hidden" name="proof" value="'+esc(proof)+'">'
       +field("name","Contact name",80,"text",true)+field("company","Company",120,"text",true)+field("email","Email",120,"email")+field("phone","Phone number",30,"tel")+field("facebook_url","Facebook URL (optional)",200,"url")+field("instagram_url","Instagram URL (optional)",200,"url")
       +'<button>Save B2B lead</button></form></section>',status,active);
   };
   if(["GET","HEAD"].includes(req.method))return renderAdd();
   if(req.method!=="POST")return page("Method not allowed.",405);
   const f=await readForm(), p=f&&await verifyAdminForm(req,f.get("proof"),"lead-pipeline-add");
   if(!p||p.view!==view)return page("This form expired. Open a new form and try again.",403);
   const data=Object.fromEntries(f), parsed=parseBusinessLead(data);
   if(!parsed)return renderAdd({...data,id:p.id},"Enter a contact name and company, and check any email, phone, Facebook or Instagram link.",400);
   try{return await addBusinessLead(db,p.id,parsed)?redirect():page("The form was already saved.",409);}
   catch{return renderAdd({...data,id:p.id},"Could not save the B2B lead. Try again.",503);}
 }
 if(req.method==="POST"){
   const f=await readForm(), p=f&&await verifyAdminForm(req,f.get("proof"),"lead-pipeline-move");
   if(!p||p.segment!==segment||p.view!==view)return page("This form expired. Reopen the view and try again.",403);
   try{return await movePipelineLead(db,{segment,id:p.id,stage:f.get("stage"),revision:p.revision,creditFrom:view==="kanban"?p.from:undefined})?redirect():page("That stage can’t be changed or the lead was updated. Reopen the view.",409);}
   catch{return page("Could not move the lead. Try again.",503);}
 }
 if(!["GET","HEAD"].includes(req.method))return page("Method not allowed.",405);
 try{
   const raw=segment==="b2b"?await businessLeads(db,-1):leadCaptureReady(env)?await checkoutLeads(db,leadGateEnabled(env),true,-1):[];
   let rows=await pipelineRows(db,segment,raw);
   if(segment==="b2b"&&communicationsOn(env)){
     try{await ensureCommunicationSchema(db);const sent=await coffeeStatuses(db);rows=rows.map(r=>({...r,coffee:sent.get(r.id)||""}));}catch{}
   }
   if(segment==="b2c")rows=groupConsumerLeads(rows).filter(row=>!row.activity.some(isInstagramLead)&&row.activity.some(isFacebookLead)===facebook);
   const paged=leadPage(rows,req);rows=paged.rows;
   const stageNames={cold:"Cold leads",new:NEW_LABEL,past:"Past clients",social:"Liked or commented",engaged:"Engaged",contacted:"Contacted",conversation:"In conversation",checkout:"Checkout started",paid:"Paid",won:"Won",closed:"Not moving forward"};
   const board=await leadArchiveBoard(req,db,rows,r=>({...r,kind:segment,source:label,stage:stageNames[r.stage],back:home}));
   rows=board.rows;
   const auth=new Map(await Promise.all(rows.filter(r=>r.stage!=="paid").map(async r=>[r.id,await signAdminForm(req,{action:"lead-pipeline-move",segment,view,id:r.id,revision:r.revision,from:r.stage})])));
   return practiceHtml(renderPipelines({segment,view,rows,auth,pretty:pipelinePretty,communication:communicationsOn(env),channel:facebook?"facebook":"",archiveLink:archiveLeadLink(board.archive,req)+paged.nav,prepared:true}),200,active,"",{script:pipelineScript+(facebook?"\n"+draftCopyScript:""),leadTools:communicationsOn(env)});
 }catch{console.error("Lead pipelines unavailable");return page("Lead records are temporarily unavailable.",503);}
}

async function checkoutLeadsPage(req,env) {
  if (!["GET","HEAD"].includes(req.method)) return practiceHtml("<h1>Method not allowed</h1>",405,"leads");
  if (!leadCaptureReady(env)) return practiceHtml("<h1>Leads</h1><p>Checkout lead capture is off.</p>",200,"leads");
  try {
    const format=(l)=>{
      const p=Object.hasOwn(PLANS,l.plan)?PLANS[l.plan]:null;
      return p?`${p.name} · ${p.label} · ${p.amount}${p.installments>1?" each":""}`:({"browse":"Undecided","discovery-call":"Free 15-minute discovery call","course-waitlist":"Low back and hip course waitlist","6-choice":"6 sessions · payment option not selected","12-choice":"12 sessions · payment option not selected","gift-250":"$250 gift card","gift-500":"$500 gift card","gift-750":"$750 gift card"})[l.plan]||l.plan;
    };
    const leads=await checkoutLeads(env.PRACTICE_DB,leadGateEnabled(env));
    const rows=leads.map(l=>`<tr><td>${esc(l.name)}</td><td>${esc(l.email)}</td><td class="money">${esc(l.phone)}</td><td>${esc(format(l))}</td><td>${esc(adminSourceLabel(l.entry_cta)||entryOption(l.entry_cta)?.[0]||"Checkout form")}</td><td>${esc(l.starts_at?adminWhen(l.starts_at):"Not selected")}</td><td>${esc(l.status)}</td></tr>`).join("");
    return practiceHtml(`<h1>Leads</h1>${leadGateEnabled(env)?'<p><a class="primary" href="/admin/leads/new">Add lead</a></p>':""}<p>Leads from the last 30 days, plus all Facebook and Instagram leads. The product reflects what they picked, not what they paid for.</p>
      <div class="table-scroll" tabindex="0" aria-label="Checkout leads"><table><thead><tr><th scope="col">Client Name</th><th scope="col">Email</th><th scope="col">Phone Number</th><th scope="col">Selected product</th><th scope="col">Entry point</th><th scope="col">Selected time</th><th scope="col">Status</th></tr></thead><tbody>${rows||'<tr><td colspan="7">No checkout leads yet.</td></tr>'}</tbody></table></div>`,200,"leads");
  } catch { console.error("Checkout lead view unavailable"); return practiceHtml("<h1>Leads</h1><p>Checkout lead records are temporarily unavailable.</p>",503,"leads"); }
}

async function referralsAdmin(req,env){
  const active="referrals", db=env.PRACTICE_DB;
  if(!referralsOn(env))return practiceHtml("<h1>Referrals</h1><p>Referral registration is disabled.</p>",200,active);
  if(req.method==="POST"){
    if(!safeAdminPost(req,LIVE_ORIGIN)||Number(req.headers.get("Content-Length")||0)>4500)return practiceHtml("<h1>Referrals</h1><p>Action unavailable.</p>",403,active);
    const raw=await req.text();if(raw.length>4500)return practiceHtml("<h1>Referrals</h1><p>Form too long.</p>",413,active);
    const f=new URLSearchParams(raw), op=f.get("op");
    const proof=await verifyAdminForm(req,f.get("proof"),"referral-"+op);
    const done=(text,status=200)=>practiceHtml('<h1>Referrals</h1><p>'+esc(text)+'</p><p><a href="/admin/referrals">Back to Referrals</a></p>',status,active);
    if(!proof||f.get("confirm")!=="yes")return done("Confirm the exact action before submitting.",400);
    if(op==="redeem"){
      const units=Number(f.get("units")), kind=f.get("kind"), note=clean(f.get("note"),120);
      return await useReferralReward(db,proof.opId,proof.code,kind,units,note)
        ?done("Reward use recorded. No appointment or payment was changed."):done("Could not record the reward. Check the balance, note, and reward type.",409);
    }
    if(!["award","invite"].includes(op))return done("Action unavailable.",400);
    const visit=await visitForOwner(db,proof.bookingId);
    if(!visit)return done("This visit is not eligible. Check its payment, time and status.",409);
    if(op==="award"){
      try{
        const intent=await stripe(env,"payment_intents/"+visit.stripe_intent_id+"?expand%5B%5D=latest_charge");
        if(!fullyPaidUnrefunded(intent,visit.amount_cents))return done("The payment isn’t fully paid and unrefunded. No credit was issued.",409);
        return await awardReferral(db,visit.id)?done("The referrer earned one $50 reward. No email was sent."):done("No new reward was issued. It may already be credited or not a first paid booking.",409);
      }catch{return done("Could not verify the payment. No credit was issued.",503);}
    }
    if(!resendReady(env.RESEND_API_KEY))return done("Email sending is not configured.",503);
    if(!await claimReferralInvite(db,visit.id))return done("An invitation was already attempted for this booking. No duplicate was sent.",409);
    try{
      const id=await sendMail(env,"practice-referral-invite/"+visit.id,{to:visit.email,subject:"Know someone who’d love a massage?",
        text:"Hi "+firstName(visit.name)+",\n\nThanks for coming in. If you know someone in Portland who’d enjoy a massage, you can get a personal referral link here: "+LIVE_ORIGIN+"/refer/\n\nWhen a new client books through your link and completes their first paid visit, you earn $50 toward a future massage. The referral page explains all reward options.\n\nMason"});
      await finishReferralInvite(db,visit.id,"accepted",id);
      return done("The email provider accepted the post-visit referral invitation.");
    }catch{await finishReferralInvite(db,visit.id,"needs_review").catch(()=>{});return done("Delivery needs review. To avoid a duplicate, it will not retry automatically.",503);}
  }
  if(!["GET","HEAD"].includes(req.method))return practiceHtml("<h1>Referrals</h1>",405,active);
  try{
    const dash=await referralDashboard(db);
    const form=(op,proof,fields,label)=>'<form action="/admin/referrals" method="post"><input type="hidden" name="op" value="'+esc(op)+'"><input type="hidden" name="proof" value="'+esc(proof)+'">'+fields+'<label><input type="checkbox" name="confirm" value="yes" required> I confirm</label> <button>'+esc(label)+'</button></form>';
    const people=await Promise.all(dash.people.map(async p=>{
      const proof=await signAdminForm(req,{action:"referral-redeem",code:p.code,opId:crypto.randomUUID().replaceAll("-","")});
      const controls=p.available>0?form("redeem",proof,'<label>Reward <select name="kind"><option value="credit">Credit applied</option><option value="upgrade">30-minute upgrade arranged</option></select></label> <label>Rewards used <input name="units" type="number" min="1" max="'+Math.min(5,p.available)+'" value="1" required></label> <label>Booking or receipt reference <input name="note" maxlength="120" required></label> ','Record reward used'):"";
      return '<tr><td>'+esc(p.name)+'<br><a href="mailto:'+esc(p.email)+'">'+esc(p.email)+'</a></td><td>'+p.available+' available · $'+(p.available*50)+'</td><td><a href="/book/?ref='+esc(p.code)+'">Share link</a></td><td>'+controls+'</td></tr>';
    }));
    const visits=await Promise.all(dash.visits.map(async v=>{
      const proof=await signAdminForm(req,{action:"referral-award",bookingId:v.booking_id});
      const controls=v.earned_at?"Credit recorded":v.cancelled_at?"Canceled":form("award",proof,"","Confirm attended and award $50");
      return '<tr><td>'+esc(v.client)+'</td><td>'+esc(v.referrer)+'</td><td>'+esc(adminWhen(v.starts_at))+'</td><td>'+controls+'</td></tr>';
    }));
    const invites=await Promise.all(dash.recent.map(async v=>{
      const proof=await signAdminForm(req,{action:"referral-invite",bookingId:v.id});
      return '<tr><td>'+esc(v.name)+'</td><td>'+esc(adminWhen(v.starts_at))+'</td><td>'+(v.state?esc(v.state):form("invite",proof,"","Confirm attended and send invite"))+'</td></tr>';
    }));
    const table=(heads,rows)=>'<div class="table-scroll"><table><thead><tr>'+heads.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+(rows.join('')||'<tr><td colspan="'+heads.length+'">No records yet.</td></tr>')+'</tbody></table></div>';
    return practiceHtml('<h1>Referrals</h1><p><a href="/refer/">Public referral signup</a></p><section><h2>Pending and earned referrals</h2><p>Confirm only after the referred client attended. Stripe is checked before a credit is issued.</p>'+table(["Client","Referrer","Appointment","Reward"],visits)+'</section><section><h2>Balances</h2><p>Arrange and apply the reward first, then record its use here. This does not reserve calendar time or change a charge.</p>'+table(["Referrer","Balance","Personal link","Record use"],people)+'</section><section><h2>Post-visit invitations</h2><p>Send an invitation only after the client attended. Nothing sends automatically.</p>'+table(["Client","Appointment","Invitation"],invites)+'</section>',200,active);
  }catch{console.error("Referral dashboard unavailable");return practiceHtml("<h1>Referrals</h1><p>Referral records are temporarily unavailable.</p>",503,active);}
}

const communicationsOn=e=>e.PRACTICE_COMMUNICATIONS==="enabled"&&Boolean(e.PRACTICE_DB);
async function adminContact(req,env,u){
  if(!communicationsOn(env))return reply({error:"Communication tools are not enabled."},404);
  if(!["GET","HEAD","POST"].includes(req.method))return reply({error:"Method not allowed."},405);
  if(req.method==="POST"&&(req.headers.get("Origin")!==LIVE_ORIGIN||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site"))))return reply({error:"Forbidden."},403);
  try{
    await ensureCommunicationSchema(env.PRACTICE_DB);
    const c=await loadContact(env.PRACTICE_DB,u.searchParams.get("kind"),u.searchParams.get("id"));
    if(!c)return req.method==="POST"?reply({error:"Contact not found."},404):practiceHtml("<h1>Contact not found</h1>",404);
    if(req.method==="POST")return await communicationAction(req,env,c,sendMail,LIVE_ORIGIN);
    const activity=u.searchParams.get("activity");
    if(req.method==="GET"&&activity==="booking-email"){
      const id=u.searchParams.get("entry")||"";
      const copy=await readBookingEmailCopy(env.PRACTICE_DB,c,id,env.RESEND_API_KEY);
      return copy?Response.json(copy,{headers:{"Cache-Control":"private, no-store"}}):Response.json({error:"Original email copy is unavailable."},{status:404,headers:{"Cache-Control":"private, no-store"}});
    }
    if(req.method==="GET"&&["gmail","inbound"].includes(activity))return await incomingActivity(env.PRACTICE_DB,c,adminWhen,activity==="gmail");
    const {body,voice}=await contactView(env.PRACTICE_DB,env,c,u.searchParams.get("tab"),adminWhen,RESEND_SENDER,c.kind==="b2b"&&u.searchParams.get("draft")==="coffee"?coffeeDraft(c.name):null);
    const embedded=u.searchParams.get("panel")==="dialer"&&req.headers.get("Sec-Fetch-Dest")==="iframe"&&req.headers.get("Sec-Fetch-Site")==="same-origin";
    const css=contactCss+(embedded?'main#admin-content{margin:0;padding:16px}main>p:first-child{display:none}main .profile-nav{margin:0 0 12px}main h1{font-size:1.7rem}main section{margin:12px 0}#dial-call,#dial-end,#dial-mute{min-height:44px}':"");
    return practiceHtml(body,200,c.kind==="client"?"clients":"leads-"+c.kind,"",{script:contactScript,css:css+(embedded&&u.searchParams.get("layout")==="full"?fullContactDrawerCss:""),voice,embedded,voicemail:true});
  }catch{return req.method==="POST"?reply({error:"Communication could not be verified. Check Activity before retrying."},503):practiceHtml("<h1>Communication is temporarily unavailable</h1>",503);}
}
const campaignMail=env=>resendReady(env.RESEND_API_KEY)?(key,message)=>sendMail(env,key,message):null;
const sendCampaigns=env=>runCampaigns(env,{sendMail:campaignMail(env),origin:LIVE_ORIGIN}).catch(()=>console.error("Campaign sending unavailable"));
async function adminPage(req,env,ctx) {
  if (new URL(req.url).origin !== LIVE_ORIGIN || !await adminIdentity(req,env)) return new Response("Admin access required",{status:403,headers:{"Cache-Control":"no-store"}});
  const response=await adminPageVerified(req,env,ctx);
  return communicationsOn(env)&&inboundVoiceReady(env)&&env.TWILIO_INBOUND_VOICE_MODE==="crm"?attachIncomingVoiceUi(req,response):response;
}
// Owner-only dashboard: read live Stripe/calendar state, never book or send.
async function readKanbanDashboard(req,env) {
 if(req.method!=="GET")return reply({error:"Method not allowed."},405);
 if(!env.PRACTICE_DB)return reply({error:"Practice records unavailable."},503);
 const query=new URL(req.url).searchParams, raw=query.get("offset")??"0", part=query.get("part")||"all";
 if(!/^-?\d{1,2}$/.test(raw)||+raw< -12||+raw>12||!["all","cash","week","slot"].includes(part))return reply({error:"Invalid dashboard request."},400);
 const now=Date.now();
 const [cash,week]=await Promise.all([
   !["cash","all"].includes(part)?null:readAnnualDashboardCash({
     now,goalCents:env.PRACTICE_ANNUAL_REVENUE_GOAL_CENTS,
     listStripe:path=>{if(!isLiveKey(env.STRIPE_SECRET_KEY))throw new Error("Live Stripe ledger required");return stripe(env,path);},
     loadGifts:()=>readDashboardGifts(env.PRACTICE_DB),loadManualPayments:()=>readCashPayments(env.PRACTICE_DB)
   }),
   part==="cash"?null:readDashboardWeek({weekOffset:+raw,now,
     loadAvailability:async({start,end})=>{
       if(!checkoutConfig(env)?.priceIds.single)throw new Error("Online booking is unavailable");
       const horizon=await bookingHorizonDays(env), from=Math.max(start,now),stop=Math.min(end,now+horizon*86400000);
       if(stop<=from)return {slots:[]};
       const [calendarBusy,practiceBusy]=await Promise.all([
         busyTimes(env,from,stop+BUFFER),
         publicManualProtection(env,from,stop+BUFFER,{moves:true}),
       ]);
       const slots=[],busy=calendarBusy.concat(practiceBusy);
       for(let t=Math.ceil(from/SLOT)*SLOT;t+LENGTH<=stop;t+=SLOT)if(onlineSlotOk(t,busy,now,horizon,LENGTH))slots.push(new Date(t).toISOString());
       return {slots};
     },
     loadBooked:async({start,end})=>({booked:(await visibleCalendarAppointments(env.PRACTICE_DB,{from:start,to:end})).filter(x=>x.status==="confirmed")}),
   }),
 ]);
 let rebooking=[];
 if(part==="slot"&&week?.status==="ready"&&week.openings.length&&communicationsOn(env)&&resendReady(env.RESEND_API_KEY)){
   try{
     const iso=days=>new Date(now-days*86400000).toISOString();
     const {results}=await env.PRACTICE_DB.prepare(`WITH visits AS (
       SELECT client_id,starts_at FROM practice_bookings WHERE cancelled_at IS NULL AND calendar_status='confirmed'
       UNION ALL SELECT client_id,starts_at FROM practice_manual_visits WHERE state='confirmed'
     ), latest AS (SELECT client_id,MAX(starts_at) AS last_visit FROM visits GROUP BY client_id)
     SELECT c.id,c.name,c.email FROM latest l JOIN clients c ON c.id=l.client_id
     WHERE l.last_visit BETWEEN ? AND ? AND LENGTH(c.email)>4 AND NOT EXISTS
       (SELECT 1 FROM practice_manual_visits v WHERE v.client_id=c.id AND v.state='pending' AND v.starts_at>=?)
     ORDER BY l.last_visit DESC,c.id LIMIT 30`).bind(iso(120),iso(21),iso(0)).all();
     rebooking=(results||[]).filter(r=>clientProfileId.test(r.id||"")&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(r.email||""))
       .map(({id,name,email})=>({id,name,email,kind:"client",type:"Client",rebookingDue:true}));
   }catch{console.error("Dashboard rebooking candidates unavailable");}
 }
 return reply({cash,week,rebooking});
}

// The bell outside the leads page ranks the same cards the board would show.
async function bellLeadCards(req,env){
  if(!pipelinesOn(env))return [];
  const board=new Request(LIVE_ORIGIN+"/admin/leads",{headers:req.headers});
  return leadCardsFromBoard(await allLeadsPage(board,{db:env.PRACTICE_DB,origin:LIVE_ORIGIN,communication:communicationsOn(env),pretty:pipelinePretty,
    consumers:leadCaptureReady(env)?await checkoutLeads(env.PRACTICE_DB,leadGateEnabled(env),true,-1):[],render:body=>body}));
}

async function adminPageVerified(req,env,ctx) {
  const path = new URL(req.url).pathname;
  if(path==="/admin/calendar/rsvp-check")return adminCalendarRsvpCheck(req,env,{gcal,origin:LIVE_ORIGIN,render:(body,status)=>practiceHtml(body,status,"today")});
  if(path===kanbanDashboardPath)return readKanbanDashboard(req,env);
  if(path===conflictCalendarPath){
    try{return await conflictCalendarSettings(req,env,{origin:LIVE_ORIGIN,bookingCalendar:env.GOOGLE_CALENDAR_ID||calendar,googleToken,render:(body,status)=>practiceHtml(body,status,"today")});}
    catch{return practiceHtml('<h1>Conflict calendar</h1><p>Settings are temporarily unavailable.</p><p><a href="/admin">Back to Calendar</a></p>',503,"today");}
  }
  if(path===bookingHorizonPath){
    try{return await bookingHorizonSettings(req,env,{origin:LIVE_ORIGIN,render:(body,status)=>practiceHtml(body,status,"today")});}
    catch{return practiceHtml('<h1>Booking horizon</h1><p>Settings are temporarily unavailable.</p><p><a href="/admin">Back to Calendar</a></p>',503,"today");}
  }
  if(path===leadPriorityPath)return leadPriorityApi(req,env.PRACTICE_DB,LIVE_ORIGIN,()=>bellLeadCards(req,env));
  if(path===revenueActionsPath){
    try{return await revenueActionsApi(req,env.PRACTICE_DB,LIVE_ORIGIN,Date.now(),range=>readAnnualDashboardCash({range,loadManualPayments:()=>readCashPayments(env.PRACTICE_DB),listStripe:path=>{if(!isLiveKey(env.STRIPE_SECRET_KEY))throw new Error("Live Stripe ledger required");return stripe(env,path);}}));}
    catch{return reply({error:"Revenue actions are unavailable."},503);}
  }
  if(path===adminIntakePath||path===adminIntakePath+"/open")
    return adminIntake(req,env,{slides:deckSlides(env),slidesAccount:googleAccount(env),when:adminWhen,loadContact,phone:bookingPhone,render:(body,status)=>practiceHtml(body,status,"intake-form","",{css:adminIntakeCss,script:adminIntakeScript})});
  if(path===gmailAdminPath||path.startsWith(gmailAdminPath+"/"))return gmailOwnerPage(req,env,body=>practiceHtml(body,200,"",""));
  if(path===legacyClientPath)return legacyClientAdmin(req,env.PRACTICE_DB,{origin:LIVE_ORIGIN,normalizePhone:dialPhone,render:(body,status)=>practiceHtml(body,status,"clients")});
  if(path===clientPhonePath){
    try{return await clientPhoneAdmin(req,env.PRACTICE_DB,{origin:LIVE_ORIGIN,normalizePhone:dialPhone});}
    catch{return reply({error:"Couldn’t save the phone. Try again."},503);}
  }
  if(path==="/admin/contact")return adminContact(req,env,new URL(req.url));
  if(path==="/admin/sms/unassigned"){
    if(!communicationsOn(env)||env.PRACTICE_TWILIO_INBOUND_SMS!=="enabled")return reply({error:"Not found."},404);
    if(!["GET","HEAD"].includes(req.method))return reply({error:"Method not allowed."},405);
    try{return practiceHtml(await unassignedInboundSmsView(env.PRACTICE_DB,adminWhen),200,"leads");}
    catch{return practiceHtml("<h1>Unassigned texts</h1><p>Temporarily unavailable.</p>",503,"leads");}
  }
  if(path===inboundVoiceTokenPath){
    if(!communicationsOn(env)||!inboundVoiceReady(env)||env.TWILIO_INBOUND_VOICE_MODE!=="crm")return reply({error:"Not found."},404);
    if(req.method!=="POST")return reply({error:"Method not allowed."},405);
    if(req.headers.get("Origin")!==LIVE_ORIGIN||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")))return reply({error:"Forbidden."},403);
    return Response.json({token:await twilioIncomingToken(env)},{headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }
  if(path===inboundVoiceLogPath){
    if(!communicationsOn(env)||!inboundVoiceReady(env))return reply({error:"Not found."},404);
    if(req.method!=="GET")return reply({error:"Method not allowed."},405);
    try{return practiceHtml(await renderInboundVoiceLog(env.PRACTICE_DB,adminWhen,esc),200,"","",{voicemail:true});}
    catch{return practiceHtml("<h1>Incoming call history is temporarily unavailable</h1>",503);}
  }
  if(path===inboundVoiceMediaPath){
    if(!communicationsOn(env))return reply({error:"Not found."},404);
    try{return await inboundVoiceMedia(req,env);}catch{return reply({error:"Voicemail is temporarily unavailable."},502);}
  }
  if(path==="/admin/referrals"||path==="/admin/referrals/")return referralsAdmin(req,env);
  if(path==="/admin/api/lead-log"){
    try{return await leadLogApi(req,env,LIVE_ORIGIN);}
    catch{console.error("Lead log unavailable");return Response.json({error:"Temporarily unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
  }
  if(path===coursePath||path===coursePath+"/"){
    try{return await coursePage(req,env,ctx,LIVE_ORIGIN,(body,status=200,extra={})=>practiceHtml(body,status,"course","",extra),{sendMail});}
    catch(e){console.error("Course portal unavailable",e?.name||"");return practiceHtml("<h1>Course portal</h1><p>Temporarily unavailable. Reload in a minute.</p>",503,"course");}
  }
  if(path==="/admin/content"||path==="/admin/content/"){
    try{return await contentPage(req,env,LIVE_ORIGIN,(body,status=200,extra={})=>practiceHtml(body,status,"content","",extra));}
    catch{console.error("Content unavailable");return practiceHtml("<h1>Content</h1><p>Temporarily unavailable. Try again.</p>",503,"content");}
  }
  if(path===leadArchivePath||path===leadArchivePath+"/"){
    if(!pipelinesOn(env))return practiceHtml("<h1>Archived leads</h1><p>Lead pipelines are unavailable.</p>",503,"leads-all");
    try{return await leadArchivePage(req,{db:env.PRACTICE_DB,origin:LIVE_ORIGIN,render:(body,status)=>practiceHtml(body,status,"leads-all")});}
    catch{console.error("Archived leads unavailable");return practiceHtml("<h1>Archived leads</h1><p>Temporarily unavailable. Try again.</p>",503,"leads-all");}
  }
  if(path===leadClicksPath){
    if(!["GET","HEAD"].includes(req.method))return practiceHtml("<h1>Method not allowed</h1>",405,"leads-all");
    if(!leadCaptureReady(env)||!leadGateEnabled(env))return practiceHtml("<h1>Booking clicks</h1><p>Lead capture is off.</p>",503,"leads-all");
    try{return practiceHtml(leadClicksHtml(await checkoutLeads(env.PRACTICE_DB,true,true,1000),pipelinePretty),200,"leads-all");}
    catch{console.error("Booking clicks unavailable");return practiceHtml("<h1>Booking clicks</h1><p>Temporarily unavailable. Try again.</p>",503,"leads-all");}
  }
  if(path===leadImportPath){
    if(!pipelinesOn(env)||!leadGateEnabled(env))return practiceHtml("<h1>Import leads</h1><p>Lead storage isn’t available.</p>",503,"leads-all");
    return leadImportPage(req,{db:env.PRACTICE_DB,origin:LIVE_ORIGIN,phoneParser:bookingPhone,render:(body,status)=>practiceHtml(body,status,"leads-all","",{script:leadImportScript})});
  }
  if(path==="/admin/leads/facebook/messages"){
    if(!["GET","HEAD"].includes(req.method))return practiceHtml("<h1>Method not allowed</h1>",405,"leads-facebook");
    return new Response(null,{status:302,headers:{Location:facebookUrl("list"),"Cache-Control":"no-store"}});
  }
  if(path==="/admin/leads/instagram"||path==="/admin/leads/instagram/"){
    try{return await instagramPage(req,env,LIVE_ORIGIN,(body,status=200,extra={})=>practiceHtml(body,status,"leads-instagram","",extra));}
    catch{console.error("Instagram leads unavailable");return practiceHtml("<h1>Instagram leads</h1><p>Temporarily unavailable. Try again.</p>",503,"leads-instagram");}
  }
  if(path.startsWith("/admin/api/instagram/")){
    try{return await instagramApi(req,env,LIVE_ORIGIN);}
    catch{console.error("Instagram API unavailable");return Response.json({error:"Temporarily unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
  }
  if(pipelinesOn(env)&&["/admin/leads","/admin/leads/"].includes(path)&&!new URL(req.url).searchParams.has("segment")){
    try{return await allLeadsPage(req,{db:env.PRACTICE_DB,origin:LIVE_ORIGIN,communication:communicationsOn(env),
      pretty:pipelinePretty,consumers:leadCaptureReady(env)?await checkoutLeads(env.PRACTICE_DB,leadGateEnabled(env),true,-1):[],
      render:(body,status=200)=>practiceHtml(body,status,"leads-all","",{script:pipelineScript+"\n"+draftCopyScript+"\n"+leadTableScript,leadTools:communicationsOn(env)})});}
    catch{console.error("All leads unavailable");return practiceHtml("<h1>All leads</h1><p>Temporarily unavailable. Try again.</p>",503,"leads-all");}
  }
  if(pipelinesOn(env)&&["/admin/leads","/admin/leads/","/admin/leads/new","/admin/leads/facebook","/admin/leads/facebook/"].includes(path))return pipelinePage(req,env,new URL(req.url));
  if(path==="/admin/leads/new")return adminAddLead(req,env);
  if (path === "/admin/leads" || path === "/admin/leads/") return checkoutLeadsPage(req,env);
  if(path==="/admin/payments"||path==="/admin/payments/"){
    if(!["GET","HEAD"].includes(req.method))return practiceHtml("<h1>Method not allowed</h1>",405,"payments");
    if(!env.PRACTICE_DB)return practiceHtml(paymentsUnavailable(),503,"payments");
    try{return practiceHtml(await renderAdminPayments(env.PRACTICE_DB,{
      formatDate:adminWhen,planName:key=>Object.hasOwn(PLANS,key)?PLANS[key].name:topupName(key),
    }),200,"payments","",{clientCommunications:communicationsOn(env)});}
    catch{console.error("Practice payments unavailable");return practiceHtml(paymentsUnavailable(),503,"payments");}
  }
  if(path===visitNotesPath){
    if(!env.PRACTICE_DB)return reply({error:"Not saved. Notes are unavailable right now."},503);
    try{return await saveVisitNote(req,env.PRACTICE_DB,LIVE_ORIGIN);}catch{console.error("Visit note could not be saved");return reply({error:"Not saved. Change the note to try again."},503);}
  }
  if(path===planCheckoutLookup){
    if(req.method!=="GET"||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")||""))return reply({error:"Not allowed."},405);
    try{const {status=200,ok,...body}=await lookupPlanCheckout(req,env,planDeps(env));return Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});}
    catch{console.error("Plan checkout lookup unavailable");return reply({error:"Couldn’t load checkout. Reopen the appointment."},503);}
  }
  if(path===planCheckoutReturn){
    if(req.method!=="GET")return ownerFailure("Method not allowed.",405);
    const session=new URL(req.url).searchParams.get("session_id")||"";
    if(!/^cs_live_[A-Za-z0-9]+$/.test(session)||!env.BOOKING_LOCK)return ownerFailure("That payment couldn’t be found.",404);
    try{
      // Settle inside the same queue as the webhook so a payment is delivered once.
      const r=await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(new Request(planSettleUrl+"?session_id="+session,{method:"POST"}));
      const result=await r.json();
      if(!r.ok||!result.client)return ownerFailure("That payment couldn’t be verified. Check Stripe before trying again.",404);
      return practiceHtml("<h1>"+(result.paid?"Paid":"Not paid yet")+"</h1><p>"+esc(result.paid?result.warning||result.message:"Stripe has not confirmed this payment. Check it before charging again.")+
        '</p><p><a class="primary" href="'+esc(visitAdminUrl(result.client,result.visit))+'">Back to appointment</a> <a href="/admin">Calendar</a></p>',200,"today");
    }catch{return ownerFailure("This payment needs verification. Check Stripe before trying again.",503);}
  }
  if(path==="/admin/appointment-payment"){
    if(req.method!=="GET")return ownerFailure("Method not allowed.",405);
    try{
      const payment=await appointmentCheckoutStatus(env,new URL(req.url).searchParams.get("session_id"),stripe);
      if(!payment)return ownerFailure("This appointment payment couldn’t be verified. Check Stripe before trying again.",404);
      const back=visitAdminUrl(payment.client_id,payment.visit_id);
      return practiceHtml('<h1>'+(payment.status==="paid"?"Payment recorded":"Check payment status")+'</h1><p>'+
        (payment.status==="paid"?esc(profileMoney(payment.amount_cents,"usd"))+" paid through Stripe. No appointment was changed.":"Stripe has not confirmed a payment. Don’t start a second charge while the checkout is being checked.")+
        '</p><p><a href="'+esc(back)+'">Back to appointment</a></p>',200,"clients");
    }catch{return ownerFailure("This payment needs verification. Check Stripe before trying again.",503);}
  }
  if(path==="/admin/clients"||path==="/admin/clients/"){
    if(!["GET","HEAD","POST"].includes(req.method))return practiceHtml("<h1>Method not allowed</h1>",405,"clients");
    if(req.method==="POST"&&((req.headers.get("Origin")&&req.headers.get("Origin")!==LIVE_ORIGIN)||Number(req.headers.get("Content-Length")||0)>4096))
      return practiceHtml("<h1>Client search not available</h1>",400,"clients");
    if(!env.PRACTICE_DB)return practiceHtml("<h1>Clients</h1><p>Practice records are unavailable.</p>",503,"clients");
    try{
      const communication=communicationsOn(env),directory=await renderAdminClientDirectory(req,env.PRACTICE_DB,{escape:esc,formatDate:adminWhen,communication});
      return practiceHtml(directory.replace("<h1>Clients</h1>",'<h1>Clients</h1><p><a class="primary" target="_top" href="/admin/clients/import">Import existing client</a></p>'),200,"clients","",{clientCommunications:communication,css:clientPhoneCss,script:clientPhoneScript});
    }
    catch{return practiceHtml("<h1>Clients</h1><p>The directory is temporarily unavailable.</p>",503,"clients");}
  }
  if(path===campaignsPath||path===campaignsPath+"/")return campaignsAdmin(req,env,{origin:LIVE_ORIGIN,sendMail:campaignMail(env),
    render:(body,status,extra)=>practiceHtml(body,status,"campaigns","",extra),
    // Keep sending after the page responds. The five-minute schedule finishes anything left.
    dispatch:async()=>{const work=sendCampaigns(env);if(ctx?.waitUntil)ctx.waitUntil(work);else await work;}});
  if(path===leadMagnetsPath)return leadMagnetsAdmin(req,env,{origin:LIVE_ORIGIN,render:(body,status=200)=>practiceHtml(body,status,"automations-lead-magnets")});
  if(path==="/admin/automations/email-tracking"){
    if(!["GET","HEAD"].includes(req.method))return practiceHtml("<h1>Method not allowed</h1>",405,"automations-email-tracking");
    const raw=new URL(req.url).searchParams.get("days"),days=raw==="7"?7:raw==="90"?90:30;
    const data=await readEmailTracking(env.PRACTICE_DB,{days});
    const body=renderEmailTracking({data,days,configured:emailTrackingConfigured(env),activeEvents:Boolean(data?.lastEventAt),when:adminWhen});
    return practiceHtml(body,data?.status==="ready"?200:503,"automations-email-tracking","",{css:trackingViewCss});
  }
  const automationPath=/^[/]admin[/]automations(?:[/](templates|confirmations|sequences))?[/]?$/.exec(path);
  if(automationPath){
    try{return automationPath[1]==="sequences"?await sequenceAdmin(req,env.PRACTICE_DB):await adminAutomations(req,env.PRACTICE_DB,env,automationPath[1]||"templates");}
    catch{return practiceHtml("<h1>Automations</h1><p>Email settings are temporarily unavailable.</p>",503,"automations");}
  }
  const demo=/^\/admin\/demo-client(?:\/intake\/([a-z-]+))?$/.exec(path);
  if (demo) return demoClientProfile(req,demo[1]);
  if (path.startsWith("/admin/demo-client/")) return clientNotFound();
  if (path.startsWith("/admin/clients/")) {
    const [id,segment,bookingId,...extra]=path.slice("/admin/clients/".length).split("/");
    if (!clientProfileId.test(id||"") || extra.length || (segment!==undefined && (!["intake","plan-of-care"].includes(segment) || !clientProfileId.test(bookingId||"")))) return clientNotFound();
    if (!env.PRACTICE_DB) return practiceHtml("<p>Practice records are unavailable.</p>",503);
    if (segment==="plan-of-care") {
      if (!["GET","HEAD","POST"].includes(req.method)) return practiceHtml("<p>Method not allowed.</p>",405);
      try {
        const row=(await readFullIntakes(env.PRACTICE_DB,id)).find(r=>r.id===bookingId);
        return row&&await planOfCarePage(req,row,{origin:LIVE_ORIGIN,back:"/admin/clients/"+encodeURIComponent(id)+"?tab=plan",slides:deckSlides(env),account:googleAccount(env),when:profileTime,render:(body,status)=>practiceHtml(body,status,"clients")})||clientNotFound();
      } catch { return practiceHtml("<h1>This Plan of Care is temporarily unavailable</h1>",503,"clients"); }
    }
    try { return await adminClientProfile(req, env.PRACTICE_DB, id, bookingId, env); }
    catch { console.error("Practice client profile unavailable"); return practiceHtml("<h1>This client record is temporarily unavailable</h1><p><a href=\""+esc(new URL(req.url).pathname+new URL(req.url).search)+"\">Retry</a></p>",503,"clients"); }
  }
  if (env.PRACTICE_DB) {
    try { return await ledgerAdmin(req, env.PRACTICE_DB, env); }
    catch { console.error("Practice admin ledger unavailable"); return practiceHtml("<p>Practice records are unavailable. Check the database binding and migrations.</p>", 503); }
  }
  if (req.method !== "GET" && req.method !== "HEAD") return practiceHtml("<p>Method not allowed.</p>", 405);
  const now = new Date(), end = new Date(Date.now()+90*86400000);
  const results = await Promise.allSettled([
    gcal(env,"?singleEvents=true&orderBy=startTime&timeMin="+encodeURIComponent(now.toISOString())+"&timeMax="+encodeURIComponent(end.toISOString())+"&maxResults=250"),
    stripe(env,"checkout/sessions?limit=100")
  ]);
  const events = results[0].status==="fulfilled" ? results[0].value?.items || [] : null;
  const sessions = results[1].status==="fulfilled" ? results[1].value?.data || [] : null;
  const rows = events === null ? "<p>Calendar unavailable.</p>" : events.filter(e=>e.extendedProperties?.private?.booking==="paid").map(e=>"<tr><td>"+esc(e.summary)+"</td><td>"+esc(whenFmt.format(new Date(e.start.dateTime)))+"</td></tr>").join("");
  const payments = sessions === null ? "<p>Stripe unavailable.</p>" : sessions.filter(x=>x.metadata?.flow===BOOKING_FLOW && x.payment_status==="paid").map(x=>"<tr><td>"+esc(x.customer_details?.email || x.customer_email)+"</td><td>"+esc(x.metadata?.plan)+"</td><td>$"+esc((x.amount_total/100).toFixed(2))+"</td></tr>").join("");
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Practice admin</title><style>body{background:#f5f0e8;color:#292723;font:16px system-ui;margin:0}main{max-width:960px;margin:auto;padding:32px}section{background:#fffaf3;padding:24px;margin:20px 0;border:1px solid #ddd3c5;border-radius:12px}h1,h2{font-family:Georgia,serif}table{width:100%;text-align:left;border-collapse:collapse}td{padding:12px;border-bottom:1px solid #ddd}a{color:#69452e}</style><main><h1>Practice administration</h1><p>Private practice overview · Pacific time. The durable practice database is not connected.</p><section><h2>Upcoming paid bookings</h2><table>${rows}</table><a href="https://calendar.google.com/">Manage calendar and availability</a></section><section><h2>Recent paid checkout sessions</h2><p>Latest 100 checkout sessions scanned; not a revenue ledger.</p><table>${payments}</table><a href="https://dashboard.stripe.com/">Manage payments, clients and subscriptions</a></section><section><h2>Packages and gift cards</h2><p>Session balances and gift card redemption tracking are not yet implemented.</p></section><section><h2>Email</h2><p>Confirmation sender: hello@bookings.masonpalmer.co. Delivery status and template editing are not yet implemented.</p><a href="https://mail.google.com/">Open business email</a></section></main></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'","Referrer-Policy":"no-referrer"}});
}

export default {
  async scheduled(event,env,ctx){
    ctx.waitUntil(enableBookingTextRollout(env).catch(()=>console.error("Booking text activation could not be saved")));
    ctx.waitUntil(syncBusinessGmail(env).catch(()=>console.error("Gmail sync unavailable")));
    ctx.waitUntil(sendCampaigns(env));
    ctx.waitUntil(courseTick(env).catch(()=>console.error("Course uploads could not be finished")));
    ctx.waitUntil(portalTick(env,{sendMail,origin:LIVE_ORIGIN}).catch(()=>console.error("Portal reminders unavailable")));
    if(feedbackFollowupEnabled(env)&&env.BOOKING_LOCK&&Number.isSafeInteger(event?.scheduledTime))ctx.waitUntil((async()=>{
      const r=await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(new Request(feedbackFollowupInternal+"?at="+event.scheduledTime,{method:"POST"}));
      if(!r.ok)throw new Error("Visit feedback follow-up unavailable");
    })().catch(()=>console.error("Visit feedback follow-up unavailable")));
    if(remindersEnabled(env)&&env.BOOKING_LOCK&&Number.isSafeInteger(event?.scheduledTime))ctx.waitUntil((async()=>{
      const r=await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(new Request(remindersInternalUrl+"?at="+event.scheduledTime,{method:"POST"}));
      if(!r.ok)throw new Error("Appointment reminders unavailable");
    })().catch(()=>console.error("Appointment reminders unavailable")));
    if(env.GOOGLE_BOOKING_INVITE_ORGANIZER&&env.BOOKING_LOCK)ctx.waitUntil((async()=>{
      const r=await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(new Request(inviteCatchupUrl,{method:"POST"}));
      if(!r.ok)throw new Error("Calendar invite catch-up unavailable");
    })().catch(()=>console.error("Calendar invite catch-up unavailable")));
    if(promoEnabled(env)&&env.BOOKING_LOCK)ctx.waitUntil((async()=>{
      const r=await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(new Request(retryPromoEmailUrl,{method:"POST"}));
      if(!r.ok)throw new Error("Promo confirmation retry unavailable");
    })().catch(()=>console.error("Promo confirmation retry unavailable")));
  },
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if(isProgramPortal(u.pathname))return programPortal(req,env,ctx,{origin:LIVE_ORIGIN,sendMail});
    if(isVisitFeedbackPath(u.pathname))return visitFeedback(req,env,{origin:LIVE_ORIGIN,sendMail});
    if(u.origin===LIVE_ORIGIN&&u.pathname===unsubscribePath)return unsubscribe(req,env);
    if(u.pathname===paidBookingThanksPath)return paidBookingThanks(req,env,LIVE_ORIGIN);
    if(["/intake","/intake/","/api/intake"].includes(u.pathname))return fullIntakePublic(req,env,{origin:LIVE_ORIGIN,phone:bookingPhone,loadContact});
    if(u.pathname===gmailPushPath)return gmailPush(req,env,syncBusinessGmail);
    if(u.origin===LIVE_ORIGIN&&u.pathname==="/api/resend/tracking")return resendTrackingWebhook(req,env);
    if(u.origin===LIVE_ORIGIN&&u.pathname.startsWith(publicMagnetPrefix))return leadMagnetPublic(req,env,{origin:LIVE_ORIGIN});
    if(["/api/booking/invite","/api/booking/promo"].includes(u.pathname)&&req.method==="POST"){
      if(!env.BOOKING_LOCK||u.origin!==LIVE_ORIGIN)return reply({error:"This invitation isn’t available."},404);
      return env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(req);
    }
    if(["/book/promo","/book/promo/","/book/promo/index.html"].includes(u.pathname)&&["GET","HEAD"].includes(req.method))
      return Response.redirect(LIVE_ORIGIN+promoRoot+u.search,302);
    if([promoRoot,promoRoot+"/",promoRoot+".html"].includes(u.pathname)&&!promoEnabled(env))
      return new Response("This promotion isn’t available.",{status:404});
    if(u.pathname===portalPath)return clientPortal(req,env,u,{origin:LIVE_ORIGIN,parse:selfPayload,ready:selfLive(env),
      checkout:()=>checkoutConfig(env),stripe:(...args)=>stripe(env,...args),validPrice:validStripePrice});
    if(u.pathname==="/api/booking/package/recovery"&&req.method==="POST")return packageRecovery(req,env,u,ctx);
    if(u.pathname==="/api/booking/package"&&req.method==="POST"){
      if(!selfLive(env)||!env.BOOKING_LOCK||u.origin!==LIVE_ORIGIN)return reply({error:"Package booking is unavailable."},404);
      const a=await selfPayload(req,u);
      if(!a||!["view","book"].includes(a.action)||!await readSelfPackageProof(env,a.proof))
        return reply({error:"This link is unavailable. Request a fresh link below."},404);
      const cleanRequest=new Request(req.url,{method:"POST",headers:{"Content-Type":"application/json","Origin":LIVE_ORIGIN},body:JSON.stringify(a)});
      if(a.action==="view"){
        try{return await packageRequest(cleanRequest,env,u);}catch{return reply({error:"Package availability couldn’t be checked right now."},503);}
      }
      return env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(cleanRequest);
    }
    if(u.pathname==="/api/leads"){
      if(u.origin!==LIVE_ORIGIN)return reply({error:"Not found"},404);
      return leadsApi(req,env,LIVE_ORIGIN,bookingPhone);
    }
    if(u.pathname==="/api/b2b/leads/export"||u.pathname==="/api/b2b/leads/mark-contacted"){
      if(u.origin!==LIVE_ORIGIN)return reply({error:"Not found"},404);
      return u.pathname.endsWith("/export")?exportB2BLeads(req,env):markB2BContacted(req,env);
    }
    if(u.pathname==="/api/b2b/leads/import"){
      if(u.origin!==LIVE_ORIGIN)return reply({error:"Not found"},404);
      return importB2BLeads(req,env);
    }
    if(u.pathname.startsWith("/admin/actions/")){
      if(!actionsEnabled(env)||!env.BOOKING_LOCK||!safeAdminPost(req,LIVE_ORIGIN))return ownerFailure("Admin access required.",403);
      return await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(req);
    }
    if(u.pathname.startsWith("/api/twilio/")){
      if(!communicationsOn(env))return reply({error:"Not found."},404);
      try{
        if(inboundVoicePaths.has(u.pathname))return await inboundVoiceCallback(req,env,LIVE_ORIGIN,{verifyTwilio,loadContact});
        return await twilioCallback(req,env,LIVE_ORIGIN);
      }
      catch{return reply({error:"Callback temporarily unavailable."},503);}
    }
    if (u.pathname === "/admin" || u.pathname.startsWith("/admin/")) return adminPage(req, env, ctx);
    if (!u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    const route = routes[`${req.method} ${u.pathname}`];
    if (!route) return reply({ error: "Not found" }, 404);
    try {
      if (["/api/booking/checkout", "/api/booking/confirm", ...(req.method==="POST"?[discoveryCallPath]:[]), "/api/booking/release", "/api/booking/reschedule", "/api/gift-card/redeem", "/api/stripe/webhook"].includes(u.pathname)) {
        if (u.origin !== LIVE_ORIGIN || !env.BOOKING_LOCK) throw new Fail("booking_runtime_not_available");
        if (u.pathname === "/api/booking/checkout" && !checkoutConfig(env)) throw new Fail("checkout_not_configured");
        return await env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(req);
      }
      return await route(req, env, u);
    } catch (e) { return bookingError(e, u.pathname); }
  },
};
