// Candidates must have already matched the same verified/normalized phone.
export function exactPhoneGroupContact(matches){
 if(!matches.length)return null;
 if(matches.length===1)return matches[0];
 const emailOf=c=>String(c.email||"").toLowerCase();
 const clients=matches.filter(c=>c.kind==="client"), client=clients[0];
 const email=client?emailOf(client):emailOf(matches[0]);
 if(clients.length>1||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))return null;
 if(!matches.every(c=>c===client||(c.kind==="b2c"&&emailOf(c)===email&&(!c.linked_client||c.linked_client===client?.id))))return null;
 // One stable checkout copy keeps the group visible to both the client and leads.
 return matches.filter(c=>c.kind==="b2c").sort((a,b)=>a.id.localeCompare(b.id))[0]||null;
}
