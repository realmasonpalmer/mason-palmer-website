// Email-only client portal. Mason chose instant access over an emailed sign-in link, so an
// email address is an identifier here, not proof of identity. Responses therefore carry only
// credit balances: never a name, phone number, payment, or the time of an existing visit.
// Booking confirmations always go to the address on file.
import {SELF_PROOF_SECONDS,claimRecovery,packageRecoveryKey,readSelfPackageProof,eligiblePackage,legacyRecoveryPackages,selfPackageProof,pacificDate} from "./package-self-booking.mjs";
import {serviceMinutes} from "./short-booking.mjs";
import {NO_EXPIRY,TOPUP_FLOW,enableTopups,fulfillTopup,topupBookingId,topupId,topupPack,topupPacks,topupsForClient} from "./credit-topup.mjs";
import {bookingPublishableKey,embeddedCheckoutReply,embeddedStripeVersion,makeEmbeddedCheckout} from "./embedded-booking-checkout.mjs";
import {choosePackageLead,leadGateEnabled,linkBookingLead} from "./booking-lead-gate.mjs";
import {saveBookingCard} from "./save-booking-card.mjs";
import {referralCode} from "./practice-referrals.mjs";

export const portalPath="/api/client-portal";
const PROOF_MS=2*3600000;
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const EMAIL=/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const portalProof=(env,id,now)=>selfPackageProof(env,id,now-SELF_PROOF_SECONDS*1000+PROOF_MS);
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});

async function allowed(db,env,req,kind,cap,now){
  const ip=req.headers.get("CF-Connecting-IP")||"unknown";
  return await claimRecovery(db,"portal-"+kind+":"+await packageRecoveryKey(env,"ip:"+ip),now,10*60000,cap)
    &&await claimRecovery(db,"portal-"+kind,now,60000,120);
}
async function findClient(db,env,a,now){
  if(a.proof!==undefined){
    const id=await readSelfPackageProof(env,a.proof,now),pkg=id&&await eligiblePackage(db,id);
    return pkg?{id:pkg.client_id,email:pkg.email}:null;
  }
  return db.prepare("SELECT id,email FROM clients WHERE lower(email)=? ORDER BY email=? DESC LIMIT 1").bind(a.email,a.email).first();
}
async function creditPackages(db,env,client,now){
  const today=pacificDate(now);
  const {results=[]}=await db.prepare(`SELECT booking_id,plan,remaining,expires_on FROM practice_self_book_packages
    WHERE client_id=? AND remaining>0 AND expires_on>? ORDER BY expires_on LIMIT 8`).bind(client.id,today).all();
  const legacy=(await legacyRecoveryPackages(db,client.email)).map(p=>({...p,plan:"legacy-90",expires_on:NO_EXPIRY}));
  const topups=(await topupsForClient(db,client.id)).filter(p=>p.state==="active"&&p.remaining>0&&p.expires_on>today)
    .map(p=>({...p,booking_id:topupBookingId(p.id)}));
  // Spend whatever expires first.
  const rows=[...results,...topups,...legacy].sort((x,y)=>x.expires_on<y.expires_on?-1:x.expires_on>y.expires_on?1:0).slice(0,8);
  return Promise.all(rows.map(async p=>({
    proof:await portalProof(env,p.booking_id,now),
    remaining:Number(p.remaining),minutes:serviceMinutes(p.plan),expires:p.expires_on===NO_EXPIRY?null:p.expires_on
  })));
}
export async function clientPortal(req,env,u,{origin,parse,ready,checkout,stripe,validPrice}){
  if(!ready||req.method!=="POST")return reply({error:"The client portal is unavailable right now."},404);
  const a=await parse(req,u);
  if(!a)return reply({error:"Please reload the page and try again."},400);
  const db=env.PRACTICE_DB,now=Date.now();
  const busy=()=>reply({error:"Too many tries. Please wait a few minutes, or email hello@masonpalmer.co."},429);
  const config=env.PRACTICE_CREDIT_TOPUP==="disabled"?null:checkout();
  const sell=async({client_id,buyer,email,lead,embed,referral,cancel})=>{
    const pack=topupPack(a.pack);
    if(!pack||!UUID.test(a.attempt||""))return reply({error:"Choose a package to add."},400);
    if(a.cents!==pack.cents)return reply({error:"Prices changed. Reload to see the current prices."},409);
    if(!config?.priceIds?.[pack.price])return reply({error:"Online top-ups are unavailable right now. Email hello@masonpalmer.co and Mason will help."},409);
    await enableTopups(db); // Never take a payment that could not be recorded.
    const priceId=config.priceIds[pack.price];
    if(!validPrice(await stripe("prices/"+priceId),pack.price,config))throw Error("topup_price_mismatch");
    const meta={flow:TOPUP_FLOW,topup:await topupId(client_id||buyer,a.attempt),...(client_id?{client_id}:{buyer}),sessions:String(pack.sessions),cents:String(pack.cents),...(referral?{referral}:{})};
    const params=saveBookingCard({
      mode:"payment","payment_method_types[0]":"card",customer_creation:"always",...(email?{customer_email:email}:{}),
      ...(buyer&&!lead?{"phone_number_collection[enabled]":"true"}:{}),
      "line_items[0][price]":priceId,"line_items[0][quantity]":"1",
      ...Object.fromEntries(Object.entries(meta).map(([k,v])=>["metadata["+k+"]",v])),
      "payment_intent_data[description]":pack.sessions+" massage "+(pack.sessions===1?"credit":"credits")+" · 90 minutes",
      "custom_text[submit][message]":buyer?"Next, choose your first appointment, or come back to schedule whenever you’re ready. Use within six months of your first visit."
        :"Credits are ready to book right away. Use them within six months of your first visit with them.",
      success_url:origin+"/book/package/?credits={CHECKOUT_SESSION_ID}",cancel_url:origin+cancel,
    });
    const session=await stripe("checkout/sessions",embed?makeEmbeddedCheckout(params):params,"POST","credit-topup:"+meta.topup+":"+pack.id+(embed?":embedded":""),embed?embeddedStripeVersion:undefined);
    if(lead)await linkBookingLead(db,lead,session.id).catch(()=>console.error("Package lead linking unavailable"));
    if(embed){
      const inline=embeddedCheckoutReply(session,embed);
      if(!inline)throw Error("topup_checkout_missing");
      return reply(inline);
    }
    if(!/^https:\/\/checkout\.stripe\.com\//.test(session?.url||""))throw Error("topup_checkout_missing");
    return reply({url:session.url});
  };
  try{
    if(a.action==="receipt"){
      if(!/^cs_live_[A-Za-z0-9]+$/.test(a.session||""))return reply({error:"That purchase could not be found."},404);
      if(!await allowed(db,env,req,"receipt",40,now))return busy();
      const result=await fulfillTopup(db,await stripe("checkout/sessions/"+a.session),stripe);
      // The buyer holds the unguessable checkout id, so a new purchase opens without asking for an email.
      const fresh=result?.status==="added"&&result.guest&&now-result.created<26*3600000;
      return result?reply({status:result.status,sessions:result.sessions,
        ...(fresh?{proof:await portalProof(env,topupBookingId(result.row.purchase_id),now)}:{})}):reply({error:"That purchase could not be found."},404);
    }
    if(a.action==="buy"){
      const email=typeof a.email==="string"?a.email.trim().toLowerCase():"";
      if(!await allowed(db,env,req,"buy",20,now))return busy();
      const known=EMAIL.test(email)&&email.length<=254;
      const lead=known&&leadGateEnabled(env)&&topupPack(a.pack)&&await choosePackageLead(db,a.lead,email,topupPack(a.pack).price).catch(()=>false);
      return await sell({buyer:"checkout",email:known?email:null,lead:lead?a.lead:null,embed:a.embedded===true?bookingPublishableKey(env,u.origin,origin):null,
        referral:referralCode(a.referral),cancel:"/book/package/buy/?pack="+(a.pack==="p12"?"12":"6")+"&checkout=cancelled"});
    }
    if(!["open","topup"].includes(a.action))return reply({error:"Please reload the page and try again."},400);
    if(a.proof===undefined){
      a.email=typeof a.email==="string"?a.email.trim().toLowerCase():"";
      if(!EMAIL.test(a.email)||a.email.length>254)return reply({error:"Enter a valid email address."},400);
    }
    if(!await allowed(db,env,req,a.action,a.action==="open"?20:10,now))return busy();
    const client=await findClient(db,env,a,now);
    if(!client)return reply(a.proof!==undefined?{error:"This link has expired. Enter your email to continue.",code:"expired"}
      :{error:"We couldn’t find an account with that email.",code:"not_found"},404);
    if(a.action==="open")return reply({packages:await creditPackages(db,env,client,now),packs:topupPacks(config)});

    return await sell({client_id:client.id,email:client.email,cancel:"/book/package/?credits=cancelled"});
  }catch(e){
    console.error("Client portal failed",a.action,String(e?.message||"").slice(0,80));
    return reply({error:["topup","buy"].includes(a.action)?"Checkout couldn’t open. You haven’t been charged. Please try again.":"We couldn’t load your account right now. Please try again."},503);
  }
}
